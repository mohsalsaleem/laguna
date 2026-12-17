import {assertStep,type Assertions} from './check.js'
import {actions as choicesFor,automatic,isControl,checkpoint,key,observe,step,type Command,type Checkpoint,type Graph,type Prototype,type State} from './core.js'

export type AuthorStep=Command&Assertions&{as?:string}
export interface Plan {steps:AuthorStep[];focus?:string}
export class StepError extends Error {
  step:number
  from:string
  actions:string[]
  constructor(message:string,step:number,from:string,actions:string[]){
    super(message)
    this.step=step
    this.from=from
    this.actions=actions
  }
}

export function inspectForAgent<S extends State>(spec:Prototype<S>,graph:Graph<S>,from=graph.active){
  const node=observe(spec,graph,from)
  const choices=choicesFor(spec,node.state,node.pending)
  const actions=node.actions.map(a=>({...a,examples:structuredClone(choices[a.id].examples??[])}))
  return {...node,actions}
}

// A batch is evaluated on a private graph prefix. No project files are touched.
export function author<S extends State>(spec:Prototype<S>,base:Graph<S>,plan:Plan){
  if(!Array.isArray(plan?.steps)||!plan.steps.length)throw Error('Provide a nonempty steps array')
  const aliases=new Map<string,string>()
  type Fired={checkpoint:string}&NonNullable<Checkpoint['trigger']>
  const trace:{transitions?:Fired[];id:string;from:string;title:string;changed:string[];action?:string}[]=[]
  let graph=base
  function resolve(ref:string){
    if(typeof ref!=='string'||!ref)throw Error('Expected a checkpoint ID or $alias')
    if(!ref.startsWith('$'))return ref
    const id=aliases.get(ref.slice(1))
    if(!id)throw Error('Unknown alias '+ref)
    return id
  }
  for(const [i,item] of plan.steps.entries()){
    let from=graph.active
    let actions:string[]=[]
    try{
      if(!item||typeof item!=='object'||Array.isArray(item))throw Error('Expected a step object')
      for(const field of Object.keys(item)){
        if(!['action','actor','event','outcome','advance','from','input','fork','expect','expectScreen','expectUnchanged','expectAvailable','expectUnavailable','as'].includes(field))throw Error('Unknown step field '+field)
      }
      if(item.from!==undefined)from=resolve(item.from)
      const before=observe(spec,graph,from)
      actions=before.actions.map(a=>a.id)
      if(item.fork!==undefined&&typeof item.fork!=='boolean')throw Error('fork must be boolean')
      if(item.as!==undefined&&(typeof item.as!=='string'||!/^[a-zA-Z][\w-]*$/.test(item.as)||aliases.has(item.as)))
        throw Error('Invalid or duplicate alias '+String(item.as))
      if(item.outcome!==undefined||item.event!==undefined||item.advance!==undefined||item.actor!==undefined&&!item.action){
        graph=step(spec,graph,{...item,from})
      }else if(item.action!==undefined){
        if(item.actor!==undefined&&(!spec.actors||isControl(item.action)))throw Error('Actors perform ordinary actions only')
        if(item.actor!==undefined&&item.actor!==before.state.actor){
          graph=step(spec,graph,{from,actor:item.actor})
          from=graph.active
          actions=observe(spec,graph,from).actions.map(a=>a.id)
        }
        const choice=observe(spec,graph,from).actions.find(a=>a.id===item.action)
        if(!choice)throw Error('Unavailable action '+String(item.action))
        if(before.outcomes&&!Object.hasOwn(item,'input'))throw Error('Choose a named outcome')
        const input=Object.hasOwn(item,'input')?item.input:choice.input
        graph=step(spec,graph,{from,action:choice.id,input,fork:item.fork})
      }else{
        if('input' in item||'fork' in item)throw Error('input and fork require an action')
        if(!item.from&&!item.as&&!item.expect)throw Error('Empty step')
        graph=step(spec,graph,{from})
      }
      const node=checkpoint(graph)
      assertStep(spec,graph,before.state,item)
      if(item.as)aliases.set(item.as,node.id)
      const fields=new Set([...Object.keys(before.state),...Object.keys(node.state)])
      const changed=[...fields].filter(k=>!Object.hasOwn(before.state,k)||!Object.hasOwn(node.state,k)||
        key(before.state[k])!==key(node.state[k]))
      const transitions:Fired[]=[]
      if(spec.transitions)for(let n=node;n.id!==before.id&&n.parent;n=checkpoint(graph,n.parent)){
        if(n.trigger)transitions.unshift({checkpoint:n.id,...n.trigger})
      }
      trace.push({id:node.id,from,action:item.action??(node.id!==from?node.action:undefined),
        title:spec.title(structuredClone(node.state)),changed,...(transitions.length?{transitions}:{})})
    }catch(e){
      throw new StepError(e instanceof Error?e.message:String(e),i+1,from,actions)
    }
  }
  if(plan.focus!==undefined)graph=step(spec,graph,{from:resolve(plan.focus)})
  const added=graph.nodes.length-base.nodes.length
  const result={trace,aliases:Object.fromEntries(aliases),added,checkpoints:graph.nodes.length,
    refreshAtlas:!!graph.review&&added>0,current:inspectForAgent(spec,graph)}
  return {graph,result}
}

// Convert a reviewed branch to a portable scenario without storing runtime IDs.
export function captureScenario(graph:Graph,name:string,fields:string[],from=graph.active){
  if(typeof name!=='string'||!name.trim())throw Error('Provide a scenario name')
  if(!Array.isArray(fields)||!fields.length)throw Error('List the state fields to assert')
  let node=checkpoint(graph,from)
  if(automatic(node.pending))throw Error('Capture a settled checkpoint after automatic transitions')
  const state=node.state
  const expect=Object.fromEntries(fields.map(field=>{
    if(typeof field!=='string'||!Object.hasOwn(state,field))throw Error('Unknown state field '+String(field))
    return [field,structuredClone(state[field])]
  })) as State
  const steps:Command[]=[]
  const seen=new Set<string>()
  while(node.parent){
    if(seen.has(node.id)||!node.action)throw Error('Invalid recorded path at '+node.id)
    seen.add(node.id)
    if(node.trigger&&node.action.startsWith('@outcome:'))steps.push({outcome:String(node.input)})
    else if(!node.trigger||!automatic(node.action))steps.push({action:node.action,input:structuredClone(node.input??null)})
    node=checkpoint(graph,node.parent)
  }
  if(!steps.length)throw Error('Choose a checkpoint after an action')
  return {name:name.trim(),steps:steps.reverse(),expect}
}
