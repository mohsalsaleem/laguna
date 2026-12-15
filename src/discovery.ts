import {checkpoint,json,key,stateKey,step} from './core.js'
import type {Finding,Goal,GoalResult,Graph,Json,Prototype,State} from './core.js'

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
    const hash=stateKey(n.state)
    if(seen.has(hash))continue
    seen.add(hash)
    const actions=spec.actions(structuredClone(n.state))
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
      try{g=step(spec,g,{from:id,...command})}
      catch{blocked.push({from:id,action:command.action});continue}
      if(matches(checkpoint(g).state))return finish('found',g.active,depth+1)
      queue.push({id:g.active,depth:depth+1})
    }
  }
  return finish('unseen')
}

// Questions for the designer. A terminal screen or an idempotent action
// may be intentional. Keep one example per pattern rather than every fork.
export function audit(spec:Prototype,g:Graph,errors:{from:string;action:string}[],goal?:GoalResult){
  const issues=new Map<string,Finding>()
  const add=(at:string,kind:Finding['kind'],question:string)=>{
    const signature=key([kind,question])
    if(issues.size<24&&!issues.has(signature))issues.set(signature,{at,kind,question})
  }
  for(const e of errors)add(e.from,'blocked','“'+e.action+'” rejected a sample. How should someone recover?')
  for(const n of g.nodes){
    if(issues.size>=24)break
    const title=spec.title(n.state)
    const actions=Object.values(spec.actions(structuredClone(n.state)))
    const failure=/\b(declined|timeout|timed out|denied|failed|invalid|unavailable|sold out|delayed|rejected|outside)\b/i
    const recovery=failure.test([title,n.state.phase,n.state.screen].join(' '))
    if(recovery&&actions.length){
      const options=actions.map(a=>a.label).filter(label=>/retry|switch|change|review|remove|approval|refund|use |try |escalate /i.test(label))
      if(options.length)add(n.id,'recovery','At “'+title+'”, can people recover without losing progress? Try '+options.slice(0,2).join(' or ')+'.')
    }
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
    if(stateKey(p.state)===stateKey(n.state)){
      if(Object.values(n.state).includes(n.label??null))continue
      add(n.id,'unchanged','“'+n.label+'” leaves the state unchanged. Should it be disabled or give feedback?')
    }else if(p.parent&&(recovery||actions.length===1)&&stateKey(checkpoint(g,p.parent).state)===stateKey(n.state)){
      add(n.id,'return','“'+p.label+'” then “'+n.label+'” returns to the same state. Can someone get out of this loop?')
    }
  }
  return [...issues.values()]
}
