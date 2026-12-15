import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {definePrototype,start,step,stateKey,key} from '../dist/core.js'
import {encode,decode,appendix,extend,superseded} from '../dist/storage.js'
import {sources} from '../dist/project.js'

// Returns fields in a different order from its parent, drops one and adds one.
const spec=definePrototype({name:'Order',initial:{a:1,b:{x:1},gone:true},title:s=>'T'+s.a,
  actions:()=>({
    bump:{label:'Bump',run:s=>({extra:[s.a],b:s.b,a:s.a+1})},
    same:{label:'Same',run:s=>({...s})}
  })})
const plain=g=>JSON.parse(JSON.stringify({active:g.active,nodes:g.nodes,...(g.review?{review:g.review}:{})}))
const reference=g=>encode(plain(g))

test('incremental encoding matches a fresh encoding and survives forks from older snapshots',()=>{
  let g=start(spec)
  const older=[g]
  for(let i=0;i<40;i++){
    g=step(spec,g,{from:'s'+(1+i%g.nodes.length),action:i%3?'bump':'same',fork:i%5===0})
    older.push(g)
    assert.equal(encode(g),reference(g))
  }
  // Interleave encodings of unrelated prefixes and a divergent branch.
  const branch=step(spec,older[10],{from:'s2',action:'bump',fork:true})
  for(const h of [older[30],branch,older[5],g,{...g,review:{journeys:[]}},older[0]])assert.equal(encode(h),reference(h))
})

test('checkpoints created in memory serialize like reloaded ones',()=>{
  let g=start(spec)
  for(let i=0;i<12;i++)g=step(spec,g,{from:'s'+(1+i%g.nodes.length),action:i%2?'bump':'same',fork:true})
  const reloaded=decode(encode(g))
  assert.equal(JSON.stringify(g.nodes),JSON.stringify(reloaded.nodes))
  const bumped=g.nodes.find(n=>n.action==='bump')
  assert.deepEqual(Object.keys(bumped.state),['a','b','extra'])
  for(const n of g.nodes)assert.equal(stateKey(n.state),key(n.state))
})

test('sources are reused until a contributing file changes',()=>{
  const dir=mkdtempSync(join(tmpdir(),'laguna-cache-'))
  try{
    writeFileSync(join(dir,'model.js'),'export default 1')
    writeFileSync(join(dir,'view.js'),'export const render=()=>1')
    const first=sources(dir)
    assert.equal(sources(dir),first)
    writeFileSync(join(dir,'view.js'),'export const render=()=>2')
    const second=sources(dir)
    assert.notEqual(second,first)
    assert.equal(second.version,first.version)
    assert.match(second.view,/=>2/)
    writeFileSync(join(dir,'model.js'),'export default 2')
    assert.notEqual(sources(dir).version,first.version)
    rmSync(join(dir,'view.js'))
    assert.throws(()=>sources(dir),/Missing view/)
  }finally{rmSync(dir,{recursive:true,force:true})}
})

test('the saved log grows by appended lines and tolerates an unfinished write',()=>{
  const count={name:'Count',initial:{n:0,tag:'a'},title:s=>'n'+s.n,
    actions:s=>({up:{label:'Up',run:s=>({...s,n:s.n+1})},drop:{label:'Drop',run:({tag,...rest})=>rest}})}
  let saved=start(count)
  let text=encode(saved)
  assert.ok(text.startsWith('{"format":3}\n'))
  let live=saved
  for(const command of [{action:'up'},{action:'drop'},{from:'s1'},{action:'up',fork:true}]){
    const next=step(count,live,command)
    const lines=appendix(live,next,id=>next.nodes.find(n=>n.id===id).state)
    assert.equal(lines.split('\n').length-1,command.action?(command.fork?2:2):1)
    text+=lines
    live=next
  }
  assert.equal(appendix(live,live,()=>({})),'')
  assert.equal(appendix(live,start(count),()=>({})),undefined)
  const loaded=decode(text)
  assert.deepEqual(loaded,{active:live.active,nodes:live.nodes})
  assert.deepEqual(decode(text+'{"n":{"id":"s9","par'),loaded)
  const half=decode(encode(saved))
  const grown=extend(half,text.slice(encode(saved).length),id=>half.nodes.find(n=>n.id===id)?.state)
  assert.equal(grown.nodes[0],half.nodes[0])
  assert.deepEqual(grown,loaded)
  assert.equal(superseded.get(grown),5)
  assert.deepEqual(decode(JSON.stringify({active:'s1',nodes:saved.nodes,format:2})).nodes,saved.nodes)
})
