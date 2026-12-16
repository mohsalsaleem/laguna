import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,rmSync,readFileSync,writeFileSync,cpSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {browserPath} from '../dist/rendered.js'

const root=new URL('../',import.meta.url).pathname
function exportPage(t,raw=false){
  const dir=mkdtempSync(join(tmpdir(),'laguna-export-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  cpSync(join(root,'starter'),dir,{recursive:true})
  const file=join(dir,'scenarios.json')
  const scenarios=JSON.parse(readFileSync(file,'utf8'))
  scenarios[0].name='Latte </script><script>throw Error()</script>'
  if(raw)scenarios[1].expect.screen='wrong'
  writeFileSync(file,JSON.stringify(scenarios))
  writeFileSync(join(dir,'spec.json'),JSON.stringify({
    requirements:[{id:'R1',description:'Start again',scenarios:['Start again']}],
    decisions:[{id:'D1',question:'Keep history?'}]
  }))
  const out=join(dir,'share.html')
  execFileSync(process.execPath,[join(root,'cli.js'),'export',out,'--project',dir,...(raw?['--raw']:[])],
    {env:{...process.env,LAGUNA_NO_SERVER:'1'}})
  const html=readFileSync(out,'utf8')
  const snapshot=JSON.parse(html.split('window.lagunaSnapshot=')[1].split('</script>')[0])
  assert.deepEqual(snapshot.scenarios,scenarios)
  return html
}

test('regular and raw HTML preserve scenario inputs and expectations safely',t=>{
  exportPage(t)
  exportPage(t,true)
})

test('offline WebMCP tools drive the visible prototype and check expectations',async t=>{
  const executablePath=browserPath()
  if(!executablePath)return t.skip('No browser found')
  const {chromium}=await import('playwright-core').catch(()=>({}))
  if(!chromium)return t.skip('playwright-core is not installed')
  const browser=await chromium.launch({executablePath,args:process.env.LAGUNA_CHROME_ARGS?.split(' ').filter(Boolean)??[]})
  t.after(()=>browser.close())
  const page=await browser.newPage()
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.addInitScript(()=>{
    window.tools={}
    Object.defineProperty(document,'modelContext',{value:undefined})
    Object.defineProperty(navigator,'modelContext',{value:{
      registerTool(tool){window.tools[tool.name]=tool}
    }})
  })
  const pages=[exportPage(t),exportPage(t,true)]
  await page.route('**/*',route=>{
    const url=route.request().url()
    if(url==='http://localhost/'&&pages.length)return route.fulfill({contentType:'text/html',body:pages.shift()})
    errors.push(url)
    return route.abort()
  })
  const call=(name,args={})=>page.evaluate(async ([name,args])=>{
    const result=await window.tools['laguna_'+name].execute(args)
    const text=result.content[0].text
    return result.isError?{error:text}:JSON.parse(text)
  },[name,args])
  await page.goto('http://localhost/')
  await page.waitForFunction(()=>window.tools.laguna_list!==undefined,null,{timeout:5000})
  assert.deepEqual(errors,[])
  assert.equal((await call('get_spec')).requirements[0].id,'R1')
  assert.equal((await call('get_coverage')).coverage.counts.covered,1)
  await page.locator('#showVerification').click()
  assert.match(await page.locator('#verification').textContent(),/Keep history/)
  await page.locator('#verification button').click()
  const {scenarios,journeys}=await call('list')
  assert.equal(scenarios.length,2)
  assert.equal(journeys[0].name,scenarios[0].name)
  const result=await call('run_scenario',{index:1})
  assert.equal(result.passed,'Start again')
  assert.equal(await page.locator('#journeyName').textContent(),'Start again')
  assert.equal((await call('restore',{id:'s1'})).id,'s1')
  assert.equal((await call('act',{action:'order',input:{drink:'Latte'}})).state.drink,'Latte')
  assert.match((await call('act',{action:'missing'})).error,/Unavailable action/)
  assert.equal((await call('inspect')).state.drink,'Latte')
  await page.reload()
  await page.waitForFunction(()=>window.tools.laguna_list!==undefined,null,{timeout:5000})
  assert.equal((await call('get_coverage')).coverage.counts.failed,1)
  const before=await call('inspect')
  assert.match((await call('run_scenario',{index:1})).error,/expected screen/)
  assert.deepEqual(await call('inspect'),before)
  assert.deepEqual(errors,[])
})
