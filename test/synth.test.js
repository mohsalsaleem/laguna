import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,mkdtempSync,rmSync,existsSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {literals,apply,synthesize,withSynthesized} from '../dist/synth.js'
import {verify} from '../dist/verify.js'
import {atlas} from '../dist/atlas.js'
import {start} from '../dist/core.js'

// A discount the author never wrote an example for. Only the model source mentions it.
const shop=`export default {
  name:'Shop',initial:{screen:'cart',price:50,total:50,code:''},
  title:s=>s.screen,
  actions:s=>s.screen==='cart'?{pay:{label:'Pay',input:{code:''},run:(s,{code})=>{
    if(typeof code!=='string'||code.length>12)throw Error('Check the code')
    // A staff code takes 100 off, whatever the price.
    const total=code==='STAFF100'?s.price-100:code==='HALF'?s.price/2:s.price
    return {...s,screen:code&&total===s.price?'invalid':'paid',code,total}
  }}}:{back:{label:'Back',run:()=>({screen:'cart',price:50,total:50,code:''})}},
  properties:{'Total is never negative':s=>s.total>=0}
}`
const load=async source=>(await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))).default

test('literals come from code, not comments',()=>{
  const found=literals(`// 'ignored'\nconst a='x', b="y\\"z", c=\`t\${a}\`, d=\`plain\`; if(n>16||m===0x10)/* 'no' */ f(2.5)`)
  assert.deepEqual(found.strings,['x','y"z','plain'])
  assert.deepEqual(found.numbers,[16,2.5])
})

test('a recipe applies only where the field has the same kind of value',()=>{
  assert.deepEqual(apply({a:'x',b:{c:1}},[{path:['b','c'],value:2}]),{a:'x',b:{c:2}})
  assert.equal(apply({a:'x'},[{path:['a'],value:3}]),undefined)
  assert.equal(apply({a:'x'},[{path:['missing'],value:'y'}]),undefined)
  assert.deepEqual(apply('Visa',[{path:[],value:'Debit'}]),'Debit')
})

test('synthesis finds an input that breaks a property the examples prove',async()=>{
  const spec=await load(shop)
  assert.deepEqual(verify(spec).failed,[])
  const found=await synthesize(shop,{seconds:20})
  const codes=found.discoveries.map(d=>d.input.code)
  assert.ok(codes.includes('STAFF100'))
  assert.ok(codes.includes('HALF'))
  assert.ok(found.screens.includes('invalid'))
  assert.ok(found.rejections.some(r=>r.message==='Check the code'),'a 13-character code is past the length check')
  assert.ok(found.coverage.synthesized>found.coverage.author)
  const report=verify(withSynthesized(spec,found.discoveries))
  assert.equal(report.failed[0].name,'Total is never negative')
  assert.deepEqual(report.failed[0].steps,[{action:'pay',input:{code:'STAFF100'}}])
})

test('Pico reaches its failure screens with no scenarios and no examples',async()=>{
  const path=new URL('../examples/pico/model.js',import.meta.url)
  const spec=(await import(path)).default
  const found=await synthesize(readFileSync(path,'utf8'),{seconds:30})
  for(const screen of ['Outside delivery zone','Card declined','Invalid promo'])assert.ok(found.screens.includes(screen),screen)
  const recover='A declined card can still be paid'
  assert.ok(verify(spec,50000).unexercised.includes(recover))
  const proved=verify(withSynthesized(spec,found.discoveries),50000)
  assert.equal(proved.complete,true)
  assert.ok(proved.passed.includes(recover))
  // Atlas explores the same inputs without any change to its search.
  const titles=g=>new Set(g.nodes.map(n=>spec.title(n.state)))
  const plain=atlas(spec,{render(){}},[],start(spec),300)
  const synth=atlas(withSynthesized(spec,found.discoveries),{render(){}},[],start(spec),300)
  assert.ok(!titles(plain).has('Card declined'))
  assert.ok(titles(synth).has('Card declined'))
})

test('the CLI keeps synthesized inputs per model version for check and atlas',{timeout:60000},()=>{
  const dir=mkdtempSync(join(tmpdir(),'laguna-synth-'))
  try{
    const p=join(dir,'pico')
    const cli=(...args)=>spawnSync(process.execPath,['cli.js','--project',p,...args],
      {encoding:'utf8',env:{...process.env,LAGUNA_NO_SERVER:'1'}})
    assert.equal(cli('init',p,'--template','pico').status,0)
    const run=cli('synth','2000','--seconds','30')
    assert.equal(run.status,0,run.stderr)
    const report=JSON.parse(run.stdout)
    assert.ok(report.discoveries.length>=3)
    assert.ok(existsSync(join(p,'.laguna','synth.json')))
    const checked=JSON.parse(cli('check','--model','--synth').stdout)
    assert.equal(checked.synthesized,report.discoveries.length)
    assert.equal(checked.properties.complete,true)
    assert.equal(checked.status,'passed')
    const explored=JSON.parse(cli('atlas','--dry','--synth').stdout)
    assert.equal(explored.synthesized,report.discoveries.length)
  }finally{rmSync(dir,{recursive:true,force:true})}
})

test('synthesis settles automatic rules and follows explicit outcomes to declarative events',async()=>{
  const source=`export default {
    name:'Archive',initial:{phase:'boot'},title:s=>s.phase,
    transitions:{
      open:{on:'entry',when:s=>s.phase==='boot',run:()=>({phase:'loading'})},
      load:{on:'outcome',when:s=>s.phase==='loading',outcomes:{
        ok:()=>({phase:'ready'}),offline:()=>({phase:'unavailable'})}},
      import:{on:'event',when:s=>s.phase==='ready',input:'',run:(s,value)=>({phase:'checking',value})},
      scan:{on:'condition',when:s=>s.phase==='checking',run:s=>({phase:s.value==='locked'?'blocked':'done'})}
    },properties:{accessible:s=>s.phase!=='blocked'}
  }`
  const spec=await load(source)
  const result=await synthesize(source)
  const found=result.discoveries.find(d=>d.outcome==='blocked')
  assert.deepEqual(found.steps,[{action:'@outcome:load',input:'ok'},{action:'@event:import',input:'locked'}])
  assert.equal(verify(withSynthesized(spec,result.discoveries)).failed[0].name,'accessible')
})
