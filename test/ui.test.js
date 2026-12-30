import test from 'node:test'
import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {createServer} from 'node:http'
import {cpSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {browserPath} from '../dist/rendered.js'
import {uiReport,uiSpec} from '../dist/ui.js'

const folder=t=>{
  const dir=mkdtempSync(join(tmpdir(),'laguna-ui-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  return dir
}
const run=(...args)=>new Promise(done=>execFile(process.execPath,['cli.js',...args],{encoding:'utf8'},(error,out,err)=>
  done({code:error?.code??0,err,report:out.trim()?JSON.parse(out):undefined})))

test('a product extends a shared design system and mistakes in either file are named',t=>{
  const dir=folder(t),path=join(dir,'ui.json')
  const write=(name,value)=>writeFileSync(join(dir,name),JSON.stringify(value))
  write('system.json',{tokens:{space:[8,16],type:14},parts:{title:'h1'},rules:[{id:'gap',gap:['title','next'],is:'$space'}]})
  write('ui.json',{extends:'system.json',tokens:{space:[4,8]},parts:{body:'p'},rules:[{id:'body',style:'body',is:{'font-size':'$type'}}]})
  const spec=uiSpec(path)
  assert.deepEqual(spec.parts,{title:'h1',body:'p'})
  assert.deepEqual(spec.rules.map(r=>r.is),[[4,8],{'font-size':14}])
  const rejects=(rule,message)=>{write('ui.json',{parts:{a:'a'},rules:[rule]});assert.throws(()=>uiSpec(path),message)}
  rejects({id:'x',gap:['a','nxt'],is:8},/Unknown part nxt in rule x/)
  rejects({id:'x',gap:['a','next'],is:'$gone'},/Unknown token \$gone/)
  rejects({id:'x',gap:['a','next'],is:'8px'},/pixel numbers/)
  rejects({id:'x',gap:['a','next'],is:8,edge:'left'},/Unknown field edge/)
  rejects({id:'x',style:'a',same:'a',of:['color']},/Use one of/)
  rejects({id:'x',style:'a',is:{height:'3em'}},/number of pixels for height/)
  write('ui.json',{extends:'ui.json'})
  assert.throws(()=>uiSpec(path),/Circular/)
})

test('one cause is reported once, and a rule that matched nothing never passes',()=>{
  const spec={parts:{},rules:[{id:'gap',gap:['a','next'],is:8,except:['Quiet']},{id:'never',style:'a',is:{}},{id:'same',same:'a',of:['height']}]}
  const empty={matched:0,misses:[],values:[]}
  const wrong={matched:1,misses:[{at:'h1',to:'p',actual:12,expected:8}],values:[]}
  const height=value=>({matched:1,misses:[],values:[{at:'button',property:'height',value}]})
  const screens=['One','Two','Quiet','Two'].map((title,i)=>({title,steps:Array(i).fill({action:'go',input:null})}))
  const report=uiReport(spec,screens,[[wrong,empty,height(40)],[wrong,empty,height(40)],[wrong,empty,height(44)],[wrong,empty,height(40)]])
  assert.deepEqual(report.unexercised,['never'])
  assert.deepEqual(report.failed.map(f=>[f.rule,f.actual,f.expected,f.screens,f.states,f.steps.length]),
    [['gap',12,8,['One','Two'],3,0],['same',44,40,['Quiet'],1,2]])
})

const skip=browserPath()?false:'Requires Chrome or Chromium'
test('Encore conforms, and regressions its scenarios cannot see are caught',{skip},async t=>{
  const source=readFileSync('examples/encore/view.js','utf8')
  const change=(from,to)=>{assert.equal(source.split(from).length,2);return source.replace(from,()=>to)}
  const cases=[
    [source],
    // Padding and margin look the same here, so both conform.
    [change('margin:14px 0 8px}','margin:14px 0 0;padding-bottom:8px}')],
    [change('margin:14px 0 8px}','margin:14px 0 7px}'),'title-lead',7],
    [change('h2{font:','h2{padding-left:2px;font:'),'left-edge',24],
    [change('p{color:#b9b2c6','p{color:#b0b0b0'),'text-colors','rgb(176, 176, 176)'],
    [change("h('p', {}, 'Your seats are released","h('p', {style:{marginTop:'16px'}}, 'Your seats are released"),'title-lead',16]
  ]
  await Promise.all(cases.map(async([view,rule,actual])=>{
    const dir=join(folder(t),'encore')
    cpSync('examples/encore',dir,{recursive:true})
    writeFileSync(join(dir,'view.js'),view)
    const {code,report}=await run('ui','--strict','--project',dir)
    assert.equal(report.states,28)
    assert.equal(code,rule?1:0)
    assert.equal(report.status,rule?'failed':'passed')
    if(rule)assert(report.failed.some(f=>f.rule===rule&&f.actual===actual),JSON.stringify(report.failed))
    // The path to the only affected screen is enough to see the defect.
    if(actual===16)assert.deepEqual(report.failed.map(f=>[f.screens.length,f.steps.at(-1).action]),[[1,'refund']])
  }))
})

test('labels side by side are each measured to what is below them',{skip},async t=>{
  const server=createServer((req,res)=>res.writeHead(200,{'Content-Type':'text/html'}).end(`<style>*{margin:0}main{display:grid;grid-template-columns:100px 100px}</style>
    <main><h2>One</h2><h2>Two</h2><p style="margin-top:12px">Under one</p><p style="margin-top:8px">Under two</p></main>`))
  await new Promise(done=>server.listen(0,'127.0.0.1',done))
  t.after(()=>server.close())
  const dir=folder(t)
  writeFileSync(join(dir,'ui.json'),JSON.stringify({parts:{title:'h2',lead:'p'},rules:[{id:'gap',gap:['title','lead'],is:8}]}))
  const {report}=await run('ui','http://127.0.0.1:'+server.address().port+'/','--project',dir)
  assert.deepEqual(report.failed.map(f=>[f.text,f.actual]),[['One',12]])
})

test('product pages are measured under a strict policy, and a page that drifts stands out without a spec',{skip},async t=>{
  const page=(gap,extra='')=>`<!doctype html><style>body{margin:0;font:16px/20px sans-serif}h1{font-size:28px;margin:0 0 ${gap}px}p{margin:0 0 16px}
    button{height:40px;border:0;background:#06c;transition:height 9s}</style><main><h1>Title</h1><p>Words</p><button>Go</button>${extra}</main>`
  const pages={'/a':page(8),'/b':page(8),'/c':page(8),'/new':page(14,'<button style="height:36px" class="rogue">Buy</button>')}
  const server=createServer((req,res)=>{
    res.writeHead(pages[req.url]?200:404,{'Content-Type':'text/html','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'"})
    res.end(pages[req.url]??'<h1>Gone</h1>')
  })
  await new Promise(done=>server.listen(0,'127.0.0.1',done))
  t.after(()=>server.close())
  const urls=Object.keys(pages).map(path=>`http://127.0.0.1:${server.address().port}${path}`)
  const dir=join(folder(t),'product')
  mkdirSync(dir)
  const draft=(await run('ui','--suggest',...urls,'--project',dir)).report
  assert(draft.outliers.some(o=>o.part==='h1'&&o.to==='p'&&o.usual===8&&o.actual===14&&o.screens[0]===urls[3]),JSON.stringify(draft.outliers))
  draft.spec.parts.button='button:not(.rogue)'
  draft.spec.parts.any='button'
  draft.spec.rules.push({id:'system-buttons',known:'any',as:['button']})
  writeFileSync(join(dir,'ui.json'),JSON.stringify(draft.spec))
  const [good,bad,gone]=await Promise.all([run('ui',...urls.slice(0,3),'--project',dir),run('ui',...urls,'--project',dir),run('ui',urls[0]+'/x','--project',dir)])
  assert.equal(good.report.status,'passed')
  assert.equal(bad.code,1)
  assert.deepEqual(new Set(bad.report.failed.map(f=>f.rule)),new Set(['h1 to p','system-buttons']))
  assert.match(gone.err,/The page answered 404/)
})
