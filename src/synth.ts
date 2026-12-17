// Input synthesis. Exploration and verification only try each action's default input and its
// examples, so a model is "complete" only over inputs its author already thought of. This
// module finds the others. It runs the model's own code under V8 block coverage, mutates
// each input field with literals taken from the model source and with boundary values, and
// keeps an input when it runs a branch no earlier input ran or reaches a screen no earlier
// input reached. Kept inputs are recipes (field paths and values), so they apply to the
// default input of the same action in any later state. Node only: it needs node:inspector.
import {Session} from 'node:inspector'
import type {Json,Prototype,State} from './core.js'
import {moduleURL} from './project.js'

export type Path=(string|number)[]
export interface Change {path:Path;value:Json}
export interface Recipe {action:string;set:Change[]}
export interface Discovery extends Recipe {
  input:Json
  at:string
  outcome:string
  reasons:('branch'|'screen')[]
  steps:{action:string;input:Json}[]
}
export interface Rejection {action:string;input:Json;at:string;message:string;steps:{action:string;input:Json}[]}
export interface Synthesis {
  runs:number
  states:number
  ms:number
  complete:boolean
  // Screens reached only through synthesized inputs.
  screens:string[]
  coverage:{blocks:number;author:number;synthesized:number}|null
  discoveries:Discovery[]
  rejections:Rejection[]
}
export interface SynthesisOptions {runs?:number;seconds?:number;states?:number}

type Core=typeof import('./core.js')
type Step={action:string;input:Json}

// String and number literals in source order, skipping comments. Template literals with
// substitutions are skipped. Escapes are kept approximately; a wrong candidate only costs a run.
export function literals(source:string){
  const strings:string[]=[],numbers:number[]=[]
  const seenStrings=new Set<string>(),seenNumbers=new Set<number>()
  let i=0
  while(i<source.length){
    const c=source[i],next=source[i+1]
    if(c==='/'&&next==='/'){const end=source.indexOf('\n',i);if(end<0)break;i=end;continue}
    if(c==='/'&&next==='*'){const end=source.indexOf('*/',i+2);if(end<0)break;i=end+2;continue}
    if(c==="'"||c==='"'||c==='`'){
      let j=i+1,value='',plain=true
      while(j<source.length&&source[j]!==c){
        if(source[j]==='\\'){value+=source[j+1]??'';j+=2;continue}
        if(c!=='`'&&source[j]==='\n'){plain=false;break}
        if(c==='`'&&source[j]==='$'&&source[j+1]==='{')plain=false
        value+=source[j];j++
      }
      if(plain&&value.length<=40&&!value.includes('\n')&&!seenStrings.has(value)){
        seenStrings.add(value);strings.push(value)
      }
      i=j+1;continue
    }
    if(c>='0'&&c<='9'&&!/[\w$.]/.test(source[i-1]??'')){
      const m=/^(?:0x[0-9a-f]+|\d+(?:\.\d+)?(?:e[+-]?\d+)?)/i.exec(source.slice(i,i+32))
      if(m){
        const n=Number(m[0])
        if(Number.isFinite(n)&&!seenNumbers.has(n)){seenNumbers.add(n);numbers.push(n)}
        i+=m[0].length;continue
      }
    }
    i++
  }
  return {strings,numbers}
}

function leaves(value:Json,path:Path=[]):{path:Path;value:Json}[]{
  if(Array.isArray(value))return [{path,value},...value.flatMap((v,i)=>leaves(v,[...path,i]))]
  if(value&&typeof value==='object')return Object.keys(value).flatMap(k=>leaves(value[k],[...path,k]))
  return [{path,value}]
}
function read(value:Json,path:Path):Json|undefined{
  let at:Json|undefined=value
  for(const p of path){
    if(at===null||typeof at!=='object')return undefined
    at=(at as Record<string,Json>)[p as string]
  }
  return at
}
const kind=(v:Json|undefined)=>v===undefined?'missing':v===null?'null':Array.isArray(v)?'array':typeof v
// Apply a recipe to another input. Every path must exist with the same kind of value, or null.
export function apply(base:Json|undefined,set:Change[]):Json|undefined{
  if(base===undefined)return
  let out:Json=structuredClone(base)
  for(const {path,value} of set){
    const old=read(out,path)
    if(old===undefined||old!==null&&kind(old)!==kind(value))return
    if(!path.length){out=structuredClone(value);continue}
    const parent=read(out,path.slice(0,-1)) as Record<string,Json>
    parent[path.at(-1) as string]=structuredClone(value)
  }
  return out
}

function candidates(value:Json,pool:{strings:string[];numbers:number[]}):Json[]{
  const out:Json[]=[]
  const add=(v:Json)=>{if(out.length<256)out.push(v)}
  if(typeof value==='string'){
    for(const s of pool.strings)if(s!==value)add(s)
    add('')
    if(value){add(value.toLowerCase());add(value.toUpperCase());add(' '+value+' ')}
    // Lengths just past numeric limits in the source.
    for(const n of pool.numbers)if(Number.isInteger(n)&&n>0&&n<=256)add('x'.repeat(n+1))
  }else if(typeof value==='number'){
    const near=new Set<number>([0,1,-1,value-1,value+1,2**31])
    for(const n of pool.numbers){near.add(n);near.add(n-1);near.add(n+1)}
    for(const n of near)if(n!==value&&Number.isFinite(n))add(n)
  }else if(typeof value==='boolean')add(!value)
  else if(Array.isArray(value)){
    if(value.length)add([]),add([...value,value[0]])
  }else if(value===null){
    for(const s of pool.strings.slice(0,16))add(s)
    for(const n of pool.numbers.slice(0,16))add(n)
    add(true);add(false)
  }
  return out
}

// One coverage session for the whole run. Precise block coverage only instruments functions
// compiled after it starts, so the caller imports fresh copies of the model and the core.
class Probe {
  session=new Session()
  post(method:string,params?:object){
    let result:any,error:Error|null=null
    this.session.post(method,params,(e,r)=>{error=e;result=r})
    if(error)throw error
    return result
  }
  start(){
    this.session.connect()
    this.post('Profiler.enable')
    this.post('Profiler.startPreciseCoverage',{callCount:true,detailed:true})
  }
  stop(){
    try{this.post('Profiler.stopPreciseCoverage');this.post('Profiler.disable')}finally{this.session.disconnect()}
  }
  reset(){this.post('Profiler.takePreciseCoverage')}
  // Each reported range becomes a feature "start-end:hit". A skipped branch shows as a range
  // with count 0, so two inputs that take different branches have different features.
  features(urls:Set<string>,fixtures:Set<string>){
    const out:string[]=[]
    for(const script of this.post('Profiler.takePreciseCoverage').result as {url:string;functions:{functionName:string;ranges:{startOffset:number;endOffset:number;count:number}[]}[]}[]){
      const model=urls.has(script.url)
      if(!model&&!fixtures.has(script.url))continue
      for(const f of script.functions){
        // Only the service fixtures of the core describe model behaviour.
        if(!model&&!['payment','request'].includes(f.functionName))continue
        const fn=(model?'m':'f')+f.ranges[0].startOffset
        for(const r of f.ranges)out.push(fn+'/'+r.startOffset+'-'+r.endOffset+':'+(r.count>0?1:0))
      }
    }
    return out
  }
}

export async function synthesize(modelSource:string,options:SynthesisOptions={},extra:{strings?:string[];numbers?:number[]}={}):Promise<Synthesis>{
  const runs=options.runs??4000,seconds=options.seconds??20,maxStates=options.states??2000
  if(!Number.isInteger(runs)||runs<1||runs>200000)throw Error('Runs must be 1–200000')
  if(!(seconds>0&&seconds<=600))throw Error('Seconds must be more than 0 and at most 600')
  const started=performance.now(),deadline=started+seconds*1000
  const probe=new Probe()
  probe.start()
  try{
    const tag='synth'+process.hrtime.bigint()
    const coreURL=new URL('./core.js?'+tag,import.meta.url).href
    const modelURL=moduleURL(modelSource+'\n//'+tag)
    const core:Core=await import(coreURL)
    const spec:Prototype=(await import(modelURL)).default
    return search(core,spec,probe,new Set([modelURL]),new Set([coreURL]),
      {runs,deadline,maxStates,started},literalPool(modelSource,extra,spec))
  }finally{probe.stop()}
}

function literalPool(source:string,extra:{strings?:string[];numbers?:number[]},spec:Prototype){
  const found=literals(source)
  const strings=new Set<string>(),numbers=new Set<number>()
  // Values in the initial state are part of the vocabulary too.
  for(const {value} of leaves(spec.initial as Json)){
    if(typeof value==='string')strings.add(value)
    if(typeof value==='number')numbers.add(value)
  }
  for(const s of [...extra.strings??[],...found.strings])if(s.length<=40)strings.add(s)
  for(const n of [...extra.numbers??[],...found.numbers])numbers.add(n)
  return {strings:[...strings].slice(0,300),numbers:[...numbers].slice(0,64)}
}

function search(core:Core,spec:Prototype,probe:Probe,urls:Set<string>,fixtures:Set<string>,
  budget:{runs:number;deadline:number;maxStates:number;started:number},pool:{strings:string[];numbers:number[]}):Synthesis{
  const {key,stateKey,transition,actions:choicesFor,isControl}=core
  type Point={state:State;pending?:string}
  const group=({state:s,pending}:Point)=>spec.explorationKey?key([spec.explorationKey(structuredClone(s)),
    spec.actors?s.actor:null,spec.clock?s.now:null,pending??null]):pending?core.pointKey({state:s,pending}):stateKey(s)
  // Measure the entire response to an input, including any forced transitions.
  // Keep each trial independent and stop at an explicit outcome choice.
  function respond({state,pending}:Point,action:string,input:Json):Point{
    if(!spec.transitions)return {state:transition(spec,state,action,input)}
    const root={id:'s1',parent:null,state,pending}
    return core.checkpoint(core.step(spec,{active:root.id,nodes:[root]},{action,input}))
  }
  const title=(s:State)=>{try{return String(spec.title(structuredClone(s)))}catch{return '(no title)'}}
  const features=new Map<string,Set<string>>()     // per action: every feature seen
  const outcomes=new Map<string,Set<string>>()     // per action: every result title seen
  const traces:{author:boolean;features:string[]}[]=[]
  const authorScreens=new Set<string>(),allScreens=new Set<string>()
  const discoveries:Discovery[]=[],rejections:Rejection[]=[],rejected=new Set<string>()
  const recipes=new Map<string,Change[][]>()
  const mutated=new Set<string>()
  let count=0
  const out=()=>count>=budget.runs||performance.now()>=budget.deadline
  // Run one transition under coverage. Returns the next state and whether anything was new.
  function run(point:Point,action:string,input:Json,steps:Step[],author:boolean){
    count++
    probe.reset()
    let next:Point
    try{next=respond(point,action,input)}
    catch(e){
      probe.features(urls,fixtures)
      const message=String(e?.message??e)
      const k=key([action,message])
      if(!author&&!rejected.has(k)&&rejections.length<48){
        rejected.add(k)
        rejections.push({action,input,at:title(point.state),message,steps})
      }
      return
    }
    const seen=features.get(action)??new Set<string>()
    features.set(action,seen)
    let branch=false
    const list=probe.features(urls,fixtures)
    traces.push({author,features:list})
    for(const f of list)if(!seen.has(f)){seen.add(f);branch=true}
    const screen=title(next.state)
    const known=outcomes.get(action)??new Set<string>()
    outcomes.set(action,known)
    const fresh=!known.has(screen)
    known.add(screen)
    allScreens.add(screen)
    if(author)authorScreens.add(screen)
    return {next,branch,screen:fresh}
  }
  const initial=spec.transitions?core.checkpoint(core.start(spec,false)):{state:structuredClone(spec.initial)}
  const queue:(Point&{steps:Step[]})[]=[{...initial,steps:[]}]
  allScreens.add(title(queue[0].state));authorScreens.add(title(queue[0].state))
  const visited=new Set<string>()
  let complete=true
  for(let cursor=0;cursor<queue.length;cursor++){
    if(out()){complete=false;break}
    const point=queue[cursor]
    const {state,steps}=point
    const g=group(point)
    if(visited.has(g))continue
    if(visited.size>=budget.maxStates){complete=false;break}
    visited.add(g)
    let entries
    try{entries=choicesFor(spec,state,point.pending)}catch{continue}
    const here=title(state)
    // Values the model put into state are vocabulary too, such as a computed status.
    for(const {value} of leaves(state as Json)){
      if(typeof value==='string'&&value.length<=40&&pool.strings.length<400&&!pool.strings.includes(value))pool.strings.push(value)
      if(typeof value==='number'&&pool.numbers.length<96&&!pool.numbers.includes(value))pool.numbers.push(value)
    }
    const enqueue=(next:Point,action:string,input:Json)=>{
      if(!visited.has(group(next)))queue.push({...next,steps:[...steps,{action,input}]})
    }
    for(const [id,a] of Object.entries(entries)){
      if(out()){complete=false;break}
      // The author's inputs first, then recipes already found, both from this state.
      const tried=new Set<string>()
      for(const input of [a.input??null,...(a.examples??[])]){
        tried.add(key(input))
        const r=run(point,id,input,steps,true)
        if(r)enqueue(r.next,id,input)
      }
      if(isControl(id)&&!id.startsWith('@event:')||a.input===undefined||a.input===null)continue
      for(const set of recipes.get(id)??[]){
        const input=apply(a.input,set)
        if(input===undefined||tried.has(key(input)))continue
        tried.add(key(input))
        const r=run(point,id,input,steps,false)
        if(r)enqueue(r.next,id,input)
      }
      // Mutate each action once per screen. Other states with the same title reuse recipes.
      const scope=key([id,here])
      if(mutated.has(scope))continue
      mutated.add(scope)
      const single:Change[][]=[]
      const keep=(set:Change[],input:Json,r:NonNullable<ReturnType<typeof run>>)=>{
        const reasons:Discovery['reasons']=[]
        if(r.branch)reasons.push('branch')
        if(r.screen)reasons.push('screen')
        discoveries.push({action:id,set,input,at:here,outcome:title(r.next.state),reasons,steps:[...steps,{action:id,input}]})
        const list=recipes.get(id)??[]
        list.push(set)
        recipes.set(id,list)
        enqueue(r.next,id,input)
      }
      for(const leaf of leaves(a.input)){
        for(const value of candidates(leaf.value,pool)){
          if(out())break
          const set=[{path:leaf.path,value}]
          const input=apply(a.input,set)
          if(input===undefined||tried.has(key(input)))continue
          tried.add(key(input))
          const r=run(point,id,input,steps,false)
          if(r&&(r.branch||r.screen)){keep(set,input,r);single.push(set)}
        }
      }
      // Pairs of kept changes to different fields: interactions such as a promo code that
      // only matters at one address.
      for(let i=0;i<single.length&&!out();i++)for(let j=i+1;j<single.length&&!out();j++){
        if(key(single[i][0].path)===key(single[j][0].path))continue
        const set=[...single[i],...single[j]]
        const input=apply(a.input,set)
        if(input===undefined||tried.has(key(input)))continue
        tried.add(key(input))
        const r=run(point,id,input,steps,false)
        if(r&&(r.branch||r.screen))keep(set,input,r)
      }
    }
  }
  if(queue.some(q=>!visited.has(group(q))))complete=false
  return {runs:count,states:visited.size,ms:Math.round(performance.now()-budget.started),complete,
    screens:[...allScreens].filter(s=>!authorScreens.has(s)),
    coverage:measure(traces),
    discoveries,rejections}
}
// A block is run when its function ran and the block was not reported as skipped. A block is
// only reported where its count differs from its parent's, so the set of blocks each function
// has is known only after all runs.
function measure(traces:{author:boolean;features:string[]}[]){
  const known=new Map<string,Set<string>>()
  for(const t of traces)for(const f of t.features){
    const [fn,rest]=f.split('/')
    const set=known.get(fn)??new Set<string>()
    set.add(rest.slice(0,-2))
    known.set(fn,set)
  }
  let blocks=0
  for(const set of known.values())blocks+=set.size
  if(!blocks)return null
  const author=new Set<string>(),all=new Set<string>()
  for(const t of traces){
    const ran=new Set<string>(),skipped=new Set<string>()
    for(const f of t.features){
      const [fn,rest]=f.split('/')
      const range=rest.slice(0,-2)
      if(f.endsWith(':0'))skipped.add(fn+'/'+range)
      else ran.add(fn)
    }
    for(const fn of ran)for(const range of known.get(fn)??[]){
      const id=fn+'/'+range
      if(skipped.has(id))continue
      all.add(id)
      if(t.author)author.add(id)
    }
  }
  return {blocks,author:author.size,synthesized:all.size}
}

// A prototype whose actions also offer the synthesized inputs as examples, so atlas, goals and
// property checks explore them without any change to the search code.
export function withSynthesized<S extends State>(spec:Prototype<S>,found:Recipe[],cap=16):Prototype<S>{
  const byAction=new Map<string,Change[][]>()
  for(const r of found){
    const list=byAction.get(r.action)??[]
    list.push(r.set)
    byAction.set(r.action,list)
  }
  const stable=(v:unknown)=>JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?
    Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x)
  function augment<T extends Record<string,{input?:Json;examples?:Json[]}>>(entries:T,prefix='',rules=false):T{
    const out={...entries} as Record<string,{input?:Json;examples?:Json[]}>
    for(const [id,a] of Object.entries(entries)){
      const event=rules&&'on' in a&&a.on==='event'
      const sets=byAction.get((event?'@event:':prefix)+id)
      if(!sets||a.input===undefined||a.input===null)continue
      const seen=new Set([stable(a.input),...(a.examples??[]).map(stable)])
      const extra:Json[]=[]
      for(const set of sets){
        const input=apply(a.input,set)
        if(input===undefined||seen.has(stable(input)))continue
        seen.add(stable(input))
        extra.push(input)
        if(extra.length>=cap)break
      }
      if(extra.length)out[id]={...a,examples:[...(a.examples??[]),...extra]}
    }
    return out as T
  }
  return {...spec,
    ...(spec.actions?{actions:(s:S)=>augment(spec.actions!(s))}:{}),
    ...(spec.transitions?{transitions:augment(spec.transitions,'',true)}:{}),
    ...(spec.events?{events:(s:S)=>augment(spec.events!(s),'@event:')}:{})}
}
