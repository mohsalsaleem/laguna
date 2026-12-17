import {actions as choicesFor} from './core.js'
import {checkpoint,json,key,pointKey,recordedStep} from './core.js'
import type {Checkpoint,Finding,Goal,GoalResult,Graph,Json,Prototype,State} from './core.js'

// Follow exact states even when the atlas groups screens. Existing scenario
// inputs are local to their checkpoint. Never transplant a form to another flow.
export function pursue(spec:Prototype,source:Graph,request:Goal){
  if(!request||typeof request!=='object')throw Error('Invalid goal')
  const {name,expect,from='s1',limit=150}=request
  if(typeof name!=='string'||!name.trim()||typeof from!=='string'||
    !expect||typeof expect!=='object'||Array.isArray(expect)||!Object.keys(expect).length||
    Object.keys(request).some(k=>!['name','expect','from','limit'].includes(k)))
    throw Error('A goal needs a name and non-empty expect object, with optional from and limit')
  if(!Number.isInteger(limit)||limit<1||limit>500)throw Error('Goal limit must be 1–500')
  json(expect)
  const fields=Object.entries(expect).map(([k,v])=>[k,key(v)])
  const matches=(s:State)=>fields.every(([k,v])=>Object.hasOwn(s,k)&&key(s[k])===v)
  const observed=new Map<string,typeof source.nodes>()
  for(const n of source.nodes)if(n.parent){
    const children=observed.get(n.parent)??[]
    children.push(n)
    observed.set(n.parent,children)
  }
  const queue=[{id:from,depth:0}]
  const seen=new Set<string>()
  let g=source,attempts=0
  const blocked:{from:string;action:string}[]=[]
  function finish(status:GoalResult['status'],at=from,steps=0){
    const path=[at]
    while(path.length<=steps)path.push(checkpoint(g,path.at(-1)!).parent!)
    const goal:GoalResult={request,status,at,path:path.reverse(),steps,attempts,rejected:blocked.length}
    return {g,goal,blocked}
  }
  if(matches(checkpoint(g,from).state))return finish('found')
  // Reuse the shortest recorded suffix before spending any action budget.
  const recorded=queue.slice()
  for(const {id,depth} of recorded){
    for(const child of observed.get(id)??[]){
      if(matches(child.state))return finish('found',child.id,depth+1)
      recorded.push({id:child.id,depth:depth+1})
    }
  }
  for(let i=0;i<queue.length;i++){
    const {id,depth}=queue[i]
    const n=checkpoint(g,id)
    const hash=pointKey(n)
    if(seen.has(hash))continue
    seen.add(hash)
    const actions=choicesFor(spec,n.state,n.pending)
    const samples=new Map<string,{action:string;input:Json}>()
    function add(action:string,input:Json=null){
      samples.set(key([action,input]),{action,input})
    }
    for(const [action,a] of Object.entries(actions)){
      add(action,a.input)
      for(const sample of a.examples??[])add(action,sample)
    }
    for(const child of observed.get(id)??[])add(child.action!,child.input)
    for(const command of samples.values()){
      if(attempts>=limit)return finish('limited')
      attempts++
      try{g=recordedStep(spec,g,id,command.action,command.input)}
      catch{blocked.push({from:id,action:command.action});continue}
      if(matches(checkpoint(g).state))return finish('found',g.active,depth+1)
      queue.push({id:g.active,depth:depth+1})
    }
  }
  return finish('unseen')
}

// Questions for the designer, drawn from the shape of the explored graph and the model's
// declared properties. No wording in titles or labels is interpreted. A terminal screen or
// an idempotent action may be intentional. Keep one example per pattern rather than every fork.
export function audit(spec:Prototype,g:Graph,errors:{from:string;action:string}[],goal?:GoalResult){
  const issues=new Map<string,Finding>()
  const add=(at:string,kind:Finding['kind'],question:string)=>{
    const signature=key([kind,question])
    if(issues.size<24&&!issues.has(signature))issues.set(signature,{at,kind,question})
  }
  for(const e of errors)add(e.from,'blocked','“'+e.action+'” rejected a sample. How should someone recover?')
  // Checkpoints with equal states are one place. Exploration expands only one of them.
  const place=new Map<string,{ids:string[];next:Set<string>;open:boolean;ends:boolean}>()
  const placeOf=new Map<string,string>()
  const offers=(n:Checkpoint)=>Object.values(choicesFor(spec,n.state,n.pending))
  for(const n of g.nodes){
    const hash=pointKey(n)
    placeOf.set(n.id,hash)
    if(!place.has(hash))place.set(hash,{ids:[],next:new Set(),open:true,ends:!offers(n).length})
    place.get(hash)!.ids.push(n.id)
  }
  for(const n of g.nodes)if(n.parent){
    const from=place.get(placeOf.get(n.parent)!)!
    from.next.add(placeOf.get(n.id)!)
    from.open=false
  }
  // Places reachable from a checkpoint, and whether every one of them was explored.
  const reaches=new Map<string,{seen:Set<string>;explored:boolean}>()
  function reach(id:string){
    const start=placeOf.get(id)!
    let found=reaches.get(start)
    if(found)return found
    const seen=new Set([start]),queue=[start]
    let explored=true
    for(const hash of queue){
      const at=place.get(hash)!
      if(at.open&&!at.ends)explored=false
      for(const to of at.next)if(!seen.has(to)){seen.add(to);queue.push(to)}
    }
    reaches.set(start,found={seen,explored})
    return found
  }
  const titleOf=(id:string)=>spec.title(checkpoint(g,id).state)
  // A declared {when, reach} property marks the states people must be able to recover from.
  for(const [name,p] of Object.entries(spec.properties??{})){
    if(typeof p==='function')continue
    const asked=new Set<string>()
    for(const n of g.nodes){
      if(issues.size>=24)break
      const title=spec.title(n.state)
      if(asked.has(title)||!p.when(structuredClone(n.state)))continue
      asked.add(title)
      const {seen,explored}=reach(n.id)
      const target=[...seen].find(hash=>p.reach(structuredClone(checkpoint(g,place.get(hash)!.ids[0]).state)))
      if(target){
        // Name the first step of a shortest path so the reviewer can follow it.
        const first=g.nodes.find(c=>c.parent&&placeOf.get(c.parent)===placeOf.get(n.id)&&reach(c.id).seen.has(target))
        add(n.id,'recovery','At “'+title+'”, “'+name+'” holds'+(first?' through “'+first.label+'”':'')+'. Does that path keep people’s progress?')
      }else if(explored)add(n.id,'recovery','At “'+title+'”, no explored path satisfies “'+name+'”. What should people do here?')
    }
  }
  const root=placeOf.get(g.nodes[0].id)!
  for(const n of g.nodes){
    if(issues.size>=24)break
    const title=spec.title(n.state)
    const actions=offers(n)
    if(!actions.length&&!(goal?.status==='found'&&goal.at===n.id))
      add(n.id,'ending',title+' has no next action. Should there be a way back?')
    const labels=new Set<string>()
    for(const a of actions){
      const label=a.label.trim().toLowerCase()
      if(labels.has(label))add(n.id,'labels',title+' offers multiple “'+a.label+'” actions. Can people tell them apart?')
      labels.add(label)
    }
    if(!n.parent)continue
    const p=checkpoint(g,n.parent)
    // The same action from the same place ended somewhere else for another input. An outcome
    // that leads straight back to where it was taken, when another does not, is a setback.
    const back=(id:string)=>place.get(placeOf.get(id)!)!.next.has(placeOf.get(n.parent!)!)
    const sibling=g.nodes.find(o=>o.parent===n.parent&&o.action===n.action&&o.id!==n.id&&
      placeOf.get(o.id)!==placeOf.get(n.id)&&!back(o.id)&&!place.get(placeOf.get(o.id)!)!.open)
    if(sibling&&back(n.id)&&placeOf.get(n.id)!==placeOf.get(n.parent))
      add(n.id,'recovery','“'+n.label+'” can end at “'+title+'” or “'+titleOf(sibling.id)+'”. From “'+title+'”, can people recover without losing progress?')
    if(pointKey(p)===pointKey(n)){
      if(Object.values(n.state).includes(n.label??null))continue
      add(n.id,'unchanged','“'+n.label+'” leaves the state unchanged. Should it be disabled or give feedback?')
    }else if(p.parent&&actions.length===1&&pointKey(checkpoint(g,p.parent))===pointKey(n)){
      add(n.id,'return','“'+p.label+'” then “'+n.label+'” returns to the same state. Can someone get out of this loop?')
    }
    // Entering a region with no ending and no way back to the start.
    const {seen,explored}=reach(n.id)
    if(explored&&!seen.has(root)&&![...seen].some(hash=>place.get(hash)!.ends)&&reach(n.parent).seen.has(root))
      add(n.id,'return','After “'+n.label+'” there is no ending and no way back to the start. Is “'+title+'” meant to be final?')
  }
  return [...issues.values()]
}
