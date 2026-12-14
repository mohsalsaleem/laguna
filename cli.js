#!/usr/bin/env node
import {readFileSync,writeFileSync,mkdirSync,renameSync,existsSync,openSync,closeSync,unlinkSync} from 'node:fs'
import {resolve,join,extname} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createServer} from 'node:http'
import {createHash} from 'node:crypto'
import {catalog,buildRegistry,install,skill,version as packageVersion} from './src/registry.js'
import {atlas} from './src/atlas.js'
import {check} from './src/check.js'
import {standalone} from './src/export.js'
import {start,step,observe,explore,key} from './src/core.js'
const root=fileURLToPath(new URL('.',import.meta.url))
const args=process.argv.slice(2)
function option(name,fallback) {
  const i=args.indexOf('--'+name)
  if(i<0) return fallback
  if(!args[i+1]) throw Error('Missing --'+name+' value')
  return args.splice(i,2)[1]
}
const explicitProject=option('project')
const project=resolve(explicitProject??(existsSync('model.js')?'.':join(root,'sample')))
const template=option('template','starter')
const itemName=option('name')
const from=option('from')
const port=Number(option('port',process.env.PORT??3000))
const [cmd,arg,data]=args
const print=x=>console.log(JSON.stringify(x,null,2))
const help=`laguna list
laguna init DIR [--template NAME]
laguna add NAME|ITEM.json|HTTPS_URL [DIR]
laguna skill codex|claude
laguna registry build DIR [--project DIR --name SLUG]
laguna dev [--port 3000]
laguna check | atlas [MAX_ACTIONS] | export FILE.html [--raw]
laguna inspect [ID] | map | restore ID | reset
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
    const dir=await install(cmd==='init'?template:arg,cmd==='init'?arg:data)
    return console.log('Created '+dir+'\nReview the source before running it. Then run laguna atlas and laguna dev from that directory.')
  }
  const file=name=>join(project,name)
  const spec=(await import(pathToFileURL(file('model.js')))).default
  const version=createHash('sha256').update(readFileSync(file('model.js'))).digest('hex').slice(0,16)
  const dir=file('.laguna')
  const path=join(dir,version+'.json')
  const hosted=process.env.LAGUNA_HOSTED==='1'
  const read=()=>existsSync(path)?JSON.parse(readFileSync(path)):start(spec)
  function update(fn) {
    mkdirSync(dir,{recursive:true})
    const fd=openSync(path+'.lock','wx')
    try {
      const g=fn(read())
      writeFileSync(path+'.tmp',JSON.stringify(g))
      renameSync(path+'.tmp',path)
      return g
    } finally {closeSync(fd);unlinkSync(path+'.lock')}
  }
  if(cmd==='check'){
    const view=await import(pathToFileURL(file('view.js')))
    const scenarios=JSON.parse(readFileSync(file('scenarios.json'),'utf8'))
    return print(check(spec,view,scenarios))
  }
  async function expanded(limit){
    const cases=existsSync(file('scenarios.json'))?JSON.parse(readFileSync(file('scenarios.json'),'utf8')):[]
    const view=await import(pathToFileURL(file('view.js')))
    return graph=>atlas(spec,view,cases,graph,limit)
  }
  if(cmd==='atlas'){
    const expand=await expanded(Number(arg??150))
    const {review,nodes}=update(expand)
    const {routes,...report}=review
    return print({...report,journeys:routes.length,checkpoints:nodes.length})
  }
  if(cmd==='export'){
    if(!arg?.endsWith('.html')) throw Error('Provide a new .html destination')
    const g=read()
    const output=args.includes('--raw')?g:(await expanded(g.review?.limit))(g)
    if(output.review) print({journeys:output.review.routes.length,pending:output.review.pending,errors:output.review.errors})
    writeFileSync(arg,standalone(root,project,output,version),{flag:'wx'})
    return console.log('Wrote '+arg)
  }
  if(cmd==='map') return print(read())
  if(cmd==='inspect') return print(observe(spec,read(),arg??from))
  if(cmd==='expect'){
    const state=observe(spec,read(),from).state
    const value=arg.split('.').reduce((obj,k)=>obj?.[k],state)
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
  const files={'/':'src/index.html','/app.js':'src/app.js','/style.css':'src/style.css','/core.js':'src/core.js','/sdk.js':'src/sdk.js'}
  const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.zip':'application/zip'}
  const seed=start(spec)
  const server=createServer(async(req,res)=>{
    function send(body,type='application/json',status=200) {
      res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})
      res.end(body)
    }
    try {
      const url=new URL(req.url,'http://localhost').pathname
      if(url==='/health') return send('{"ok":true}')
      if(!hosted && !['localhost','127.0.0.1'].includes(req.headers.host?.split(':')[0])) return send('{}',undefined,403)
      if(url==='/graph'){
        let graph=hosted?seed:read()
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
        }
        return send(JSON.stringify({version,hosted,graph}))
      }
      if(url==='/sample.html' && process.env.LAGUNA_DOWNLOAD==='1'){
        res.setHeader('Content-Disposition','attachment; filename="Laguna.html"')
        return send(standalone(root,project,seed,version),'text/html')
      }
      if(url==='/library.html' && process.env.LAGUNA_DOWNLOAD==='1'){
        const demo=join(root,'examples/library')
        const model=(await import(pathToFileURL(join(demo,'model.js')))).default
        return send(standalone(root,demo,start(model),'library'),'text/html')
      }
      let p=Object.hasOwn(files,url)?join(root,files[url]):null
      if(['/model.js','/view.js'].includes(url)) p=file(url.slice(1))
      if(url==='/laguna.zip'&&process.env.LAGUNA_DOWNLOAD==='1') p=join(root,'laguna.zip')
      if(!p||!existsSync(p))return send('Missing','text/plain',404)
      send(readFileSync(p),mime[extname(p)])
    }catch(e){send(JSON.stringify({error:e.message}),undefined,400)}
  }).listen(port,host,()=>console.log('Laguna • '+spec.name+' http://'+host+':'+server.address().port))
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
