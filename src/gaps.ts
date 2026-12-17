// Inspect the verifier's exact graph. Atlas grouping and saved manual branches
// must not cause a missing scenario or a false claim of recovery.
import {createHash} from 'node:crypto'
import {automatic,key,actions,start,step,checkpoint,type Prototype,type Command,type State} from './core.js'
import {evaluate,replay,type Scenario} from './check.js'
import {assessment,coverage,type ProductSpec} from './coverage.js'
import type {Example,SearchNode,SearchEdge} from './verify.js'

type Level='failure'|'evidence'|'review'|'inconclusive'
interface Gap {
  id:string;kind:string;level:Level;message:string;next:string
  state?:State;steps?:Command[];scenario?:Scenario
}
function analyze(spec:Prototype,cases:Scenario[],product?:ProductSpec,limit=5000,explain?:string){
  let nodes:SearchNode[]=[],edges:SearchEdge[]=[]
  const covered=new Set<Example>()
  const results=evaluate(spec,cases,limit,(n,e)=>{nodes=n;edges=e},covered)
  const verification=results.properties!
  const found=new Map<string,Gap>()
  function add(kind:string,level:Level,subject:string,message:string,next:string){
    const id='GAP-'+createHash('sha256').update(JSON.stringify([kind,subject])).digest('hex').slice(0,12)
    const gap:Gap={id,kind,level,message,next}
    if(found.has(id))return
    found.set(id,gap)
    return id===explain?gap:undefined
  }
  // Only materialize potentially long paths for a requested explanation.
  function path(id:number){
    const steps:Command[]=[]
    for(let n=nodes[id];n.parent>=0;n=nodes[n.parent]){
      if(spec.transitions&&automatic(n.action))continue
      steps.push(n.action.startsWith('@outcome:')&&spec.transitions?
        {outcome:String(n.input)}:{action:n.action,input:n.input})
    }
    return steps.reverse()
  }
  function evidence(gap:Gap|undefined,id:number){
    if(gap){gap.state=nodes[id].state;gap.steps=path(id)}
  }
  for(const failure of results.failed){
    const gap=add('scenario','failure',failure.name,failure.message,'Correct the scenario or the model, then replay it.')
    if(gap)gap.scenario=cases.find(c=>c.name===failure.name)
  }
  for(const f of verification.failed){
    const gap=add(f.kind==='reach'?'recovery':'invariant','failure',f.name,
      f.name+' failed at '+f.title,f.kind==='reach'?'Restore a route to the required state.':'Inspect the violating transition.')
    if(gap){
      gap.state=f.state
      gap.steps=f.steps.filter(s=>!spec.transitions||!automatic(s.action))
    }
  }
  for(const name of verification.unexercised)
    add('property','evidence',name,name+' never applied.','Add an input or scenario that exercises the precondition.')
  if(product)for(const r of coverage(product,results).requirements){
    if(r.status==='covered')continue
    const missing=r.evidence.filter(e=>e.status!=='passed').map(e=>e.name+' ('+e.status+')')
    const failed=r.evidence.some(e=>e.status==='failed')
    add('requirement',r.status==='inconclusive'?'inconclusive':'evidence',r.id,
      r.id+' '+r.description+' — '+(missing.join(', ')||'no linked checks'),
      failed?'Resolve the linked failure and rerun the requirement.':'Link a passing scenario or property in spec.json.')
  }
  if(!verification.complete)add('limit','inconclusive','search','Search stopped at the state limit.','Increase --limit before ruling out behavior.')
  // Work backwards from all known exits. An unexpanded frontier could also
  // lead to an exit, so never call a state trapped just because we hit a limit.
  const back=nodes.map(()=>[] as number[])
  for(const e of edges)back[e.to].push(e.from)
  function canExit(test?: (state:State)=>boolean){
    if(!test)return
    const ok=nodes.map(n=>!n.expanded||!test(structuredClone(n.state)))
    const queue=ok.flatMap((yes,i)=>yes?[i]:[])
    for(const to of queue)for(const from of back[to])if(!ok[from]){
      ok[from]=true
      queue.push(from)
    }
    return ok
  }
  const resolved=canExit(spec.waiting),recovered=canExit(spec.failure)
  for(const [i,n] of nodes.entries()){
    if(!n.expanded||automatic(n.pending))continue
    if((!resolved||resolved[i])&&(!recovered||recovered[i])&&n.next.some(to=>to!==i))continue
    const title=spec.title(structuredClone(n.state))
    if(resolved&&!resolved[i]){
      evidence(add('waiting','review',title,title+' has no sampled path out of waiting.','Model completion, timeout or cancellation.'),i)
    }else if(recovered&&!recovered[i]){
      evidence(add('retry','review',title,title+' has no sampled recovery path.','Provide a retry, correction or safe exit.'),i)
    }else if(!spec.terminal?.(structuredClone(n.state))){
      const offered=Object.keys(actions(spec,n.state,n.pending))
      const issue=n.next.length?' has only self-loops.':offered.length?' refused every sampled input.':' has no available action.'
      evidence(add('ending','review',title,title+issue,
        offered.length?'Add a valid example input.':'Provide a way forward or back, or mark an intentional terminal state.'),i)
    }
  }
  const byAction=new Map<string,SearchEdge[]>()
  for(const e of edges){
    const list=byAction.get(e.action)??[]
    list.push(e)
    byAction.set(e.action,list)
  }
  for(const [id,t] of Object.entries(spec.transitions??{})){
    const action=t.outcomes?'@outcome:'+id:t.on==='action'?id:t.on==='event'?'@event:'+id:'@auto:'+id
    const seen=byAction.get(action)??[]
    if(!seen.length)add('transition',verification.complete?'review':'inconclusive',id,
      id+' never fired in the sampled graph.','Check its guard and supply an enabling input.')
    if(!t.outcomes)continue
    const names=Object.keys(t.outcomes)
    if(names.length===1||spec.failure&&seen.length&&verification.complete&&!seen.some(e=>spec.failure!(structuredClone(nodes[e.to].state)))){
      const reason=names.length===1?' declares only one outcome.':' has no observed outcome entering a failure state.'
      add('alternative','review',id,id+reason,'Consider failure, cancellation or retry if applicable.')
    }
    for(const outcome of names){
      const matches=seen.filter(e=>e.input===outcome)
      if(matches.some(e=>e.example&&covered.has(e.example)))continue
      const gap=add('outcome','evidence',key([id,outcome]),id+' / '+outcome+' has no passing scenario.',
        matches.length?'Review the suggested scenario and assert the intended result.':'Make the outcome reachable and add a scenario.')
      if(gap&&matches.length){
        const steps=[...path(matches[0].from),{outcome}]
        let g=start(spec,false)
        for(const command of steps)g=step(spec,g,command)
        const expect=checkpoint(g).state
        gap.steps=steps
        gap.state=expect
        if(Object.keys(expect).length){
          const base=id+' / '+outcome
          let name=base
          for(let n=2;cases.some(c=>(c.id??c.name)===name||c.name===name);n++)name=base+' ('+n+')'
          const scenario={name,steps,expect}
          replay(spec,start(spec,false),scenario)
          gap.scenario=scenario
        }
      }
    }
  }
  const items=[...found.values()]
  if(explain!==undefined&&!found.has(explain))throw Error('Unknown gap '+explain+'. Run gaps with the same inputs and limit.')
  const status=items.some(g=>g.level==='failure')?'failed':items.some(g=>g.level!=='review')?'inconclusive':'passed'
  const report={status,complete:verification.complete,states:nodes.length,limit,
    ...(explain===undefined?{gaps:items}:{gap:found.get(explain)})}
  return {report,results}
}

export function gaps(spec:Prototype,cases:Scenario[],product?:ProductSpec,limit?:number,explain?:string){
  return analyze(spec,cases,product,limit,explain).report
}

export function checkGaps(...args:Parameters<typeof assessment>){
  const [spec,view,cases,product,limit,rendered]=args
  const {report,results}=analyze(spec,cases,product,limit)
  const check=assessment(spec,view,cases,product,limit,rendered,results)
  if(report.status==='inconclusive'&&check.status==='passed')check.status='inconclusive'
  return {...check,behavior:report}
}
