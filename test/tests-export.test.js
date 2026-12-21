import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,realpathSync,rmSync,readFileSync,writeFileSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {browserPath} from '../dist/rendered.js'

const root=new URL('../',import.meta.url).pathname
const out=mkdtempSync(join(tmpdir(),'laguna-tests-'))
test.after(()=>rmSync(out,{recursive:true,force:true}))
const exportTests=(dir,...more)=>JSON.parse(execFileSync(process.execPath,[join(root,'cli.js'),'export',dir,'--tests',...more,'--project',join(root,'starter')],
  {encoding:'utf8',env:{...process.env,LAGUNA_NO_SERVER:'1'}}))

test('export --tests writes journeys with the model\'s expected state after every step',()=>{
  const dir=join(out,'coffee')
  const report=exportTests(dir)
  assert.deepEqual([report.journeys,report.checked,report.additional,report.bindings],[2,2,0,'created'])
  const file=JSON.parse(readFileSync(join(dir,'laguna.journeys.json'),'utf8'))
  assert.deepEqual(file.start,{title:'Choose a drink',state:{screen:'menu',drink:null}})
  assert.deepEqual(file.journeys[1].steps.map(s=>[s.action,s.label,s.title,s.state.drink]),
    [['order','Order','Order received','Espresso'],['back','New order','Choose a drink',null]])
  for(const name of ['laguna.run.mjs','laguna.spec.mjs','laguna.bindings.mjs','prototype.html'])assert.ok(existsSync(join(dir,name)),name)
  // The bindings are the user's. A second export keeps them and can add explored journeys.
  writeFileSync(join(dir,'laguna.bindings.mjs'),'export default {marker:1}\n')
  const again=exportTests(dir,'--all')
  assert.equal(again.bindings,'kept')
  assert.ok(again.additional>=1)
  assert.match(readFileSync(join(dir,'laguna.bindings.mjs'),'utf8'),/marker/)
})

test('generated journeys run in a browser against the prototype and against another page',async t=>{
  let chromium
  try{({chromium}=await import('playwright-core'))}catch{return t.skip('playwright-core is not installed')}
  const executablePath=browserPath()
  if(!executablePath)return t.skip('No Chrome, Chromium or Edge found')
  const dir=join(out,'run')
  exportTests(dir)
  const {journeys,runJourney}=await import(pathToFileURL(join(dir,'laguna.run.mjs')).href)
  const bindings=(await import(pathToFileURL(join(dir,'laguna.bindings.mjs')).href)).default
  const browser=await chromium.launch({executablePath,args:process.env.LAGUNA_CHROME_ARGS?.split(' ').filter(Boolean)??[]})
  t.after(()=>browser.close())
  // Serve the exact exported document in memory on managed browsers that block file URLs.
  const product='http://localhost/product'
  const productHTML=`<h1 id=t>Menu</h1><select id=d><option>Latte<option>Espresso</select>
    <button id=go onclick="t.textContent='Thanks';r.textContent=d.value">Buy</button><button onclick="t.textContent='Menu';r.textContent=''">Again</button><p id=r></p>`
  const open=async()=>{
    const page=await browser.newPage()
    page.setDefaultTimeout(3000)
    await page.route('http://localhost/prototype.html',r=>r.fulfill({path:join(dir,'prototype.html')}))
    await page.route('http://localhost/product',r=>r.fulfill({contentType:'text/html',body:productHTML}))
    return page
  }
  assert.equal(bindings.url,pathToFileURL(realpathSync(join(dir,'prototype.html'))).href)
  bindings.url='http://localhost/prototype.html'

  // The prototype's own page: marked controls, and its state compared with the model.
  for(const journey of journeys)assert.ok((await runJourney(await open(),journey,bindings)).checked>0)

  // A step performed wrongly is caught by comparing state with the model.
  const wrong={...bindings,actions:{order:page=>page.locator('[data-laguna-action=order]').first().click()}}
  await assert.rejects(runJourney(await open(),journeys[1],wrong),/drink is "Latte" but the model expects "Espresso"/)

  // A product page knows nothing about Laguna. Bindings say how to act and what to look for.
  const text=async(page,id)=>(await page.locator(id).textContent()).trim()
  const bound={url:product,
    actions:{order:async(page,input)=>{await page.locator('#d').selectOption(input.drink);await page.locator('#go').click()},
      back:page=>page.getByRole('button',{name:'Again'}).click()},
    expect:{drink:async(page,value)=>assert.equal(await text(page,'#r'),value??''),
      screen:async(page,value)=>assert.equal(await text(page,'#t'),value==='receipt'?'Thanks':'Menu')}}
  const result=await runJourney(await open(),journeys[1],bound)
  assert.deepEqual(result.unverified,[])
  await assert.rejects(runJourney(await open(),journeys[1],{...bound,expect:{drink:bound.expect.drink}}),/required field screen/)
  await assert.rejects(runJourney(await open(),journeys[1],{...bound,expect:{drink:async page=>assert.equal(await text(page,'#r'),'Mocha')}}),/Mocha/)
  // Authored fields are required even when the product exposes no state.
  await assert.rejects(runJourney(await open(),journeys[0],{url:product,actions:bound.actions}),/required field/)
  await assert.rejects(runJourney(await open(),journeys[0],{url:product,expect:bound.expect}),/no enabled control is marked/)
})

test('product tests enforce intermediate actions, titles and explicit fields, with opt-in strict state checks',async()=>{
  const dir=join(out,'assertions')
  exportTests(dir)
  const {journeys,runJourney,file}=await import(pathToFileURL(join(dir,'laguna.run.mjs')).href)
  const journey=journeys[0]
  Object.assign(journey.steps[0],{expectAvailable:['back'],expectUnavailable:['order'],expectScreen:'Order received'})
  const page={evaluate:async()=>null}
  const bindings={start:async()=>{},actions:{order:async()=>{}},screen:async()=>{},
    expect:{screen:async()=>{},drink:async()=>{}},available:async(_,id)=>id==='back'}
  file.start.state.optional='fixture'
  const result=await runJourney(page,journey,bindings)
  assert.deepEqual(result.unverified,['optional'])
  await assert.rejects(runJourney(page,journey,{...bindings,available:async()=>true}),/expectUnavailable order/)
  await assert.rejects(runJourney(page,journey,{...bindings,screen:undefined}),/expected screen/)
  file.strict=true
  await assert.rejects(runJourney(page,journey,bindings),/required field optional/)
})

test('conformance checks the full visible action set and every screen on a separate product',async t=>{
  const {chromium}=await import('playwright-core').catch(()=>({}))
  const executablePath=browserPath()
  if(!chromium||!executablePath)return t.skip('Requires Chromium and playwright-core')
  const dir=join(out,'conformance')
  exportTests(dir,'--all','--conformance')
  const {file,journeys,runJourney}=await import(pathToFileURL(join(dir,'laguna.run.mjs')).href)
  assert.deepEqual(file.start.actionIds,['order'])
  assert.ok(journeys.some(j=>j.kind==='additional'))
  const browser=await chromium.launch({executablePath,args:process.env.LAGUNA_CHROME_ARGS?.split(' ').filter(Boolean)??[]})
  t.after(()=>browser.close())
  const page=await browser.newPage()
  page.setDefaultTimeout(3000)
  const url='http://localhost/prototype.html'
  await page.route(url,r=>r.fulfill({path:join(dir,'prototype.html')}))
  for(const journey of journeys)await runJourney(page,journey,{url,conformanceTimeout:0})
  const bindings={conformanceTimeout:0,
    start:async page=>page.setContent(`<title>Choose a drink</title>
      <button data-laguna-action="order" data-laguna-input='{"drink":"Latte"}'
        onclick="document.title='Order received';this.hidden=true;document.querySelector('#back').hidden=false">Order</button>
      <button hidden id="back" data-laguna-action="back">New order</button>
      <button disabled data-laguna-action="admin">Disabled</button>`),
    expect:{drink:async(page,v)=>assert.equal(await page.locator('#back').isVisible(),v==='Latte'),
      screen:async(page,v)=>assert.equal(await page.title(),v==='menu'?'Choose a drink':'Order received')}}
  const check=async(overrides={})=>runJourney(page,journeys[0],{...bindings,...overrides})
  await check()
  await assert.rejects(check({actionIds:()=>['order','delete']}),/at the start.*unexpected actions delete/)
  await assert.rejects(check({actionIds:()=>[]}),/missing actions order/)
  await assert.rejects(check({actions:{order:async page=>page.evaluate(()=>document.title='Lost')}}),/step 1.*expected screen.*Lost.*missing actions back.*unexpected actions order/)
})
