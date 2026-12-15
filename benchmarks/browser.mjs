import {chromium} from 'playwright-core'
import {execFileSync} from 'node:child_process'
import {readFileSync,writeFileSync} from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
import assert from 'node:assert/strict'

import pico from '../examples/pico/model.js'
import {memoryTrial} from './memory.mjs'

import {violations,retention} from './budgets.mjs'
import {summarize} from './summary.mjs'
const baseline='ea4d6ebf80f74c0232253f88b311cdfdebc47076'
const soak=process.argv.includes('--soak')
const cycles=soak?Number(process.env.CYCLES||300):3
if(soak)assert.ok(Number.isSafeInteger(cycles)&&cycles>=30&&cycles%3===0,'CYCLES must be a multiple of three, at least 30')
const profileName=process.env.PROFILE||(soak?'pico':'')
const profiles=[
  {name:'simple',cpu:1,pico:false},
  {name:'pico',cpu:1,pico:true},
  {name:'simple-4x',cpu:4,pico:false},
  {name:'pico-4x',cpu:4,pico:true}
].filter(p=>!profileName||p.name===profileName)
assert.ok(profiles.length,'PROFILE must be simple, pico, simple-4x or pico-4x')
const picoFiles=Object.fromEntries(['model.js','view.js'].map(file=>[file,readFileSync('examples/pico/'+file,'utf8')]))
const restaurant=pico.actions(pico.initial).pizza.run(pico.initial)
const picoStates=[pico.initial,restaurant,pico.actions(restaurant).first.run(restaurant),restaurant]
const runs=Number(process.env.RUNS||(soak?1:3))
assert.ok(Number.isSafeInteger(runs)&&runs>0)
const sizes=soak?[10000]:[100,1000,10000,100000]
const browser=await chromium.launch({
  ...(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{channel:'chrome'}),
  headless:!process.env.HEADED
})
const report={chrome:browser.version(),baseline,cycles,head:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),runs:[]}
console.log('Chrome',report.chrome)
const assets={}
for(const revision of ['before','after']){
  const files=assets[revision]={}
  for(const file of ['index.html','style.css','app.ts','sdk.ts','core.ts','canvas.ts','storage.ts']){
    const source=revision==='before'?execFileSync('git',['show',baseline+':src/'+file],{encoding:'utf8'}):readFileSync('src/'+file,'utf8')
    files[file.replace(/\.ts$/,'.js')]=file.endsWith('.ts')?stripTypeScriptTypes(source):source
  }
  // The SDK imports its kits. The baseline revision predates them.
  if(revision==='after')files['kits.js']=stripTypeScriptTypes(readFileSync('src/kits.ts','utf8'))
  files['model.js']="export default {name:'Delivery',title:s=>'Order '+s.number,actions:()=>({})}"
  files['view.js']=`export function render({h,state}){
    return h('article',{style:{padding:'20px',height:'620px'}},
      h('h2',{},'Delivery '+state.number),h('p',{},'Preparing your order'),
      ...Array.from({length:8},(_,i)=>h('p',{},'Item '+i+' · $12.00')))
  }`
}

async function measure(revision,size,profile){
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  try{
    const cdp=await page.context().newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate',{rate:profile.cpu})
    const files=profile.pico?{...assets[revision],...picoFiles}:assets[revision]
    await page.route('http://laguna.test/**',route=>{
      const name=new URL(route.request().url()).pathname.slice(1)||'index.html'
      const body=files[name]
      return route.fulfill(body===undefined?{status:404}:{body,contentType:name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript'})
    })
    await page.addInitScript(({count,states})=>{
      const nodes=Array.from({length:count},(_,i)=>({id:'s'+(i+1),parent:i?'s'+(1+((i-1)>>2)):null,state:states?{...states[i%states.length],number:i+1}:{number:i+1},action:'next',input:null,label:'Track'}))
      window.lagunaSnapshot={version:'bench',hosted:true,graph:{active:'s'+count,nodes}}
      addEventListener('pointerdown',e=>{
        if(e.target.closest('.heading'))window.stats.selectionStart=e.timeStamp
      },true)
      const stats=window.stats={frames:[],tasks:[],events:[],moves:0,wheels:0}
      const tasks=new PerformanceObserver(list=>{
        for(const e of list.getEntries())stats.tasks.push([e.startTime,e.duration])
      })
      tasks.observe({type:'longtask'})
      const events=new PerformanceObserver(list=>{
        for(const e of list.getEntries())if(e.interactionId)stats.events.push([e.startTime,e.duration])
      })
      events.observe({type:'event',durationThreshold:16})
      window.stopRecording=()=>{
        tasks.disconnect()
        events.disconnect()
        stats.done=true
      }
      addEventListener('pointermove',e=>{if(e.buttons)stats.moves++},true)
      addEventListener('wheel',()=>stats.wheels++,true)
      const selected=()=>document.querySelector('.active.live .heading span')?.textContent==='S'+(count-1)&&
        !!document.querySelector('.active.live .surface')?.shadowRoot?.querySelector('article,main')
      addEventListener('click',e=>{
        if(e.composedPath().some(el=>el.classList?.contains('heading')))stats.syncSelection=selected()
      })
      function frame(t){
        if(stats.done)return
        stats.frames.push(t)
        if(!stats.ready&&document.querySelector('.active.live .surface')?.shadowRoot?.querySelector('article,main')){
          stats.ready=true
          requestAnimationFrame(()=>stats.first=performance.now())
        }
        if(stats.selectionStart&&!stats.selected&&selected()){
          stats.selected=true
          requestAnimationFrame(()=>stats.selectionMs=performance.now()-stats.selectionStart)
        }
        requestAnimationFrame(frame)
      }
      requestAnimationFrame(frame)
    },{count:size,states:profile.pico?picoStates:null})
    await page.goto('http://laguna.test/')
    await page.waitForFunction(()=>window.stats.first)
    const tick=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(performance.now())))))
    // Measure actual rAF cadence independently of the 60 Hz reference limit.
    const interval=await page.evaluate(async()=>{
      const samples=[]
      for(let i=0;i<12;i++)samples.push(await new Promise(resolve=>requestAnimationFrame(resolve)))
      const gaps=samples.slice(1).map((t,i)=>t-samples[i]).sort((a,b)=>a-b)
      return gaps[5]
    })
    const drag=await page.evaluate(()=>{
      const stage=document.querySelector('#stage')
      for(let x=30;x<1400;x+=10)if(document.elementFromPoint(x,400)===stage)return x
      throw Error('No drag handle')
    })
    await page.mouse.move(drag,400)
    await page.mouse.down()
    const start=await tick()
    for(let i=1;i<=60;i++)await page.mouse.move(drag,400+Math.round(280*Math.sin(i*Math.PI/30)))
    await page.mouse.up()
    const mid=await tick()
    await page.mouse.move(profile.pico?960:720,450)
    for(let i=0;i<30;i++){
      await page.mouse.wheel(0,i<15?45:-45)
      await page.waitForFunction(n=>window.stats.wheels>=n,i+1)
    }
    await page.waitForFunction(()=>window.stats.wheels>=30)
    const end=await tick()
    // Zoom out until the preceding sibling's heading is inside the stage.
    for(let i=0;i<8;i++)await page.locator('#minus').click()
    await page.getByText('S'+(size-1),{exact:true}).click()
    await page.waitForFunction(()=>window.stats.selectionMs>0)
    const playStart=await tick()
    await page.locator('#play').click()
    const ready=await page.waitForFunction(()=>Boolean(document.querySelector('#play.on')&&document.querySelectorAll('.card').length===1&&document.querySelector('.active .surface')?.shadowRoot?.querySelector('article,main')))
    await ready.dispose()
    await tick()
    await page.waitForTimeout(150)
    const data=await page.evaluate(()=>{
      window.stopRecording()
      return window.stats
    })
    assert.ok(data.moves>=55,'incomplete drag input')
    if(revision==='after')assert.equal(data.syncSelection,true,'selected card must mount during the click')
    const memory=await memoryTrial(page,cdp,tick)
    const history=[memory.retained]
    if(soak){
      for(let i=1;i<cycles/3;i++){
        const trial=await memoryTrial(page,cdp,tick)
        history.push(trial.retained)
        if((i+1)%10===0)console.log('Completed cycles',3*(i+1))
      }
      console.table(history.map((point,i)=>({cycles:(i+1)*3,...point})))
    }
    assert.deepEqual(errors,[])
    assert.equal(await page.locator('#message').isVisible(),false)
    function phase(a,b){
      const gaps=data.frames.slice(1).flatMap((t,i)=>t>=a&&t<=b?[t-data.frames[i]]:[]).sort((x,y)=>x-y)
      assert.ok(gaps.length)
      return {frames:gaps.length,p95Ms:gaps[Math.ceil(gaps.length*.95)-1],over25:gaps.filter(g=>g>25).length,
        late:gaps.filter(g=>g>interval*1.5).length,
        longTasks:data.tasks.filter(([t])=>t>=a&&t<b).length}
    }
    const clicks=data.events.filter(([t])=>t>=playStart).map(([,d])=>d)
    return {revision,size,profile:profile.name,cpu:profile.cpu,intervalMs:interval,memory,history,syncSelection:data.syncSelection,readyMs:data.first,pan:phase(start,mid),zoom:phase(mid,end),
      selectionMs:data.selectionMs,playEventMs:clicks.length?Math.max(...clicks):null}
  }finally{await page.close()}
}
try{
  for(const profile of profiles)for(const size of sizes)for(let i=0;i<runs;i++){
    for(const revision of i%2?['after','before']:['before','after']){
      console.log(profile.name,size,revision,i+1)
      const row=await measure(revision,size,profile)
      console.log('Selection',row.selectionMs.toFixed(1),'ms')
      report.runs.push(row)
      writeFileSync(soak?'browser-soak.json':'browser-results.json',JSON.stringify(report,null,2))
    }
  }
}finally{await browser.close()}

const errors=[]
for(const profile of profiles){
  const table=summarize(report,profile,sizes)
  console.table(table)
  if(!soak&&runs>=3){
    for(let i=0;i<table.length;i+=2)errors.push(...violations(table[i],table[i+1]))
  }
}
if(soak){
  for(const row of report.runs)if(row.revision==='after')errors.push(...retention(row.history))
}else if(runs<3)console.log('Timing budgets skipped for fewer than three samples per revision')
if(errors.length){
  console.error('Performance budget failures',errors)
  process.exitCode=1
}
