// Checks the rendered interface against ui.json, on every reachable state or on product pages.
import {existsSync,readFileSync,writeFileSync} from 'node:fs'
import {dirname,join,resolve} from 'node:path'
import {evaluate,type Scenario} from './check.js'
import {observe,resolveViewport,type Json,type Prototype,type Viewport} from './core.js'
import {moduleURL,sources} from './project.js'
import {openBrowser,skipped} from './rendered.js'
import {locator} from './locate.js'
import type {ComponentPart,Fact,Place,Role,RuleResult,Spot,UIRule,UISpec,Use} from './measure.js'
import type {SearchNode} from './verify.js'

interface UIFile extends UISpec {viewport?:Viewport}
interface Screen {title:string;steps?:{action:string;input:Json}[]}
const kinds={
  gap:'gap axis is adjacent',align:'align edge within',style:'style is',same:'same of',known:'known as'
}
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)
const word=(v:unknown):v is string=>typeof v==='string'&&!!v.trim()
const words=(v:unknown,least=1):v is string[]=>Array.isArray(v)&&v.length>=least&&v.every(word)

// A design system can live in one file that every product extends.
function load(path:string,seen:string[]=[]){
  if(seen.includes(path))throw Error('Circular extends at '+path)
  const file:unknown=JSON.parse(readFileSync(path,'utf8'))
  if(!object(file))throw Error('Expected an object in '+path)
  for(const key of Object.keys(file))if(!['extends','viewport','tokens','parts','rules'].includes(key))throw Error('Unknown ui.json field '+key)
  if(file.extends!==undefined&&!word(file.extends))throw Error('Expected a file path in extends')
  const base:any=file.extends?load(resolve(dirname(path),file.extends as string),[...seen,path]):{tokens:{},parts:{},rules:[]}
  for(const key of ['tokens','parts'])if(file[key]!==undefined&&!object(file[key]))throw Error('Expected an object in ui.json '+key)
  if(file.rules!==undefined&&!Array.isArray(file.rules))throw Error('Expected a rules array in ui.json')
  return {viewport:file.viewport??base.viewport,tokens:{...base.tokens,...file.tokens as object},parts:{...base.parts,...file.parts as object},
    rules:[...base.rules,...(file.rules as unknown[]??[])]}
}
export function uiSpec(path:string,react=false):UIFile{
  const file=load(path),{tokens}=file,parts:Record<string,string|ComponentPart>=file.parts
  for(const [name,selector] of Object.entries(parts)){
    if(name==='next'||name.startsWith('@')||!name.trim())throw Error('Reserved part name '+name)
    if(object(selector)){
      const {component,props,...rest}=selector as Record<string,unknown>
      if(!react)throw Error('Part '+name+' names a React component. Use laguna react')
      if(!word(component)||Object.keys(rest).length||props!==undefined&&(!object(props)||
        !Object.values(props).flat().every(v=>v===null||['string','number','boolean'].includes(typeof v))))
        throw Error('Expected {component, props} with plain values for part '+name)
    }else if(!word(selector))throw Error('Expected a CSS selector'+(react?' or a component':'')+' for part '+name)
  }
  function expand(value:unknown,where:string):unknown{
    if(typeof value==='string'&&value.startsWith('$')){
      if(!Object.hasOwn(tokens,value.slice(1)))throw Error('Unknown token '+value+' in '+where)
      value=tokens[value.slice(1)]
    }
    const list=[value].flat()
    if(!list.length||!list.every(v=>word(v)||Number.isFinite(v)))throw Error('Expected a value or a list of values in '+where)
    return value
  }
  const ids=new Set<string>()
  const rules=file.rules.map((raw:unknown,i:number):UIRule=>{
    if(!object(raw)||!word(raw.id))throw Error('Rule '+(i+1)+' needs an id')
    const where='rule '+raw.id
    if(ids.has(raw.id))throw Error('Duplicate '+where)
    ids.add(raw.id)
    const kind=(Object.keys(kinds) as (keyof typeof kinds)[]).filter(k=>k in raw)
    if(kind.length!==1)throw Error('Use one of '+Object.keys(kinds).join(', ')+' in '+where)
    for(const key of Object.keys(raw))if(!('id note on except tolerance '+kinds[kind[0]]).split(' ').includes(key))throw Error('Unknown field '+key+' in '+where)
    const rule={...raw} as unknown as UIRule
    for(const list of [rule.on,rule.except])if(list!==undefined&&!words(list))throw Error('Expected screen titles in '+where)
    if(rule.tolerance!==undefined&&!(Number.isFinite(rule.tolerance)&&rule.tolerance>=0))throw Error('Invalid tolerance in '+where)
    const used:unknown[]=[]
    if(rule.gap){
      if(!words(rule.gap,2)||rule.gap.length!==2)throw Error('Expected two parts in '+where)
      if(![undefined,'x','y'].includes(rule.axis))throw Error('Expected axis x or y in '+where)
      if(![undefined,true,false].includes(rule.adjacent))throw Error('Expected adjacent to be true or false in '+where)
      rule.is=expand(rule.is,where)
      if(![rule.is].flat().every(Number.isFinite))throw Error('Expected pixel numbers in '+where)
      used.push(rule.gap[0],...(rule.gap[1]==='next'?[]:[rule.gap[1]]))
    }else if(rule.align){
      if(!words(rule.align))throw Error('Expected parts in '+where)
      if(!['left','right','center','top','bottom','middle'].includes(rule.edge!))throw Error('Expected an edge in '+where)
      used.push(...rule.align,...(rule.within===undefined?[]:[rule.within]))
    }else if(kind[0]==='style'){
      if(!object(rule.is)||!Object.keys(rule.is).length)throw Error('Expected CSS properties in '+where)
      rule.is=Object.fromEntries(Object.entries(rule.is).map(([k,v])=>[k,expand(v,where)]))
      for(const k of ['width','height'])if(![(rule.is as any)[k]??0].flat().every(Number.isFinite))throw Error('Expected a number of pixels for '+k+' in '+where)
      used.push(rule.style)
    }else if(kind[0]==='same'){
      if(!words(rule.of))throw Error('Expected CSS properties in '+where)
      used.push(rule.same)
    }else{
      if(!words(rule.as))throw Error('Expected parts in '+where)
      used.push(rule.known,...rule.as)
    }
    for(const name of used)if(typeof name!=='string'||!['@text','@surface'].includes(name)&&!Object.hasOwn(parts,name))throw Error('Unknown part '+name+' in '+where)
    return rule
  })
  if(!rules.length)throw Error('Add at least one rule to ui.json')
  if(file.viewport!==undefined)resolveViewport(file.viewport as Viewport)
  return {viewport:file.viewport as Viewport|undefined,parts,rules}
}

const screenName=(s:Screen)=>s.title
// One wrong stylesheet line breaks many states. Report it once, with the shortest way to see it.
export function uiReport(spec:UISpec,screens:Screen[],results:RuleResult[][]){
  const passed:string[]=[],unexercised:string[]=[]
  const failed:({rule:string;note?:string;property?:string;to?:string;beside?:string;actual:string|number;expected:unknown;screens:string[];states:number;steps?:Screen['steps']}&Spot)[]=[]
  spec.rules.forEach((rule,r)=>{
    const applies=screens.map((s,i)=>i).filter(i=>(!rule.on||rule.on.includes(screens[i].title))&&!rule.except?.includes(screens[i].title))
    if(!applies.some(i=>results[i][r].matched)){unexercised.push(rule.id);return}
    const misses=applies.flatMap(i=>results[i][r].misses.map(miss=>({i,miss})))
    // Without a stated value, the one used on the most screens is the convention.
    for(const property of rule.of??[]){
      const votes=new Map<string|number,Set<string>>()
      const values=applies.flatMap(i=>results[i][r].values.filter(v=>v.property===property).map(v=>({i,v})))
      for(const {i,v} of values)votes.set(v.value,(votes.get(v.value)??new Set()).add(screenName(screens[i])))
      const [usual]=[...votes].sort((a,b)=>b[1].size-a[1].size)[0]
      for(const {i,v} of values)if(v.value!==usual){
        const {value,...where}=v
        misses.push({i,miss:{...where,actual:value,expected:usual}})
      }
    }
    if(!misses.length){passed.push(rule.id);return}
    const groups=new Map<string,typeof failed[number]&{seen:Set<number>}>()
    for(const {i,miss} of misses){
      const {beside,...where}=miss
      const id=JSON.stringify([miss.source??miss.at,miss.beside?.source,miss.property,miss.to,miss.actual])
      let group=groups.get(id)
      if(!group)groups.set(id,group={rule:rule.id,...(rule.note?{note:rule.note}:{}),...where,...(beside?.source?{beside:beside.source}:{}),screens:[],states:0,
        ...(screens[i].steps?{steps:screens[i].steps}:{}),seen:new Set()})
      group.seen.add(i)
      if(!group.screens.includes(screens[i].title))group.screens.push(screens[i].title)
    }
    for(const {seen,...group} of groups.values())failed.push({...group,states:seen.size})
  })
  return {passed,failed,unexercised}
}

// Finds the design system in a React app: the component reused in the most files is the one to name.
function naming(facts:Fact[][]){
  const own=(use:Use)=>use.registered||!!use.source&&!use.source.includes('node_modules/')
  const files=new Map<string,Set<string>>(),sites=new Map<string,Set<string>>()
  const add=(map:Map<string,Set<string>>,key:string,value:string)=>map.set(key,(map.get(key)??new Set()).add(value))
  for(const f of facts.flat())for(const use of f.owners??[])if(own(use)&&use.source){
    add(files,use.name,use.source.replace(/:\d+$/,''))
    add(sites,use.name,use.source)
  }
  const reach=(use:Use)=>use.registered?Infinity:files.get(use.name)!.size
  // Other components in the chain also match a rule that names them.
  const all=(r:Role)=>(r.owners??[]).filter(own).map((use):Role=>({tag:r.tag,classes:[],part:{component:use.name,props:use.props},site:use.source}))
  const pick=(r:Role):Role|undefined=>{
    if(!r.owners)return r
    // Drawings are content.
    if(['svg','img','canvas','video'].includes(r.tag))return
    let best:Use|undefined
    for(const use of r.owners)if(own(use)&&(!best||reach(use)>reach(best)))best=use
    // A heading drawn by a one-off component is still a heading.
    if(best&&(best.registered||reach(best)>1||sites.get(best.name)!.size>2||!/^h[1-6]$/.test(r.tag)))return {tag:r.tag,classes:[],part:{component:best.name,props:best.props},site:best.source}
    return /^h[1-6]$/.test(r.tag)?{tag:r.tag,classes:[]}:undefined
  }
  return {pick,all}
}
// Drafts a ui.json from what most places already do, and lists what differs from it.
export function suggest(screens:Screen[],facts:Fact[][]){
  const {pick:resolve,all}=naming(facts),chosen=new Map<string,number>(),present=new Map<string,number>()
  const count=(map:Map<string,number>,key:string)=>map.set(key,(map.get(key)??0)+1)
  const id=(r:Role)=>r.part?[r.part.component,...Object.entries(r.part.props??{}).map(([k,v])=>k+'='+v)].join(' '):[r.tag,...r.classes].join('.')
  const roles=new Map<string,Role>()
  const escape=(name:string)=>'.'+name.replace(/^\d/,d=>'\\3'+d+' ').replace(/[^\w\- \\\u0080-\uffff]/g,'\\$&')
  interface Seen {screen:string;voter:string;value:string|number;at:string;text?:string;source?:string;beside?:string}
  const seen=new Map<string,Seen[]>(),drawn=new Map<string,Set<string>>()
  facts.forEach((list,i)=>{for(const f of list){
    const role=resolve(f)
    if(!role)continue
    const part=id(role),source=role.site??f.source
    roles.set(part,role)
    drawn.set(part,(drawn.get(part)??new Set()).add(f.tag==='a'?'button':f.tag))
    // A sidebar on twenty pages is one decision, so a place in the code has one vote.
    const where={screen:screens[i].title,voter:source??screens[i].title,at:f.at,...(f.text?{text:f.text}:{}),...(source?{source}:{})}
    const put=(key:string[],value:string|number,beside?:string)=>{
      const k=JSON.stringify(key)
      seen.set(k,[...(seen.get(k)??[]),{...where,value,...(beside?{beside,voter:where.voter+' '+beside}:{})}])
    }
    for(const [property,value] of Object.entries(f.values))put(['style',part,property],value)
    count(chosen,part)
    count(present,part)
    const also=new Set([part])
    for(const other of all(f)){
      const name=id(other)
      if(also.has(name))continue
      also.add(name)
      count(present,name)
      drawn.set(name,(drawn.get(name)??new Set()).add(f.tag==='a'?'button':f.tag))
      const source=other.site??f.source
      for(const [property,value] of Object.entries(f.values)){
        const k=JSON.stringify(['style',name,property])
        seen.set(k,[...(seen.get(k)??[]),{...where,value,voter:source??where.voter,...(source?{source}:{})}])
      }
    }
    const next=f.next&&resolve(f.next)
    if(next){
      roles.set(id(next),next)
      // The space between two components belongs to the pair of places that put them together.
      put(['gap',part,id(next)],f.next!.gap,next.site)
    }
    put(['left',part],f.left)
  }})
  const parts:Record<string,string|ComponentPart>={}
  for(const [name,r] of roles){
    if(r.part){
      // A plain <Button> and <Button variant="quiet"> are different parts.
      const props:Record<string,unknown>={...r.part.props}
      for(const o of roles.values())if(o.part?.component===r.part.component)for(const k of Object.keys(o.part.props??{}))props[k]??=null
      parts[name]={component:r.part.component,...(Object.keys(props).length?{props}:{})}
      continue
    }
    // Keep button.quiet out of button.
    const extra=new Set([...roles.values()].filter(o=>!o.part&&o.tag===r.tag&&o.classes.length>r.classes.length&&r.classes.every(c=>o.classes.includes(c)))
      .flatMap(o=>o.classes.filter(c=>!r.classes.includes(c))))
    parts[name]=r.tag+r.classes.map(escape).join('')+[...extra].map(c=>':not('+escape(c)+')').join('')
  }
  const rules:UIRule[]=[],styles=new Map<string,Record<string,unknown>>(),lefts=new Map<number,string[]>(),used=new Set<string>()
  interface Odd {part:string;differs:Record<string,{is:string|number;usual:string|number;agree:string}>;first:Seen;screens:Set<string>}
  const odd=new Map<string,Odd>()
  for(const [key,list] of seen){
    const [kind,part,other]=JSON.parse(key) as string[],votes=new Map<string|number,Set<string>>()
    for(const s of list)votes.set(s.value,(votes.get(s.value)??new Set()).add(s.voter))
    const total=new Set(list.map(s=>s.voter)).size
    const [value,support]=[...votes].sort((a,b)=>b[1].size-a[1].size)[0]
    if(kind==='left'){
      if(total>=3&&votes.size===1)lefts.set(value as number,[...(lefts.get(value as number)??[]),part])
      continue
    }
    // Three places agreeing is the least that looks like a convention rather than a coincidence.
    if(support.size<3||support.size/total<.75)continue
    // Usually seen through another component. A rule about that one says the same thing.
    if((chosen.get(part)??0)<present.get(part)!/2)continue
    // A component that draws different elements passes its child through. Its look is the child's.
    if(kind==='style'&&drawn.get(part)!.size>1)continue
    // Having no padding, corner or background is not a decision to hold others to.
    if(kind==='style'&&(value===0||value==='rgba(0, 0, 0, 0)'))continue
    used.add(part)
    if(kind==='gap'){used.add(other);rules.push({id:part+' to '+other,gap:[part,other],adjacent:true,is:value})}
    else styles.set(part,{...styles.get(part),[other]:value})
    for(const s of list){
      if(s.value===value||typeof s.value==='number'&&typeof value==='number'&&Math.abs(s.value-value)<=.5)continue
      // One odd button differs in several ways. Keep them together.
      const mark=JSON.stringify([part,s.voter,s.source?'':s.at])
      let entry=odd.get(mark)
      if(!entry)odd.set(mark,entry={part,differs:{},first:s,screens:new Set()})
      entry.differs[kind==='gap'?'gap to '+other:other]??={is:s.value,usual:value,agree:support.size+' of '+total}
      entry.screens.add(s.screen)
    }
  }
  for(const [part,is] of styles)rules.push({id:part+' style',style:part,is})
  for(const [left,names] of lefts)if(names.length>1){
    rules.push({id:'left edge '+left,align:names,edge:'left'})
    names.forEach(name=>used.add(name))
  }
  const outliers=new Map<string,{part:string;differs:Odd['differs'];places:{source?:string;beside?:string;at?:string;text?:string;screens:string[]}[]}>()
  for(const {part,differs,first,screens} of odd.values()){
    const same=JSON.stringify([part,differs])
    if(!outliers.has(same))outliers.set(same,{part,differs,places:[]})
    const shown=[...screens]
    outliers.get(same)!.places.push({...(first.source?{source:first.source}:{at:first.at}),...(first.beside?{beside:first.beside}:{}),...(first.text?{text:first.text}:{}),
      screens:shown.length>3?[...shown.slice(0,3),'+'+(shown.length-3)+' more']:shown})
  }
  return {spec:{parts:Object.fromEntries(Object.entries(parts).filter(([name])=>used.has(name))),rules},outliers:[...outliers.values()]}
}

// Checks a draft with the checker itself. A rule broken in a quarter of the places it applies to is not a convention.
function prune(draft:ReturnType<typeof suggest>,results:RuleResult[][]){
  const key=(p:Place)=>[p.source,p.beside?.source].filter(Boolean).join(' ')
  const holds=(r:number,property?:string)=>{
    const matched=new Set<string|number>(),missed=new Set<string|number>()
    results.forEach((page,i)=>{
      if(page[r].matched)for(const p of page[r].places)matched.add(key(p)||i)
      for(const m of page[r].misses)if(!property||m.property===property)missed.add(key(m)||i)
    })
    return matched.size>0&&missed.size/matched.size<=.25
  }
  const gone=new Set<string>(),mark=(part:string,what:string)=>JSON.stringify([part,what])
  const rules=draft.spec.rules.flatMap((rule,r):UIRule[]=>{
    if(!rule.style){
      if(holds(r))return [rule]
      if(rule.gap)gone.add(mark(rule.gap[0],'gap to '+rule.gap[1]))
      return []
    }
    const kept=Object.entries(rule.is as object).filter(([property])=>holds(r,property)||!gone.add(mark(rule.style!,property)))
    return kept.length?[{...rule,is:Object.fromEntries(kept)}]:[]
  })
  const used=new Set(rules.flatMap(r=>[...(r.gap??[]),...(r.align??[]),...(r.style?[r.style]:[])]))
  return {spec:{parts:Object.fromEntries(Object.entries(draft.spec.parts).filter(([name])=>used.has(name))),rules},
    outliers:draft.outliers.flatMap(o=>{
      const differs=Object.fromEntries(Object.entries(o.differs).filter(([what])=>!gone.has(mark(o.part,what))))
      return Object.keys(differs).length?[{...o,differs}]:[]
    })}
}

// Frames point into served code. Replace them with the file and line a person can open.
export async function locate(pages:unknown[]){
  const find=locator(),spots=(pages as (RuleResult|Fact)[][]).flat().flatMap((r):Place[]=>'misses' in r?[...r.places,...r.misses,...r.values].flatMap((p:Place)=>p.beside?[p,p.beside]:[p]):[r,...(r.owners??[]),...(r.next?.owners??[])])
  await Promise.all(spots.map(async spot=>{
    if(!spot.source)return
    const source=await find(spot.source)
    if(source)spot.source=source
    else delete spot.source
  }))
}
export function reactHint(pages:{production:boolean;missing:string[]}[]){
  const missing=pages[0].missing.filter((name,i,all)=>all.indexOf(name)===i&&pages.every(p=>p.missing.includes(name)))
  if(!missing.length)return {}
  return {missing,hint:pages.some(p=>p.production)?'This is a production build, which can shorten component names. Register these components, or use a development build.':
    'No component with these names was rendered. Check the names, or register the components.'}
}
export function explain(failed:ReturnType<typeof uiReport>['failed']){
  const size=(v:unknown)=>typeof v==='number'?String(v):[v].flat().join(' or ')
  return failed.map(f=>'- '+f.rule+': '+(f.component??f.at)+(f.text?' "'+f.text+'"':'')+(f.source?' at '+f.source:'')+
    (f.property?' has '+f.property+' '+f.actual+', expected '+size(f.expected):f.to?' is '+f.actual+'px from '+f.to+', expected '+size(f.expected)+'px':
      ' is '+f.actual+', expected '+size(f.expected))+(f.note?' ('+f.note+')':'')).join('\n')
}

// A large app starts with violations. Record them once, so a run fails only on new ones.
export function accepted(spec:string,failed:ReturnType<typeof uiReport>['failed'],save=false){
  const path=spec.replace(/\.json$/,'')+'.accepted.json'
  // Lines move with every edit, so a violation is known by its file. The number of places
  // in that file still counts: a copy of an accepted mistake is a new mistake.
  const groups=new Map<string,typeof failed>()
  for(const f of failed){
    const id=JSON.stringify([f.rule,f.source?.replace(/:\d+$/,'')??f.at,f.component??null,f.property??f.to??null,f.actual])
    groups.set(id,[...(groups.get(id)??[]),f])
  }
  if(save){
    writeFileSync(path,JSON.stringify(Object.fromEntries([...groups].map(([id,list])=>[id,list.length]).sort()),null,1)+'\n')
    return {failed:[],accepted:failed.length,saved:path}
  }
  if(!existsSync(path))return {failed}
  const known:Record<string,number>=JSON.parse(readFileSync(path,'utf8'))
  const fresh=[...groups].filter(([id,list])=>list.length>(known[id]??0)).flatMap(([id,list])=>known[id]?list.map(f=>({...f,accepted:known[id]})):list)
  return {failed:fresh,accepted:failed.length-fresh.length}
}

export async function ui(root:string,project:string,urls:string[],options:{react?:boolean;limit?:string;strict:boolean;suggest:boolean;accept?:boolean;storage?:string}){
  const path=join(project,'ui.json')
  if(!options.suggest&&!existsSync(path))throw Error('No ui.json in '+project+'. Draft one with laguna '+(options.react?'react':'ui')+' --suggest')
  const file=existsSync(path)?uiSpec(path,options.react):undefined
  const limit=Number(options.limit??500)
  if(!Number.isSafeInteger(limit)||limit<1)throw Error('Expected a positive state limit')
  for(const url of urls)if(!/^https?:$/.test(URL.canParse(url)?new URL(url).protocol:''))throw Error('Expected an http or https page, got '+url)
  if(options.react&&!urls.length)throw Error('Provide the pages of a running React app: laguna react URL...')
  let screens:Screen[],complete=true,name:string|undefined,work:(browser:NonNullable<Awaited<ReturnType<typeof openBrowser>>>,wanted:UISpec|null)=>Promise<unknown[]>
  let extra:object={}
  const errors:{page:string;message:string}[]=[],redirected:{from:string;to:string}[]=[]
  const wanted=options.suggest?null:{parts:file!.parts,rules:file!.rules}
  if(urls.length){
    const label=(url:string)=>options.react?new URL(url).pathname+new URL(url).search:url
    screens=[]
    work=async(browser,wanted)=>{
      screens.length=errors.length=redirected.length=0
      if(options.storage){
        const state=JSON.parse(readFileSync(options.storage,'utf8'))
        await browser.signIn(state.cookies??[],state.origins??[])
      }
      const found:{url:string;settled:boolean;found:unknown;react?:Parameters<typeof reactHint>[0][number]}[]=[],failures=new Map<number,Error>()
      let next=0
      // A few tabs at a time. Results keep the order of the pages.
      await Promise.all(Array.from({length:Math.min(4,urls.length)},async()=>{
        while(next<urls.length){
          const i=next++
          try{found[i]=await browser.page(urls[i],resolveViewport(file?.viewport??'desktop'),wanted,options.react) as typeof found[number]}
          catch(e){failures.set(i,e as Error)}
        }
      }))
      if(failures.size===urls.length)throw failures.get(0)!
      for(const [i,e] of failures)errors.push({page:label(urls[i]),message:e.message})
      // A page that needs a login often lands on another one. Report the page that was measured.
      const pages=found.filter(p=>{
        const from=label(urls[found.indexOf(p)]),to=label(p.url),seen=screens.some(s=>s.title===to)
        if(from!==to&&new URL(urls[found.indexOf(p)]).pathname.replace(/\/$/,'')!==new URL(p.url).pathname.replace(/\/$/,''))redirected.push({from,to})
        if(!seen)screens.push({title:to})
        if(!p.settled)errors.push({page:to,message:'The page kept changing, so its measurements are not reliable'})
        return !seen
      })
      if(options.react){
        await locate(pages.map(p=>p.found))
        extra=reactHint(pages.map(p=>p.react!))
      }
      return pages.map(p=>p.found)
    }
  }else{
    const code=sources(project),spec:Prototype=(await import(moduleURL(code.model))).default
    const scenarioFile=join(project,'scenarios.json')
    const cases:Scenario[]=existsSync(scenarioFile)?JSON.parse(readFileSync(scenarioFile,'utf8')):[]
    let nodes:SearchNode[]=[]
    const result=evaluate(spec,cases,limit,found=>{nodes=found})
    if(result.failed.length)throw Error('Fix the scenarios first. '+result.failed[0].message)
    name=spec.name
    complete=result.properties!.complete
    const states=nodes.map(n=>observe(spec,{active:'s1',nodes:[{id:'s1',parent:null,state:n.state,...(n.pending?{pending:n.pending}:{})}]}))
    screens=nodes.map((n,i)=>{
      const steps:NonNullable<Screen['steps']>=[]
      for(let at=n;at.parent>=0;at=nodes[at.parent])steps.unshift({action:at.action,input:at.input})
      return {title:states[i].title,steps}
    })
    work=(browser,wanted)=>browser.screens(code.view,states,resolveViewport(file?.viewport??spec.viewport),wanted)
  }
  if(options.accept&&options.suggest)throw Error('Use --accept with the rules in ui.json')
  const browser=await openBrowser(root)
  if(!browser)return {name,status:'inconclusive',...skipped}
  try{
    const results=await work(browser,wanted)
    const measured={...(name?{name}:{}),[urls.length?'pages':'states']:screens.length,screens:new Set(screens.map(s=>s.title)).size,complete:complete&&!errors.length&&!redirected.length,
      ...(redirected.length?{redirected}:{}),...(errors.length?{errors}:{})}
    if(options.suggest){
      const draft=suggest(screens,results as Fact[][])
      return {...measured,...draft.spec.rules.length?prune(draft,await work(browser,draft.spec) as RuleResult[][]):draft}
    }
    const report=uiReport(file!,screens,results as RuleResult[][])
    if(options.accept&&errors.length)throw Error('Nothing accepted, because '+errors[0].page+' was not measured: '+errors[0].message)
    const known=accepted(path,report.failed,options.accept)
    return {...measured,...report,...known,...extra,status:known.failed.length?'failed':report.unexercised.length||!measured.complete?'inconclusive':'passed'}
  }finally{await browser.close()}
}
