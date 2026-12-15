import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

test('Relay review survives CLI to agent to offline export',t=>{
  const dir=mkdtempSync(join(tmpdir(),'laguna-review-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const project=join(dir,'desk')
  const run=(args,input)=>execFileSync(process.execPath,['cli.js',...args,'--project',project],{encoding:'utf8',input})
  run(['init',project,'--template','operations'])
  const audit=JSON.parse(run(['atlas']))
  const timeout=audit.findings.find(f=>f.question.includes('timeout'))
  assert.ok(timeout)
  const expect={phase:'done',selected:'4821'}
  const cli=JSON.parse(run(['atlas','--goal',JSON.stringify(expect),'--from',timeout.at,'--name','Recover payment']))
  assert.equal(cli.goal.steps,1)
  const result=JSON.parse(run(['agent'],JSON.stringify({op:'goal',name:'Retry',from:timeout.at,expect})+'\n'))
  assert.equal(result.saved,true)
  assert.equal(result.goal.at,cli.goal.at)
  assert.ok(!Object.hasOwn(result,'journeys'))
  const html=join(dir,'desk.html')
  run(['export',html])
  const output=readFileSync(html,'utf8')
  assert.ok(output.includes('"name":"Retry"'))
  assert.ok(output.includes('"kind":"recovery"'))
  assert.ok(output.includes('id="questions"'))
})
