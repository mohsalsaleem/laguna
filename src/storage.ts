import type {Graph,Checkpoint,State} from './core.js'

// Disk format v2. A checkpoint keeps only top-level fields changed from its parent.
// Full v1 graphs are accepted so a project can upgrade without resetting its history.
// Checkpoints are append-only and immutable. A graph that still starts and ends its
// previous prefix on the same objects reuses that prefix's text and encodes only additions.
let encoded:{first:Checkpoint;last:Checkpoint;count:number;states:Map<string,State>;text:string}|undefined
export function encode(graph:Graph){
  const all=graph.nodes
  let c=encoded
  if(!c||!c.count||c.count>all.length||all[0]!==c.first||all[c.count-1]!==c.last)
    c={first:all[0],last:all[0],count:0,states:new Map(),text:''}
  let text=c.text
  for(let i=c.count;i<all.length;i++){
    const {state,...meta}=all[i]
    const before=meta.parent?c.states.get(meta.parent):undefined
    c.states.set(meta.id,state)
    let row:object={...meta,state}
    if(before){
      const patch=Object.fromEntries(Object.entries(state).filter(([k,v])=>
        v!==before[k]&&JSON.stringify(v)!==JSON.stringify(before[k])))
      const removed=Object.keys(before).filter(k=>!Object.hasOwn(state,k))
      row={...meta,patch,...(removed.length?{removed}:{})}
    }
    text+=(i?',':'')+JSON.stringify(row)
  }
  if(all.length)encoded={first:all[0],last:all[all.length-1],count:all.length,states:c.states,text}
  // Same bytes as JSON.stringify({...graph,nodes,format:2}).
  const fields:Record<string,unknown>={...graph,format:2}
  const parts:string[]=[]
  for(const k of Object.keys(fields)){
    const value=k==='nodes'?'['+text+']':JSON.stringify(fields[k])
    if(value!==undefined)parts.push(JSON.stringify(k)+':'+value)
  }
  return '{'+parts.join(',')+'}'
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

// Wire format only. Each chunk can be decoded independently. State strings
// are parsed on first use and identical payloads share one immutable object.
export interface Batch {
  states:string[]
  nodes:(Omit<Checkpoint,'state'>&{ref:number})[]
}
export function* batches(graph:Graph,offset=0):Generator<Batch>{
  const nodes=graph.nodes
  for(let i=offset;i<nodes.length;i+=256){
    const ids=new Map<string,number>()
    const rows=nodes.slice(i,i+256).map(({state,...meta})=>{
      const json=JSON.stringify(state)
      if(!ids.has(json))ids.set(json,ids.size)
      return {...meta,ref:ids.get(json)!}
    })
    yield {states:Array.from(ids.keys()),nodes:rows}
  }
}
function freezeTree(value:unknown){
  if(value&&typeof value==='object'&&!Object.isFrozen(value)){
    for(const child of Object.values(value))freezeTree(child)
    Object.freeze(value)
  }
}
export function unpack(batch:Batch):Checkpoint[]{
  const pool:(State|string)[]=batch.states.slice()
  return batch.nodes.map(({ref,...meta})=>{
    if(!Number.isInteger(ref)||ref<0||ref>=pool.length)throw Error('Unknown state reference')
    return {...meta,get state(){
      const entry=pool[ref]
      if(typeof entry!=='string')return entry
      const state:State=JSON.parse(entry)
      freezeTree(state)
      pool[ref]=state
      return state
    }}
  })
}

export interface Header {
  active:string;total:number;base:number;token:string;version:string;hosted:boolean
  review?:Graph['review'];keepReview:boolean
  preview?:ReturnType<typeof import('./core.js').observe>
}
export async function receive(lines:AsyncIterable<string>,previous?:Graph,
  progress?:(header:Header,loaded:number)=>void){
  let header:Header|undefined
  let nodes:Checkpoint[]=[]
  for await(const line of lines){
    if(!header){
      const h:Header=JSON.parse(line)
      if(!Number.isSafeInteger(h.total)||h.total<1||!Number.isSafeInteger(h.base)||
        h.base<0||h.base>h.total||(h.base&&h.base!==previous?.nodes.length))throw Error('Invalid graph prefix')
      header=h
      if(h.base)nodes=h.base===h.total?previous!.nodes:previous!.nodes.slice()
    }else{
      const chunk:Batch=JSON.parse(line)
      if(nodes.length===header.total||nodes.length+chunk.nodes.length>header.total)throw Error('Unexpected graph data')
      nodes.push(...unpack(chunk))
    }
    progress?.(header,nodes.length)
  }
  if(!header||nodes.length!==header.total)throw Error('Incomplete graph stream')
  const {active,version,hosted,base,token}=header
  const review=header.keepReview?previous?.review:header.review
  const graph:Graph={active,nodes,...(review?{review}:{})}
  return {version,hosted,graph,base,token}
}
