import {start,step,observe,key,json} from './core.js'

export function check(spec,view,scenarios) {
  if(typeof view.render!=='function'||(view.css!==undefined&&typeof view.css!=='string'))
    throw Error('view.js must export render and optional string css')
  const seed=start(spec)
  for(const node of seed.nodes){
    const n=observe(spec,seed,node.id)
    if(typeof n.title!=='string'||!n.title.trim()) throw Error('Missing title at '+n.id)
  }
  if(!Array.isArray(scenarios)||scenarios.length<1) throw Error('Provide at least one scenario')
  const passed=scenarios.map(({name,steps,expect},index)=>{
    if(typeof name!=='string'||!name.trim()||!Array.isArray(steps)||!steps.length||
       !expect||typeof expect!=='object'||Array.isArray(expect)||!Object.keys(expect).length)
      throw Error('Scenario '+(index+1)+' needs a name, steps and expected fields')
    let graph=start(spec,false)
    for(const [i,command] of steps.entries()){
      try{
        if(typeof command?.action!=='string'||!command.action) throw Error('Missing action')
        graph=step(spec,graph,{action:command.action,input:command.input})
      }catch(e){throw Error(name+' step '+(i+1)+': '+e.message)}
    }
    const {state}=observe(spec,graph)
    for(const [field,value] of Object.entries(expect)){
      if(!Object.hasOwn(state,field)||key(state[field])!==key(value))
        throw Error(name+': expected '+field+' = '+json(value)+', got '+JSON.stringify(state[field]))
    }
    return name
  })
  return {passed,checkpoints:seed.nodes.length,selected:seed.active}
}
