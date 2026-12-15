// Exercise the actual dev server, disk persistence and SSE path in a disposable project.
import assert from 'node:assert/strict'
import {spawn,execFile} from 'node:child_process'
import {once} from 'node:events'
import {copyFileSync,mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {promisify} from 'node:util'
import {chromium} from 'playwright-core'
import pico from '../examples/pico/model.js'
import {sources} from '../dist/project.js'
import {encode} from '../dist/storage.js'

const env={...process.env,HOST:'127.0.0.1',LAGUNA_HOSTED:'0'}
const run=promisify(execFile)
const runs=Number(process.env.RUNS||3)
assert.ok(Number.isSafeInteger(runs)&&runs>0)
const browser=await chromium.launch({
  ...(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{channel:'chrome'}),
  headless:!process.env.HEADED
})
const report={chrome:browser.version(),head:(await run('git',['rev-parse','HEAD'])).stdout.trim(),runs:[]}

async function measure(size){
  const dir=mkdtempSync(join(tmpdir(),'laguna-stream-'))
  let child,page
  try{
    for(const name of ['model.js','view.js'])copyFileSync(join('examples/pico',name),join(dir,name))
    const {version}=sources(dir)
    mkdirSync(join(dir,'.laguna'))
    const nodes=Array.from({length:size},(_,i)=>({
      id:'s'+(i+1),parent:i?'s'+(1+((i-1)>>2)):null,state:{...pico.initial,number:i}
    }))
    writeFileSync(join(dir,'.laguna',version+'.json'),encode({nodes,active:'s'+size}))
    const args=['dist/client.js','--project',dir]
    child=spawn(process.execPath,[...args,'dev','--port','0'],{env,stdio:['ignore','pipe','inherit']})
    const [line]=await once(child.stdout,'data',{signal:AbortSignal.timeout(15000)})
    const origin=String(line).trim().split(' ').at(-1)
    assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
    page=await browser.newPage({viewport:{width:1440,height:900}})
    page.setDefaultTimeout(60000)
    // Chrome's default inspector cache can evict the 100,000-checkpoint response.
    const cdp=await page.context().newCDPSession(page)
    const bodyBudget=32*1024*1024
    let initialRequest
    cdp.on('Network.responseReceived',({requestId,response})=>{
      if(response.url===origin+'/graph')initialRequest=requestId
    })
    await cdp.send('Network.enable',{maxTotalBufferSize:bodyBudget,maxResourceBufferSize:bodyBudget})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    async function visible(id){
      const handle=await page.waitForFunction(id=>Boolean(
        document.querySelector('.active.live .heading span')?.textContent===id&&
        document.querySelector('.active.live .surface')?.shadowRoot?.querySelector('main')
      ),'S'+id)
      await handle.dispose()
      return page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>resolve(performance.now()))))
    }
    async function packet(response,buffer){
      assert.match(response.headers()['content-type'],/application\/x-ndjson/)
      const body=buffer??await response.body()
      const [first,...rest]=body.toString().trimEnd().split('\n')
      const {base,total,active}=JSON.parse(first)
      const count=rest.reduce((sum,line)=>sum+JSON.parse(line).nodes.length,0)
      assert.equal(count,total-base)
      return {bytes:body.length,base,total,count,active}
    }
    const fullResponse=page.waitForResponse(origin+'/graph')
    const connected=page.waitForResponse(r=>r.url().startsWith(origin+'/graph?since='))
    // Let cleanup close the page without masking the original error.
    void fullResponse.catch(()=>{})
    void connected.catch(()=>{})
    await page.goto(origin)
    const readyMs=await visible(size)
    const response=await fullResponse
    await response.finished()
    assert.ok(initialRequest,'DevTools did not track the initial graph response')
    const {body,base64Encoded}=await cdp.send('Network.getResponseBody',{requestId:initialRequest})
    const full=await packet(response,Buffer.from(body,base64Encoded?'base64':'utf8'))
    assert.equal(full.count,size)
    assert.equal((await packet(await connected)).count,0)
    async function update(id,expected,...command){
      const start=performance.now()
      const [delta,elapsed]=await Promise.all([
        page.waitForResponse(async r=>{
          if(!r.url().startsWith(origin+'/graph?since='))return false
          return (await packet(r)).active==='s'+id
        }).then(packet),
        visible(id).then(()=>performance.now()-start),
        run(process.execPath,[...args,...command],{env,timeout:60000})
      ])
      assert.equal(delta.count,expected)
      return {ms:elapsed,bytes:delta.bytes,count:delta.count}
    }
    const append=await update(size+1,1,'act','pizza','--fork','--from','s'+size)
    const restore=await update(size,0,'restore','s'+size)
    assert.deepEqual(errors,[])
    return {size,readyMs,fullBytes:full.bytes,append,restore}
  }finally{
    await page?.close()
    if(child&&child.exitCode===null&&child.signalCode===null){
      const stopped=once(child,'exit')
      child.kill()
      await stopped
    }
    rmSync(dir,{recursive:true,force:true})
  }
}
try{
  for(const size of [100,1000,10000,100000])for(let i=0;i<runs;i++){
    const row=await measure(size)
    console.log(row)
    report.runs.push(row)
    writeFileSync('browser-stream.json',JSON.stringify(report,null,2))
  }
}finally{await browser.close()}
