import test from 'node:test'
import assert from 'node:assert/strict'
import {start,step,observe,explore} from '../dist/core.js'
import model from '../sample/model.js'
import coffee from '../starter/model.js'
test('two outcomes retain their source',()=>{
  const g=start(model)
  assert.deepEqual(g.nodes.map(n=>n.state.screen),['cabin','booking','confirmed','full'])
  assert.equal(g.active,'s2')
  const n=observe(model,g)
  n.state.guests=4
  assert.equal(observe(model,g).state.guests,2)
  const next=step(model,g,{action:'confirm',input:{nights:4,guests:2}})
  assert.equal(next.active,'s4')
  assert.equal(step(model,next,{action:'retry'}).nodes.at(-1).state.nights,4)
  assert.equal(step(model,g,{action:'confirm',input:{nights:4,guests:2},fork:true}).active,'s5')
  assert.equal(g.nodes.length,4)
})
test('bad commands fail before commit',()=>{
  const g=start(model)
  for(const command of [{from:'bad'},{action:'retry'},{action:'confirm',input:{}},{action:'constructor'}])
    assert.throws(()=>step(model,g,command))
  assert.equal(g.nodes.length,4)
})
test('exploration bounds loops and preserves alternatives',()=>{
  const g=start(coffee)
  assert.equal(observe(coffee,g,'s3').state.drink,'Espresso')
  assert.equal(explore(coffee,g).nodes.length,4)
  assert.equal(explore(coffee,start(coffee,false),1).nodes.length,2)
})
