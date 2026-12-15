import type {Graph,Checkpoint,State} from './core.js'

// Disk format v3 is an append-only log. The first line names the format. Each later line is
// one record: {"n":checkpoint}, {"r":review} or {"a":active ID}. Later records win.
// A checkpoint keeps only top-level fields changed from its parent. A writer adds a
// checkpoint by appending a line. Readers ignore an unfinished last line.
// Formats 1 and 2 (one JSON document) are still read.
const HEADER='{"format":3}\n'
type Delta=Omit<Checkpoint,'state'>&{patch?:State;removed?:string[];state?:State}
function row({state,...meta}:Checkpoint,before?:State){
  if(!before)return JSON.stringify({n:{...meta,state}})+'\n'
  const patch=Object.fromEntries(Object.entries(state).filter(([k,v])=>
    v!==before[k]&&JSON.stringify(v)!==JSON.stringify(before[k])))
  const removed=Object.keys(before).filter(k=>!Object.hasOwn(state,k))
  return JSON.stringify({n:{...meta,patch,...(removed.length?{removed}:{})}})+'\n'
}
const footer=(graph:Graph)=>(graph.review?JSON.stringify({r:graph.review})+'\n':'')+JSON.stringify({a:graph.active})+'\n'
// Checkpoints are immutable. A graph that still starts and ends its previous prefix on the
// same objects reuses that prefix's text and encodes only additions.
let encoded:{first:Checkpoint;last:Checkpoint;count:number;states:Map<string,State>;text:string}|undefined
export function encode(graph:Graph){
  const all=graph.nodes
  let c=encoded
  if(!c||!c.count||c.count>all.length||all[0]!==c.first||all[c.count-1]!==c.last)
    c={first:all[0],last:all[0],count:0,states:new Map(),text:''}
  let text=c.text
  for(let i=c.count;i<all.length;i++){
    text+=row(all[i],all[i].parent?c.states.get(all[i].parent!):undefined)
    c.states.set(all[i].id,all[i].state)
  }
  if(all.length)encoded={first:all[0],last:all[all.length-1],count:all.length,states:c.states,text}
  return HEADER+text+footer(graph)
}
// The lines that turn the saved previous graph into next, or undefined when next does not
// extend it. stateOf finds a checkpoint's state in next.
export function appendix(previous:Graph,next:Graph,stateOf:(id:string)=>State){
  const a=previous.nodes,b=next.nodes
  if(!a.length||b.length<a.length||a[0]!==b[0]||a[a.length-1]!==b[a.length-1])return
  let text=''
  for(let i=a.length;i<b.length;i++)text+=row(b[i],b[i].parent?stateOf(b[i].parent!):undefined)
  if(next.review!==previous.review)text+=JSON.stringify({r:next.review??null})+'\n'
  if(next.active!==previous.active)text+=JSON.stringify({a:next.active})+'\n'
  return text
}
// Selection and review records that later ones replaced. A writer compacts a log with many.
export const superseded=new WeakMap<Graph,number>()
// Applies complete log lines to a graph. The result shares the checkpoints of the base.
export function extend(base:Graph,lines:string,stateOf:(id:string)=>State|undefined):Graph{
  const added:Checkpoint[]=[],fresh=new Map<string,State>()
  let {active,review}=base,stale=superseded.get(base)??0
  for(const line of lines.split('\n')){
    if(!line)continue
    const record=JSON.parse(line)
    if(record.a!==undefined){active=record.a;stale++}
    else if(record.r!==undefined){
      review=record.r??undefined
      // Reviews saved before journeys were renamed.
      if(review&&!review.journeys)review={...review,journeys:(review as any).routes??[]}
      stale++
    }
    else if(record.n){
      let {patch,removed,state,...meta}=record.n as Delta
      if(!state){
        const parent=fresh.get(meta.parent!)??stateOf(meta.parent!)
        if(!parent)throw Error('Missing parent '+meta.parent)
        state={...parent,...patch}
        for(const field of removed??[])delete state[field]
      }
      fresh.set(meta.id,state)
      added.push({...meta,state})
    }else throw Error('Unknown graph record')
  }
  const graph:Graph={active,nodes:added.length?base.nodes.concat(added):base.nodes,...(review?{review}:{})}
  superseded.set(graph,stale)
  return graph
}
export function decode(raw:string):Graph{
  if(raw.startsWith(HEADER)){
    const graph=extend({active:'',nodes:[]},raw.slice(HEADER.length,raw.lastIndexOf('\n')+1),()=>undefined)
    if(!graph.nodes.length)throw Error('Empty graph')
    return graph
  }
  const {format,nodes,...graph}=JSON.parse(raw)
  if(format===undefined)return {...graph,nodes}
  if(format!==2)throw Error('Unknown graph format')
  const states=new Map<string,State>()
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
