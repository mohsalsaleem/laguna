import {actions as choicesFor} from './core.js'
import {audit,pursue} from './discovery.js'
import {key,stateKey,checkpoint,observe,step,start} from './core.js'
import type {Goal,Prototype,Graph,Journey,Review,State,Json} from './core.js'
import type {View} from './sdk.js'
import {validate,replay,type Scenario} from './check.js'

// Replay named scenarios first, sharing prefixes. Then visit each declared
// action/input once per exploration key, retaining a real checkpoint per edge.
export function atlas(spec:Prototype,view:View,cases:Scenario[]=[],source:Graph=start(spec),limit=150,request:Goal|undefined=source.review?.goal?.request):Graph & {review:Review}{
  if(!Number.isInteger(limit)||limit<1||limit>500) throw Error('Limit must be 1–500')
  if(!Array.isArray(cases)) throw Error('Expected an array of scenarios')
  if(cases.length) validate(spec,view,cases)
  let g=source
  const journeys:Journey[]=[],visited=new Set<string>(),errors:Review['errors']=[],pending=new Set<string>()
  // Same string as key([group,action,input]). The group is derived once per recorded state.
  const groups=new WeakMap<State,string>()
  const group=(state:State)=>{
    if(!spec.explorationKey)return stateKey(state)
    let k=groups.get(state)
    if(k===undefined){
      k=key([spec.explorationKey(structuredClone(state)),spec.actors?state.actor:null,spec.clock?state.now:null])
      groups.set(state,k)
    }
    return k
  }
  const signature=(state:State,action:string,input?:Json)=>'['+group(state)+','+key(action)+','+key(input??null)+']'
  const root=g.nodes[0].id
  const lookup=(id:string)=>checkpoint(g,id)
  const path=(id:string)=>{
    const ids:string[]=[]
    for(let cursor:string|null=id;cursor;cursor=lookup(cursor).parent) ids.push(cursor)
    return ids.reverse()
  }
  for(const c of cases){
    g=replay(spec,g,c)
    const ids=path(g.active)
    for(const id of ids.slice(1)){
      const n=lookup(id)
      visited.add(signature(lookup(n.parent!).state,n.action!,n.input))
    }
    journeys.push({name:c.name,ids,kind:'checked'})
  }
  const queue=[root],queued=new Set(queue)
  let attempts=0
  for(let cursor=0;cursor<queue.length;cursor++){
    const from=queue[cursor]
    const n=observe(spec,g,from)
    const recorded=lookup(from).state
    const entries=choicesFor(spec,n.state,n.pending)
    const children=new Set(n.children)
    for(const action of n.actions){
      const values=[action.input,...(entries[action.id].examples??[])]
      for(const input of values){
        const k=signature(recorded,action.id,input)
        if(visited.has(k)) continue
        if(attempts>=limit){pending.add(k);continue}
        visited.add(k)
        attempts++
        try{
          g=step(spec,g,{from,action:action.id,input})
          let child=lookup(g.active)
          while(child.parent!==from){
            const parent=lookup(child.parent!)
            visited.add(signature(parent.state,child.action!,child.input))
            child=parent
          }
          children.add(child.id)
        }catch(e){
          errors.push({from,action:action.id,input,message:e.message})
        }
      }
    }
    for(const id of children) if(!queued.has(id)){queue.push(id);queued.add(id)}
  }
  const search=request===undefined?undefined:pursue(spec,g,request)
  if(search)g=search.g
  const findings=audit(spec,g,[...errors,...(search?.blocked??[])],search?.goal)
  // Uncovered leaves include manually authored branches and discovered recoveries.
  const covered=new Set(journeys.flatMap(r=>r.ids))
  const parents=new Set(g.nodes.map(n=>n.parent))
  for(const n of g.nodes){
    if(covered.has(n.id)||parents.has(n.id)) continue
    const ids=path(n.id)
    const parent=n.parent?lookup(n.parent):null
    const name=parent?spec.title(parent.state)+' → '+n.label+' · '+spec.title(n.state):spec.title(n.state)
    journeys.push({name,ids,kind:'additional'})
  }
  const screens=new Set(g.nodes.map(n=>spec.title(n.state))).size
  const observed=new Set(g.nodes.flatMap(n=>n.trigger?[n.trigger.id]:[]))
  const rules=spec.transitions?{observed:[...observed],unseen:Object.keys(spec.transitions).filter(id=>!observed.has(id))}:undefined
  const review={findings,...(rules?{rules}:{}),...(search?{goal:search.goal}:{}),journeys,screens,attempts,limit,errors,pending:pending.size,
    grouped:!!spec.explorationKey,checked:cases.length,transitions:visited.size-errors.length}
  return {...g,active:source.active,review}
}
