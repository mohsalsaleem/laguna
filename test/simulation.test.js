import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {pathToFileURL} from 'node:url'
import {start,step,observe,duration,checkpoint} from '../dist/core.js'
import {author,captureScenario} from '../dist/agent.js'
import {replay,evaluate} from '../dist/check.js'
import {atlas} from '../dist/atlas.js'
import {verify} from '../dist/verify.js'
import {encode,decode} from '../dist/storage.js'
import {browserPath} from '../dist/rendered.js'
import docs from '../examples/documents/model.js'
import * as view from '../examples/documents/view.js'

const cases=JSON.parse(readFileSync('examples/documents/scenarios.json'))
const roles={name:'Roles',actors:['reader','editor','owner'],initial:{actor:'reader',published:false},
  title:()=> 'Document',explorationKey:()=>0,
  actions:()=>({publish:{label:'Publish',allowedActors:['owner'],run:s=>({...s,published:true})}}),
  properties:{unpublished:s=>!s.published}}
test('actor permissions hold in direct commands, grouped exploration and property traces',()=>{
  const g=start(roles)
  assert.throws(()=>step(roles,g,{action:'publish'}),/Unavailable/)
  assert.throws(()=>step(roles,g,{actor:'editor',action:'publish'}),/Unavailable/)
  assert.throws(()=>step(roles,g,{actor:'unknown'}),/Unknown actor/)
  assert.equal(g.nodes.length,1)
  const published=step(roles,g,{actor:'owner',action:'publish'})
  assert.deepEqual(checkpoint(published).state,{actor:'owner',published:true})
  assert.equal(checkpoint(step(roles,published,{actor:'reader'})).state.published,true)
  assert.ok(atlas(roles,view).nodes.some(n=>n.state.published))
  const [failure]=verify(roles).failed
  assert.deepEqual(failure.steps.map(s=>s.action),['@actor','publish'])
  assert.equal(failure.steps[0].input,'owner')
})
test('a clock jump checkpoints each deadline and preserves transient failures',()=>{
  const spec={name:'Sync',initial:{now:0,phase:'ready'},title:s=>s.phase,actions:()=>({}),
    clock:{until:5000,schedule:s=>s.now<1000?
      [{at:1000,label:'Disconnect',run:s=>({...s,phase:'offline'})}]:
      s.now<2000?[{at:2000,label:'Reconnect',run:s=>({...s,phase:'ready'})}]:[]},
    properties:{online:s=>s.phase!=='offline'}}
  const plan={name:'Jump',steps:[{advance:'3s'}],expect:{phase:'ready',now:3000}}
  const graph=replay(spec,start(spec),plan)
  assert.deepEqual(graph.nodes.map(n=>n.state.now),[0,1000,2000,3000])
  assert.equal(evaluate(spec,[plan],1).properties.failed[0].state.now,1000)
  assert.deepEqual(decode(encode(graph)),graph)
  assert.equal(checkpoint(step(spec,graph,{from:'s1',advance:'1s'})).id,'s2')
  assert.throws(()=>step(spec,graph,{advance:'3s'}),/horizon/)
  assert.equal(duration('7d'),604800000)
  for(const d of [0,-1,'1.5h','1month','7d+','9007199254740992ms'])assert.throws(()=>duration(d))
})
test('events, branching, actor switches, capture and expired permissions replay consistently',()=>{
  const g=start(docs)
  assert.throws(()=>step(docs,g,{event:'remoteEdit'}),/Unavailable/)
  assert.throws(()=>step(docs,g,{actor:'Bob',event:'remoteEdit'}),/ordinary/)
  const {graph}=author(docs,g,{steps:cases[3].steps})
  const scenario=captureScenario(graph,'Merged',['draft','revision'])
  assert.deepEqual(checkpoint(replay(docs,g,scenario)).state,checkpoint(graph).state)
  const invited=step(docs,g,{action:'invite'})
  const expired=step(docs,invited,{advance:'1d'})
  assert.throws(()=>step(docs,expired,{actor:'Bob',action:'accept'}),/Unavailable/)
  const accepted=step(docs,invited,{actor:'Bob',action:'accept'})
  assert.equal(observe(docs,step(docs,accepted,{advance:'2d'})).state.access,'shared')
  const review=atlas(docs,view,cases,g,500).review
  assert.equal(review.pending,0)
  assert.deepEqual(review.errors,[])
})
test('shared HTML, WebMCP and generated tests use the same simulation',async t=>{
  const executablePath=browserPath()
  const {chromium}=await import('playwright-core').catch(()=>({}))
  if(!executablePath||!chromium)return t.skip('Requires Chromium and playwright-core')
  const dir=mkdtempSync(join(tmpdir(),'laguna-sim-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const project=join(dir,'notes')
  const cli=(...args)=>execFileSync(process.execPath,['cli.js',...args,'--project',project],
    {encoding:'utf8',env:{...process.env,LAGUNA_NO_SERVER:'1'}})
  cli('init',project,'--template','documents')
  assert.equal(JSON.parse(cli('check','--strict')).view.passed,5)
  cli('atlas','500')
  cli('export',join(dir,'review.html'))
  cli('export',dir,'--tests','--strict')
  assert.equal(JSON.parse(cli('act','invite','--actor','Alice')).state.access,'invited')
  assert.equal(JSON.parse(cli('actor','Bob')).state.actor,'Bob')
  assert.equal(JSON.parse(cli('advance','1d')).state.access,'expired')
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
  await page.waitForFunction(()=>!!window.tools.laguna_switch_actor)
  const call=(name,args={})=>page.evaluate(async([name,args])=>{
    const result=await window.tools['laguna_'+name].execute(args)
    if(result.isError)throw Error(result.content[0].text)
    return JSON.parse(result.content[0].text)
  },[name,args])
  assert.deepEqual((await call('get_actors')).actors,['Alice','Bob'])
  await call('act',{action:'invite'})
  await page.locator('#simulate').click()
  await page.locator('#simulation').getByText('Bob',{exact:true}).click()
  assert.equal((await call('inspect')).state.actor,'Bob')
  assert.equal((await call('advance_time',{duration:'1d'})).state.access,'expired')
  await call('restore',{id:'s1'})
  await call('act',{action:'invite'})
  await call('switch_actor',{actor:'Bob'})
  await call('act',{action:'accept'})
  await call('act',{action:'edit'})
  assert.equal((await call('emit_event',{event:'remoteEdit'})).state.draft,'conflict')
  assert.equal((await call('run_scenario',{index:3})).checkpoint.state.revision,2)
  const {journeys,runJourney}=await import(pathToFileURL(join(dir,'laguna.run.mjs')).href)
  for(const journey of journeys){
    const result=await runJourney(page,journey,{url:'http://localhost/prototype.html'})
    assert.deepEqual(result.unverified,[])
  }
  assert.deepEqual(errors,[])
})
