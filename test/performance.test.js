import {test} from 'node:test'
import assert from 'node:assert/strict'
import {start,step,observe,effect} from '../dist/core.js'
import {encode,decode} from '../dist/storage.js'
import {atlas} from '../dist/atlas.js'
const fixture={name:'fixture',title:s=>s.screen,initial:{screen:'start',data:{value:'x'.repeat(3000)}},
  actions:s=>s.screen==='start'?{pay:effect('Pay',{visa:'ok',debit:'failed'},(state,result)=>({...state,screen:result}))}:{}}
test('indexes handle independent branches and equivalent states share storage',()=>{
  const base=start(fixture)
  const left=step(fixture,base,{action:'pay',input:'visa'})
  const right=step(fixture,base,{action:'pay',input:'debit'})
  assert.deepEqual(observe(fixture,base).children,[])
  assert.equal(observe(fixture,right).state.screen,'failed')
  assert.equal(observe(fixture,left).state.screen,'ok')
  const fork=step(fixture,left,{from:'s1',action:'pay',input:'visa',fork:true})
  assert.equal(fork.nodes[1].state,fork.nodes[2].state)
  assert.equal(fork.nodes[1].state.data,base.nodes[0].state.data)
  const result=observe(fixture,fork)
  result.state.data.value=''
  assert.equal(base.nodes[0].state.data.value.length,3000)
})
test('disk deltas round trip JSON, deleted fields and legacy graphs',()=>{
  const g=atlas(fixture,{render(){}},[])
  assert.equal(g.nodes.length,3)
  g.nodes.push({id:'s4',parent:'s2',state:{screen:'end',total:0}})
  const packed=encode(g)
  assert.ok(packed.length<JSON.stringify(g).length)
  assert.deepEqual(decode(packed),g)
  assert.deepEqual(decode(JSON.stringify(g)),g)
})
