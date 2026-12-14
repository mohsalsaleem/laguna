import test from 'node:test'
import assert from 'node:assert/strict'
import {start,step,observe,extendIndex,prepareGraph,checkpoint} from '../dist/core.js'
import {batches,receive,unpack,encode,decode} from '../dist/storage.js'
import {Layout} from '../dist/canvas.js'
import {summarize} from '../benchmarks/summary.mjs'

const spec={name:'counter',initial:{count:0},title:s=>String(s.count),
  actions:()=>({add:{label:'Add',run:(s,n)=>({count:s.count+n})}})}
const add=(graph,input=1)=>step(spec,graph,{action:'add',input})

test('retained prefixes can fork independently before materialization',()=>{
  const root=start(spec),first=add(root),second=add(first),third=add(second)
  const other=add(first,10)
  assert.equal(checkpoint(other).state.count,11)
  assert.equal(checkpoint(third).state.count,3)
  assert.deepEqual(first.nodes.map(n=>n.id),['s1','s2'])
  assert.deepEqual(observe(spec,first).children,[])
  assert.equal(second.nodes.length,3)
  assert.equal(third.nodes.length,4)
  const selected=step(spec,third,{from:'s2'})
  assert.equal(selected.nodes,third.nodes)
  assert.equal(add(selected).nodes,third.nodes)
  assert.equal(add(selected).active,'s3')
  assert.deepEqual(decode(encode(third)).nodes,third.nodes)
  assert.deepEqual(structuredClone(third).nodes,third.nodes)
})

test('metadata preparation and observation leave unrelated payloads untouched',async()=>{
  const graph={active:'s1',nodes:unpack({states:['{"count":1}','invalid'],
    nodes:[{id:'s1',parent:null,ref:0},{id:'s2',parent:'s1',ref:1}]})}
  await prepareGraph(graph,async()=>{})
  assert.deepEqual(observe(spec,graph).children,['s2'])
  assert.throws(()=>observe(spec,graph,'s2'))
})

async function* stream(header,chunks){
  yield JSON.stringify(header)
  for(const chunk of chunks)yield JSON.stringify(chunk)
}
test('wire batches share frozen states, preserve identity and reject partial updates',async()=>{
  const graph={active:'s1',nodes:Array.from({length:520},(_,i)=>({
    id:'s'+(i+1),parent:i?'s1':null,state:{count:0,items:[1]}
  }))}
  const chunks=Array.from(batches(graph))
  assert.deepEqual(chunks.map(c=>c.states.length),[1,1,1])
  const header={base:0,total:520,active:'s1',token:'new',version:'v',hosted:false}
  const {graph:old}=await receive(stream(header,chunks))
  assert.equal(old.nodes[0].state,old.nodes[1].state)
  assert.ok(Object.isFrozen(old.nodes[0].state.items))
  const selected={...header,base:520,active:'s2'}
  const same=await receive(stream(selected,[]),old)
  assert.equal(same.graph.nodes,old.nodes)
  const next={...selected,total:521}
  const tail={states:['{"count":5}'],nodes:[{id:'s521',parent:'s1',ref:0}]}
  const updated=await receive(stream(next,[tail]),old)
  assert.equal(updated.graph.nodes[0],old.nodes[0])
  assert.equal(updated.graph.nodes[520].state.count,5)
  await assert.rejects(receive(stream(next,[]),old),/Incomplete/)
  await assert.rejects(receive(stream(selected,[tail]),old),/Unexpected/)
  assert.equal(old.nodes.length,520)
  const reset=await receive(stream({...header,total:1},[...batches(start(spec))]),old)
  assert.equal(reset.graph.nodes.length,1)
})

test('summary medians are isolated by profile, size and revision',()=>{
  const phase={frames:1,p95Ms:16,over25:0,late:0}
  const sample={pan:phase,zoom:phase,size:100,selectionMs:1,intervalMs:16,
    memory:{retained:{heapBytes:0},events:[],deltaBytes:0}}
  const runs=['before','after'].flatMap(revision=>['simple','pico'].flatMap(profile=>
    [1,2,3].map(i=>({...sample,revision,profile,readyMs:i+(profile==='simple'?0:100)}))))
  assert.equal(summarize({runs},{name:'pico'},[100])[0].readyMs,102)
})

test('an incremental update extends lookup without changing retained ancestors',()=>{
  const old=start(spec)
  const branch=add(old)
  assert.equal(checkpoint(old).state.count,0)
  const next={active:'s2',nodes:[old.nodes[0],branch.nodes[1]]}
  extendIndex(old,next)
  assert.deepEqual(observe(spec,next,'s1').children,['s2'])
  assert.deepEqual(observe(spec,old).children,[])
  assert.equal(add(step(spec,next,{from:'s1'})).active,'s2')
})

test('cooperative layout and synchronous layout agree for a large map',async()=>{
  const nodes=Array.from({length:5000},(_,i)=>({id:'s'+i,parent:i?'s'+((i-1)>>2):null}))
  const eager=new Layout(),sliced=new Layout()
  eager.reset(nodes)
  await sliced.prepare(nodes,async()=>{})
  assert.equal(sliced.width,eager.width)
  assert.equal(sliced.height,eager.height)
  for(const [id,n] of eager.positions)assert.equal(sliced.positions.get(id).y,n.y)
})
