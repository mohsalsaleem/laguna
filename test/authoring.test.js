import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {contextFor,fixtures,observe} from '../dist/core.js'
import {atlas} from '../dist/atlas.js'
import {components,themeCSS} from '../dist/sdk.js'
import pico from '../examples/pico/model.js'
import * as shop from '../examples/pico/view.js'
import relay from '../examples/operations/model.js'
import * as desk from '../examples/operations/view.js'

test('theme overrides are local and unknown tokens are rejected',()=>{
  assert.match(themeCSS({base:'shop',tokens:{accent:'plum'}}),/--accent:plum/)
  assert.ok(!themeCSS(shop.theme).includes('plum'))
  assert.throws(()=>themeCSS({base:'desk',tokens:{unknown:'red'}}),/token/)
  assert.equal(themeCSS(),'')
})

test('service responses are deterministic and retry is explicit',()=>{
  const rules={addresses:['Office'],cards:['Test'],decline:'Test'}
  const form={address:'Office',card:'Test',code:''}
  assert.equal(fixtures.payment(form,rules).outcome,'declined')
  assert.throws(()=>fixtures.payment({...form,card:'Other'},rules),/payment/)
  assert.equal(fixtures.request('timeout',true),'ok')
  assert.equal(fixtures.request('timeout'),'timeout')
  assert.equal(fixtures.request('denied',true),'denied')
  assert.throws(()=>fixtures.request('unknown'),/fixture/)
})

for(const [name,spec,view,phase,action,field] of [
  ['pico',pico,shop,'declined','wallet','card'],
  ['operations',relay,desk,'timeout','retry','selected']
])test(name+' components render and focus excludes unrelated records',()=>{
  const cases=JSON.parse(readFileSync('examples/'+name+'/scenarios.json','utf8'))
  const g=atlas(spec,view,cases)
  const chosen=g.nodes.find(n=>(n.state.screen??n.state.phase)===phase)
  const focus={from:chosen.id,action,fields:[field]}
  const result=contextFor(spec,g,focus)
  assert.deepEqual(result.state,{[field]:chosen.state[field]})
  assert.equal(result.action,action)
  assert.ok(!Object.hasOwn(contextFor(spec,g,{from:chosen.id,action}),'state'))
  assert.throws(()=>contextFor(spec,g,{...focus,action:'missing'}),/Unavailable/)
  assert.throws(()=>contextFor(spec,g,{...focus,fields:['missing']}),/fields/)
  for(const {id} of g.nodes){
    const n=observe(spec,g,id)
    const h=(tag,props,...children)=>({tag,props,children,style:{}})
    const button=id=>{
      assert.ok(n.actions.some(a=>a.id===id))
      return h('button',{})
    }
    assert.ok(view.render({...n,h,button,ui:components(h,button,n.actions)}))
  }
})
