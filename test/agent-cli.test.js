import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

test('agent protocol recovers after bad input and commits only successful batches',t=>{
  const dir=mkdtempSync(join(tmpdir(),'laguna-session-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const project=join(dir,'coffee')
  const run=(args,input,p=project)=>spawnSync(process.execPath,['cli.js',...args,'--project',p],{input,encoding:'utf8',timeout:30000})
  assert.equal(run(['init',project]).status,0)
  const steps=[{from:'s1',action:'order',fork:true,as:'receipt'}]
  const lines=[
    {id:1,op:'inspect'},
    {id:2,op:'preview',steps},
    {id:3,op:'apply',steps:[...steps,{action:'back',expect:{screen:'receipt'}}]},
    {id:4,op:'inspect'},
    {id:5,op:'apply',steps},
    {id:6,op:'capture',name:'Order',fields:['drink']},
    {id:7,op:'check'},
    {id:8,op:'atlas',limit:5}
  ]
  const result=run(['agent'],'{broken\n'+lines.map(x=>JSON.stringify(x)).join('\n')+'\n')
  assert.equal(result.status,1,result.stderr)
  const [bad,first,preview,failed,unchanged,applied,captured,checked,mapped]=result.stdout.trim().split('\n').map(line=>JSON.parse(line))
  assert.equal(bad.ok,false)
  assert.equal(first.checkpoints,3)
  assert.equal(preview.saved,false)
  assert.equal(preview.added,1)
  assert.equal(failed.step,2)
  assert.equal(unchanged.revision,first.revision)
  assert.equal(unchanged.checkpoints,3)
  assert.equal(applied.saved,true)
  assert.equal(applied.aliases.receipt,'s4')
  assert.deepEqual(captured.scenario.expect,{drink:'Latte'})
  assert.ok(checked.passed.length)
  assert.ok(mapped.saved&&mapped.journeys.length)
  const request=join(dir,'plan.json')
  writeFileSync(request,JSON.stringify({op:'apply',steps,revision:first.revision},null,2))
  const stale=run(['agent',request])
  assert.equal(stale.status,1)
  assert.match(JSON.parse(stale.stdout).error,/changed/)
  const pico=run(['agent','examples/pico/author.json'],undefined,'examples/pico')
  assert.equal(pico.status,0,pico.stderr)
  assert.equal(JSON.parse(pico.stdout).current.state.screen,'placed')
})
