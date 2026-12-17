export type Json = null | boolean | number | string | Json[] | { [key:string]: Json }
export type State = Record<string, Json>
export type Command = { from?:string; actor?:string; outcome?:string; event?:string; advance?:string|number; action?:string; input?:Json; fork?:boolean }
export interface Action<S extends State=State> {
  label:string
  input?:Json
  examples?:Json[]
  allowedActors?:string[]
  run:(state:S,input:Json,services:typeof fixtures)=>S
}
export interface Transition<S extends State=State> extends Partial<Action<S>> {
  id?:string
  reason?:string
  on:'action'|'event'|'condition'|'entry'|'time'|'outcome'
  when?:(state:S)=>boolean
  at?:number|((state:S)=>number)
  outcomes?:Record<string,Action<S>['run']>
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
  actions?:(state:S)=>Record<string,Action<S>>
  transitions?:Record<string,Transition<S>>
  actors?:string[]
  events?:(state:S)=>Record<string,Action<S>>
  clock?:{until:number;schedule?:(state:S)=>{at:number;label:string;run:(state:S)=>S}[]}
  journey?:Command[]
  terminal?:(state:S)=>boolean
  waiting?:(state:S)=>boolean
  failure?:(state:S)=>boolean
  explorationKey?:(state:S)=>Json
  // A function must hold in every reachable state. {when, reach} requires a path from each
  // state matching when to some state matching reach.
  properties?:Record<string,((state:S)=>boolean)|{when:(state:S)=>boolean;reach:(state:S)=>boolean}>
}
export interface Checkpoint<S extends State=State> {
  id:string
  parent:string|null
  pending?:string
  trigger?:{id:string;on:Transition['on'];reason:string}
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
  rules?:{observed:string[];unseen:string[]}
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
  if(!spec.name||!spec.initial||typeof spec.title!=='function'||!spec.transitions&&typeof spec.actions!=='function')
    throw Error('Incomplete prototype definition')
  resolveViewport(spec.viewport)
  validateTransitions(spec)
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
export class TransitionError extends Error {}
const autoPrefix='@auto:',choicePrefix='@outcome:'
export function automatic(id?:string){return !!id?.startsWith(autoPrefix)}
export function pointKey(n:{state:State;pending?:string}){
  return n.pending?key([n.pending,n.state]):stateKey(n.state)
}
function enabled<S extends State>(t:Transition<S>,state:S){
  if(!t.when)return true
  const result=t.when(copy(state))
  if(typeof result!=='boolean')throw new TransitionError('Transition guards must return a boolean')
  return result
}
function deadline<S extends State>(t:Transition<S>,state:S){
  const at=typeof t.at==='function'?t.at(copy(state)):t.at
  if(typeof at!=='number'||!Number.isSafeInteger(at)||at<0)throw new TransitionError('Invalid transition deadline')
  return at
}
export function validateTransitions<S extends State>(spec:Prototype<S>){
  if(spec.transitions===undefined)return
  if(!spec.transitions||typeof spec.transitions!=='object'||Array.isArray(spec.transitions))
    throw new TransitionError('Expected a transitions map')
  for(const [id,t] of Object.entries(spec.transitions)){
    const invalid=(why:string)=>{throw new TransitionError('Transition '+id+': '+why)}
    if(!id.trim()||id.startsWith('@')||id==='__proto__'||t?.id!==undefined&&t.id!==id)invalid('invalid ID')
    if(!t||!['action','event','condition','entry','outcome','time'].includes(t.on))invalid('unknown trigger')
    if(t.when!==undefined&&typeof t.when!=='function')invalid('invalid guard')
    if(t.label!==undefined&&(!t.label||typeof t.label!=='string'))invalid('invalid label')
    if(t.reason!==undefined&&(typeof t.reason!=='string'||!t.reason.trim()))invalid('invalid reason')
    if(t.on!=='action'&&t.on!=='event'&&(t.input!==undefined||t.examples!==undefined))invalid('automatic rules take no input')
    if(t.on==='time'&&(!spec.clock||t.at===undefined))invalid('time requires clock and at')
    if(t.on!=='time'&&t.at!==undefined)invalid('at requires time')
    if(t.on==='condition'&&!t.when)invalid('condition requires when')
    if(t.allowedActors&&t.on!=='action')invalid('allowedActors requires action')
    if(t.outcomes!==undefined){
      if(t.run!==undefined||t.on==='action'||t.on==='event')invalid('use a separate outcome state')
      if(!t.outcomes||Array.isArray(t.outcomes)||!Object.keys(t.outcomes).length||
        Object.entries(t.outcomes).some(([k,v])=>!k.trim()||typeof v!=='function'))invalid('invalid outcomes')
    }else if(typeof t.run!=='function'||t.on==='outcome')invalid('expected run or outcomes')
  }
}

// Pending work belongs to the checkpoint, not the author's JSON state. Two
// equal states may differ in whether a guard was just entered.
export function pendingTransition<S extends State>(spec:Prototype<S>,state:S,previous?:S){
  if(!spec.transitions)return
  const ready:string[]=[]
  for(const [id,t] of Object.entries(spec.transitions)){
    if(t.on==='action'||t.on==='event'||!enabled(t,state))continue
    if(t.on==='entry'&&previous&&enabled(t,previous))continue
    if(t.on==='time'&&(state.now!==deadline(t,state)||previous?.now===state.now))continue
    ready.push((t.outcomes?choicePrefix:autoPrefix)+id)
  }
  if(ready.length>1)throw new TransitionError('Ambiguous automatic transitions: '+ready.join(', '))
  return ready[0]
}
function pendingAction<S extends State>(spec:Prototype<S>,pending:string):Action<S>{
  const id=pending.slice(automatic(pending)?autoPrefix.length:choicePrefix.length)
  const t=spec.transitions![id]
  const label=t.label??id
  if(!t.outcomes)return {label,run:t.run!}
  const [input,...examples]=Object.keys(t.outcomes)
  return {label,input,examples,run(s,value,services){
    if(typeof value!=='string'||!Object.hasOwn(t.outcomes!,value))throw new TransitionError('Unknown outcome for '+id)
    return t.outcomes![value](s,value,services)
  }}
}

const units={ms:1,s:1000,m:60000,h:3600000,d:86400000}
export function duration(input:Json){
  const match=typeof input==='string'&&/^([1-9]\d*)(ms|s|m|h|d)$/.exec(input)
  const ms=match?Number(match[1])*units[match[2] as keyof typeof units]:input
  if(typeof ms!=='number'||!Number.isSafeInteger(ms)||ms<=0)throw Error('Expected a positive duration such as 30m or 7d')
  return ms
}
function nextDeadline<S extends State>(spec:Prototype<S>,state:S){
  const clock=spec.clock!,now=state.now
  if(typeof now!=='number'||!Number.isSafeInteger(now)||now<0||!Number.isSafeInteger(clock.until)||clock.until<now)
    throw Error('Expected a virtual clock with 0 <= now <= until in milliseconds')
  const timers=clock.schedule?.(copy(state))??[]
  let at=clock.until
  for(const t of Object.values(spec.transitions??{})){
    if(t.on!=='time'||!enabled(t,state))continue
    const time=deadline(t,state)
    if(time>clock.until)throw new TransitionError('Transition exceeds clock horizon')
    if(time>now)at=Math.min(at,time)
  }
  for(const timer of timers){
    if(!Number.isSafeInteger(timer.at)||timer.at<=now||timer.at>clock.until||typeof timer.run!=='function'||!timer.label)
      throw Error('Expected a future timer within the clock horizon')
    at=Math.min(at,timer.at)
  }
  return {now,at,due:timers.filter(t=>t.at===at)}
}

// Simulation controls are ordinary recorded edges. Only opt-in models reserve
// these IDs. The same list drives exploration, property checks and inspection.
export function actions<S extends State>(spec:Prototype<S>,state:S,pending?:string){
  if(pending)return {[pending]:pendingAction(spec,pending)}
  const legacy=spec.actions?spec.actions(copy(state)):{}
  const ordinary=spec.transitions?{...legacy}:legacy
  const events={...spec.events?.(copy(state))}
  for(const [id,t] of Object.entries(spec.transitions??{})){
    if(t.on!=='action'&&t.on!=='event')continue
    const target=t.on==='event'?events:ordinary
    if(Object.hasOwn(target,id))throw new TransitionError('Duplicate '+t.on+' '+id)
    if(enabled(t,state))target[id]={...t,label:t.label??id,run:t.run!}
  }
  const simulated=spec.actors||spec.events||spec.clock||spec.transitions
  const entries=simulated?{...ordinary}:ordinary
  if(simulated&&Object.keys(entries).some(isControl))throw Error('Reserved simulation action ID')
  if(spec.actors){
    const actors=spec.actors
    if(!Array.isArray(actors)||!actors.length||actors.some(id=>typeof id!=='string'||!id.trim())||
      new Set(actors).size!==actors.length||!actors.includes(state.actor as string))
      throw Error('Expected distinct actors and a declared state.actor')
    for(const [id,action] of Object.entries(ordinary)){
      const allowed=action.allowedActors
      if(allowed===undefined)continue
      if(!Array.isArray(allowed)||allowed.some(name=>!actors.includes(name)))throw Error('Unknown actor in '+id)
      if(!allowed.includes(state.actor as string))delete entries[id]
    }
    const others=actors.filter(id=>id!==state.actor)
    entries['@actor']={label:'Switch actor',input:others[0]??actors[0],examples:others.slice(1),
      run(s,id){
        if(typeof id!=='string'||!actors.includes(id))throw Error('Unknown actor '+id)
        return {...s,actor:id}
      }}
  }
  if(spec.events||spec.transitions){
    for(const [id,event] of Object.entries(events)){
      if(!id)throw Error('Missing event ID')
      entries['@event:'+id]=event
    }
  }
  if(spec.clock){
    const {now,at,due}=nextDeadline(spec,state)
    if(now<at)entries['@advance']={
      label:due.length?due.map(t=>t.label).join(' + '):at===spec.clock.until?'Advance to horizon':'Advance to deadline',input:at-now,
      run(s,input){
        const target=now+duration(input)
        if(target>at)throw Error('Advance one deadline at a time')
        let next={...s,now:target}
        if(target===at)for(const timer of due){
          const result=timer.run(next)
          if(result.now!==target||spec.actors&&result.actor!==state.actor)throw Error('Timer changed simulation context')
          next=result as typeof next
        }
        return next
      }
    }
  }
  for(const [id,a] of Object.entries(entries)){
    if(!spec.actors&&a.allowedActors!==undefined)throw Error('Declare actors before using allowedActors')
    if(!id||typeof a.run!=='function'||typeof a.label!=='string')throw Error('Invalid action '+id)
  }
  return entries
}
export const isControl=(id:string)=>id==='@actor'||id==='@advance'||id.startsWith('@event:')||automatic(id)||id.startsWith(choicePrefix)
export function observe<S extends State>(spec:Prototype<S>,graph:Graph<S>,id=graph.active){
  const n=checkpoint(graph,id)
  const available=Object.entries(actions(spec,n.state,n.pending)).map(([id,a])=>({id,label:a.label,input:a.input??null,
    ...((spec.actors||spec.events||spec.clock||spec.transitions)&&isControl(id)?{simulation:true}:{})}))
  const outcomes=n.pending?.startsWith(choicePrefix)?Object.keys(spec.transitions![n.pending.slice(choicePrefix.length)].outcomes!):undefined
  return JSON.parse(JSON.stringify({...n,outcomes,title:spec.title(copy(n.state)),actions:available,
    children:index(graph).children.get(id)??[]})) as Checkpoint<S> & {title:string;outcomes?:string[];actions:typeof available;children:string[]}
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
function evaluate<S extends State>(spec:Prototype<S>,state:S,action:string,input:Json,from?:string,pending?:string){
  const set=actions(spec,state,pending)
  if(!Object.hasOwn(set,action))throw Error('Unavailable action '+action+(from?' at '+from:''))
  const a=set[action]
  const payload=JSON.parse(json(input))
  if(pending&&automatic(pending)&&payload!==null)throw new TransitionError('Automatic transitions take no input')
  const result=a.run(copy(state),structuredClone(payload),fixtures)
  if(!result||Array.isArray(result)||typeof result!=='object'||Object.getPrototypeOf(result)!==Object.prototype)
    throw Error('Return a complete state object')
  // Follow the parent's field order, then new fields, exactly as a save and reload would.
  // In-memory and reloaded checkpoints then serialize to the same bytes.
  if(spec.actors&&action!=='@actor'&&result.actor!==state.actor)throw Error('Only actor selection may change state.actor')
  if(spec.clock&&action!=='@advance'&&result.now!==state.now)throw Error('Only time advancement may change state.now')
  const parsed:State=JSON.parse(json(result)),clean:State={}
  for(const k of Object.keys(state))if(Object.hasOwn(parsed,k))clean[k]=parsed[k]
  for(const k of Object.keys(parsed))if(!Object.hasOwn(clean,k))clean[k]=parsed[k]
  const label=spec.actors&&action==='@actor'?'View as '+input:
    spec.clock&&action==='@advance'&&duration(input)<Number(a.input)?'Advance '+input+'ms':a.label
  const id=action.startsWith('@event:')?action.slice(7):action.startsWith(choicePrefix)?action.slice(choicePrefix.length):
    automatic(action)?action.slice(autoPrefix.length):action
  const rule=spec.transitions&&Object.hasOwn(spec.transitions,id)?spec.transitions[id]:undefined
  const matches=rule&&(pending||rule.on===(action.startsWith('@event:')?'event':'action'))
  const trigger=matches?{id,on:rule.on,reason:rule.reason??rule.label??id}:undefined
  return {clean,label:matches&&rule.outcomes?label+' · '+payload:label,payload,trigger}
}

// Evaluate an independent branch in a worker without transferring the graph.
// The caller retains ownership of the parent and decides how to persist the result.
export function transition<S extends State>(spec:Prototype<S>,state:S,action:string,input:Json=null,pending?:string):S{
  const {clean}=evaluate(spec,state,action,input,undefined,pending)
  const next=share(clean) as S
  actions(spec,next,pendingTransition(spec,next,state))
  return next
}

export function step<S extends State>(spec:Prototype<S>,graph:Graph<S>,command:Command):Graph<S>{
  const {from=graph.active,action,input=null,fork=false}=command
  const {actor,event,advance,outcome}=command
  if(outcome!==undefined){
    const pending=checkpoint(graph,from).pending
    if(!pending?.startsWith(choicePrefix)||typeof outcome!=='string'||actor!==undefined||event!==undefined||
      advance!==undefined||action!==undefined||command.input!==undefined)throw new TransitionError('Expected a pending outcome choice')
    return step(spec,graph,{from,action:pending,input:outcome,fork})
  }
  if(action!==undefined&&(typeof action!=='string'||!action))throw Error('Invalid action ID')
  if(actor!==undefined){
    if(!spec.actors||typeof actor!=='string'||!spec.actors.includes(actor))throw Error('Unknown actor '+actor)
    if(event!==undefined||advance!==undefined||action&&isControl(action))throw Error('Actors perform ordinary actions only')
    if(!action&&command.input!==undefined)throw Error('Actor selection takes no input')
    const selected=action&&checkpoint(graph,from).state.actor===actor?select(graph,from):
      step(spec,graph,{from,action:'@actor',input:actor,fork})
    return action?step(spec,selected,{action,input,fork}):selected
  }
  if(event!==undefined){
    if(!spec.events&&!spec.transitions||typeof event!=='string'||!event||action!==undefined||advance!==undefined)
      throw Error('Expected one external event')
    return step(spec,graph,{from,action:'@event:'+event,input,fork})
  }
  if(advance!==undefined&&(action!==undefined||command.input!==undefined||!spec.clock))
    throw Error('Expected a clock and a single advance duration')
  if(advance!==undefined||spec.clock&&action==='@advance'){
    const now=checkpoint(graph,from).state.now as number
    const target=now+duration(advance!==undefined?advance:input)
    if(target>spec.clock!.until)throw Error('Advance exceeds the clock horizon')
    let g=select(graph,from)
    // Stop at every deadline, then recompute the schedule from the new state.
    for(let i=0;i<1000;i++){
      const current=checkpoint(g).state
      const {at,now}=nextDeadline(spec,current)
      const end=Math.min(at,target)
      g=settle(spec,record(spec,g,g.active,'@advance',end-now,fork))
      if(end===target||checkpoint(g).pending)return g
    }
    throw Error('More than 1000 clock transitions in one command')
  }
  if(!action){checkpoint(graph,from);return select(graph,from)}
  return settle(spec,record(spec,graph,from,action,input,fork))
}
// Replay a single recorded edge, including transient states. Interactive
// commands use step() instead so they run all forced edges before returning.
export function recordedStep<S extends State>(spec:Prototype<S>,graph:Graph<S>,from:string,action:string,input:Json=null){
  return record(spec,graph,from,action,input,false)
}
export function settle<S extends State>(spec:Prototype<S>,graph:Graph<S>){
  if(!spec.transitions)return graph
  let g=graph
  const seen=new Set<string>()
  for(;;){
    const n=checkpoint(g)
    if(!n.pending||!automatic(n.pending))return g
    const k=pointKey(n)
    if(seen.has(k))throw new TransitionError('Automatic transition cycle at '+n.pending)
    if(seen.size>=100)throw new TransitionError('Automatic transition limit reached at '+n.pending)
    seen.add(k)
    g=record(spec,g,n.id,n.pending,null,false)
  }
}
function record<S extends State>(spec:Prototype<S>,graph:Graph<S>,from:string,action:string,input:Json,fork:boolean):Graph<S>{
  const src=checkpoint(graph,from)
  const {clean,label,payload,trigger}=evaluate(spec,src.state,action,input,from,src.pending)
  const idx=index(graph),hash=key(clean)
  matchChildren(idx,from)
  const signature=edge(from,action,payload,hash)
  const prior=!fork&&idx.edges.get(signature)
  if(prior)return select(graph,prior)
  const known=idx.states.get(hash),order=Object.keys(clean)
  const state=(known&&Object.keys(known).every((k,i)=>k===order[i])?known:share(clean,src.state)) as S
  stateKeys.set(state,hash)
  const id='s'+(idx.byId.size+1)
  const pending=pendingTransition(spec,state,src.state)
  const n={id,parent:from,action,label,input:payload,state,...(trigger?{trigger}:{}),...(pending?{pending}:{})}
  actions(spec,state,pending)
  insert(idx,n)
  idx.states.set(hash,state)
  if(!idx.edges.has(signature))idx.edges.set(signature,id)
  return snapshot(graph,idx,id)
}
export function start<S extends State>(spec:Prototype<S>,seed=true):Graph<S>{
  resolveViewport(spec.viewport)
  const state=share(JSON.parse(json(spec.initial))) as S
  validateTransitions(spec)
  const pending=pendingTransition(spec,state)
  let g:Graph<S>={active:'s1',nodes:[{id:'s1',parent:null,state,...(pending?{pending}:{})}]}
  g=settle(spec,g)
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
    const hash=pointKey(checkpoint(g,from))
    if(seen.has(hash)) continue
    seen.add(hash)
    for(const a of n.actions)for(const input of n.outcomes??[a.input]) {
      if(attempts>=limit) break
      attempts++
      g=step(spec,g,{from,action:a.id,input})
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
  const choices=actions(spec,n.state,n.pending)
  if(action!==undefined&&(typeof action!=='string'||!Object.hasOwn(choices,action)))
    throw Error('Unavailable action '+action)
  return {from:n.id,title:spec.title(n.state),
    ...(action===undefined?{actions:Object.keys(choices)}:{action,label:choices[action].label}),
    ...(fields.length?{state:structuredClone(Object.fromEntries(fields.map(k=>[k,n.state[k]])))}:{})}
}
