import test from 'node:test'
import assert from 'node:assert/strict'
import {transition,start,step,checkpoint} from '../dist/core.js'

test('worker transitions match graph steps and isolate siblings and inputs',()=>{
  const spec={name:'cart',initial:{items:[],buyer:{id:1}},title:()=>'',actions:()=>({
    add:{label:'Add',run(s,item){s.items.push(item);return s}}
  })}
  const input={name:'A'}
  const child=transition(spec,spec.initial,'add',input)
  const graph=step(spec,start(spec),{action:'add',input})
  assert.deepEqual(child,checkpoint(graph).state)
  input.name='B'
  spec.initial.buyer.id=2
  assert.deepEqual(child,{items:[{name:'A'}],buyer:{id:1}})
  assert.deepEqual(transition(spec,spec.initial,'add',input).items,[input])
  assert.deepEqual(spec.initial.items,[])
  assert.throws(()=>transition(spec,spec.initial,'missing'),/Unavailable/)
})
