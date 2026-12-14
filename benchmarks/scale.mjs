import {Legacy} from './legacy.mjs'
import {Layout} from '../dist/canvas.js'

const now=()=>globalThis.performance?.now()??Date.now()
const median=times=>times.sort((a,b)=>a-b)[times.length>>1]
const viewport={width:1440,height:900}
export function measure(Type,size){
  const nodes=Array.from({length:size},(_,i)=>({id:'s'+i,parent:i?'s'+((i-1)>>2):null}))
  const layout=new Type()
  const start=now()
  layout.reconcile(nodes)
  const build=now()-start
  const queries=Array.from({length:64},(_,i)=>{
    const p=layout.positions.get('s'+Math.floor(size*(i+1)/65))
    return [500-p.x*.75,420-p.y*.75,.75,viewport]
  })
  const hits=queries.map(q=>layout.visible(...q).sort().join(','))
  let total=0
  const count=Type===Legacy?Math.max(64,Math.ceil(4e6/size)):40000
  function pan(){
    const t=now()
    for(let i=0;i<count;i++)total+=layout.visible(...queries[i%64]).length
    return (now()-t)*1000/count
  }
  pan()
  const queryUs=median(Array.from({length:7},pan))
  const appendMs=[]
  for(let i=0;i<9;i++){
    nodes.push({id:'a'+i,parent:'s'+(size-1-i)})
    const t=now()
    layout.reconcile(nodes)
    appendMs.push(now()-t)
  }
  return {size,buildMs:build,queryUs,appendMs:median(appendMs),total,hits}
}

for(const size of [100,1000,10000,100000]){
  const before=measure(Legacy,size),after=measure(Layout,size)
  if(JSON.stringify(before.hits)!==JSON.stringify(after.hits))throw Error('Visibility mismatch')
  for(const [version,{hits,...metrics}] of Object.entries({before,after}))console.log(version,metrics)
}
