#!/usr/bin/env node
import {actions as choicesFor} from './core.js'
import {readFileSync,writeFileSync,appendFileSync,readSync,mkdirSync,renameSync,existsSync,openSync,closeSync,unlinkSync,statSync} from 'node:fs'
import {resolve,join,extname,dirname} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createServer} from 'node:http'

import {catalog,install,skill,version as packageVersion} from './templates.js'
import {comparison,decide,latest} from './proposal.js'
import {agent,createSession} from './session.js'
import {expand} from './tasks.js'
import {sources,moduleURL} from './project.js'
import {createHash,randomUUID,type Hash} from 'node:crypto'
import {once} from 'node:events'
import {encode,decode,extend,appendix,superseded,batches,type Header} from './storage.js'
import {watch} from 'node:fs'
import type {ServerResponse} from 'node:http'
import type {Checkpoint,Graph,Prototype} from './core.js'
import {compare,saveBaseline} from './baseline.js'
import {validate} from './check.js'
import {assessment,requirements} from './coverage.js'
import {driveView,openBrowser,skipped,type Browser} from './rendered.js'
import {addNotes,clearNotes,listNotes,mergeBranches} from './inbox.js'
import {standalone,sandboxDocument} from './export.js'
import {gaps,checkGaps} from './gaps.js'
import {writeNative} from './native.js'
import {ui} from './ui.js'
import {writeTests} from './tests.js'
import {synthesize,withSynthesized,type Synthesis} from './synth.js'
import {start,step,observe,key,checkpoint,extendIndex} from './core.js'
import {root,project,template,port,cmd,arg,rest,storage,call,type Call} from './args.js'
const text=(x:unknown,pretty?:boolean)=>typeof x==='string'?x:JSON.stringify(x,null,pretty?2:undefined)
const print=(x:unknown)=>console.log(text(x,call.pretty))
const help=`laguna init DIR [--template ${catalog.map(c=>c.name).join('|')}|react]
laguna skill codex|claude
laguna dev [--port 3000]
laguna agent [REQUEST.json]  (one JSON request per stdin line without a file)
laguna gaps [--strict] [--limit STATES] [--synth] | explain GAP-ID [--limit STATES] [--synth]
laguna check [--gaps] [--model] [--strict] [--limit STATES] [--synth] [--affected [--against REF]]
laguna ui [URL...] [--strict] [--limit STATES] | ui --suggest [URL...]  (rendered layout and style against ui.json)
laguna react URL... [--strict] [--suggest] [--accept] [--storage STATE.json]  (a running React app against ui.json, by component)
laguna baseline save [--replace] [--limit STATES]
laguna diff [--against REF] [--strict]
laguna requirements | coverage [--strict] [--limit STATES] [--synth]
laguna synth [MAX_RUNS] [--seconds N]  (find inputs that change behaviour, under block coverage)
laguna audit [MAX_ACTIONS] [--synth]  (read-only design findings)
laguna atlas [MAX_ACTIONS] [--dry] [--synth] [--goal 'JSON_EXPECT' [--name LABEL] [--from ID] [--limit N]]
laguna native DIR [--strict] [--conformance]  (compile laguna.journeys.json for iOS and Android)
laguna export FILE.html [--raw] [--sandbox]
laguna export DIR --tests [--conformance] [--all] [--strict]  (journeys as Playwright tests)
laguna feedback [FILE.json|-|clear]  (reviewer notes from an exported review)
laguna inspect [ID] [--diff ID] [--all [--raw]]
laguna act ACTION [JSON] [--actor ID] [--from ID] [--fork]
laguna actor ID | event NAME [JSON] | outcome NAME | advance DURATION
laguna restore ID | reset
Use --project DIR for any project. Reset replaces the saved graph with the initial journey.
Scripts and agents can use laguna agent for context, previews, scenarios and proposals.`
async function main(){
  if(!cmd||['help','--help'].includes(cmd)) return console.log(help)
  if(cmd==='--version'||cmd==='-v')return console.log(packageVersion)
  if(cmd==='native'){
    if(!arg||call.data||Object.entries(call.flags).some(([flag,on])=>on&&!['strict','conformance'].includes(flag)))
      throw Error('Use laguna native DIR [--strict] [--conformance]')
    return print(writeNative(root,arg,call.flags.strict,call.flags.conformance))
  }
  if(cmd==='ui'||cmd==='react'){
    const report=await ui(root,project,rest,{limit:call.limit,strict:call.flags.strict,suggest:call.flags.suggest,accept:call.flags.accept,storage,react:cmd==='react'})
    print(report)
    if('status' in report&&(report.status==='failed'||call.flags.strict&&report.status!=='passed'))process.exitCode=1
    return
  }
  if(cmd==='skill')return console.log('Installed Laguna in '+skill(arg))
  if(cmd==='init'){
    if(!arg) throw Error(help)
    const dir=install(template!,arg)
    return console.log('Created '+dir+'\nReview the source before running it. React templates require npm install in the new directory. Then run laguna atlas and laguna dev from that directory.')
  }
  if(cmd==='agent')return agent(project,arg,async raw=>{
    // A running dev server answers with its loaded project and its open browser.
    if(process.env.LAGUNA_NO_SERVER==='1')return
    try{
      const {port,token}=JSON.parse(readFileSync(join(project,'.laguna','server.json'),'utf8'))
      const response=await fetch('http://127.0.0.1:'+port+'/agent',{method:'POST',
        headers:{'Content-Type':'application/json','X-Laguna-Token':token},body:raw})
      if(response.status===200)return await response.json()
    }catch{}
  })
  const file=(name:string)=>join(project,name)
  let code=sources(project)
  let spec:Prototype=(await import(moduleURL(code.model))).default
  let version=code.version
  const dir=file('.laguna')
  let path=join(dir,version+'.json')
  const cases=()=>existsSync(file('scenarios.json'))?JSON.parse(readFileSync(file('scenarios.json'),'utf8')):[]
  const hosted=process.env.LAGUNA_HOSTED==='1'
  // A long-running dev server keeps the decoded graph while the saved file is untouched.
  // The file is an append-only log. A file that only grew is read from where the last
  // read ended. A writer that replaces the file by rename gives it a new identity.
  interface Mark {id:string;size:number;stamp:string;end:Buffer}
  let held:(Mark&{path:string;graph:Graph})|undefined
  const slice=(from:number,to:number)=>{
    const fd=openSync(path,'r')
    try{
      const buffer=Buffer.alloc(Math.max(0,to-from))
      return buffer.subarray(0,readSync(fd,buffer,0,buffer.length,from))
    }finally{closeSync(fd)}
  }
  function mark(size?:number):Mark|undefined{
    try{
      const s=statSync(path,{bigint:true})
      const length=size??Number(s.size)
      // Inode numbers are reused, so the last bytes read also identify the content.
      return {id:s.ino+':'+s.birthtimeNs,size:length,end:slice(Math.max(0,length-64),length),
        stamp:length===Number(s.size)?[s.ino,s.size,s.mtimeNs,s.ctimeNs].join(':'):''}
    }catch{return}
  }
  const stateIn=(graph:Graph)=>(id:string)=>checkpoint(graph,id).state
  function read(){
    const now=mark()
    if(!now)return start(spec)
    if(held?.path===path){
      if(held.stamp&&held.stamp===now.stamp)return held.graph
      if(held.id===now.id&&now.size>held.size&&slice(Math.max(0,held.size-64),held.size).equals(held.end)){
        const added=slice(held.size,now.size),complete=added.lastIndexOf(10)+1
        if(!complete)return held.graph
        const graph=extend(held.graph,added.subarray(0,complete).toString(),stateIn(held.graph))
        extendIndex(held.graph,graph)
        held={path,graph,...mark(held.size+complete)!}
        return graph
      }
    }
    const raw=readFileSync(path)
    const text=raw.toString()
    // Leave an unfinished last line of a log for the next read.
    const size=text.startsWith('{"format":3}')?raw.lastIndexOf(10)+1:raw.length
    held={path,graph:decode(text),...mark(size)!}
    return held.graph
  }
  function update(fn:(graph:Graph)=>Graph) {
    mkdirSync(dir,{recursive:true})
    const fd=openSync(path+'.lock','wx')
    try {
      const before=read()
      const g=fn(before)
      // Append when the saved log is intact and the new graph only adds to it.
      const stale=(superseded.get(before)??0)+1
      const added=held?.graph===before&&held.stamp&&held.end.at(-1)===10&&stale<1000+g.nodes.length?appendix(before,g,stateIn(g)):undefined
      if(added===undefined){
        writeFileSync(path+'.tmp',encode(g))
        renameSync(path+'.tmp',path)
      }else if(added){appendFileSync(path,added);superseded.set(g,stale)}
      held={path,graph:g,...mark()!}
      return g
    } finally {closeSync(fd);unlinkSync(path+'.lock')}
  }
  // Synthesized inputs are kept per model version, so check and atlas reuse one search.
  const synthFile=join(dir,'synth.json')
  async function synthesized(runs?:string,seconds?:string,fresh=false):Promise<Synthesis>{
    if(!fresh)try{
      const kept=JSON.parse(readFileSync(synthFile,'utf8'))
      if(kept.format===1&&kept.version===version)return kept.result
    }catch{}
    // Values in scenario inputs join the literals of the model source.
    const strings:string[]=[],numbers:number[]=[]
    const walk=(v:unknown)=>{
      if(typeof v==='string')strings.push(v)
      else if(typeof v==='number')numbers.push(v)
      else if(v&&typeof v==='object')Object.values(v).forEach(walk)
    }
    for(const c of cases())for(const s of c.steps??[])walk(s.input)
    const result=await synthesize(code.model,{...(runs?{runs:Number(runs)}:{}),...(seconds?{seconds:Number(seconds)}:{})},{strings,numbers})
    mkdirSync(dir,{recursive:true})
    writeFileSync(synthFile+'.'+process.pid,JSON.stringify({format:1,version,result}))
    renameSync(synthFile+'.'+process.pid,synthFile)
    return result
  }
  let viewCheck=(code:{model:string;view:string},scenarios:Parameters<typeof driveView>[2])=>driveView(root,code,scenarios)
  async function run(c:Call,print:(x:unknown)=>void){
  const {cmd,arg,data,from,name:itemName,limit:budget,goal:goalText,diff:other,flags}=c
  let status=0
  await (async()=>{
  if(c.against!==undefined&&cmd!=='diff'&&!(cmd==='check'&&flags.affected))throw Error('Use --against with diff or check --affected')
  if(flags.affected&&cmd!=='check')throw Error('Use --affected with check')
  if(flags.conformance&&!(cmd==='export'&&flags.tests))throw Error('Use --conformance with export DIR --tests')
  if(flags.gaps&&(cmd!=='check'||flags.affected))throw Error('Use --gaps with a full check')
  if(cmd==='gaps'||cmd==='explain'){
    if(cmd==='explain'&&!arg)throw Error('Provide a gap ID from laguna gaps')
    const found=flags.synth?(await synthesized()).discoveries:undefined
    const model=found?withSynthesized(spec,found):spec
    const report=gaps(model,cases(),requirements(project),Number(budget??(found?100000:5000)),cmd==='explain'?arg:undefined)
    if(cmd==='gaps'&&(report.status==='failed'||flags.strict&&report.status!=='passed'))status=1
    return print(report)
  }
  if(cmd==='baseline'){
    if(arg!=='save')throw Error('Use laguna baseline save [--replace]')
    return print(await saveBaseline(project,code,spec,cases(),flags.replace,Number(budget??5000)))
  }
  if(cmd==='diff'||cmd==='check'&&flags.affected){
    const report=await compare(project,code,spec,cases(),{
      against:c.against,strict:flags.strict,affected:flags.affected,limit:budget===undefined?undefined:Number(budget)
    },flags.affected&&!flags.model?viewCheck:undefined)
    if(!report.ok)status=1
    return print(report)
  }
  if(cmd==='requirements')return print(requirements(project)??null)
  if(cmd==='synth'){
    const result=await synthesized(arg,c.seconds,true)
    return print({name:spec.name,version,...result,saved:join('.laguna','synth.json')})
  }
  if(cmd==='check'||cmd==='coverage'){
    const scenarios=cases(),product=requirements(project)
    if(cmd==='check'&&!scenarios.length)throw Error('Provide at least one scenario')
    const view=await import(moduleURL(code.view))
    const rendered=cmd==='check'&&!flags.model?await viewCheck(code,scenarios):undefined
    const found=flags.synth?(await synthesized()).discoveries:undefined
    const model=found?withSynthesized(spec,found):spec
    // Synthesized inputs reach many more states, so their default state budget is larger.
    const report={...(flags.gaps?checkGaps:assessment)(model,view,scenarios,product,Number(budget??(found?100000:5000)),rendered),...(found?{synthesized:found.length}:{})}
    if(cmd==='check'&&report.failed.length){
      print({name:spec.name,version,files:code.files.length,...report})
      throw Error(report.failed[0].message)
    }
    if(report.status==='failed'||flags.strict&&report.status!=='passed')status=1
    return print({name:spec.name,version,files:code.files.length,...report})
  }
  if(cmd==='feedback'){
    if(arg==='clear')return print(clearNotes(project))
    if(!arg)return print({notes:listNotes(project,spec)})
    const incoming=JSON.parse(c.input!)
    const added=addNotes(project,incoming)
    let branches:object|undefined
    if(incoming?.branches)update(current=>{
      const {graph,...report}=mergeBranches(spec,current,incoming)
      branches=report
      return graph
    })
    return print({...added,...(branches?{branches}:{}),notes:listNotes(project,spec)})
  }
  if(cmd==='atlas'||cmd==='audit'){
    const goal=goalText?{name:itemName??'Explore outcome',expect:JSON.parse(goalText),
      ...(from?{from}:{}),...(budget?{limit:Number(budget)}:{})}:undefined
    const before=read()
    const found=flags.synth?(await synthesized()).discoveries:undefined
    const g=await expand(code,cases(),before,goal?150:Number(arg??150),goal,found)
    if(cmd==='audit')return print(g.review.findings)
    if(!flags.dry)update(current=>{
      if(JSON.stringify(current)!==JSON.stringify(before))throw Error('Graph changed during exploration. Retry atlas.')
      return g
    })
    const {journeys,...report}=g.review
    const titles=new Map<string,number>()
    const terminal:string[]=[]
    for(const n of g.nodes){
      const name=spec.title(n.state)
      titles.set(name,(titles.get(name)??0)+1)
      if(!Object.keys(choicesFor(spec,n.state,n.pending)).length)terminal.push(n.id)
    }
    return print({...report,journeys:journeys.length,checkpoints:g.nodes.length,...(found?{synthesized:found.length}:{}),
      ...(flags.dry?{byTitle:Object.fromEntries(titles),terminal}:{} )})
  }
  if(cmd==='export'&&flags.tests){
    if(!arg||arg.endsWith('.html'))throw Error('Provide a folder for the tests: laguna export DIR --tests')
    // --all adds the journeys exploration found beyond the scenarios.
    const scenarios=cases()
    validate(spec,await import(moduleURL(code.view)),scenarios)
    const explored=flags.all?await expand(code,scenarios,read(),read().review?.limit):undefined
    return print({wrote:arg,...writeTests(root,arg,code,spec,scenarios,explored,flags.strict,flags.conformance)})
  }
  if(cmd==='export'){
    if(!arg?.endsWith('.html')) throw Error('Provide a new .html destination')
    const g=read()
    const scenarios=cases()
    const output=flags.raw?g:await expand(code,scenarios,g,g.review?.limit)
    if(output.review) print({journeys:output.review.journeys.length,pending:output.review.pending,errors:output.review.errors})
    const product=requirements(project)
    const verification=assessment(spec,await import(moduleURL(code.view)),scenarios,product,Number(budget??5000))
    const html=standalone(root,project,output,version,{scenarios,product,verification})
    writeFileSync(arg,flags.sandbox?sandboxDocument(html):html,{flag:'wx'})
    return print('Wrote '+arg)
  }
  if(cmd==='inspect'){
    const g=read()
    // The whole graph with every state is large. The summary is enough to find a checkpoint;
    // inspect ID then shows one state, and --raw prints everything.
    if(flags.all)return print(flags.raw?g:{active:g.active,checkpoints:g.nodes.length,
      nodes:g.nodes.map(n=>({id:n.id,parent:n.parent,trigger:n.trigger,pending:n.pending,...(n.action?{action:n.action}:{}),
        ...(n.input==null?{}:{input:n.input}),title:spec.title(n.state)}))})
    const a=observe(spec,g,arg??from)
    if(!other)return print(a)
    const b=observe(spec,g,other)
    const fields=new Set([...Object.keys(a.state),...Object.keys(b.state)])
    const changed=[...fields].filter(k=>!Object.hasOwn(a.state,k)||!Object.hasOwn(b.state,k)||key(a.state[k])!==key(b.state[k]))
    return print({from:a.id,to:b.id,changed:changed.map(field=>({field,before:a.state[field],after:b.state[field]})),
      added:b.actions.filter(x=>!a.actions.some(y=>x.id===y.id)).map(x=>x.id),
      removed:a.actions.filter(x=>!b.actions.some(y=>x.id===y.id)).map(x=>x.id)})
  }
  if(['actor','event','outcome','advance','act','restore','reset'].includes(cmd)){
    if(!arg&&cmd!=='reset') throw Error(help)
    const input=data?JSON.parse(data):undefined
    const command=cmd==='restore'?{from:arg}:cmd==='actor'?{actor:arg}:cmd==='event'?{event:arg,input}:
      cmd==='outcome'?{outcome:arg}:cmd==='advance'?{advance:arg}:{actor:c.actor,action:arg,input}
    const g=update(g=>cmd==='reset'?start(spec):step(spec,g,{from,fork:flags.fork,...command}))
    return print(observe(spec,g))
  }
  throw Error(help)
  })()
  return status
  }
  if(cmd!=='dev'){process.exitCode=await run(call,print);return}
  const host=process.env.HOST??'127.0.0.1'
  const files:Record<string,string>={'/':'dist/index.html','/app.js':'dist/app.js','/review.js':'dist/review.js','/canvas.js':'dist/canvas.js','/style.css':'dist/style.css','/core.js':'dist/core.js','/sdk.js':'dist/sdk.js','/kits.js':'dist/kits.js','/storage.js':'dist/storage.js','/feedback.js':'dist/feedback.js'}
  const mime:Record<string,string>={'.html':'text/html','.js':'text/javascript','.css':'text/css'}
  let seed=start(spec)
  const secret=randomUUID()
  let session:ReturnType<typeof createSession>|undefined
  // One browser serves every view check and closes after five idle minutes.
  let browser:Promise<Browser|undefined>|undefined,idle:ReturnType<typeof setTimeout>|undefined
  const closeBrowser=()=>{const open=browser;browser=undefined;return open?.then(b=>b?.close()).catch(()=>{})}
  viewCheck=async(code,scenarios)=>{
    clearTimeout(idle)
    let open=await browser?.catch(()=>undefined)
    if(!open?.alive)open=await (browser=openBrowser(root))
    idle=setTimeout(closeBrowser,300000).unref()
    return open?open.drive(code,scenarios):skipped
  }
  const clients=new Set<ServerResponse>()
  const notify=(event:string)=>{for(const res of clients)res.write('event: '+event+'\ndata: changed\n\n')}
  if(!hosted){
    mkdirSync(dir,{recursive:true})
    watch(dir,(_,name)=>{
      if(name===version+'.json')notify('message')
      if(name===version+'.proposal.json')notify('proposal')
    })
    let reload:ReturnType<typeof setTimeout>
    const watched=new Set<string>()
    function trackFiles(){
      for(const f of code.files){
        const folder=dirname(f)
        if(watched.has(folder)||folder.includes('node_modules'))continue
        watched.add(folder)
        watch(folder,(_,name)=>{
          if(!name||!code.files.includes(join(folder,name)))return
          clearTimeout(reload)
          reload=setTimeout(async()=>{
            try{
              const next=sources(project)
              const model=(await import(moduleURL(next.model))).default
              const sameModel=version===next.version
              seed=start(model)
              spec=model
              code=next
              version=next.version
              path=join(dir,version+'.json')
              trackFiles()
              notify(sameModel?'view':'reload')
            }catch(e){console.error(e.message.slice(0,400))}
          },120)
        })
      }
    }
    trackFiles()
  }
  // Never trust a length alone. A reset or an agent replacing a branch
  // can produce the same IDs and count with different checkpoint data.
  // Digest states are kept for recent prefixes. A prefix that still starts and ends on the
  // same checkpoint objects has not been rewritten, so only later checkpoints are hashed.
  let marks:{version:string;first:Checkpoint;last:Checkpoint;count:number;hash:Hash}[]=[]
  function digestOf(nodes:Checkpoint[],count:number){
    let from:typeof marks[number]|undefined
    for(const m of marks){
      if(m.version===version&&m.count<=count&&nodes[0]===m.first&&nodes[m.count-1]===m.last&&
        (!from||m.count>from.count))from=m
    }
    if(from?.count!==count){
      const hash=from?from.hash.copy():createHash('sha256').update(version)
      for(let i=from?.count??0;i<count;i++)hash.update(JSON.stringify(nodes[i])).update('\n')
      from={version,first:nodes[0],last:nodes[count-1],count,hash}
      marks.push(from)
      if(marks.length>4)marks.shift()
    }
    return from.hash.copy().digest('hex')
  }
  const reviewDigests=new WeakMap<object,string>()
  function reviewDigest(review:Graph['review']){
    let digest=review&&reviewDigests.get(review)
    if(!digest){
      digest=createHash('sha256').update(JSON.stringify(review??null)).digest('hex')
      if(review)reviewDigests.set(review,digest)
    }
    return digest
  }
  function describeGraph(graph:Graph,since:string):Header{
    const [count,digest,reviewSince]=since.split('.')
    const nodes=graph.nodes,total=nodes.length,known=Number(count)
    const base=Number.isInteger(known)&&known>=1&&known<=total&&digestOf(nodes,known)===digest?known:0
    const reviewHash=reviewDigest(graph.review)
    const keepReview=base>0&&reviewSince===reviewHash
    const token=[total,digestOf(nodes,total),reviewHash].join('.')
    return {active:graph.active,total,base,version,hosted,token,keepReview,
      review:keepReview?undefined:graph.review,
      preview:!since&&total>=4096?observe(spec,graph):undefined}
  }
  const server=createServer(async(req,res)=>{
    function send(body:string|Buffer,type='application/json',status=200) {
      res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})
      res.end(body)
    }
    try {
      const url=new URL(req.url??'/','http://localhost').pathname
      if(url==='/health') return send('{"ok":true}')
      if(!hosted && !['localhost','127.0.0.1'].includes(req.headers.host?.split(':')[0]??'')) return send('{}',undefined,403)
      if(url==='/events'&&!hosted){
        res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache'})
        res.write(': connected\n\n')
        clients.add(res)
        res.once('close',()=>clients.delete(res))
        return
      }
      if(!hosted&&url==='/agent'){
        if(req.method!=='POST'||req.headers['content-type']!=='application/json'||req.headers.origin||
          req.headers['x-laguna-token']!==secret)return send('{}',undefined,403)
        let body=''
        req.setEncoding('utf8')
        for await(const chunk of req){body+=chunk;if(body.length>4<<20)throw Error('Request too large')}
        session??=createSession(project,(code,scenarios)=>viewCheck(code,scenarios))
        return send(JSON.stringify(await session(body)))
      }
      if(!hosted&&url==='/command'){
        if(req.method!=='POST'||req.headers['content-type']!=='application/json'||req.headers.origin||
          req.headers['x-laguna-token']!==secret)return send('{}',undefined,403)
        // A model edited a moment ago may not be loaded yet. The caller then runs the command itself.
        if(sources(project).version!==version)return send('{}',undefined,409)
        let body=''
        req.setEncoding('utf8')
        for await(const chunk of req){body+=chunk;if(body.length>4<<20)throw Error('Request too large')}
        const lines:string[]=[]
        try{
          const request=JSON.parse(body) as Call
          const status=await run(request,x=>lines.push(text(x,request.pretty)))
          return send(JSON.stringify({lines,status}))
        }catch(e){return send(JSON.stringify({lines,status:1,error:(e as Error).message}))}
      }
      if(!hosted&&url==='/feedback'){
        if(req.method==='POST'){
          if(req.headers['content-type']!=='application/json'||
            (req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host))return send('{}',undefined,403)
          let body=''
          req.setEncoding('utf8')
          for await(const chunk of req){body+=chunk;if(body.length>32768)throw Error('Request too large')}
          addNotes(project,JSON.parse(body))
        }
        return send(JSON.stringify({notes:listNotes(project,spec)}))
      }
      if(!hosted&&url==='/proposal'){
        if(req.method==='GET')return send(JSON.stringify(latest(project,version)))
        if(req.method!=='POST'||req.headers['content-type']!=='application/json'||
          (req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host))return send('{}',undefined,403)
        let body=''
        req.setEncoding('utf8')
        for await(const chunk of req){body+=chunk;if(body.length>32768)throw Error('Request too large')}
        const {id,decision,feedback}=JSON.parse(body)
        const result=decide(project,version,id,decision,feedback)
        if(result.status==='approved'&&result.files){
          const next=sources(project)
          const model=(await import(moduleURL(next.model))).default
          seed=start(model)
          code=next
          spec=model
          version=next.version
          path=join(dir,version+'.json')
          notify('reload')
        }
        return send(JSON.stringify(result))
      }
      if(!hosted&&url==='/proposal/page'&&req.method==='GET'){
        const q=new URL(req.url!,'http://localhost').searchParams
        const {graph,ids,code:draft}=comparison(project,version,q.get('id')??'',q.get('side')??'',q.get('at'))
        res.setHeader('Content-Security-Policy',"sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline' data:; style-src 'unsafe-inline'; img-src data: blob:")
        return send(standalone(root,project,graph,version,{proposalIds:ids,draft}),'text/html')
      }
      if(url==='/graph'){
        let graph:Graph
        if(req.method==='POST'){
          if(hosted||req.headers['content-type']!=='application/json'||
             (req.headers.origin && new URL(req.headers.origin).host!==req.headers.host)) return send('{}',undefined,403)
          let raw=''
          req.setEncoding('utf8')
          for await(const chunk of req){raw+=chunk;if(raw.length>65536) throw Error('Request too large')}
          const {command,revision}=JSON.parse(raw)
          graph=update(g=>{
            if(revision!==g.nodes.length+':'+g.active) throw Error('Map changed. Try again.')
            return step(spec,g,command)
          })
        }else graph=hosted?seed:read()
        if(req.headers.accept==='application/x-ndjson'){
          const since=new URL(req.url!,'http://localhost').searchParams.get('since')??''
          const header=describeGraph(graph,since)
          res.writeHead(200,{'Content-Type':'application/x-ndjson','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})
          res.write(JSON.stringify(header)+'\n')
          for(const batch of batches(graph,header.base)){
            if(res.destroyed)return
            if(!res.write(JSON.stringify(batch)+'\n')){
              const controller=new AbortController()
              const stop=()=>controller.abort()
              res.once('close',stop)
              try{await once(res,'drain',{signal:controller.signal})}
              finally{res.off('close',stop)}
            }
          }
          return res.end()
        }
        return send(JSON.stringify({version,hosted,graph}))
      }
      const p=Object.hasOwn(files,url)?join(root,files[url]):null
      if(url==='/model.js'||url==='/view.js')return send(url==='/model.js'?code.model:code.view,'text/javascript')
      if(!p||!existsSync(p))return send('Missing','text/plain',404)
      send(readFileSync(p),mime[extname(p)])
    }catch(e){
      if(res.headersSent)return res.destroy()
      send(JSON.stringify({error:e.message}),undefined,400)
    }
  }).listen(port,host,()=>{
    const bound=(server.address() as import('node:net').AddressInfo).port
    console.log('Laguna • '+spec.name+' http://'+host+':'+bound)
    if(hosted)return
    // Lets CLI commands for this project find the server. Removed when it stops.
    const record=join(dir,'server.json')
    writeFileSync(record,JSON.stringify({port:bound,token:secret,pid:process.pid}),{mode:0o600})
    const stop=()=>{
      try{if(JSON.parse(readFileSync(record,'utf8')).pid===process.pid)unlinkSync(record)}catch{}
    }
    process.once('exit',stop)
    for(const signal of ['SIGINT','SIGTERM'] as const)process.once(signal,()=>{void Promise.resolve(closeBrowser()).finally(()=>process.exit(0))})
  })
}
main().catch(e=>{console.error(cmd==='agent'?JSON.stringify({ok:false,command:cmd,error:e.message}):e.message);process.exitCode=1})
