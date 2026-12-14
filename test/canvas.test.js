import test from 'node:test'
import assert from 'node:assert/strict'
import {Layout,Selection,Frames,Profile} from '../dist/canvas.js'
import {Legacy} from '../benchmarks/legacy.mjs'

test('forks, leaf extensions, bulk load and clipped queries match v0.2',()=>{
  let seed=42
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const layout=new Layout(),legacy=new Legacy(),nodes=[]
  for(let i=0;i<400;i++){
    nodes.push({id:'s'+i,parent:i?'s'+Math.floor(i*rand()):null})
    if(i<95)continue
    layout.reconcile(nodes)
    legacy.reconcile(nodes)
    assert.equal(layout.width,legacy.width)
    assert.equal(layout.height,legacy.height)
    for(const [id,p] of legacy.positions){
      const n=layout.positions.get(id)
      assert.deepEqual([n.x,n.y,n.band],[p.x,p.y,p.band])
    }
    const z=[.002,.16,.55,1,2][i%5]
    const args=[-rand()*layout.width*z,-rand()*layout.height*z,z,{width:1200,height:800}]
    assert.deepEqual(layout.visible(...args).sort(),legacy.visible(...args).sort())
  }
  const p=layout.positions.get('s0')
  assert.ok(layout.paths(-390,50-p.y,1,{width:10,height:100}).length)
  layout.reset([{id:'new',parent:null}])
  assert.deepEqual(layout.visible(0,0,1,{width:500,height:500}),['new'])
})

test('selection invalidates only changed keys and releases listeners',()=>{
  const selection=new Selection(),log=[]
  const stops=[1,2,3].map(n=>selection.subscribe(n,v=>log.push([n,v])))
  log.length=0
  selection.select(1)
  selection.select(1)
  selection.select(2)
  stops[1]()
  selection.select(3)
  assert.deepEqual(log,[[1,true],[1,false],[2,true],[3,true]])
})

test('frame work coalesces, prioritizes, yields and cancels',()=>{
  const frames=[],log=[]
  let time=0
  const jobs=new Frames(cb=>frames.push(cb),()=>time)
  jobs.enqueue('preview',2,()=>log.push('preview'))
  jobs.enqueue('paint',0,()=>log.push('stale'))
  jobs.enqueue('paint',0,()=>{log.push('paint');time+=7})
  jobs.enqueue('live',1,()=>log.push('live'))
  assert.equal(frames.length,1)
  frames.shift()()
  assert.deepEqual(log,['paint'])
  jobs.cancel('preview')
  frames.shift()()
  assert.deepEqual(log,['paint','live'])
  assert.equal(frames.length,0)
})

test('profiling retains a bounded rolling window',()=>{
  const profile=new Profile()
  for(let i=0;i<300;i++)profile.measure('paint',()=>i)
  assert.equal(profile.report().paint.samples,256)
  profile.reset()
  assert.deepEqual(profile.report(),{})
})

test('fast refresh and late starts reduce background work without starvation',()=>{
  const callbacks=[],log=[]
  let time=0
  const jobs=new Frames(cb=>callbacks.push(cb),()=>time)
  for(let i=0;i<12;i++)jobs.enqueue(String(i),2,()=>{log.push(i);time+=2})
  callbacks.shift()(0)
  assert.equal(log.length,3)
  time=8.33
  callbacks.shift()(time)
  assert.equal(log.length,5)
  time=20
  callbacks.shift()(16.66)
  assert.equal(log.length,6)
  while(callbacks.length){
    time+=8.33
    callbacks.shift()(time)
  }
  assert.deepEqual(log,Array.from({length:12},(_,i)=>i))
})
