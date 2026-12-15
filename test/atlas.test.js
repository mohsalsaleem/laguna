import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {atlas} from '../dist/atlas.js'
import {start,step} from '../dist/core.js'
import pico from '../examples/pico/model.js'
import * as view from '../examples/pico/view.js'
const scenarios=JSON.parse(readFileSync(new URL('../examples/pico/scenarios.json',import.meta.url)))
test('every Pico scenario and checkpoint can be reviewed without replay',()=>{
  const g=atlas(pico,view,scenarios)
  assert.equal(g.review.checked,18)
  assert.equal(g.review.pending,0)
  assert.deepEqual(g.review.errors,[])
  assert.equal(new Set(g.nodes.map(n=>n.state.screen)).size,19)
  assert.equal(new Set(g.review.journeys.flatMap(r=>r.ids)).size,g.nodes.length)
  for(const journey of g.review.journeys){
    assert.equal(journey.ids[0],'s1')
    for(let i=1;i<journey.ids.length;i++){
      assert.equal(g.nodes.find(n=>n.id===journey.ids[i]).parent,journey.ids[i-1])
    }
  }
  assert.deepEqual(atlas(pico,view,scenarios,g),g)
  assert.throws(()=>atlas(pico,view,[{...scenarios[0],expect:{screen:'oops'}}]),/expected screen/)
})
test('input variants, cycles, duplicate samples and rejected actions',()=>{
  const spec={initial:{page:0},title:s=>String(s.page),actions:s=>s.page?{back:{label:'Back',run:()=>({page:0})}}:
    {go:{label:'Open',input:1,examples:[2,1,3],run:(_,page)=>{if(page===3) throw Error('bad input');return {page}}}}}
  const g=atlas(spec,view)
  assert.deepEqual(g.nodes.map(n=>n.state.page),[0,1,2,0,0])
  assert.equal(g.review.errors[0].message,'bad input')
  assert.equal(g.review.pending,0)
})
test('budget exhaustion and preservation of existing forks',()=>{
  const g=step(pico,start(pico),{action:'pizza',fork:true})
  const mapped=atlas(pico,view,[],g,2)
  assert.equal(mapped.active,g.active)
  assert.deepEqual(mapped.nodes.slice(0,g.nodes.length),g.nodes)
  assert.ok(mapped.review.pending>0)
  assert.equal(mapped.review.attempts,2)
  assert.equal(step(pico,mapped,{action:'first'}).review,mapped.review)
})
