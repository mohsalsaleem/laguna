import assert from 'node:assert/strict'
import {spawn,execFileSync} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {chromium} from 'playwright-core'

const dir=mkdtempSync(join(tmpdir(),'laguna-proposal-'))
const project=join(dir,'coffee')
const args=['dist/cli.js','--project',project]
const env={...process.env,HOST:'127.0.0.1',LAGUNA_HOSTED:'0'}
const send=msg=>JSON.parse(execFileSync(process.execPath,[...args,'agent'],{
  env,encoding:'utf8',input:JSON.stringify(msg)+'\n'
}))
let server,browser
try{
  execFileSync(process.execPath,[...args,'init',project],{env})
  server=spawn(process.execPath,[...args,'dev','--port','0'],{env,stdio:['ignore','pipe','inherit']})
  const [line]=await once(server.stdout,'data',{signal:AbortSignal.timeout(15000)})
  const origin=String(line).trim().split(' ').at(-1)
  browser=await chromium.launch({
    ...(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{channel:'chrome'}),
    headless:!process.env.HEADED
  })
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto(origin)
  await page.locator('.active.live').waitFor()
  const proposal={op:'propose',title:'Order again',steps:[{from:'s2',action:'back'}]}
  const first=send(proposal)
  await page.locator('#proposalOpen').click()
  const saved=page.frameLocator('iframe[title="Saved prototype"]')
  const proposed=page.frameLocator('iframe[title="Proposed prototype"]')
  await saved.locator('.active').getByText('Order received',{exact:true}).last().waitFor()
  const latte=proposed.locator('.active.proposalNew').getByRole('button',{name:'Latte'})
  await latte.waitFor()
  // Flush the cross-frame paint before sending the first pointer click.
  await page.screenshot()
  await latte.click()
  await proposed.locator('.active').getByText('Latte ready in 5 minutes').waitFor()
  assert.equal(send({op:'inspect'}).checkpoints,3)
  await page.locator('#proposalRequest').click()
  await page.locator('#proposalNote').fill('Show an espresso next')
  await page.locator('#proposalRequest').click()
  await page.locator('#proposalDialog').waitFor({state:'hidden'})
  assert.equal(send({op:'feedback'}).proposal.feedback,'Show an espresso next')
  send({...proposal,replaces:first.proposal.id,steps:[...proposal.steps,{action:'order',input:{drink:'Espresso'}}]})
  await page.setViewportSize({width:390,height:844})
  await page.locator('#proposalOpen').click()
  await proposed.locator('.active').getByText('Espresso ready in 5 minutes').waitFor()
  await page.locator('#proposalApprove').click()
  await page.locator('#proposalOpen').waitFor({state:'hidden'})
  assert.equal(send({op:'feedback'}).proposal.status,'approved')
  assert.equal(send({op:'inspect'}).current.state.drink,'Espresso')
  assert.deepEqual(errors,[])
  console.log('Passed live proposal, sandbox isolation, feedback, revision and approval')
}finally{
  await browser?.close()
  if(server&&server.exitCode===null&&server.signalCode===null){
    const stopped=once(server,'exit')
    server.kill()
    await stopped
  }
  rmSync(dir,{recursive:true,force:true})
}
