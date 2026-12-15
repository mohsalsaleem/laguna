export type Json = null | boolean | number | string | Json[] | { [key:string]: Json }
export type State = Record<string, Json>
export type Command = { from?:string; action?:string; input?:Json; fork?:boolean }
export interface Action<S extends State=State> {
  label:string
  input?:Json
  examples?:Json[]
  run:(state:S,input:Json,services:typeof fixtures)=>S
}
export type Viewport = 'mobile' | 'desktop' | {width:number;height:number}
export function resolveViewport(size:Viewport='mobile'){
  if(size==='mobile')return {width:352,height:720}
  if(size==='desktop')return {width:1280,height:800}
  if(!size||![size.width,size.height].every(v=>Number.isInteger(v)&&v>=240&&v<=4096))
    throw Error('Expected a mobile or desktop viewport or integer dimensions from 240 to 4096')
  return {width:size.width,height:size.height}
}
export interface Prototype<S extends State=State> {
  name:string
  viewport?:Viewport
  initial:S
  title:(state:S)=>string
  actions:(state:S)=>Record<string,Action<S>>
  journey?:Command[]
  explorationKey?:(state:S)=>Json
  // A function must hold in every reachable state. {when, reach} requires a path from each
  // state matching when to some state matching reach.
  properties?:Record<string,((state:S)=>boolean)|{when:(state:S)=>boolean;reach:(state:S)=>boolean}>
}
export interface Checkpoint<S extends State=State> {
  id:string
  parent:string|null
  state:S
  action?:string
  label?:string
  input?:Json
}
export interface Journey { name:string; ids:string[]; kind:'checked'|'additional' }
export interface Goal {name:string;expect:State;from?:string;limit?:number}
export interface GoalResult {
  request:Goal; status:'found'|'limited'|'unseen'
  at:string; path:string[]; steps:number; attempts:number; rejected:number
}
export interface Finding {
  at:string; kind:'ending'|'unchanged'|'labels'|'recovery'|'return'|'blocked'
  question:string
}
export interface Review {
  goal?:GoalResult
  findings?:Finding[]
  journeys:Journey[]; checked:number; screens:number; grouped:boolean
  limit:number; pending:number; attempts:number; transitions:number
  errors:{from:string;action:string;input:Json;message:string}[]
}
export interface Graph<S extends State=State> {
  active:string
  nodes:Checkpoint<S>[]
  review?:Review
}
export function definePrototype<S extends State>(spec:Prototype<S>):Prototype<S>{
  if(!spec.name||!spec.initial||typeof spec.title!=='function'||typeof spec.actions!=='function')
    throw Error('Incomplete prototype definition')
  resolveViewport(spec.viewport)
  json(spec.initial)
  return spec
}
export const defineApp=definePrototype
export function defineAction<S extends State>(action:Action<S>):Action<S>{return action}

// Fixtures are synchronous and explicit. The selected outcome travels in the recorded input.
export function effect<S extends State,T extends Json>(
  label:string, outcomes:Record<string,T>, resolve:(state:S,result:T)=>S
):Action<S>{
  const [input,...examples]=Object.keys(outcomes)
  if(!input)throw Error('Declare at least one fixture')
  return {label,input,examples,run(state,id){
    if(typeof id!=='string'||!Object.hasOwn(outcomes,id))throw Error('Unknown outcome for '+label)
    return resolve(state,structuredClone(outcomes[id]))
  }}
}

export function json(value:unknown):string {
  return JSON.stringify(value,(_,v)=>{
    if(v===null||typeof v==='string'||typeof v==='boolean'||Number.isFinite(v)||
       Array.isArray(v)||typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype)return v
    throw Error('Expected JSON data')
  })
}
export function key(value:unknown):string {
  if(Array.isArray(value))return '['+value.map(key).join(',')+']'
  if(value&&typeof value==='object')
    return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+key((value as State)[k])).join(',')+'}'
  return json(value)
}
// Checkpoint states are immutable once recorded, so their canonical key is computed once.
const stateKeys=new WeakMap<object,string>()
export function stateKey(state:State):string {
  let hash=stateKeys.get(state)
  if(hash===undefined){
    hash=key(state)
    stateKeys.set(state,hash)
  }
  return hash
}

// Intern frozen JSON subtrees. Returned observations and action arguments are always detached.
function share(value:Json,previous?:Json):Json{
  if(!value||typeof value!=='object') return value
  const prior=previous&&typeof previous==='object'&&Array.isArray(value)===Array.isArray(previous)
    ? previous as State : undefined
  let same=prior!==undefined&&Object.keys(prior).length===Object.keys(value).length
  for(const k of Object.keys(value)){
    const obj=value as State
    obj[k]=share(obj[k],prior?.[k])
    if(obj[k]!==prior?.[k])same=false
  }
  return same&&prior?prior:Object.freeze(value) as Json
}
interface Index {
  byId:Map<string,Checkpoint>
  children:Map<string,string[]>
  edges:Map<string,string>
  states:Map<string,State>
  matched:Set<string>
}
function emptyIndex():Index{
  return {byId:new Map(),children:new Map(),edges:new Map(),states:new Map(),matched:new Set()}
}
const cache=new WeakMap<Checkpoint[],Index>()
function edge(parent:string,action:string,input:Json,stateKey:string){
  return JSON.stringify([parent,action,key(input),stateKey])
}
function insert(idx:Index,n:Checkpoint){
  idx.byId.set(n.id,n)
  if(n.parent){
    const ids=idx.children.get(n.parent)??[]
    ids.push(n.id)
    idx.children.set(n.parent,ids)
  }
}
// Only actions at the requested parent need transition signatures. Metadata
// lookup and rendering never force hydration of unrelated state payloads.
function matchChildren(idx:Index,parent:string){
  if(idx.matched.has(parent))return
  for(const id of idx.children.get(parent)??[]){
    const n=idx.byId.get(id)!
    const hash=stateKey(n.state)
    idx.states.set(hash,n.state)
    const signature=edge(parent,n.action!,n.input??null,hash)
    if(!idx.edges.has(signature))idx.edges.set(signature,id)
  }
  idx.matched.add(parent)
}

// An immutable graph owns a prefix of an insertion-ordered log. Appends
// extend the newest prefix. Branching from an older snapshot rebuilds once.
const prefixes=new WeakMap<Graph,{idx:Index;size:number}>()
function snapshot<S extends State>(graph:Graph<S>,idx:Index,active:string):Graph<S>{
  const size=idx.byId.size
  let materialized:Checkpoint<S>[]|undefined
  const result:Graph<S>={
    active,
    get nodes(){
      if(!materialized){
        materialized=[]
        for(const n of idx.byId.values()){
          materialized.push(n as Checkpoint<S>)
          if(materialized.length===size)break
        }
        cache.set(materialized,idx)
      }
      return materialized
    },
    ...(graph.review?{review:graph.review}:{})
  }
  prefixes.set(result,{idx,size})
  return result
}
function index(g:Graph):Index{
  const prefix=prefixes.get(g)
  if(prefix&&prefix.idx.byId.size===prefix.size)return prefix.idx
  const nodes=g.nodes
  const existing=cache.get(nodes)
  if(existing?.byId.size===nodes.length)return existing
  const idx=emptyIndex()
  for(const n of nodes)insert(idx,n)
  cache.set(nodes,idx)
  return idx
}

// Only call after verifying that the previous prefix was reused verbatim.
export function extendIndex(previous:Graph,next:Graph){
  const nodes=previous.nodes
  const idx=cache.get(nodes)
  if(!idx||idx.byId.size!==nodes.length||next.nodes.length<=nodes.length)return
  for(let i=nodes.length;i<next.nodes.length;i++){
    const n=next.nodes[i]
    if(n.parent)idx.matched.delete(n.parent)
    insert(idx,n)
  }
  cache.set(next.nodes,idx)
}

// Build privately, then publish atomically. Yield to input between slices.
export async function prepareGraph(graph:Graph,yieldTask:()=>Promise<void>){
  const nodes=graph.nodes
  if(cache.get(nodes)?.byId.size===nodes.length)return
  const idx=emptyIndex()
  let deadline=performance.now()+4
  for(let i=0;i<nodes.length;i++){
    insert(idx,nodes[i])
    if(i%512===511&&performance.now()>=deadline){
      await yieldTask()
      deadline=performance.now()+4
    }
  }
  if(!cache.has(nodes))cache.set(nodes,idx)
}
export function checkpoint<S extends State>(g:Graph<S>,id=g.active):Checkpoint<S>{
  const n=index(g).byId.get(id)
  if(!n)throw Error('Unknown checkpoint '+id)
  return n as Checkpoint<S>
}
function copy<T>(value:T):T{
  if(value===null||typeof value!=='object')return value
  if(Array.isArray(value))return value.map(copy) as T
  const out:Record<string,unknown>={}
  for(const k of Object.keys(value)){if(k==='__proto__')return structuredClone(value);out[k]=copy((value as Record<string,unknown>)[k])}
  return out as T
}
function actions<S extends State>(spec:Prototype<S>,state:S){
  const entries=spec.actions(copy(state))
  for(const [id,a] of Object.entries(entries)){
    if(!id||typeof a.run!=='function'||typeof a.label!=='string')throw Error('Invalid action '+id)
  }
  return entries
}
export function observe<S extends State>(spec:Prototype<S>,graph:Graph<S>,id=graph.active){
  const n=checkpoint(graph,id)
  const available=Object.entries(actions(spec,n.state)).map(([id,a])=>({id,label:a.label,input:a.input??null}))
  return JSON.parse(JSON.stringify({...n,title:spec.title(copy(n.state)),actions:available,
    children:index(graph).children.get(id)??[]})) as Checkpoint<S> & {title:string;actions:typeof available;children:string[]}
}
function select<S extends State>(graph:Graph<S>,active:string):Graph<S>{
  const prefix=prefixes.get(graph)
  if(!prefix)return {...graph,active}
  // Reuse the memoized getter itself. Repeated selections do not build
  // chains of closures or lose reference identity for the layout cache.
  const result=Object.defineProperty({active,...(graph.review?{review:graph.review}:{})},
    'nodes',Object.getOwnPropertyDescriptor(graph,'nodes')!) as Graph<S>
  prefixes.set(result,prefix)
  return result
}
function evaluate<S extends State>(spec:Prototype<S>,state:S,action:string,input:Json,from?:string){
  const set=actions(spec,state)
  if(!Object.hasOwn(set,action))throw Error('Unavailable action '+action+(from?' at '+from:''))
  const a=set[action]
  const payload=JSON.parse(json(input))
  const result=a.run(copy(state),structuredClone(payload),fixtures)
  if(!result||Array.isArray(result)||typeof result!=='object'||Object.getPrototypeOf(result)!==Object.prototype)
    throw Error('Return a complete state object')
  // Follow the parent's field order, then new fields, exactly as a save and reload would.
  // In-memory and reloaded checkpoints then serialize to the same bytes.
  const parsed:State=JSON.parse(json(result)),clean:State={}
  for(const k of Object.keys(state))if(Object.hasOwn(parsed,k))clean[k]=parsed[k]
  for(const k of Object.keys(parsed))if(!Object.hasOwn(clean,k))clean[k]=parsed[k]
  return {clean,label:a.label,payload}
}

// Evaluate an independent branch in a worker without transferring the graph.
// The caller retains ownership of the parent and decides how to persist the result.
export function transition<S extends State>(spec:Prototype<S>,state:S,action:string,input:Json=null):S{
  const {clean}=evaluate(spec,state,action,input)
  const next=share(clean) as S
  actions(spec,next)
  return next
}

export function step<S extends State>(spec:Prototype<S>,graph:Graph<S>,command:Command):Graph<S>{
  const {from=graph.active,action,input=null,fork=false}=command
  const src=checkpoint(graph,from)
  if(!action)return select(graph,from)
  const {clean,label,payload}=evaluate(spec,src.state,action,input,from)
  const idx=index(graph),hash=key(clean)
  matchChildren(idx,from)
  const signature=edge(from,action,payload,hash)
  const prior=!fork&&idx.edges.get(signature)
  if(prior)return select(graph,prior)
  const known=idx.states.get(hash),order=Object.keys(clean)
  const state=(known&&Object.keys(known).every((k,i)=>k===order[i])?known:share(clean,src.state)) as S
  stateKeys.set(state,hash)
  const id='s'+(idx.byId.size+1)
  const n={id,parent:from,action,label,input:payload,state}
  actions(spec,state)
  insert(idx,n)
  idx.states.set(hash,state)
  if(!idx.edges.has(signature))idx.edges.set(signature,id)
  return snapshot(graph,idx,id)
}
export function start<S extends State>(spec:Prototype<S>,seed=true):Graph<S>{
  resolveViewport(spec.viewport)
  const state=share(JSON.parse(json(spec.initial))) as S
  let g:Graph<S>={active:'s1',nodes:[{id:'s1',parent:null,state}]}
  observe(spec,g)
  if(seed)for(const cmd of spec.journey??[])g=step(spec,g,cmd)
  return g
}
// Breadth first over distinct states. Authors supply representative inputs.
export function explore<S extends State>(spec:Prototype<S>,g:Graph<S>,limit=30) {
  if(!Number.isInteger(limit)||limit<1||limit>500) throw Error('Limit must be 1–500')
  const queue=[g.active], seen=new Set()
  let attempts=0
  while(queue.length && attempts<limit) {
    const from=queue.shift()!, n=observe(spec,g,from)
    const hash=stateKey(checkpoint(g,from).state)
    if(seen.has(hash)) continue
    seen.add(hash)
    for(const a of n.actions) {
      if(attempts>=limit) break
      attempts++
      g=step(spec,g,{from,action:a.id,input:a.input})
      queue.push(g.active)
    }
  }
  return g
}

// Outcomes depend only on the submitted input and recorded state, never call order.
export const fixtures=Object.freeze({
  payment(input:Json,rules:{addresses:string[];cards:string[];outside?:string;decline?:string;promo?:string}){
    if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Check your payment details')
    const {address,card,code}=input
    if(typeof address!=='string'||!rules.addresses.includes(address)||
       typeof card!=='string'||!rules.cards.includes(card)||typeof code!=='string'||code.length>16)
      throw Error('Check your payment details')
    const normalized=code.trim().toUpperCase()
    const outcome=address===rules.outside?'range':normalized&&normalized!==rules.promo?'promo':
      card===rules.decline?'declined':'placed'
    return {address,card,code:normalized,outcome}
  },
  request(response:string,retrying=false){
    if(response==='timeout')return retrying?'ok':'timeout'
    if(response==='ok'||response==='denied')return response
    throw Error('Unknown request fixture '+response)
  }
})

export interface Focus {from?:string;action?:string;fields?:string[]}
export function contextFor(spec:Prototype,g:Graph,focus:Focus={}){
  const {from=g.active,action,fields=[]}=focus
  const n=checkpoint(g,from)
  if(!Array.isArray(fields)||fields.some(k=>typeof k!=='string'||!Object.hasOwn(n.state,k)))
    throw Error('Choose existing state fields')
  const choices=actions(spec,n.state)
  if(action!==undefined&&(typeof action!=='string'||!Object.hasOwn(choices,action)))
    throw Error('Unavailable action '+action)
  return {from:n.id,title:spec.title(n.state),
    ...(action===undefined?{actions:Object.keys(choices)}:{action,label:choices[action].label}),
    ...(fields.length?{state:structuredClone(Object.fromEntries(fields.map(k=>[k,n.state[k]])))}:{})}
}
