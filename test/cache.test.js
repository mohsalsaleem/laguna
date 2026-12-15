import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {definePrototype,start,step,stateKey,key} from '../dist/core.js'
import {encode,decode} from '../dist/storage.js'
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
  for(const h of [older[30],branch,older[5],g,{...g,review:{routes:[]}},older[0]])assert.equal(encode(h),reference(h))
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
