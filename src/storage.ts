import type {Graph,Checkpoint,State} from './core.js'

// Disk format v2. A checkpoint keeps only top-level fields changed from its parent.
// Full v1 graphs are accepted so a project can upgrade without resetting its history.
export function encode(graph:Graph){
  const states=new Map<string,State>()
  const nodes=graph.nodes.map(({state,...meta})=>{
    const before=meta.parent?states.get(meta.parent):undefined
    states.set(meta.id,state)
    if(!before)return {...meta,state}
    const patch=Object.fromEntries(Object.entries(state).filter(([k,v])=>
      v!==before[k]&&JSON.stringify(v)!==JSON.stringify(before[k])))
    const removed=Object.keys(before).filter(k=>!Object.hasOwn(state,k))
    return {...meta,patch,...(removed.length?{removed}:{})}
  })
  return JSON.stringify({...graph,nodes,format:2})
}
export function decode(raw:string):Graph{
  const {format,nodes,...graph}=JSON.parse(raw)
  if(format===undefined)return {...graph,nodes}
  if(format!==2)throw Error('Unknown graph format')
  const states=new Map<string,State>()
  type Delta=Omit<Checkpoint,'state'>&{patch?:State;removed?:string[];state?:State}
  const expanded:Checkpoint[]=nodes.map(({patch,removed,state,...meta}:Delta)=>{
    if(!state){
      const parent=states.get(meta.parent!)
      if(!parent)throw Error('Missing parent '+meta.parent)
      state={...parent,...patch}
      for(const field of removed??[])delete state[field]
    }
    states.set(meta.id,state)
    return {...meta,state}
  })
  return {...graph,nodes:expanded}
}
