import {actions as choicesFor} from './core.js'
// Checks declared properties over default inputs, examples and recorded scenario edges.
// The search is breadth first, so each counterexample is shortest within the explored graph.
import {transition,json,key,pendingTransition,pointKey,automatic,validateTransitions,TransitionError,type Json,type Prototype,type State} from './core.js'
export interface Counterexample {
  name:string
  kind:'always'|'reach'
  steps:{action:string;input:Json}[]
  title:string
  state:State
}
export interface Example {before:State;beforePending?:string;action:string;input:Json;state:State}
export interface Verification {passed:string[];inconclusive:string[];unexercised:string[];limit:number;failed:Counterexample[];states:number;complete:boolean}
export interface SearchNode<S extends State=State> {
  pending?:string;state:S;parent:number;action:string;input:Json;next:number[];expanded:boolean
}
export interface SearchEdge {from:number;to:number;action:string;input:Json;example?:Example}
export type InspectSearch<S extends State=State>=(nodes:SearchNode<S>[],edges:SearchEdge[])=>void
export function verify<S extends State>(spec:Prototype<S>,limit=5000,examples:Example[]=[],inspect?:InspectSearch<S>):Verification|undefined{
  const properties=Object.entries(spec.properties??{})
  validateTransitions(spec)
  if(!properties.length&&!spec.transitions&&!inspect)return
  for(const [name,p] of properties)
    if(typeof p!=='function'&&(typeof p?.when!=='function'||typeof p.reach!=='function'))
      throw Error('Property '+name+' must be a function of state or {when, reach}')
  type Seen=SearchNode<S>
  const edges:SearchEdge[]=[]
  const first=JSON.parse(json(spec.initial)) as S
  const seen:Seen[]=[{state:first,pending:pendingTransition(spec,first),parent:-1,action:'',input:null,next:[],expanded:false}]
  const ids=new Map([[pointKey(seen[0]),0]])
  if(!Number.isSafeInteger(limit)||limit<1)throw Error('Expected a positive verification limit')
  // Include recorded edges even beyond the search budget. Keep inputs scoped to
  // their original state, where their action and fixture are known to be valid.
  const recorded=new Map<string,Example[]>()
  for(const example of examples){
    const hash=pointKey({state:example.before,pending:example.beforePending})
    if(!recorded.has(hash))recorded.set(hash,[])
    recorded.get(hash)!.push(example)
  }
  let complete=true
  for(let at=0;at<seen.length;at++){
    const node=seen[at]
    function connect(action:string,input:Json,state:S,example?:Example){
      const pending=pendingTransition(spec,state,node.state)
      const hash=pointKey({state,pending})
      let id=ids.get(hash)
      if(id===undefined){
        if(!example&&seen.length>=limit){complete=false;node.expanded=false;return}
        id=seen.push({state,pending,parent:at,action,input,next:[],expanded:false})-1
        ids.set(hash,id)
      }
      node.next.push(id)
      if(inspect)edges.push({from:at,to:id,action,input,example})
    }
    const tried=new Set<string>()
    for(const e of recorded.get(pointKey(node))??[]){
      connect(e.action,e.input,e.state as S,e)
      tried.add(key([e.action,e.input]))
    }
    if(at>=limit){complete=false;continue}
    node.expanded=true
    for(const [action,a] of Object.entries(choicesFor(spec,node.state,node.pending))){
      for(const input of [a.input??null,...(a.examples??[])]){
        const signature=key([action,input])
        if(tried.has(signature))continue
        tried.add(signature)
        let state:S
        // A model may refuse a sample input.
        try{state=transition(spec,node.state,action,input,node.pending)}catch(error){
          // Invalid scheduled transitions cannot be treated as refused user inputs.
          if(node.pending||error instanceof TransitionError||spec.clock&&action==='@advance'||spec.actors&&action==='@actor')throw error
          continue
        }
        connect(action,input,state)
      }
    }
  }
  // Forced edges form deterministic chains, even when several paths converge.
  for(const node of seen){
    if(!automatic(node.pending))continue
    const path=new Set<Seen>()
    for(let n=node;n&&automatic(n.pending);n=seen[n.next[0]]){
      if(path.has(n))throw new TransitionError('Automatic transition cycle at '+n.pending)
      if(path.size>=100)throw new TransitionError('Automatic transition limit reached at '+n.pending)
      path.add(n)
    }
  }
  inspect?.(seen,edges)
  const trace=(id:number)=>{
    const steps:Counterexample['steps']=[]
    for(let n=seen[id];n.parent>=0;n=seen[n.parent])steps.unshift({action:n.action,input:n.input})
    return steps
  }
  const holds=(test:(state:S)=>unknown,state:S)=>!!test(structuredClone(state))
  const passed:string[]=[],inconclusive:string[]=[],unexercised:string[]=[],failed:Counterexample[]=[]
  for(const [name,p] of properties){
    let bad=-1
    if(typeof p==='function')bad=seen.findIndex(n=>!holds(p,n.state))
    else{
      if(complete&&!seen.some(n=>holds(p.when,n.state))){unexercised.push(name);continue}
      // Walk backwards from every target. Unexpanded states might still lead to one.
      const back:number[][]=seen.map(()=>[])
      seen.forEach((n,id)=>{for(const to of n.next)back[to].push(id)})
      const ok=new Set<number>()
      const queue=seen.flatMap((n,id)=>!n.expanded||holds(p.reach,n.state)?[id]:[])
      for(const id of queue)ok.add(id)
      for(const id of queue)for(const from of back[id])if(!ok.has(from)){ok.add(from);queue.push(from)}
      bad=seen.findIndex((n,id)=>!ok.has(id)&&holds(p.when,n.state))
    }
    if(bad<0)(complete?passed:inconclusive).push(name)
    else failed.push({name,kind:typeof p==='function'?'always':'reach',steps:trace(bad),
      title:spec.title(structuredClone(seen[bad].state)),state:seen[bad].state})
  }
  return {passed,failed,inconclusive,unexercised,limit,states:seen.length,complete}
}
