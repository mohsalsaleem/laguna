import {components} from '../dist/sdk.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {resolveViewport,observe,start,step} from '../dist/core.js'
import {Layout} from '../dist/canvas.js'
import {atlas} from '../dist/atlas.js'
import spec from '../examples/operations/model.js'
import * as view from '../examples/operations/view.js'

test('desktop layout and clipped queries agree after incremental forks',()=>{
  assert.deepEqual(resolveViewport(),{width:352,height:720})
  assert.throws(()=>start({...spec,viewport:{width:0,height:700}}),/viewport/)
  for(const size of [resolveViewport('desktop'),resolveViewport({width:1023,height:721})]){
    const nodes=start(spec).nodes
    const a=new Layout(size),b=new Layout(size)
    const branch=[...nodes,{id:'fork',parent:'s1'}]
    a.reset(nodes)
    a.reconcile(branch)
    b.reset(branch)
    assert.deepEqual(a.positions,b.positions)
    assert.equal(a.height,2*(size.height+80))
    assert.equal(a.width,5*size.width+4*112)
    assert.deepEqual(a.visible(-size.width-112,0,1,size),['s2'])
    assert.match(a.paths(0,0,1,size),new RegExp('^M'+size.width+' '))
  }
})

test('Relay covers recovery paths and renders only available actions',()=>{
  const cases=JSON.parse(readFileSync('examples/operations/scenarios.json','utf8'))
  const g=atlas(spec,view,cases)
  assert.equal(g.review.checked,8)
  assert.equal(g.review.pending,0)
  assert.deepEqual(g.review.errors,[])
  assert.equal(g.nodes[0].state.tickets[0].status,'Inbox')
  assert.throws(()=>step(spec,g,{from:'s1',action:'open',input:'4814'}),/outside/)
  for(const {id} of g.nodes){
    const n=observe(spec,g,id)
    const available=new Set(n.actions.map(a=>a.id))
    const drawn=new Set()
    const h=()=>({})
    function button(action){
      assert.ok(available.has(action))
      drawn.add(action)
    }
    view.render({...n,h,button,ui:components(h,button,n.actions)})
    assert.deepEqual(drawn,available)
  }
})
