import {themeCSS} from './kits.js'
import {start,step,observe,key,json,checkpoint} from './core.js'
import type {Command,State,Prototype,Graph} from './core.js'
import type {View} from './sdk.js'
import {verify} from './verify.js'
export interface Scenario {name:string;steps:Command[];expect:State}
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
  scenarios.forEach(({name,steps,expect},index)=>{
    if(typeof name!=='string'||!name.trim()||!Array.isArray(steps)||!steps.length||
       !expect||typeof expect!=='object'||Array.isArray(expect)||!Object.keys(expect).length)
      throw Error('Scenario '+(index+1)+' needs a name, steps and expected fields')
  })
  return seed
}
export function replay(spec:Prototype,g:Graph,c:Scenario){
  let from=g.nodes[0].id
  for(const [i,{action,input}] of c.steps.entries()){
    try{
      if(typeof action!=='string'||!action)throw Error('Missing action')
      g=step(spec,g,{from,action,input})
      from=g.active
    }catch(e){throw Error(c.name+' step '+(i+1)+': '+e.message)}
  }
  const {state}=checkpoint(g)
  for(const [field,value] of Object.entries(c.expect)){
    if(!Object.hasOwn(state,field)||key(state[field])!==key(value))
      throw Error(c.name+': expected '+field+' = '+json(value)+', got '+JSON.stringify(state[field]))
  }
  return g
}
export function check(spec:Prototype,view:View,scenarios:Scenario[]){
  const seed=validate(spec,view,scenarios)
  const passed=scenarios.map(c=>{replay(spec,start(spec,false),c);return c.name})
  const properties=verify(spec)
  return {passed,checkpoints:seed.nodes.length,selected:seed.active,...(properties?{properties}:{})}
}
