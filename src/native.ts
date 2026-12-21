// Compile the public journey interchange format once. Native targets bind only
// product actions and observations, never the prototype's implementation.
import {readFileSync,writeFileSync,existsSync,copyFileSync} from 'node:fs'
import {join} from 'node:path'
import {key as canonical} from './core.js'

type RecordValue=Record<string,unknown>
function object(value:unknown,where:string):RecordValue{
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Expected object at '+where)
  return value as RecordValue
}
function name(value:unknown,where:string){
  if(typeof value!=='string'||!value.trim())throw Error('Expected nonempty string at '+where)
  return value
}
function ids(value:unknown,where:string):string[]{
  if(!Array.isArray(value))throw Error('Expected array at '+where)
  const list=value.map(v=>name(v,where))
  if(new Set(list).size!==list.length)throw Error('Duplicate ID at '+where)
  return list
}
function known(value:RecordValue,keys:string,where:string){
  for(const key of Object.keys(value))if(!keys.split(' ').includes(key))throw Error('Unsupported '+key+' at '+where)
}

export function nativePlan(input:unknown,strict=false,conformance=false){
  const file=object(input,'file')
  known(file,'laguna name start journeys strict conformance','file')
  if(file.laguna!=='journeys'||!Array.isArray(file.journeys)||!file.journeys.length)throw Error('Expected a nonempty laguna.journeys.json')
  for(const flag of ['strict','conformance'])if(flag in file&&typeof file[flag]!=='boolean')throw Error('Invalid '+flag)
  const names=new Set<string>(),unverified=new Set<string>()
  const journeys=file.journeys.map((raw,index)=>{
    const journey=object(raw,'journey '+index)
    known(journey,'name kind steps expect','journey '+index)
    const title=name(journey.name,'journey '+index)
    if(names.has(title))throw Error('Duplicate journey '+title)
    names.add(title)
    if(!Array.isArray(journey.steps)||!journey.steps.length)throw Error('Missing steps for '+title)
    const count=journey.steps.length
    // Unchanged requires an observation on BOTH sides of the action.
    const steps=journey.steps
    let previous:RecordValue={}
    const checkpoints=[file.start,...journey.steps].map((entry,i)=>{
      const where=title+' step '+i
      const step=object(entry,where)
      known(step,'title state actionIds expect expectAvailable expectUnavailable expectScreen expectUnchanged'+
        (i?' action label input simulation':''),where)
      const screen=name(step.title,where)
      if('expectScreen' in step&&step.expectScreen!==screen)throw Error('Conflicting screen at '+where)
      if('simulation' in step&&typeof step.simulation!=='boolean')throw Error('Invalid simulation at '+where)
      const state='state' in step?object(step.state,where):{}
      const fields=new Map<string,string>()
      function requireValue(key:string,value:unknown){
        const json=canonical(value)
        if(fields.has(key)&&fields.get(key)!==json)throw Error('Conflicting '+key+' at '+where)
        fields.set(key,json)
      }
      if(strict||file.strict)for(const [key,value] of Object.entries(state))requireValue(key,value)
      for(const key of 'expectUnchanged' in step?ids(step.expectUnchanged,where):[]){
        if(!Object.hasOwn(previous,key))throw Error('Missing previous '+key+' at '+where)
        requireValue(key,previous[key])
      }
      for(const assertion of [step.expect,i===count?journey.expect:undefined]){
        if(assertion!==undefined)for(const [key,value] of Object.entries(object(assertion,where)))requireValue(key,value)
      }
      const next=i<count?object(steps[i],title+' step '+(i+1)):{}
      for(const key of 'expectUnchanged' in next?ids(next.expectUnchanged,where):[]){
        if(!Object.hasOwn(state,key))throw Error('Missing previous '+key+' at '+where)
        requireValue(key,state[key])
      }
      for(const key of Object.keys(state))if(!fields.has(key))unverified.add(key)
      previous=state
      const available='expectAvailable' in step?ids(step.expectAvailable,where):[]
      const unavailable='expectUnavailable' in step?ids(step.expectUnavailable,where):[]
      const actions='actionIds' in step||conformance||file.conformance?ids(step.actionIds,where+' actionIds'):undefined
      if(available.some(id=>unavailable.includes(id)||actions&&!actions.includes(id))||unavailable.some(id=>actions?.includes(id)))
        throw Error('Conflicting actions at '+where)
      return {screen,...(i?{action:name(step.action,where),input:JSON.stringify(step.input??null),simulation:step.simulation===true}:{}),
        available,unavailable,actions,fields:Object.fromEntries(fields)}
    })
    return {name:title,checkpoints}
  })
  return {format:'laguna.native.v1',journeys,unverified:[...unverified].sort()}
}

export function writeNative(root:string,dir:string,strict:boolean,conformance:boolean){
  const plan=nativePlan(JSON.parse(readFileSync(join(dir,'laguna.journeys.json'),'utf8')),strict,conformance)
  const runners=['LagunaRunner.swift','LagunaRunner.kt']
  for(const file of runners){
    const path=join(dir,file)
    if(existsSync(path)&&!readFileSync(path).equals(readFileSync(join(root,'templates/tests',file))))
      throw Error('Refusing to overwrite '+path+'. Move custom bindings to a separate file.')
  }
  for(const file of runners)if(!existsSync(join(dir,file)))copyFileSync(join(root,'templates/tests',file),join(dir,file))
  writeFileSync(join(dir,'laguna.native.json'),JSON.stringify(plan)+'\n')
  return {journeys:plan.journeys.length,steps:plan.journeys.reduce((n,j)=>n+j.checkpoints.length-1,0),
    unverified:plan.unverified,runners,plan:'laguna.native.json'}
}
