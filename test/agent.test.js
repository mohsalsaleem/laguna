import test from 'node:test'
import assert from 'node:assert/strict'
import {author,captureScenario,inspectForAgent,StepError} from '../dist/agent.js'
import {start,observe} from '../dist/core.js'
import {replay} from '../dist/check.js'
import coffee from '../starter/model.js'
import pico from '../examples/pico/model.js'

test('named branches, default inputs and explicit focus preserve the source graph',()=>{
  const base=start(coffee,false)
  const {graph,result}=author(coffee,base,{steps:[
    {as:'menu'},
    {action:'order',expect:{drink:'Latte'},as:'latte'},
    {from:'$menu',action:'order',input:{drink:'Espresso'},as:'espresso'}
  ],focus:'$latte'})
  assert.equal(base.nodes.length,1)
  assert.deepEqual(observe(coffee,base).children,[])
  assert.deepEqual(result.aliases,{menu:'s1',latte:'s2',espresso:'s3'})
  assert.equal(result.added,2)
  assert.equal(graph.active,'s2')
  assert.deepEqual(result.trace[1].changed,['screen','drink'])
  assert.equal(author(coffee,graph,{steps:[{from:'s1',action:'order'}]}).result.added,0)
  assert.equal(author(coffee,graph,{steps:[{from:'s1',action:'order',fork:true}]}).result.added,1)
})

test('failed plans report a repair location and leave history alone',()=>{
  const base=start(coffee,false)
  for(const step of [{action:'order'},{from:'$missing'},{expect:{drink:'Tea'}},{as:'again'},{act:'back'}]){
    assert.throws(()=>author(coffee,base,{steps:[{action:'order',as:'again'},step]}),
      e=>e instanceof StepError&&e.step===2)
    assert.equal(base.active,'s1')
    assert.deepEqual(observe(coffee,base).children,[])
  }
})

test('Pico payment recovery can be captured and replayed without checkpoint IDs',()=>{
  const base=start(pico)
  const {graph,result}=author(pico,base,{steps:[
    {from:'s1',action:'pizza'},{action:'first'},{action:'checkout',as:'checkout'},
    {action:'pay',input:{card:'Debit',code:'PICO5',address:'Home'},expect:{screen:'declined'}},
    {action:'wallet'},{action:'pay',input:{card:'Wallet',code:'PICO5',address:'Home'},expect:{screen:'placed'}}
  ]})
  assert.ok(inspectForAgent(pico,graph,result.aliases.checkout).actions.some(a=>a.id==='pay'))
  const scenario=captureScenario(graph,'Retry payment',['screen','card','total'])
  assert.deepEqual(scenario.expect,{screen:'placed',card:'Wallet',total:1400})
  assert.equal(scenario.steps.length,6)
  assert.ok(scenario.steps.every(s=>!s.from))
  replay(pico,start(pico,false),scenario)
  assert.throws(()=>captureScenario(graph,'Missing',['missingField']))
})
