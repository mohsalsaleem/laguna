import test from 'node:test'
import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {createServer} from 'node:http'
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,relative,resolve} from 'node:path'
import {browserPath} from '../dist/rendered.js'
import {checkUI,expectUI} from '../dist/react.js'
import {register} from '../dist/register.js'
import {uiSpec} from '../dist/ui.js'

const esbuild=await import('esbuild').catch(()=>undefined)
const skip=browserPath()&&esbuild?false:'Requires Chromium and npm install'
const app=(registered,extra='')=>`import {memo,forwardRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
${registered?`import {register} from '${resolve('dist/register.js')}'`:''}
const Title=({children})=><h1 style={{margin:0,font:'28px/36px sans-serif'}}>{children}</h1>
const Lead=memo(({children,gap=8})=><p style={{margin:gap+'px 0 16px',font:'16px/24px sans-serif'}}>{children}</p>)
Lead.displayName='Lead'
const Base=p=><button {...p}/>
const Button=forwardRef(({variant='primary',...p},ref)=><Base {...p} style={{display:'block',height:40,border:0,marginBottom:10,background:variant==='primary'?'#06c':'#eee',...p.style}}/>)
Button.displayName='Button'
${registered?'register({Title,Lead,Button})':''}
const Page=({name,children})=><section style={{padding:32}}><Title>{name}</Title>{children}</section>
function Team(){
  const [open,set]=useState(false)
  return <Page name="Team"><Lead>Your people</Lead>
    <Button id="invite" onClick={()=>set(true)}>Invite</Button>
    {open&&<Button style={{height:36}}>Send</Button>}
  </Page>
}
const pages={
  '/team':<Team/>,
  '/a':<Page name="A"><Lead>Words</Lead><Button>Go</Button><Button variant="quiet">Back</Button></Page>,
  '/b':<Page name="B"><Lead>Words</Lead><Button>Go</Button><Button variant="quiet">Back</Button></Page>,
  '/c':<Page name="C"><Lead>Words</Lead><Button>Go</Button><Button variant="quiet">Back</Button></Page>,
  '/copy':<Page name="Copy">
    <Lead gap={12}>Words</Lead>
  </Page>,
  '/drift':<Page name="Drift">
    <Lead gap={12}>Words</Lead>
    <button style={{height:40}}>Rogue</button>
  </Page>
}
createRoot(document.getElementById('root')).render(pages[location.pathname])`
const line=text=>app(false).split('\n').findIndex(l=>l.includes(text))+1
const spec={
  parts:{title:{component:'Title'},lead:{component:'Lead'},Button:{component:'Button'},primary:{component:'Button',props:{variant:['primary',null]}},button:'button'},
  rules:[{id:'title-lead',gap:['title','lead'],is:8},{id:'button',style:'Button',is:{height:40}},
    {id:'blue',style:'primary',is:{'background-color':'#06c'}},{id:'known',known:'button',as:['Button']}]
}
async function serve(t,{version='',minify=false,registered=false}={}){
  const out=await esbuild.build({stdin:{contents:app(registered),loader:'jsx',resolveDir:process.cwd(),sourcefile:'src/pages.jsx'},bundle:true,write:false,
    jsx:'automatic',jsxDev:!minify,minify,sourcemap:minify?false:'inline',define:{'process.env.NODE_ENV':minify?'"production"':'"development"'},
    ...(version?{alias:{react:'react'+version,'react-dom':'react-dom'+version}}:{})})
  const js=out.outputFiles[0].text
  const server=createServer((req,res)=>{
    if(req.url==='/gone')return res.writeHead(404).end()
    if(req.url==='/drift?private'&&!req.headers.cookie?.includes('session=yes'))return res.writeHead(302,{Location:'/a'}).end()
    res.writeHead(200,{'Content-Type':req.url==='/app.js'?'text/javascript':'text/html'})
    res.end(req.url==='/app.js'?js:req.url==='/plain'?'<h1>No React</h1>':'<!doctype html><body style="margin:0"><div id="root"></div><script src="/app.js"></script>')
  })
  await new Promise(done=>server.listen(0,'127.0.0.1',done))
  const dir=mkdtempSync(join(tmpdir(),'laguna-react-'))
  t.after(()=>{server.close();rmSync(dir,{recursive:true,force:true})})
  writeFileSync(join(dir,'ui.json'),JSON.stringify(spec))
  const origin='http://127.0.0.1:'+server.address().port
  const run=(...args)=>new Promise(done=>execFile(process.execPath,['cli.js','react',...args.map(a=>a.startsWith('/')?origin+a:a),'--project',dir],{encoding:'utf8'},
    (error,stdout,stderr)=>done({code:error?.code??0,err:stderr,report:stdout.trim()?JSON.parse(stdout):undefined})))
  return {origin,dir,run}
}

test('component parts are validated and belong to laguna react',t=>{
  const dir=mkdtempSync(join(tmpdir(),'laguna-react-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const path=join(dir,'ui.json')
  writeFileSync(path,JSON.stringify(spec))
  assert.equal(uiSpec(path,true).rules.length,4)
  assert.throws(()=>uiSpec(path),/Use laguna react/)
  writeFileSync(path,JSON.stringify({parts:{a:{component:'A',prop:{}}},rules:spec.rules}))
  assert.throws(()=>uiSpec(path,true),/Expected \{component, props\}/)
  assert.throws(()=>register({Button:undefined}),/React component for Button/)
})

for(const [label,options] of [
  ['React 19',{registered:true}],['React 18',{version:'-18',registered:true}],
  ['minified React 19',{minify:true,registered:true}],['minified React 18',{version:'-18',minify:true,registered:true}]
])test(label+': rules follow components through wrappers and props',{skip},async t=>{
  const {run}=await serve(t,options)
  const [good,bad]=await Promise.all([run('/a','/b','--strict'),run('/a','/drift')])
  assert.equal(good.report?.status,'passed',JSON.stringify(good))
  assert.equal(bad.code,1)
  assert.deepEqual(bad.report.failed.map(f=>[f.rule,f.component,f.to,f.actual,f.screens]),
    [['title-lead','Title','Lead',12,['/drift']],['known',undefined,undefined,'not a known part',['/drift']]])
})

test('a development build needs no setup and failures name the line to edit',{skip},async t=>{
  const {run}=await serve(t)
  const [bad,draft,plain]=await Promise.all([run('/drift'),run('/a','/b','/c','/drift','--suggest'),run('/plain')])
  const rogue=bad.report.failed.find(f=>f.rule==='known')
  assert.equal(rogue.source,'src/pages.jsx:'+line('>Rogue<'),JSON.stringify(bad))
  const odd=draft.report.outliers.find(o=>o.part==='h1')
  assert.deepEqual(odd?.differs,{'gap to Lead':{is:12,usual:8,agree:'3 of 4'}},JSON.stringify(draft.report))
  assert.deepEqual(odd.places[0].screens,['/drift'])
  assert.match(plain.err,/No React app found/)
})

test('a draft from registered components keeps their variants apart',{skip},async t=>{
  const {run}=await serve(t,{registered:true,minify:true})
  const {parts,rules}=(await run('/a','/b','/c','--suggest')).report.spec
  assert.deepEqual([parts.Button,parts['Button variant=quiet']],
    [{component:'Button',props:{variant:null}},{component:'Button',props:{variant:'quiet'}}])
  assert.equal(rules.find(r=>r.style==='Button variant=quiet').is.height,40)
})

test('a minified build without registration explains itself instead of passing',{skip},async t=>{
  const {run}=await serve(t,{minify:true})
  const {report}=await run('/a')
  // Lead and Button keep an explicit displayName. Title does not.
  assert.equal(report.status,'inconclusive')
  assert.deepEqual(report.unexercised,['title-lead'])
  assert.deepEqual(report.missing,['Title'])
  assert.match(report.hint,/Register these components/)
})

test('accepted violations stay quiet until there are more of them',{skip},async t=>{
  const {run,dir}=await serve(t)
  assert.match((await run('/drift','/gone','--accept')).err,/Nothing accepted, because \/gone was not measured/)
  assert.equal((await run('/drift','/a')).code,1)
  assert.equal((await run('/drift','/a','--accept')).report.accepted,2)
  // Moving code changes line numbers only.
  assert(!readFileSync(join(dir,'ui.accepted.json'),'utf8').match(/jsx:\d/))
  const [same,copied]=await Promise.all([run('/drift','/a'),run('/drift','/a','/copy')])
  assert.deepEqual([same.code,same.report.status,same.report.accepted],[0,'passed',2])
  assert.equal(copied.code,1)
  assert.deepEqual([...new Set(copied.report.failed.map(f=>f.rule))],['title-lead'])
  assert.equal(copied.report.failed[0].accepted,1)
})

test('pages behind a login are measured with a saved session, and a redirect is never mistaken for the page',{skip},async t=>{
  const {run,dir,origin}=await serve(t),state=join(dir,'state.json')
  writeFileSync(state,JSON.stringify({cookies:[{name:'session',value:'yes',domain:'127.0.0.1',path:'/',expires:-1,httpOnly:true,secure:false,sameSite:'Lax'}],origins:[{origin,localStorage:[]}]}))
  const [out,signed,partial]=await Promise.all([run('/drift?private'),run('/drift?private','--storage',relative('.',state)),run('/a','/gone')])
  assert.deepEqual(out.report.redirected,[{from:'/drift?private',to:'/a'}])
  assert.equal(out.report.status,'inconclusive')
  assert.equal(signed.report.redirected,undefined)
  assert(signed.report.failed.length)
  // One page that fails to load does not hide the others, and the run does not pass.
  assert.equal(partial.report.status,'inconclusive')
  assert.equal(partial.report.errors[0].page,'/gone')
})

test('a browser test checks the state it reached and leaves the page as it was',{skip},async t=>{
  const {chromium}=await import('playwright-core').catch(()=>({}))
  if(!chromium)return t.skip('Requires playwright-core')
  const {origin,dir}=await serve(t)
  const browser=await chromium.launch({executablePath:browserPath(),args:process.env.LAGUNA_CHROME_ARGS?.split(' ').filter(Boolean)??[]})
  t.after(()=>browser.close())
  const page=await browser.newPage(),options={spec:join(dir,'ui.json')}
  await page.goto(origin+'/team')
  assert.deepEqual((await expectUI(page,options)).failed,[])
  await page.click('#invite')
  await assert.rejects(expectUI(page,options),new RegExp('button: Button "Send" at src/pages\\.jsx:'+line('>Send<')+' has height 36, expected 40'))
  assert.equal(await page.evaluate('document.adoptedStyleSheets.length'),0)
  assert.equal((await checkUI(page,options)).failed.length,1)
  writeFileSync(join(dir,'ui.accepted.json'),JSON.stringify({[JSON.stringify(['button','src/pages.jsx','Button','height',36])]:1}))
  assert.equal((await expectUI(page,options)).accepted,1)
})
