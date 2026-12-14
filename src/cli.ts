#!/usr/bin/env node
import {readFileSync,writeFileSync,mkdirSync,renameSync,existsSync,openSync,closeSync,unlinkSync} from 'node:fs'
import {resolve,join,extname,dirname} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createServer} from 'node:http'

import {catalog,buildRegistry,install,skill,version as packageVersion} from './registry.js'
import {comparison,decide,latest} from './proposal.js'
import {agent} from './session.js'
import {expand} from './tasks.js'
import {sources,moduleURL} from './project.js'
import {createHash} from 'node:crypto'
import {once} from 'node:events'
import {encode,decode,batches,type Header} from './storage.js'
import {watch} from 'node:fs'
import type {ServerResponse} from 'node:http'
import type {Graph,Prototype} from './core.js'
import {check} from './check.js'
import {standalone,sandboxDocument} from './export.js'
import {contextFor,resolveViewport,start,step,observe,explore,key} from './core.js'
const root=fileURLToPath(new URL('../',import.meta.url))
const args=process.argv.slice(2)
function option(name:string,fallback?:string) {
  const i=args.indexOf('--'+name)
  if(i<0) return fallback
  if(!args[i+1]) throw Error('Missing --'+name+' value')
  return args.splice(i,2)[1]
}
const explicitProject=option('project')
const project=resolve(explicitProject??((existsSync('model.js')||existsSync('model.ts'))?'.':join(root,'sample')))
const template=option('template','starter')
const itemName=option('name')
const from=option('from')
const budget=option('limit')
const stateFields=option('fields')
const port=Number(option('port',process.env.PORT??'3000'))
const [cmd,arg,data]=args
const print=(x:unknown)=>console.log(JSON.stringify(x,null,2))
const help=`laguna list
laguna init DIR [--template NAME|react]
laguna add NAME|ITEM.json|HTTPS_URL [DIR]
laguna skill codex|claude
laguna registry build DIR [--project DIR --name SLUG]
laguna dev [--port 3000]
laguna agent [REQUEST.json]  (one JSON request per stdin line without a file)
laguna goal 'JSON_EXPECT' [--name LABEL] [--from ID] [--limit N] | audit
laguna doctor | describe | actions [ID] | coverage | check | atlas [MAX_ACTIONS] | export FILE.html [--raw] [--sandbox]
laguna context [ACTION] [--from ID] [--fields a,b]
laguna inspect [ID] | diff BEFORE AFTER | map | restore ID | reset
laguna act ACTION [JSON] [--from ID] | fork ACTION [JSON] [--from ID]
laguna explore [MAX_ACTIONS] | expect FIELD JSON [--from ID]
Use --project DIR for any project. Reset replaces the saved graph with the initial journey.`
async function main(){
  if(!cmd||['help','--help'].includes(cmd)) return console.log(help)
  if(cmd==='--version'||cmd==='-v')return console.log(packageVersion)
  if(cmd==='list')return print(catalog.map(({name,title})=>({name,title})))
  if(cmd==='skill')return console.log('Installed Laguna in '+skill(arg))
  if(cmd==='registry'&&arg==='build')
    return print(buildRegistry(data,explicitProject&&project,itemName))
  if(cmd==='add'||cmd==='init'){
    if(!arg) throw Error(help)
    const dir=await install(cmd==='init'?template!:arg,cmd==='init'?arg:data)
    return console.log('Created '+dir+'\nReview the source before running it. React templates require npm install in the new directory. Then run laguna atlas and laguna dev from that directory.')
  }
  if(cmd==='agent')return agent(project,arg)
  const file=(name:string)=>join(project,name)
  let code=sources(project)
  let spec:Prototype=(await import(moduleURL(code.model))).default
  let version=code.version
  const dir=file('.laguna')
  let path=join(dir,version+'.json')
  const cases=()=>existsSync(file('scenarios.json'))?JSON.parse(readFileSync(file('scenarios.json'),'utf8')):[]
  const hosted=process.env.LAGUNA_HOSTED==='1'
  const read=()=>existsSync(path)?decode(readFileSync(path,'utf8')):start(spec)
  function update(fn:(graph:Graph)=>Graph) {
    mkdirSync(dir,{recursive:true})
    const fd=openSync(path+'.lock','wx')
    try {
      const g=fn(read())
      writeFileSync(path+'.tmp',encode(g))
      renameSync(path+'.tmp',path)
      return g
    } finally {closeSync(fd);unlinkSync(path+'.lock')}
  }
  if(cmd==='check'||cmd==='doctor'){
    const view=await import(moduleURL(code.view))
    const report=check(spec,view,cases())
    return print(cmd==='check'?report:{ok:true,name:spec.name,version,files:code.files.length,...report})
  }
  if(cmd==='context')return print(contextFor(spec,read(),{from,action:arg,fields:stateFields?.split(',')}))
  if(cmd==='actions')return print(observe(spec,read(),arg??from).actions)
  if(cmd==='describe'){
    const g=read()
    return print({name:spec.name,viewport:resolveViewport(spec.viewport),version,initial:observe(spec,g,'s1'),current:observe(spec,g),scenarios:cases().map((c:{name:string})=>c.name)})
  }
  if(cmd==='atlas'||cmd==='coverage'||cmd==='goal'||cmd==='audit'){
    const goal=cmd==='goal'?{name:itemName??'Explore outcome',expect:JSON.parse(arg??'{}'),
      ...(from?{from}:{}),...(budget?{limit:Number(budget)}:{})}:undefined
    const before=read()
    const g=await expand(code,cases(),before,goal?150:Number(arg??150),goal)
    if(cmd!=='coverage')update(current=>{
      if(JSON.stringify(current)!==JSON.stringify(before))throw Error('Graph changed during exploration. Retry atlas.')
      return g
    })
    if(cmd==='goal'||cmd==='audit'){
      const {goal,findings,pending,grouped}=g.review
      return print({goal,findings,pending,grouped})
    }
    const {routes,...report}=g.review
    const titles=new Map<string,number>()
    const terminal:string[]=[]
    for(const n of g.nodes){
      const name=spec.title(n.state)
      titles.set(name,(titles.get(name)??0)+1)
      if(!Object.keys(spec.actions(structuredClone(n.state))).length)terminal.push(n.id)
    }
    return print({...report,journeys:routes.length,checkpoints:g.nodes.length,
      ...(cmd==='coverage'?{byTitle:Object.fromEntries(titles),terminal}:{} )})
  }
  if(cmd==='export'){
    if(!arg?.endsWith('.html')) throw Error('Provide a new .html destination')
    const g=read()
    const output=args.includes('--raw')?g:await expand(code,cases(),g,g.review?.limit)
    if(output.review) print({journeys:output.review.routes.length,pending:output.review.pending,errors:output.review.errors})
    const html=standalone(root,project,output,version)
    writeFileSync(arg,args.includes('--sandbox')?sandboxDocument(html):html,{flag:'wx'})
    return console.log('Wrote '+arg)
  }
  if(cmd==='diff'){
    if(!arg||!data)throw Error('Provide two checkpoint IDs')
    const g=read()
    const a=observe(spec,g,arg),b=observe(spec,g,data)
    const fields=new Set([...Object.keys(a.state),...Object.keys(b.state)])
    const changed=[...fields].filter(k=>!Object.hasOwn(a.state,k)||!Object.hasOwn(b.state,k)||key(a.state[k])!==key(b.state[k]))
    return print({from:arg,to:data,changed:changed.map(field=>({field,before:a.state[field],after:b.state[field]})),
      added:b.actions.filter(x=>!a.actions.some(y=>x.id===y.id)).map(x=>x.id),
      removed:a.actions.filter(x=>!b.actions.some(y=>x.id===y.id)).map(x=>x.id)})
  }
  if(cmd==='map') return print(read())
  if(cmd==='inspect') return print(observe(spec,read(),arg??from))
  if(cmd==='expect'){
    const state=observe(spec,read(),from).state
    const value=arg.split('.').reduce<any>((obj,k)=>obj?.[k],state)
    if(key(value)!==key(JSON.parse(data))) throw Error('Expected '+arg+' = '+data+', got '+JSON.stringify(value))
    return print({passed:true,value})
  }
  if(['act','fork','restore','explore','reset'].includes(cmd)){
    if(!arg && !['explore','reset'].includes(cmd)) throw Error(help)
    const g=update(g=>cmd==='reset'?start(spec):cmd==='explore'?explore(spec,g,Number(arg??30)):
      step(spec,g,cmd==='restore'?{from:arg}:{action:arg,input:data?JSON.parse(data):null,from,fork:cmd==='fork'}))
    return print(observe(spec,g))
  }
  if(cmd!=='dev') throw Error(help)
  const host=process.env.HOST??'127.0.0.1'
  const files:Record<string,string>={'/':'dist/index.html','/app.js':'dist/app.js','/review.js':'dist/review.js','/canvas.js':'dist/canvas.js','/style.css':'dist/style.css','/core.js':'dist/core.js','/sdk.js':'dist/sdk.js','/kits.js':'dist/kits.js','/storage.js':'dist/storage.js'}
  const mime:Record<string,string>={'.html':'text/html','.js':'text/javascript','.css':'text/css','.zip':'application/zip'}
  let seed=start(spec)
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
  function describeGraph(graph:Graph,since:string):Header{
    const [count,digest,reviewDigest]=since.split('.')
    const hash=createHash('sha256').update(version)
    let base=0
    for(let i=0;i<graph.nodes.length;i++){
      hash.update(JSON.stringify(graph.nodes[i])).update('\n')
      if(i+1===Number(count)&&hash.copy().digest('hex')===digest)base=i+1
    }
    const reviewHash=createHash('sha256').update(JSON.stringify(graph.review??null)).digest('hex')
    const keepReview=base>0&&reviewDigest===reviewHash
    const total=graph.nodes.length
    const token=[total,hash.digest('hex'),reviewHash].join('.')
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
        return send(standalone(root,project,graph,version,ids,draft),'text/html')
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
      if(url==='/sample.html' && process.env.LAGUNA_DOWNLOAD==='1'){
        res.setHeader('Content-Disposition','attachment; filename="Laguna.html"')
        return send(standalone(root,project,seed,version),'text/html')
      }
      if(url==='/library.html' && process.env.LAGUNA_DOWNLOAD==='1'){
        const demo=join(root,'examples/library')
        const model=(await import(pathToFileURL(join(demo,'model.js')).href)).default
        return send(standalone(root,demo,start(model),'library'),'text/html')
      }
      let p=Object.hasOwn(files,url)?join(root,files[url]):null
      if(url==='/model.js'||url==='/view.js')return send(url==='/model.js'?code.model:code.view,'text/javascript')
      if(url==='/laguna.zip'&&process.env.LAGUNA_DOWNLOAD==='1') p=join(root,'laguna.zip')
      if(!p||!existsSync(p))return send('Missing','text/plain',404)
      send(readFileSync(p),mime[extname(p)])
    }catch(e){
      if(res.headersSent)return res.destroy()
      send(JSON.stringify({error:e.message}),undefined,400)
    }
  }).listen(port,host,()=>console.log('Laguna • '+spec.name+' http://'+host+':'+(server.address() as import('node:net').AddressInfo).port))
}
main().catch(e=>{console.error(['doctor','coverage','agent'].includes(cmd)?JSON.stringify({ok:false,command:cmd,error:e.message}):e.message);process.exitCode=1})
