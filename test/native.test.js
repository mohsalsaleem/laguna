import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {nativePlan} from '../dist/native.js'

const file=()=>({
  laguna:'journeys',start:{title:'Home',state:{id:1},actionIds:['open']},
  journeys:[{name:'Inspect',steps:[
    {title:'Record',action:'open',input:{name:'A "quoted" $value'},actionIds:[],state:{id:1,extra:false},
      expectUnchanged:['id'],expectUnavailable:['open']}
  ],expect:{count:0}}]
})

test('prepare a device plan from a current app journey without a prototype or server',t=>{
  const dir=mkdtempSync(join(tmpdir(),'laguna-native-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const run=(...args)=>JSON.parse(execFileSync(process.execPath,['cli.js',...args],{encoding:'utf8',stdio:'pipe'}))
  writeFileSync(join(dir,'laguna.journeys.json'),readFileSync('docs/native/laguna.journeys.json'))
  const result=run('native',dir)
  assert.equal(result.steps,3)
  assert.deepEqual(result.runners,['LagunaRunner.swift','LagunaRunner.kt'])
  assert.deepEqual(run('native',dir),result)
  const plan=JSON.parse(readFileSync(join(dir,result.plan)))
  assert.deepEqual(plan.journeys[0].checkpoints[1].unavailable,['manage'])
  run('export',dir,'--tests','--conformance','--project','starter')
  assert.equal(run('native',dir,'--strict').journeys,2)
  const checkpoint=JSON.parse(readFileSync(join(dir,result.plan))).journeys[0].checkpoints[0]
  assert.deepEqual(checkpoint.actions,['order'])
  assert.equal(checkpoint.fields.drink,'null')
  const swift=join(dir,result.runners[0])
  writeFileSync(swift,'custom')
  assert.throws(()=>run('native',dir),/Refusing to overwrite/)
  assert.equal(readFileSync(swift,'utf8'),'custom')
})

test('preserve input types and required observations, including zero and false',()=>{
  const {journeys,unverified}=nativePlan(file())
  const step=journeys[0].checkpoints[1]
  assert.deepEqual(JSON.parse(step.input),file().journeys[0].steps[0].input)
  assert.deepEqual(step.fields,{id:'1',count:'0'})
  assert.deepEqual(step.actions,[])
  assert.deepEqual(journeys[0].checkpoints[0].fields,{id:'1'})
  assert.deepEqual(unverified,['extra'])
  assert.equal(nativePlan(file(),true).journeys[0].checkpoints[1].fields.extra,'false')
})

test('never silently discard assertions, simulated inputs or an incomplete conformance surface',()=>{
  const f=file(),step=f.journeys[0].steps[0]
  step.simulation=true
  assert.equal(nativePlan(f).journeys[0].checkpoints[1].simulation,true)
  delete step.actionIds
  assert.throws(()=>nativePlan(f,false,true),/actionIds/)
  step.expectAvailble=['open']
  assert.throws(()=>nativePlan(f),/Unsupported/)
  delete step.expectAvailble
  step.expectAvailable=['open']
  assert.throws(()=>nativePlan(f),/Conflicting actions/)
  f.journeys[0].steps=[]
  assert.throws(()=>nativePlan(f),/Missing steps/)
})
