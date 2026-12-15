// Checks declared properties over every state the model can reach with its example inputs.
// The search is breadth first, so each counterexample is a shortest path from the start.
import {fixtures,json,key,type Json,type Prototype,type State} from './core.js'
export interface Counterexample {
  name:string
  kind:'always'|'reach'
  steps:{action:string;input:Json}[]
  title:string
  state:State
}
export interface Verification {passed:string[];failed:Counterexample[];states:number;complete:boolean}
export function verify<S extends State>(spec:Prototype<S>,limit=5000):Verification|undefined{
  const properties=Object.entries(spec.properties??{})
  if(!properties.length)return
  for(const [name,p] of properties)
    if(typeof p!=='function'&&(typeof p?.when!=='function'||typeof p.reach!=='function'))
      throw Error('Property '+name+' must be a function of state or {when, reach}')
  interface Seen {state:S;parent:number;action:string;input:Json;next:number[];expanded:boolean}
  const first=JSON.parse(json(spec.initial)) as S
  const seen:Seen[]=[{state:first,parent:-1,action:'',input:null,next:[],expanded:false}]
  const ids=new Map([[key(first),0]])
  let complete=true
  for(let at=0;at<seen.length;at++){
    if(seen.length>=limit){complete=false;break}
    const node=seen[at]
    node.expanded=true
    for(const [action,a] of Object.entries(spec.actions(structuredClone(node.state)))){
      const tried=new Set<string>()
      for(const input of [a.input??null,...(a.examples??[])]){
        if(tried.has(key(input)))continue
        tried.add(key(input))
        let state:S
        // A model may reject an example input. That is a refusal, not a transition.
        try{state=JSON.parse(json(a.run(structuredClone(node.state),structuredClone(input),fixtures)))}catch{continue}
        const hash=key(state)
        let id=ids.get(hash)
        if(id===undefined){
          id=seen.push({state,parent:at,action,input,next:[],expanded:false})-1
          ids.set(hash,id)
        }
        node.next.push(id)
      }
    }
  }
  const trace=(id:number)=>{
    const steps:Counterexample['steps']=[]
    for(let n=seen[id];n.parent>=0;n=seen[n.parent])steps.unshift({action:n.action,input:n.input})
    return steps
  }
  const holds=(test:(state:S)=>unknown,state:S)=>!!test(structuredClone(state))
  const passed:string[]=[],failed:Counterexample[]=[]
  for(const [name,p] of properties){
    let bad=-1
    if(typeof p==='function')bad=seen.findIndex(n=>!holds(p,n.state))
    else{
      // Walk backwards from every target. Unexpanded states might still lead to one.
      const back:number[][]=seen.map(()=>[])
      seen.forEach((n,id)=>{for(const to of n.next)back[to].push(id)})
      const ok=new Set<number>()
      const queue=seen.flatMap((n,id)=>!n.expanded||holds(p.reach,n.state)?[id]:[])
      for(const id of queue)ok.add(id)
      for(const id of queue)for(const from of back[id])if(!ok.has(from)){ok.add(from);queue.push(from)}
      bad=seen.findIndex((n,id)=>!ok.has(id)&&holds(p.when,n.state))
    }
    if(bad<0)passed.push(name)
    else failed.push({name,kind:typeof p==='function'?'always':'reach',steps:trace(bad),
      title:spec.title(structuredClone(seen[bad].state)),state:seen[bad].state})
  }
  return {passed,failed,states:seen.length,complete}
}
