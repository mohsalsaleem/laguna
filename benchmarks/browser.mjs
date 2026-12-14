import {chromium} from 'playwright-core'
import {execFileSync} from 'node:child_process'
import {readFileSync,writeFileSync} from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
import assert from 'node:assert/strict'

const baseline='393ee70deda8fb8cb2103b16cdb649dd8c20f384'
const runs=Number(process.env.RUNS||3)
assert.ok(Number.isSafeInteger(runs)&&runs>0)
const sizes=[100,1000,10000,100000]
const browser=await chromium.launch({
  ...(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{channel:'chrome'}),
  headless:!process.env.HEADED
})
const report={chrome:browser.version(),baseline,head:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),runs:[]}
console.log('Chrome',report.chrome)
const assets={}
for(const revision of ['before','after']){
  const files=assets[revision]={}
  for(const file of ['index.html','style.css','app.ts','sdk.ts','core.ts',...(revision==='after'?['canvas.ts']:[])]){
    const source=revision==='before'?execFileSync('git',['show',baseline+':src/'+file],{encoding:'utf8'}):readFileSync('src/'+file,'utf8')
    files[file.replace(/\.ts$/,'.js')]=file.endsWith('.ts')?stripTypeScriptTypes(source):source
  }
  files['model.js']="export default {name:'Delivery',title:s=>'Order '+s.number,actions:()=>({})}"
  files['view.js']=`export function render({h,state}){
    return h('article',{style:{padding:'20px',height:'620px'}},
      h('h2',{},'Delivery '+state.number),h('p',{},'Preparing your order'),
      ...Array.from({length:8},(_,i)=>h('p',{},'Item '+i+' · $12.00')))
  }`
}

async function measure(revision,size){
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  try{
    await page.route('http://laguna.test/**',route=>{
      const name=new URL(route.request().url()).pathname.slice(1)||'index.html'
      const body=assets[revision][name]
      return route.fulfill(body===undefined?{status:404}:{body,contentType:name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript'})
    })
    await page.addInitScript(count=>{
      const nodes=Array.from({length:count},(_,i)=>({id:'s'+(i+1),parent:i?'s'+(1+((i-1)>>2)):null,state:{number:i+1},action:'next',input:null,label:'Track'}))
      window.lagunaSnapshot={version:'bench',hosted:true,graph:{active:'s'+count,nodes}}
      addEventListener('pointerdown',e=>{
        if(e.target.closest('.heading'))window.stats.selectionStart=e.timeStamp
      },true)
      const stats=window.stats={frames:[],tasks:[],events:[],moves:0,wheels:0}
      new PerformanceObserver(list=>{
        for(const e of list.getEntries())stats.tasks.push([e.startTime,e.duration])
      }).observe({type:'longtask'})
      new PerformanceObserver(list=>{
        for(const e of list.getEntries())if(e.interactionId)stats.events.push([e.startTime,e.duration])
      }).observe({type:'event',durationThreshold:16})
      addEventListener('pointermove',e=>{if(e.buttons)stats.moves++},true)
      addEventListener('wheel',()=>stats.wheels++,true)
      function frame(t){
        stats.frames.push(t)
        if(!stats.ready&&document.querySelector('.active.live .surface')?.shadowRoot?.querySelector('article')){
          stats.ready=true
          requestAnimationFrame(()=>stats.first=performance.now())
        }
        if(stats.selectionStart&&!stats.selected&&document.querySelector('.active.live .heading span')?.textContent==='S'+(count-1)&&document.querySelector('.active.live .surface')?.shadowRoot?.querySelector('article')){
          stats.selected=true
          requestAnimationFrame(()=>stats.selectionMs=performance.now()-stats.selectionStart)
        }
        requestAnimationFrame(frame)
      }
      requestAnimationFrame(frame)
    },size)
    await page.goto('http://laguna.test/')
    await page.waitForFunction(()=>window.stats.first)
    const tick=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(performance.now())))))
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
    await page.mouse.move(720,450)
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
    await page.waitForFunction(()=>document.querySelector('#play.on')&&document.querySelectorAll('.card').length===1&&document.querySelector('.active .surface')?.shadowRoot?.querySelector('article'))
    await tick()
    await page.waitForTimeout(150)
    const data=await page.evaluate(()=>window.stats)
    assert.ok(data.moves>=55)
    assert.deepEqual(errors,[])
    assert.equal(await page.locator('#message').isVisible(),false)
    function phase(a,b){
      const gaps=data.frames.slice(1).flatMap((t,i)=>t>=a&&t<=b?[t-data.frames[i]]:[]).sort((x,y)=>x-y)
      assert.ok(gaps.length)
      return {frames:gaps.length,p95Ms:gaps[Math.ceil(gaps.length*.95)-1],over25:gaps.filter(g=>g>25).length,
        longTasks:data.tasks.filter(([t])=>t>=a&&t<b).length}
    }
    const clicks=data.events.filter(([t])=>t>=playStart).map(([,d])=>d)
    return {revision,size,readyMs:data.first,pan:phase(start,mid),zoom:phase(mid,end),
      selectionMs:data.selectionMs,playEventMs:clicks.length?Math.max(...clicks):null}
  }finally{await page.close()}
}
try{
  for(const size of sizes)for(let i=0;i<runs;i++){
    for(const revision of i%2?['after','before']:['before','after']){
      const row=await measure(revision,size)
      console.log('RESULT',JSON.stringify(row))
      report.runs.push(row)
      writeFileSync('browser-results.json',JSON.stringify(report,null,2))
    }
  }
}finally{await browser.close()}

const median=values=>{
  const sorted=values.sort((a,b)=>a-b)
  return Math.round((sorted[Math.floor((runs-1)/2)]+sorted[Math.floor(runs/2)])*5)/10
}
console.table(sizes.flatMap(size=>['before','after'].map(revision=>{
  const rows=report.runs.filter(row=>row.size===size&&row.revision===revision)
  return {size,revision,readyMs:median(rows.map(r=>r.readyMs)),
    panP95Ms:median(rows.map(r=>r.pan.p95Ms)),zoomP95Ms:median(rows.map(r=>r.zoom.p95Ms)),
    selectMs:median(rows.map(r=>r.selectionMs)),
    slowFramePct:median(rows.map(r=>100*(r.pan.over25+r.zoom.over25)/(r.pan.frames+r.zoom.frames)))}
})))
