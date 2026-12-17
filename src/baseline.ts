// Store observations and portable commands, never historical executable code.
// Parent indexes are local to this file. Cross-version replay follows commands,
// so reordered exploration and different checkpoint IDs do not affect matching.
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {existsSync,readFileSync,renameSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {atlas} from './atlas.js'
import {replay,type Scenario} from './check.js'
import {assessment,requirements as readSpec,type ProductSpec} from './coverage.js'
import {actions,key,observe,recordedStep,start,step,type Graph,type Prototype,type Json} from './core.js'
import {moduleURL,type Sources} from './project.js'
import type {ViewReport} from './rendered.js'

const file='laguna.baseline.json'
const hash=(value:string)=>createHash('sha256').update(value).digest('hex')
const identity=(c:Scenario)=>c.id??c.name
const difference=(a:string[],b:string[])=>{
  const known=new Set(b)
  return [...new Set(a.filter(x=>!known.has(x)))].sort()
}
function changes<T>(before:T[],after:T[],id:(item:T)=>string){
  const old=new Map(before.map(r=>[id(r),r])),next=new Map(after.map(r=>[id(r),r]))
  return {
    added:[...next.keys()].filter(k=>!old.has(k)),
    removed:[...old.keys()].filter(k=>!next.has(k)),
    changed:[...old.keys()].filter(k=>next.has(k)&&key(old.get(k))!==key(next.get(k)))
  }
}
function snapshot(spec:Prototype,graph:Graph,id:string){
  const {title,state,pending}=observe(spec,graph,id)
  const choices=Object.entries(actions(spec,state,pending)).map(([id,a])=>({
    id,label:a.label,input:a.input??null,examples:a.examples??[]
  }))
  return {title,state,choices}
}
type Point=ReturnType<typeof snapshot>&{parent:number;action?:string;input?:Json}
interface Baseline {
  format:'laguna-baseline-1'
  version:string
  view:string
  limit:number
  scenarios:Scenario[]
  product?:ProductSpec
  properties:{name:string;digest:string}[]
  points:Point[]
  routes:number[][]
  pending:number
  rejected:number
}
function properties(spec:Prototype){
  return Object.entries(spec.properties??{}).map(([name,p])=>({
    name,digest:hash(typeof p==='function'?String(p):key([String(p.when),String(p.reach)]))
  }))
}
function read(project:string,against?:string):Baseline{
  let data:string
  if(against!==undefined){
    if(typeof against!=='string'||!against||against.startsWith('-')||against.includes(':'))throw Error('Invalid Git revision')
    try{
      data=execFileSync('git',['show',against+':./'+file],{cwd:project,encoding:'utf8',stdio:'pipe',maxBuffer:128<<20})
    }catch{throw Error('Cannot read '+file+' at '+against+'. Commit an approved baseline in the project first.')}
  }else{
    const path=join(project,file)
    if(!existsSync(path))throw Error('No '+file+'. Run laguna baseline save first.')
    data=readFileSync(path,'utf8')
  }
  const base:Baseline=JSON.parse(data)
  if(base?.format!=='laguna-baseline-1'||!Array.isArray(base.points)||!base.points.length||
    !Array.isArray(base.scenarios)||!base.scenarios.length||base.routes?.length!==base.scenarios.length||
    base.routes.some(r=>!Array.isArray(r)||r[0]!==0||r.some(i=>!Number.isInteger(i)||!base.points[i]))||
    base.points.some((n,i)=>!Array.isArray(n?.choices)||!Number.isInteger(n.parent)||(i===0?n.parent!==-1:n.parent<0||n.parent>=i||!n.action)))
    throw Error('Invalid '+file)
  return base
}

export async function saveBaseline(project:string,code:Sources,spec:Prototype,scenarios:Scenario[],replace=false,limit=5000){
  const path=join(project,file)
  if(existsSync(path)&&!replace)throw Error(file+' exists. Review laguna diff before using --replace.')
  if(!scenarios.length)throw Error('A baseline needs at least one scenario')
  const view=await import(moduleURL(code.view)),product=readSpec(project)
  const report=assessment(spec,view,scenarios,product,limit)
  if(report.status!=='passed')throw Error('Cannot approve '+report.status+' model checks. Run laguna coverage --strict for details.')
  const g=atlas(spec,view,scenarios,start(spec,false),500)
  const indexes=new Map(g.nodes.map((n,i)=>[n.id,i]))
  const points=g.nodes.map(n=>({
    parent:n.parent?indexes.get(n.parent)!:-1,action:n.action,input:n.input,...snapshot(spec,g,n.id)
  }))
  const routes=g.review.journeys.slice(0,scenarios.length).map(j=>j.ids.map(id=>indexes.get(id)!))
  const base:Baseline={format:'laguna-baseline-1',version:code.version,view:hash(code.view),limit,scenarios,product,
    properties:properties(spec),points,routes,pending:g.review.pending,rejected:g.review.errors.length}
  const data=JSON.stringify(base,null,2)+'\n'
  if(replace){
    const temp=path+'.'+process.pid+'.tmp'
    writeFileSync(temp,data,{flag:'wx'})
    renameSync(temp,path)
  }else writeFileSync(path,data,{flag:'wx'})
  return {saved:file,version:base.version,scenarios:scenarios.length,checkpoints:points.length,pending:base.pending,
    rejected:g.review.errors.length}
}

function comparePaths(base:Baseline,spec:Prototype){
  let g=start(spec,false)
  const mapped=new Map<number,string>(),changed=new Set<number>()
  type Delta={point:number;actor?:Json;blocked?:string;title?:string;added?:string[];removed?:string[];
    changedActions?:string[];fields?:{field:string;before?:Json;after?:Json}[]}
  const differences:Delta[]=[]
  for(const [i,old] of base.points.entries()){
    const from=mapped.get(old.parent)
    // Report the first broken edge, not every descendant of that edge.
    if(i&&!from)continue
    try{
      g=i?recordedStep(spec,g,from!,old.action!,old.input):step(spec,g,{from:g.nodes[0].id})
      mapped.set(i,g.active)
      const now=snapshot(spec,g,g.active)
      const fields=[...new Set([...Object.keys(old.state),...Object.keys(now.state)])].filter(k=>
        !Object.hasOwn(old.state,k)||!Object.hasOwn(now.state,k)||key(old.state[k])!==key(now.state[k]))
      const {added,removed,changed:changedActions}=changes(old.choices,now.choices,a=>a.id)
      if(fields.length||added.length||removed.length||changedActions.length||now.title!==old.title){
        changed.add(i)
        differences.push({point:i,actor:old.state.actor,added,removed,changedActions,
          fields:fields.map(field=>({field,before:old.state[field],after:now.state[field]})),
          ...(now.title!==old.title?{title:now.title}:{})})
      }
    }catch(e){
      changed.add(i)
      differences.push({point:i,actor:old.state.actor,blocked:e.message})
    }
  }
  const details=differences.map(d=>{
    const path=[]
    for(let i=d.point;i>0;i=base.points[i].parent){
      const {action,input}=base.points[i]
      path.push({action,input})
    }
    return {...d,before:base.points[d.point].title,path:path.reverse()}
  })
  return {changed,details}
}

type Render=(code:Sources,cases:Scenario[])=>Promise<ViewReport>
export async function compare(project:string,code:Sources,spec:Prototype,cases:Scenario[],
  options:{against?:string;limit?:number;strict?:boolean;affected?:boolean},render?:Render){
  const base=read(project,options.against)
  const view=await import(moduleURL(code.view)),product=readSpec(project)
  // A broken demo seed must not prevent diagnostics on the approved paths.
  const unseeded={...spec,journey:undefined}
  const model=assessment(unseeded,view,cases,product,options.limit??base.limit)
  const paths=comparePaths(base,spec)
  const scenarios=changes(base.scenarios,cases,identity)
  const rules=changes(base.properties,properties(spec),p=>p.name)
  const requirementsChanged=changes(base.product?.requirements??[],product?.requirements??[],r=>r.id)
  const decisions=changes(base.product?.decisions??[],product?.decisions??[],d=>d.id)
  const actors=changes(base.product?.actors??[],product?.actors??[],name=>name)
  const entities=changes(base.product?.entities??[],product?.entities??[],name=>name)
  const affected=new Set([...scenarios.added,...scenarios.changed])
  const regressions:{kind:string;id:string;reason:string}[]=[]
  const fail=(kind:string,id:string,reason:string)=>regressions.push({kind,id,reason})
  try{start(spec)}catch(e){fail('seed','journey',e.message)}
  for(const [i,c] of base.scenarios.entries()){
    const id=identity(c)
    if(base.routes[i].some(index=>paths.changed.has(index)))affected.add(id)
    try{replay(spec,start(spec,false),c)}
    catch(e){affected.add(id);fail('scenario',id,e.message)}
  }
  for(const [kind,delta] of [['scenario',scenarios],['requirement',requirementsChanged],['property',rules]] as const){
    for(const id of delta.removed)fail(kind,id,'Removed from the approved specification')
  }
  const viewChanged=base.view!==hash(code.view)
  const requirements=new Set([...requirementsChanged.changed,...requirementsChanged.added,...requirementsChanged.removed])
  const approved=new Set(base.product?.requirements.map(r=>r.id))
  for(const r of model.coverage?.requirements??[]){
    if(r.status==='covered')continue
    requirements.add(r.id)
    if(approved.has(r.id)&&(r.status==='missing'||r.status==='failed'||r.evidence.some(e=>e.status==='missing')))
      fail('requirement',r.id,'Previously covered requirement has '+r.status+' evidence')
  }
  const changedRules=new Set([...rules.changed,...rules.removed,...rules.added,...(model.properties?.failed.map(f=>f.name)??[])])
  const names=new Set(model.failed.map(f=>f.name))
  const all=[...base.scenarios,...cases]
  const impactedNames=new Set(all.filter(c=>viewChanged||names.has(c.name)||affected.has(identity(c))||scenarios.removed.includes(identity(c))).map(c=>c.name))
  for(const r of [...base.product?.requirements??[],...product?.requirements??[]]){
    if(r.properties?.some(p=>changedRules.has(p))||r.scenarios?.some(s=>impactedNames.has(s)))requirements.add(r.id)
  }
  for(const r of product?.requirements??[])if(requirements.has(r.id))for(const name of r.scenarios??[])names.add(name)
  const selected=cases.filter(c=>viewChanged||affected.has(identity(c))||names.has(c.name))
  const rendered=render&&selected.length?await render(code,selected):undefined
  const current=atlas(unseeded,view,cases.filter(c=>model.passed.includes(c.name)),start(spec,false),500)
  const oldTitles=base.points.map(n=>n.title),newTitles=current.nodes.map(n=>spec.title(structuredClone(n.state)))
  const screens={added:difference(newTitles,oldTitles),removed:difference(oldTitles,newTitles)}
  const incomplete=!!(base.pending||base.rejected||current.review.errors.length||current.review.pending||model.status==='inconclusive'||rendered&&'skipped' in rendered)
  const failed=!!(regressions.length||model.status==='failed'||rendered&&'failed' in rendered&&rendered.failed.length)
  const drift=!!(paths.details.length||screens.added.length||screens.removed.length||viewChanged||[scenarios,rules,requirementsChanged,decisions,actors,entities].some(d=>d.added.length||d.removed.length||d.changed.length))
  const status=failed?'failed':incomplete?'inconclusive':drift?'changed':'unchanged'
  return {
    status,base:base.version,version:code.version,viewChanged,scenarios,properties:rules,requirements:requirementsChanged,
    decisions,actors,entities,screens,regressions,paths:paths.details,
    exploration:{before:base.points.length,after:current.nodes.length,beforePending:base.pending,beforeRejected:base.rejected,pending:current.review.pending,errors:current.review.errors},
    affected:{scenarios:selected.map(c=>c.name),requirements:[...requirements]},
    verification:options.affected||model.status!=='passed'?model:undefined,view:rendered,
    ok:!failed&&(!options.strict||status==='unchanged')
  }
}
