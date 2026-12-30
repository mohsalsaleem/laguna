// Checks the rendered interface against ui.json, on every reachable state or on product pages.
import {existsSync,readFileSync} from 'node:fs'
import {dirname,join,resolve} from 'node:path'
import {evaluate,type Scenario} from './check.js'
import {observe,resolveViewport,type Json,type Prototype,type Viewport} from './core.js'
import {moduleURL,sources} from './project.js'
import {openBrowser,skipped} from './rendered.js'
import {locator} from './locate.js'
import type {ComponentPart,Fact,Role,RuleResult,Spot,UIRule,UISpec} from './measure.js'
import type {SearchNode} from './verify.js'

interface UIFile extends UISpec {viewport?:Viewport}
interface Screen {title:string;steps?:{action:string;input:Json}[]}
const kinds={
  gap:'gap axis is',align:'align edge within',style:'style is',same:'same of',known:'known as'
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
  const failed:({rule:string;note?:string;property?:string;to?:string;actual:string|number;expected:unknown;screens:string[];states:number;steps?:Screen['steps']}&Spot)[]=[]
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
      const id=JSON.stringify([miss.source??miss.at,miss.property,miss.to,miss.actual])
      let group=groups.get(id)
      if(!group)groups.set(id,group={rule:rule.id,...(rule.note?{note:rule.note}:{}),...miss,screens:[],states:0,
        ...(screens[i].steps?{steps:screens[i].steps}:{}),seen:new Set()})
      group.seen.add(i)
      if(!group.screens.includes(screens[i].title))group.screens.push(screens[i].title)
    }
    for(const {seen,...group} of groups.values())failed.push({...group,states:seen.size})
  })
  return {passed,failed,unexercised}
}

// Drafts a ui.json from what most screens already do, and lists what differs from it.
export function suggest(screens:Screen[],facts:Fact[][]){
  const id=(r:Role)=>r.part?[r.part.component,...Object.entries(r.part.props??{}).map(([k,v])=>k+'='+v)].join(' '):[r.tag,...r.classes].join('.')
  const roles=new Map<string,Role>()
  for(const f of facts.flat())roles.set(id(f),{tag:f.tag,classes:f.classes,part:f.part})
  const escape=(name:string)=>'.'+name.replace(/^\d/,d=>'\\3'+d+' ').replace(/[^\w\- \\\u0080-\uffff]/g,'\\$&')
  const parts:Record<string,string|ComponentPart>={}
  for(const [name,r] of roles){
    if(r.part){
      // A plain <Button> and <Button variant="quiet"> are different parts.
      const props={...r.part.props}
      for(const o of roles.values())if(o.part?.component===r.part.component)for(const k of Object.keys(o.part.props??{}))props[k]??=null
      parts[name]={component:r.part.component,...(Object.keys(props).length?{props}:{})}
      continue
    }
    // Keep button.quiet out of button.
    const extra=new Set([...roles.values()].filter(o=>!o.part&&o.tag===r.tag&&o.classes.length>r.classes.length&&r.classes.every(c=>o.classes.includes(c)))
      .flatMap(o=>o.classes.filter(c=>!r.classes.includes(c))))
    parts[name]=r.tag+r.classes.map(escape).join('')+[...extra].map(c=>':not('+escape(c)+')').join('')
  }
  interface Seen extends Spot {screen:string;value:string|number}
  const seen=new Map<string,Seen[]>()
  const add=(key:string[],s:Seen)=>{const k=JSON.stringify(key);seen.set(k,[...(seen.get(k)??[]),s])}
  const once=new Set<string>()
  facts.forEach((list,i)=>{for(const f of list){
    const where={screen:screens[i].title,at:f.at,...(f.text?{text:f.text}:{}),...(f.source?{source:f.source}:{})}
    const put=(key:string[],value:string|number)=>{
      const mark=JSON.stringify([key,where.screen,f.at,value])
      if(!once.has(mark)){once.add(mark);add(key,{...where,value})}
    }
    for(const [property,value] of Object.entries(f.values))put(['style',id(f),property],value)
    if(f.next)put(['gap',id(f),id(f.next)],f.next.gap)
    put(['left',id(f)],f.left)
  }})
  const rules:UIRule[]=[],outliers:object[]=[],styles=new Map<string,Record<string,unknown>>(),lefts=new Map<number,string[]>()
  const used=new Set<string>()
  for(const [key,list] of seen){
    const [kind,part,other]=JSON.parse(key) as string[],votes=new Map<string|number,Set<string>>()
    for(const s of list)votes.set(s.value,(votes.get(s.value)??new Set()).add(s.screen))
    const total=new Set(list.map(s=>s.screen)).size
    const [value,support]=[...votes].sort((a,b)=>b[1].size-a[1].size)[0]
    if(kind==='left'){
      if(total>=3&&votes.size===1)lefts.set(value as number,[...(lefts.get(value as number)??[]),part])
      continue
    }
    // Three screens agreeing is the least that looks like a convention rather than a coincidence.
    if(support.size<3||support.size/total<.75)continue
    used.add(part)
    if(kind==='gap'){used.add(other);rules.push({id:part+' to '+other,gap:[part,other],is:value})}
    else styles.set(part,{...styles.get(part),[other]:value})
    const odd=new Map<string|number,Seen[]>()
    for(const s of list)if(s.value!==value)odd.set(s.value,[...(odd.get(s.value)??[]),s])
    for(const [actual,[first,...more]] of odd)outliers.push({part,...(kind==='gap'?{to:other}:{property:other}),
      usual:value,agree:support.size+' of '+total+' screens',actual,screens:[...new Set([first,...more].map(s=>s.screen))],
      at:first.at,...(first.text?{text:first.text}:{}),...(first.source?{source:first.source}:{})})
  }
  for(const [part,is] of styles)rules.push({id:part+' style',style:part,is})
  for(const [left,names] of lefts)if(names.length>1){
    rules.push({id:'left edge '+left,align:names,edge:'left'})
    names.forEach(name=>used.add(name))
  }
  return {spec:{parts:Object.fromEntries(Object.entries(parts).filter(([name])=>used.has(name))),rules},outliers}
}

// Frames point into served code. Replace them with the file and line a person can open.
export async function locate(pages:unknown[]){
  const find=locator(),spots=(pages as (RuleResult|Fact)[][]).flat().flatMap((r):Spot[]=>'misses' in r?[...r.misses,...r.values]:[r])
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

export async function ui(root:string,project:string,urls:string[],options:{react?:boolean;limit?:string;strict:boolean;suggest:boolean}){
  const path=join(project,'ui.json')
  if(!options.suggest&&!existsSync(path))throw Error('No ui.json in '+project+'. Draft one with laguna '+(options.react?'react':'ui')+' --suggest')
  const file=existsSync(path)?uiSpec(path,options.react):undefined
  const limit=Number(options.limit??500)
  if(!Number.isSafeInteger(limit)||limit<1)throw Error('Expected a positive state limit')
  for(const url of urls)if(!/^https?:$/.test(URL.canParse(url)?new URL(url).protocol:''))throw Error('Expected an http or https page, got '+url)
  if(options.react&&!urls.length)throw Error('Provide the pages of a running React app: laguna react URL...')
  let screens:Screen[],complete=true,name:string|undefined,work:(browser:NonNullable<Awaited<ReturnType<typeof openBrowser>>>)=>Promise<unknown[]>
  let extra={}
  const wanted=options.suggest?null:{parts:file!.parts,rules:file!.rules}
  if(urls.length){
    screens=urls.map(url=>({title:options.react?new URL(url).pathname+new URL(url).search:url}))
    work=async browser=>{
      const found:unknown[]=[]
      let next=0
      // A few tabs at a time. Results keep the order of the pages.
      await Promise.all(Array.from({length:Math.min(4,urls.length)},async()=>{
        while(next<urls.length){
          const i=next++
          found[i]=await browser.page(urls[i],resolveViewport(file?.viewport??'desktop'),wanted,options.react)
        }
      }))
      const pages=found as {found:unknown;react?:Parameters<typeof reactHint>[0][number]}[]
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
    work=browser=>browser.screens(code.view,states,resolveViewport(file?.viewport??spec.viewport),wanted)
  }
  const browser=await openBrowser(root)
  if(!browser)return {name,status:'inconclusive',...skipped}
  try{
    const results=await work(browser)
    const measured={...(name?{name}:{}),[urls.length?'pages':'states']:screens.length,screens:new Set(screens.map(s=>s.title)).size,complete}
    if(options.suggest)return {...measured,...suggest(screens,results as Fact[][])}
    const report=uiReport(file!,screens,results as RuleResult[][])
    return {...measured,...report,...extra,status:report.failed.length?'failed':report.unexercised.length||!complete?'inconclusive':'passed'}
  }finally{await browser.close()}
}
