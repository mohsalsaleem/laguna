import {themeCSS} from './kits.js'
import {start,step,settle,observe,key,json,checkpoint} from './core.js'
import type {Command,State,Prototype,Graph} from './core.js'
import type {View} from './sdk.js'
import {verify,type Example,type InspectSearch} from './verify.js'

export interface Assertions {
  expect?:State
  expectAvailable?:string[]
  expectUnavailable?:string[]
  expectUnchanged?:string[]
  expectScreen?:string
}
export interface Scenario {id?:string;name:string;steps:(Command&Assertions)[];expect:State}

function validateAssertions(a:Assertions){
  if(a.expect!==undefined&&(!a.expect||typeof a.expect!=='object'||Array.isArray(a.expect)||!Object.keys(a.expect).length))
    throw Error('Expected nonempty state fields')
  for(const list of [a.expectAvailable,a.expectUnavailable,a.expectUnchanged]){
    if(list!==undefined&&(!Array.isArray(list)||!list.length||list.some(s=>typeof s!=='string'||!s.trim())))
      throw Error('Expected a nonempty list of names')
  }
  if(a.expectScreen!==undefined&&(typeof a.expectScreen!=='string'||!a.expectScreen.trim()))throw Error('Expected a screen title')
}
export function validate(spec:Prototype,view:View,scenarios:Scenario[]){
  if(typeof view.render!=='function'||(view.css!==undefined&&typeof view.css!=='string'))
    throw Error('View must export render and optional string css')
  themeCSS(view.theme)
  const seed=start(spec)
  for(const node of seed.nodes){
    const n=observe(spec,seed,node.id)
    if(typeof n.title!=='string'||!n.title.trim())throw Error('Missing title at '+n.id)
  }
  if(!Array.isArray(scenarios)||!scenarios.length)throw Error('Provide at least one scenario')
  const names=new Set<string>(),ids=new Set<string>()
  scenarios.forEach(({id,name,steps,expect},index)=>{
    if(typeof name!=='string'||!name.trim()||!Array.isArray(steps)||!steps.length||!expect)
      throw Error('Scenario '+(index+1)+' needs a name, steps and expected fields')
    if(names.has(name))throw Error('Duplicate scenario '+name)
    if(id!==undefined&&(typeof id!=='string'||!id.trim()||id!==id.trim())||ids.has(id??name))
      throw Error('Invalid or duplicate scenario ID '+(id??name))
    ids.add(id??name)
    names.add(name)
    validateAssertions({expect})
  })
  return seed
}
function fields(state:State,expected:State){
  for(const [field,value] of Object.entries(expected)){
    if(!Object.hasOwn(state,field)||key(state[field])!==key(value))
      throw Error('expected '+field+' = '+json(value)+', got '+JSON.stringify(state[field]))
  }
}
export function assertStep<S extends State>(spec:Prototype<S>,g:Graph<S>,before:S,item:Assertions){
  validateAssertions(item)
  const {expect,expectAvailable,expectUnavailable,expectScreen,expectUnchanged}=item
  const {state}=checkpoint(g)
  if(expect)fields(state,expect)
  for(const k of expectUnchanged??[]){
    if(!Object.hasOwn(before,k))throw Error('Unknown previous field '+k)
    fields(state,{[k]:before[k]})
  }
  if(expectAvailable||expectUnavailable||expectScreen){
    const n=observe(spec,g)
    if(expectScreen&&n.title!==expectScreen)throw Error('expected screen '+expectScreen+', got '+n.title)
    const actions=new Set(n.actions.map(a=>a.id))
    for(const id of expectAvailable??[])if(!actions.has(id))throw Error('expected available action '+id)
    for(const id of expectUnavailable??[])if(actions.has(id))throw Error('expected unavailable action '+id)
  }
}
export function replay(spec:Prototype,g:Graph,c:Scenario,examples?:Example[],ends?:string[]){
  let from=g.nodes[0].id
  function collect(){
    if(examples)for(let n=checkpoint(g);n.id!==from;){
      const parent=checkpoint(g,n.parent!)
      examples.push({before:parent.state,beforePending:parent.pending,action:n.action!,input:n.input??null,state:n.state})
      n=parent
    }
  }
  g=settle(spec,step(spec,g,{from}))
  collect()
  from=g.active
  for(const [i,item] of c.steps.entries()){
    try{
      const {action,input,actor,event,outcome,advance}=item
      if(action===undefined&&actor===undefined&&event===undefined&&outcome===undefined&&advance===undefined)throw Error('Missing action')
      for(const k of Object.keys(item))if(!['action','actor','event','outcome','advance','input','expect','expectAvailable','expectUnavailable','expectScreen','expectUnchanged'].includes(k))
        throw Error('Unknown step field '+k)
      const before=checkpoint(g,from).state
      g=step(spec,g,{from,actor,event,outcome,advance,action,input})
      collect()
      from=g.active
      ends?.push(from)
      assertStep(spec,g,before,item)
    }catch(e){throw Error(c.name+' step '+(i+1)+': '+e.message)}
  }
  try{fields(checkpoint(g).state,c.expect)}catch(e){throw Error(c.name+': '+e.message)}
  return g
}

// Collect independent failures so coverage can still explain the other requirements.
export function evaluate(spec:Prototype,scenarios:Scenario[],limit=5000,inspect?:InspectSearch,covered?:Set<Example>){
  const passed:string[]=[],failed:{name:string;message:string}[]=[],examples:Example[]=[]
  for(const c of scenarios){
    const offset=examples.length
    try{
      replay(spec,start(spec,false),c,examples)
      passed.push(c.name)
      if(covered)for(let i=offset;i<examples.length;i++)covered.add(examples[i])
    }
    catch(e){failed.push({name:c.name,message:e.message})}
  }
  const properties=verify(spec,limit,examples,inspect)
  return {passed,failed,properties}
}
export function check(spec:Prototype,view:View,scenarios:Scenario[]){
  const seed=validate(spec,view,scenarios)
  const {passed,failed,properties}=evaluate(spec,scenarios)
  if(failed.length)throw Error(failed[0].message)
  return {passed,checkpoints:seed.nodes.length,selected:seed.active,...(properties?{properties}:{})}
}
