import test from 'node:test'
import assert from 'node:assert/strict'
import {Layout,cellSize,regions,overview} from '../dist/canvas.js'

test('cells keep a steady screen size and change only at zoom levels',()=>{
  assert.equal(cellSize(176,.05),4096)
  assert.equal(cellSize(176,.06),4096)
  assert.equal(cellSize(176,.03),8192)
  // On screen a cell is between the requested size and twice that.
  for(const z of [.004,.01,.05,.12,.159]){
    const pixels=cellSize(176,z)*z
    assert.ok(pixels>=176&&pixels<352,String(pixels))
  }
})

test('regions name each cell after its most common screen and count its checkpoints',()=>{
  const at=(id,x,y)=>({id,x,y,parent:null})
  const names={a:'Menu',b:'Menu',c:'Bag',d:'Checkout'}
  const list=regions([at('a',0,100),at('b',0,900),at('c',464,500),at('d',5000,100)],id=>names[id],4096,4096,352)
  assert.equal(list.length,2)
  const [near,far]=list
  assert.deepEqual([near.title,near.count,near.others,near.key],['Menu',3,1,'0,0'])
  assert.deepEqual([near.left,near.right,near.top,near.bottom],[0,464,100,900])
  assert.equal(near.y,500)
  assert.deepEqual([far.title,far.count,far.others,far.key],['Checkout',1,0,'1,0'])
})

test('regions cover every checkpoint of a large layout once',()=>{
  const nodes=[{id:'n0',parent:null}]
  for(let i=1;i<20000;i++)nodes.push({id:'n'+i,parent:'n'+Math.floor((i-1)/4)})
  const layout=new Layout()
  layout.reset(nodes)
  const began=performance.now()
  const list=regions(layout.positions.values(),id=>'Screen '+(id.length%3),cellSize(176,.004),cellSize(64,.004),352)
  assert.equal(list.reduce((sum,zone)=>sum+zone.count,0),20000)
  assert.ok(list.length<20000/4)
  assert.ok(performance.now()-began<500)
})

test('overview fits the map inside the box and centers it',()=>{
  const tall=overview(2800,140000,184,118)
  assert.ok(Math.abs(tall.scale*140000-106)<1e-9)
  assert.ok(Math.abs(tall.top-6)<1e-9)
  assert.ok(Math.abs(tall.left-(184-2800*tall.scale)/2)<1e-9)
  const wide=overview(10000,100,184,118)
  assert.ok(Math.abs(wide.left-6)<1e-9)
  assert.ok(wide.top>50)
})

test('a compact layout keeps the tree shape in a fraction of the room',()=>{
  const nodes=[{id:'n0',parent:null}]
  for(let i=1;i<400;i++)nodes.push({id:'n'+i,parent:'n'+Math.floor((i-1)/3)})
  const full=new Layout({width:352,height:720}),slim=new Layout({width:176,height:32},{gap:44,head:0,space:8})
  full.reset(nodes);slim.reset(nodes)
  assert.equal(slim.height*20,full.height)
  assert.ok(slim.width<full.width/2)
  // Same order top to bottom in every column, so a branch stays where the eye expects it.
  const order=layout=>[...layout.positions.values()].sort((a,b)=>a.x-b.x||a.y-b.y).map(p=>p.id).join()
  assert.equal(order(slim),order(full))
  // Appending extends both the same way.
  const more=[...nodes,{id:'x',parent:'n399'},{id:'y',parent:'n5'}]
  full.reconcile(more);slim.reconcile(more)
  const fresh=new Layout({width:176,height:32},{gap:44,head:0,space:8})
  fresh.reset(more)
  for(const [id,p] of fresh.positions)assert.deepEqual([slim.positions.get(id).x,slim.positions.get(id).y],[p.x,p.y],id)
  assert.match(slim.paths(0,0,1,{width:5000,height:20000}),/^M176 /)
})

test('nearest finds the checkpoint under a point in either layout',()=>{
  const nodes=[{id:'a',parent:null},{id:'b',parent:'a'},{id:'c',parent:'a'},{id:'d',parent:'c'}]
  for(const layout of [new Layout(),new Layout({width:176,height:32},{gap:44,head:0,space:8})]){
    layout.reset(nodes)
    for(const p of layout.positions.values())assert.equal(layout.nearest(p.x+20,p.y+3).id,p.id)
    assert.equal(layout.nearest(-9999,-9999).id,'a')
    assert.equal(layout.nearest(99999,99999).id,'d')
  }
  assert.equal(new Layout().nearest(0,0),undefined)
})

test('panning across 100k regions probes only cells near the viewport',async()=>{
  const {visibleRegions}=await import('../dist/canvas.js')
  let reads=0
  const index={get(key){reads++;return key}}
  const keys=[...visibleRegions(index,-176*50000,-64*30000,1360,840,176,64)]
  assert.ok(keys.includes('50000,30000'))
  assert.ok(keys.includes('49999,29999'))
  assert.ok(reads<200)
})
