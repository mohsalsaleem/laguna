import {existsSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {evaluate,validate,type Scenario} from './check.js'
import type {Prototype} from './core.js'
import type {View} from './sdk.js'
import type {ViewReport} from './rendered.js'

interface Requirement {id:string;description:string;scenarios?:string[];properties?:string[]}
interface Decision {id:string;question:string;answer?:string}
export interface ProductSpec {
  requirements:Requirement[]
  decisions?:Decision[]
  actors?:string[]
  entities?:string[]
}

const text=(s:unknown)=>typeof s==='string'&&s.trim().length>0
function keys(value:object,allowed:string[]){
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Expected object in spec.json')
  for(const k of Object.keys(value))if(!allowed.includes(k))throw Error('Unknown spec.json field '+k)
}
function names(list?:string[]){
  if(list!==undefined&&(!Array.isArray(list)||!list.every(text)||new Set(list).size!==list.length))
    throw Error('Expected distinct nonempty names in spec.json')
}
export function requirements(project:string):ProductSpec|undefined{
  const path=join(project,'spec.json')
  if(!existsSync(path))return
  const product:ProductSpec=JSON.parse(readFileSync(path,'utf8'))
  keys(product,['requirements','decisions','actors','entities'])
  names(product.actors)
  names(product.entities)
  if(!Array.isArray(product.requirements)||product.decisions!==undefined&&!Array.isArray(product.decisions))
    throw Error('Expected requirements and optional decisions arrays in spec.json')
  const ids=new Set<string>()
  function identify(id:string){
    if(!text(id)||id.trim()!==id||ids.has(id))throw Error('Missing or duplicate spec.json ID '+id)
    ids.add(id)
  }
  for(const r of product.requirements){
    keys(r,['id','description','scenarios','properties'])
    identify(r.id)
    if(!text(r.description))throw Error('Missing description for '+r.id)
    names(r.scenarios)
    names(r.properties)
  }
  for(const d of product.decisions??[]){
    keys(d,['id','question','answer'])
    identify(d.id)
    if(!text(d.question)||d.answer!==undefined&&!text(d.answer))throw Error('Invalid decision '+d.id)
  }
  return product
}

type Outcome='passed'|'failed'|'missing'|'inconclusive'|'unexercised'
type Results=ReturnType<typeof evaluate>
export function coverage(product:ProductSpec,results:Results,view?:ViewReport){
  const scenarios=new Map<string,Outcome>(),properties=new Map<string,Outcome>()
  for(const name of results.passed)scenarios.set(name,'passed')
  for(const f of results.failed)scenarios.set(f.name,'failed')
  if(view&&'failed' in view)for(const f of view.failed)scenarios.set(f.name,'failed')
  if(view&&'skipped' in view)for(const name of results.passed)scenarios.set(name,'inconclusive')
  const p=results.properties
  if(p){
    for(const status of ['passed','inconclusive','unexercised'] as const)
      for(const name of p[status])properties.set(name,status)
    for(const f of p.failed)properties.set(f.name,'failed')
  }
  const counts={covered:0,missing:0,partial:0,failed:0,inconclusive:0,unexercised:0}
  const requirements=product.requirements.map(r=>{
    const evidence=[
      ...(r.scenarios??[]).map(name=>({kind:'scenario',name,status:scenarios.get(name)??'missing'})),
      ...(r.properties??[]).map(name=>({kind:'property',name,status:properties.get(name)??'missing'}))
    ]
    const outcomes=new Set(evidence.map(e=>e.status))
    const status=!outcomes.size?'missing':outcomes.has('failed')?'failed':
      outcomes.size>1?'partial':outcomes.has('passed')?'covered':outcomes.has('missing')?'missing':
      outcomes.has('inconclusive')?'inconclusive':'unexercised'
    counts[status]++
    return {id:r.id,description:r.description,status,evidence}
  })
  const unresolved=(product.decisions??[]).filter(d=>!d.answer)
  return {total:requirements.length,counts,requirements,unresolved}
}

// Coverage and exports run the model only. A full check also incorporates browser evidence.
export function assessment(spec:Prototype,view:View,cases:Scenario[],product?:ProductSpec,limit=5000,rendered?:ViewReport,verified?:Results){
  if(!Number.isSafeInteger(limit)||limit<1)throw Error('Expected a positive verification limit')
  if(!Array.isArray(cases))throw Error('Expected an array of scenarios')
  const seed=cases.length?validate(spec,view,cases):undefined
  const results=verified??evaluate(spec,cases,limit)
  const {passed,failed,properties}=results
  const report=product?coverage(product,results,rendered):undefined
  const failure=!!(failed.length||properties?.failed.length||rendered&&'failed' in rendered&&rendered.failed.length)
  const incomplete=!!(spec.transitions&&properties&&!properties.complete||properties?.inconclusive.length||properties?.unexercised.length||
    rendered&&'skipped' in rendered||report&&(report.total!==report.counts.covered||report.unresolved.length))
  return {passed,failed,properties,coverage:report,view:rendered,
    checkpoints:seed?.nodes.length,selected:seed?.active,
    status:failure?'failed':incomplete||!cases.length&&!Object.keys(spec.properties??{}).length?'inconclusive':'passed'}
}
export type Assessment=ReturnType<typeof assessment>
