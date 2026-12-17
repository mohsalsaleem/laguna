import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {pathToFileURL} from 'node:url'
import {start,step,observe,explore,definePrototype} from '../dist/core.js'
import {author,captureScenario} from '../dist/agent.js'
import {replay,evaluate} from '../dist/check.js'
import {atlas} from '../dist/atlas.js'
import {verify} from '../dist/verify.js'
import {encode,decode} from '../dist/storage.js'
import {browserPath} from '../dist/rendered.js'
import {journeysFile} from '../dist/tests.js'

function model(){
  const phase=name=>s=>s.phase===name
  const go=phase=>s=>({...s,phase})
  return {name:'Documents',initial:{phase:'boot'},title:s=>s.phase,transitions:{
    init:{on:'entry',when:phase('boot'),run:go('draft')},
    save:{on:'action',label:'Save',when:phase('draft'),run:go('queued')},
    send:{on:'condition',label:'Queue ready',when:phase('queued'),run:go('syncing')},
    sync:{on:'entry',when:phase('syncing'),outcomes:{success:go('saved'),offline:go('local')}},
    reconnect:{on:'event',when:phase('local'),run:go('queued')}
  }}
}
const spec=model()
const scenario={name:'Save a document',steps:[{action:'save',expectScreen:'syncing'},{outcome:'success'}],expect:{phase:'saved'}}
test('forced edges keep provenance and capture only replays commands',()=>{
  const g=start(spec)
  const {graph:pending,result}=author(spec,g,{steps:[{action:'save'}]})
  assert.deepEqual(result.trace[0].transitions.map(t=>t.id),['save','send'])
  assert.throws(()=>captureScenario(pending,'Queued',['phase'],'s3'),/settled/)
  assert.deepEqual(pending.nodes.map(n=>n.state.phase),['boot','draft','queued','syncing'])
  assert.deepEqual(observe(spec,pending).trigger,{id:'send',on:'condition',reason:'Queue ready'})
  assert.deepEqual(observe(spec,pending).outcomes,['success','offline'])
  assert.throws(()=>step(spec,pending,{action:'save'}),/Unavailable/)
  assert.throws(()=>step(spec,pending,{outcome:'other'}),/Unknown outcome/)
  assert.throws(()=>step(spec,g,{outcome:'other'}),/pending/)
  const {graph}=author(spec,decode(encode(pending)),{steps:[{outcome:'offline'},{event:'reconnect'},{outcome:'success'}]})
  const saved=captureScenario(graph,'Recovered',['phase'])
  assert.deepEqual(saved.steps,[{action:'save',input:null},{outcome:'offline'},{action:'@event:reconnect',input:null},{outcome:'success'}])
  assert.equal(replay(spec,g,saved).active,graph.active)
  const file=journeysFile(spec,[scenario])
  assert.equal(file.start.title,'draft')
  assert.deepEqual(file.journeys[0].steps.map(s=>[s.action,s.title]),[['save','syncing'],['@outcome:sync','saved']])
  assert.equal(file.journeys[0].steps[0].expectScreen,'syncing')
})
test('exploration branches at one checkpoint and verification sees transient and alternative failures',()=>{
  const graph=atlas(spec,{render(){}},[scenario])
  assert.deepEqual(graph.review.errors,[])
  assert.deepEqual(graph.review.rules,{observed:['init','save','send','sync','reconnect'],unseen:[]})
  assert.deepEqual(graph.nodes.filter(n=>n.parent==='s4').map(n=>n.input),['success','offline'])
  assert.ok(explore(spec,start(spec)).nodes.some(n=>n.state.phase==='local'))
  const checked={...spec,properties:{online:s=>s.phase!=='local',idle:s=>s.phase!=='queued'}}
  assert.deepEqual(verify(checked).failed.map(f=>f.state.phase),['local','queued'])
  assert.deepEqual(evaluate(checked,[scenario],1).properties.failed.map(f=>f.state.phase),['queued'])
})
test('entry fires once per rising edge, even for equal JSON, and coexists with legacy actions',()=>{
  const mixed={name:'Entry',initial:{open:true},title:()=> 'Panel',transitions:{
    focus:{on:'entry',when:s=>s.open,run:s=>s}
  },actions:()=>({toggle:{label:'Toggle',run:s=>({open:!s.open})}})}
  const g=start(mixed)
  assert.equal(g.active,'s2')
  assert.equal(step(mixed,step(mixed,g,{action:'toggle'}),{action:'toggle'}).active,'s5')
  assert.equal(verify(mixed).states,3)
})
test('time rules interrupt a jump for an explicit choice and resume from the recorded time',()=>{
  const timed={name:'Timer',initial:{now:0},title:()=> 'Timer',clock:{until:100},transitions:{
    expire:{on:'time',at:20,run:s=>({...s,expired:true})},
    resolve:{on:'outcome',when:s=>s.expired===true,outcomes:{retry:s=>({...s,expired:false})}}
  }}
  const g=step(timed,start(timed),{advance:100})
  assert.deepEqual(observe(timed,g).state,{now:20,expired:true})
  assert.equal(observe(timed,step(timed,step(timed,g,{outcome:'retry'}),{advance:80})).state.now,100)
})
test('ambiguous, cyclic, unbounded and malformed transitions fail with diagnostics',()=>{
  const check=transitions=>start({...spec,transitions})
  const loop={on:'condition',when:()=>true,run:s=>s}
  assert.throws(()=>check({a:loop,b:loop}),/Ambiguous.*a.*b/)
  assert.throws(()=>check({loop}),/cycle.*loop/)
  assert.throws(()=>check({count:{...loop,run:s=>({...s,n:(s.n??0)+1})}}),/limit.*count/)
  assert.throws(()=>definePrototype({...spec,transitions:{bad:{on:'time',run:s=>s}}}),/requires clock/)
  assert.throws(()=>check({a:{on:'outcome',outcomes:{}}}),/invalid outcomes/)
  assert.throws(()=>verify({...spec,transitions:{...spec.transitions,send:{...spec.transitions.send,run:s=>s}}}),/cycle.*send/)
})
test('CLI, shared review and generated tests agree on outcome branches',async t=>{
  const executablePath=browserPath()
  const {chromium}=await import('playwright-core').catch(()=>({}))
  if(!executablePath||!chromium)return t.skip('Requires Chromium and playwright-core')
  const dir=mkdtempSync(join(tmpdir(),'laguna-sim-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const project=join(dir,'notes')
  const cli=(...args)=>execFileSync(process.execPath,['cli.js',...args,'--project',project],
    {encoding:'utf8',env:{...process.env,LAGUNA_NO_SERVER:'1'}})
  cli('init',project)
  writeFileSync(join(project,'model.js'),'export default ('+model.toString()+')()')
  writeFileSync(join(project,'view.js'),"export function render({h,title,actions,button}){return h('main',{},title,...actions.map(a=>button(a.id)))}")
  writeFileSync(join(project,'scenarios.json'),JSON.stringify([scenario]))
  assert.equal(JSON.parse(cli('check','--strict')).view.passed,1)
  cli('atlas','500')
  cli('export',join(dir,'review.html'))
  cli('export',dir,'--tests','--strict','--all')
  assert.deepEqual(JSON.parse(cli('act','save')).outcomes,['success','offline'])
  assert.equal(JSON.parse(cli('outcome','success')).state.phase,'saved')
  const browser=await chromium.launch({executablePath,args:process.env.LAGUNA_CHROME_ARGS?.split(' ').filter(Boolean)??[]})
  t.after(()=>browser.close())
  const page=await browser.newPage()
  page.setDefaultTimeout(5000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('http://localhost/*',r=>r.fulfill({path:join(dir,new URL(r.request().url()).pathname)}))
  await page.addInitScript(()=>{
    window.tools={}
    Object.defineProperty(document,'modelContext',{value:{registerTool(tool){window.tools[tool.name]=tool}}})
  })
  await page.goto('http://localhost/review.html')
  await page.waitForFunction(()=>!!window.tools.laguna_choose_outcome)
  const call=(name,args={})=>page.evaluate(async([name,args])=>{
    const result=await window.tools['laguna_'+name].execute(args)
    if(result.isError)throw Error(result.content[0].text)
    return JSON.parse(result.content[0].text)
  },[name,args])
  const pending=await call('act',{action:'save'})
  assert.deepEqual(pending.outcomes,['success','offline'])
  await page.locator('#simulate').click()
  await page.locator('#simulation').getByText('offline',{exact:true}).click()
  assert.equal((await call('inspect')).state.phase,'local')
  assert.deepEqual((await call('emit_event',{event:'reconnect'})).outcomes,pending.outcomes)
  await call('restore',{id:pending.id})
  assert.equal((await call('choose_outcome',{outcome:'success'})).state.phase,'saved')
  assert.equal((await call('run_scenario',{index:0})).checkpoint.state.phase,'saved')
  const {journeys,runJourney}=await import(pathToFileURL(join(dir,'laguna.run.mjs')).href)
  for(const journey of journeys){
    const result=await runJourney(page,journey,{url:'http://localhost/prototype.html'})
    assert.deepEqual(result.unverified,[])
  }
  assert.deepEqual(errors,[])
})
