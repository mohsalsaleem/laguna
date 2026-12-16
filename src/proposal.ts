import {createHash,randomUUID} from 'node:crypto'
import {closeSync,existsSync,mkdirSync,openSync,readFileSync,renameSync,unlinkSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {lstatSync} from 'node:fs'
import {expand} from './tasks.js'
import {checkpoint,key,start,type Graph,type Prototype} from './core.js'
import {decode,encode} from './storage.js'
import {sources,moduleURL} from './project.js'

export type ProposalStatus='pending'|'changes_requested'|'approved'
export interface Proposal {
  id:string
  draft?:Draft
  files?:string[]
  counterparts?:Record<string,string>
  title:string
  status:ProposalStatus
  feedback?:string
  replaces?:string
  base:string
  before:string
  after:string
  added:string[]
  focus:string
  changes:{id:string;parent:string;title:string;action:string;fields:string[];addedPath:boolean;delta:string[]}[]
}

export const revisionOf=(...parts:string[])=>createHash('sha256').update(JSON.stringify(parts)).digest('hex')

// Keep revisions for projects without a requirements file backward compatible.
export function specification(project:string){
  const path=join(project,'spec.json')
  return existsSync(path)?[readFileSync(path,'utf8')]:[]
}
function store(project:string,version:string){
  const dir=join(project,'.laguna')
  const graph=join(dir,version+'.json')
  const file=join(dir,version+'.proposal.json')
  const scenarios=join(project,'scenarios.json')
  function load():Proposal|undefined{
    return existsSync(file)?JSON.parse(readFileSync(file,'utf8')):undefined
  }
  function current(){
    const code=sources(project)
    const revision=revisionOf(code.version,existsSync(scenarios)?readFileSync(scenarios,'utf8'):'[]',
      existsSync(graph)?readFileSync(graph,'utf8'):'',...specification(project))
    return revisionOf(revision,code.view)
  }
  function locked<T>(fn:()=>T){
    mkdirSync(dir,{recursive:true})
    const fd=openSync(graph+'.lock','wx')
    try{return fn()}finally{closeSync(fd);unlinkSync(graph+'.lock')}
  }
  function save(p:Proposal){
    writeFileSync(file+'.tmp',JSON.stringify(p))
    renameSync(file+'.tmp',file)
  }
  return {file,graph,load,current,locked,save}
}

export function summary(p:Proposal){
  const {before,after,base,draft,counterparts,...info}=p
  return info
}

export function latest(project:string,version:string){
  const db=store(project,version)
  const p=db.load()
  if(!p)return null
  return {...summary(p),stale:p.status==='pending'&&db.current()!==p.base}
}

export function propose(project:string,version:string,base:string,spec:Prototype,before:Graph,after:Graph,
  title:string,replaces?:string,draft?:Draft){
  if(typeof title!=='string'||!title.trim()||title.length>160)throw Error('Provide a proposal title up to 160 characters')
  const nodes=draft?after.nodes:after.nodes.slice(before.nodes.length)
  if(!nodes.length)throw Error('No new checkpoints. Choose a new path or explicitly fork a step.')
  const counterparts:Record<string,string>={}
  const oldPaths=new Map<string,string>()
  function paths(g:Graph){
    const paths=new Map<string,string>()
    for(const n of g.nodes){
      const path=n.parent?revisionOf(paths.get(n.parent)!,n.action!,key(n.input??null)):'root'
      paths.set(n.id,path)
    }
    return paths
  }
  if(draft)for(const [id,path] of paths(before))oldPaths.set(path,id)
  const proposedPaths=draft?paths(after):undefined
  const changes=nodes.map(n=>{
    const match=draft?oldPaths.get(proposedPaths!.get(n.id)!):undefined
    const parent=draft?checkpoint(before,match??counterparts[n.parent!]??before.nodes[0].id):checkpoint(after,n.parent!)
    if(draft)counterparts[n.id]=parent.id
    const fields=[...new Set([...Object.keys(parent.state),...Object.keys(n.state)])].filter(k=>
      !Object.hasOwn(parent.state,k)||!Object.hasOwn(n.state,k)||key(parent.state[k])!==key(n.state[k]))
    const show=(s:typeof n.state,k:string)=>{
      if(!Object.hasOwn(s,k))return '∅'
      const value=JSON.stringify(s[k])
      return value.length>90?value.slice(0,87)+'…':value
    }
    const delta=fields.map(k=>k+'  '+show(parent.state,k)+' → '+show(n.state,k))
    return {id:n.id,parent:parent.id,title:spec.title(structuredClone(n.state)),
      action:n.label??n.action??'Start',fields,addedPath:!match,delta}
  })
  // Preserve checked journeys and make each new leaf reachable in an existing atlas.
  if(!draft&&after.review){
    const parents=new Set(nodes.map(n=>n.parent))
    const extra=changes.filter(c=>!parents.has(c.id)).map(c=>{
      const ids:string[]=[]
      for(let id:string|null=c.id;id;id=checkpoint(after,id).parent)ids.push(id)
      return {kind:'additional' as const,name:title.trim()+' · '+c.title,ids:ids.reverse()}
    })
    const screens=new Set(after.nodes.map(n=>spec.title(structuredClone(n.state)))).size
    after={...after,review:{...after.review,screens,journeys:[...after.review.journeys,...extra]}}
  }
  const p:Proposal={id:randomUUID(),draft,files:draft?.files,counterparts:draft?counterparts:undefined,title:title.trim(),base,status:'pending',replaces,
    before:encode(before),after:encode(after),focus:after.active,added:changes.map(c=>c.id),changes}
  const db=store(project,version)
  return db.locked(()=>{
    const old=db.load()
    if(db.current()!==base)throw Error('Project changed. Inspect again before proposing.')
    if(replaces!==undefined&&replaces!==old?.id)throw Error('Proposal changed. Read feedback again.')
    if(old&&old.status!=='approved'&&old.id!==replaces)throw Error('A proposal exists. Read feedback and supply its ID as replaces.')
    db.save(p)
    return summary(p)
  })
}

export function decide(project:string,version:string,id:string,decision:string,feedback?:string){
  const db=store(project,version)
  return db.locked(()=>{
    const p=db.load()
    if(!p||p.id!==id||p.status!=='pending')throw Error('This proposal is no longer pending')
    if(decision==='request_changes'){
      if(typeof feedback!=='string'||!feedback.trim()||feedback.length>4000)throw Error('Describe the changes in 1–4000 characters')
      p.status='changes_requested'
      p.feedback=feedback.trim()
    }else if(decision==='approve'){
      if(db.current()!==p.base)throw Error('Saved project changed. Request a refreshed proposal.')
      const history=join(project,'.laguna','history')
      mkdirSync(history,{recursive:true})
      writeFileSync(join(history,p.id+'.json'),p.before)
      if(p.draft)promote(project,version,p,p.draft)
      else{
        writeFileSync(db.graph+'.tmp',p.after)
        renameSync(db.graph+'.tmp',db.graph)
      }
      p.status='approved'
    }else throw Error('Unknown decision')
    db.save(p)
    return summary(p)
  })
}

export function comparison(project:string,version:string,id:string,side:string,at:string|null){
  const db=store(project,version)
  const p=db.load()
  if(!p||p.id!==id||p.status!=='pending'||db.current()!==p.base)throw Error('Proposal unavailable or stale')
  if(side!=='saved'&&side!=='proposed')throw Error('Invalid side')
  const proposed=decode(p.after)
  const graph=side==='saved'?decode(p.before):proposed
  if(at){
    if(!p.added.includes(at))throw Error('Unknown proposal checkpoint')
    const added=new Set(p.added)
    let target=at
    if(side==='saved'){
      if(p.counterparts)target=p.counterparts[at]
      else while(added.has(target))target=checkpoint(proposed,target).parent!
    }
    graph.active=target
  }
  // Start in the free exploration canvas even when the source has an atlas.
  delete graph.review
  return {graph,ids:side==='saved'?[]:p.added,code:side==='proposed'?p.draft?.code:undefined}
}

const names=['model.js','view.js','scenarios.json'] as const
type Bundle=Record<typeof names[number],string>
interface Draft {files:string[];code:{model:string;view:string;version:string};bundle:Bundle}
function bundle(folder:string){
  const code=sources(folder)
  if(!code.files.includes(join(folder,'model.js'))||!code.files.includes(join(folder,'view.js')))
    throw Error('Source drafts require a JavaScript project. Use a branch proposal for TypeScript.')
  const result={} as Bundle
  for(const name of names){
    const file=join(folder,name)
    if(!existsSync(file)||!lstatSync(file).isFile())throw Error('Expected a regular '+name+' file')
    result[name]=readFileSync(file,'utf8')
  }
  return result
}
export function openDraft(project:string){
  const folder=join(project,'.laguna','draft')
  if(!existsSync(folder)){
    const initial=bundle(project)
    mkdirSync(join(project,'.laguna'),{recursive:true})
    mkdirSync(folder)
    for(const name of names)writeFileSync(join(folder,name),initial[name],{flag:'wx'})
  }
  if(!lstatSync(folder).isDirectory())throw Error('Invalid draft folder')
  bundle(folder)
  return folder
}

export async function stageDraft(project:string,version:string,base:string,before:Graph,
  title:string,replaces?:string){
  const folder=openDraft(project)
  const original=bundle(project),next=bundle(folder)
  const files=names.filter(name=>original[name]!==next[name])
  if(!files.length)throw Error('Edit the draft before submitting it')
  const {model,view,version:target}=sources(folder)
  const code={model,view,version:target}
  const spec:Prototype=(await import(moduleURL(model))).default
  const cases=JSON.parse(next['scenarios.json'])
  if(!Array.isArray(cases)||!cases.length)throw Error('Include a named draft scenario')
  if(target!==version&&existsSync(join(project,'.laguna',target+'.json')))
    throw Error('This model already has a saved graph. Its history cannot be overwritten.')
  const graph=await expand({...code,files:[]},cases,target===version?before:start(spec),150)
  return propose(project,version,base,spec,before,graph,title,replaces,{code,bundle:next,files})
}

function promote(project:string,version:string,p:Proposal,draft:Draft){
  const old=bundle(project)
  const archive=join(project,'.laguna','history',p.id)
  mkdirSync(archive,{recursive:true})
  for(const name of names)writeFileSync(join(archive,name),old[name])
  const target=store(project,draft.code.version)
  const commit=()=>{
    if(draft.code.version!==version&&(existsSync(target.graph)||existsSync(target.file)))
      throw Error('Target model already has saved history')
    const changed:(typeof names[number])[]=[]
    function replace(path:string,data:string){
      const tmp=path+'.'+p.id+'.tmp'
      writeFileSync(tmp,data,{flag:'wx'})
      renameSync(tmp,path)
    }
    try{
      for(const name of names){
        if(old[name]===draft.bundle[name])continue
        replace(join(project,name),draft.bundle[name])
        changed.push(name)
      }
      replace(target.graph,p.after)
    }catch(e){
      for(const name of changed.reverse())replace(join(project,name),old[name])
      throw e
    }
    if(draft.code.version!==version)target.save({...p,status:'approved'})
  }
  if(draft.code.version===version)commit()
  else target.locked(commit)
}
