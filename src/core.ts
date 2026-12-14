export type Json = null | boolean | number | string | Json[] | { [key:string]: Json }
export type State = Record<string, Json>
export type Command = { from?:string; action?:string; input?:Json; fork?:boolean }
export interface Action<S extends State=State> {
  label:string
  input?:Json
  examples?:Json[]
  run:(state:S,input:Json)=>S
}
export interface Prototype<S extends State=State> {
  name:string
  initial:S
  title:(state:S)=>string
  actions:(state:S)=>Record<string,Action<S>>
  journey?:Command[]
  explorationKey?:(state:S)=>Json
}
export interface Checkpoint<S extends State=State> {
  id:string
  parent:string|null
  state:S
  action?:string
  label?:string
  input?:Json
}
export interface Route { name:string; ids:string[]; kind:'checked'|'additional' }
export interface Review {
  routes:Route[]; checked:number; screens:number; grouped:boolean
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
  length:number
}
const cache=new WeakMap<Checkpoint[],Index>()
function edge(parent:string,action:string,input:Json,stateKey:string){
  return JSON.stringify([parent,action,key(input),stateKey])
}
function insert(idx:Index,n:Checkpoint,stateKey=key(n.state)){
  idx.byId.set(n.id,n)
  idx.states.set(stateKey,n.state)
  if(n.parent){
    const ids=idx.children.get(n.parent)??[]
    ids.push(n.id)
    idx.children.set(n.parent,ids)
    const signature=edge(n.parent,n.action!,n.input??null,stateKey)
    if(!idx.edges.has(signature))idx.edges.set(signature,n.id)
  }
  idx.length++
}
function index(g:Graph):Index{
  const existing=cache.get(g.nodes)
  // The index follows the latest immutable spine. Reading a retained ancestor rebuilds it.
  if(existing?.length===g.nodes.length)return existing
  const idx:Index={byId:new Map(),children:new Map(),edges:new Map(),states:new Map(),length:0}
  for(const n of g.nodes)insert(idx,n)
  cache.set(g.nodes,idx)
  return idx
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
export function step<S extends State>(spec:Prototype<S>,graph:Graph<S>,command:Command):Graph<S>{
  const {from=graph.active,action,input=null,fork=false}=command
  const src=checkpoint(graph,from)
  if(!action)return {...graph,active:from}
  const set=actions(spec,src.state)
  if(!Object.hasOwn(set,action))throw Error('Unavailable action '+action+' at '+from)
  const a=set[action]
  const payload=JSON.parse(json(input))
  const result=a.run(copy(src.state),structuredClone(payload))
  if(!result||Array.isArray(result)||typeof result!=='object'||Object.getPrototypeOf(result)!==Object.prototype)
    throw Error('Return a complete state object')
  const clean=JSON.parse(json(result))
  const idx=index(graph),hash=key(clean)
  const prior=!fork&&idx.edges.get(edge(from,action,payload,hash))
  if(prior)return {...graph,active:prior}
  const state=(idx.states.get(hash)??share(clean,src.state)) as S
  const id='s'+(graph.nodes.length+1)
  const n={id,parent:from,action,label:a.label,input:payload,state}
  actions(spec,state)
  const nodes=[...graph.nodes,n]
  insert(idx,n,hash)
  cache.set(nodes,idx)
  return {...graph,active:id,nodes}
}
export function start<S extends State>(spec:Prototype<S>,seed=true):Graph<S>{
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
    if(seen.has(key(n.state))) continue
    seen.add(key(n.state))
    for(const a of n.actions) {
      if(attempts>=limit) break
      attempts++
      g=step(spec,g,{from,action:a.id,input:a.input})
      queue.push(g.active)
    }
  }
  return g
}
