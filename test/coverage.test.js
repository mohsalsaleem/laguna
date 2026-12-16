import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs'
import {install} from '../dist/templates.js'
import {evaluate,replay} from '../dist/check.js'
import {assessment} from '../dist/coverage.js'
import {start} from '../dist/core.js'
import {createSession} from '../dist/session.js'

const doc={
  name:'Documents',initial:{mode:'closed',role:'guest'},title:s=>s.mode,
  actions:s=>s.mode==='closed'?{open:{label:'Open',input:'read',run:(s,mode)=>({...s,mode})}}:
    {close:{label:'Close',run:s=>({...s,mode:'closed'})}},
  properties:{
    safe:s=>s.role!=='guest'||s.mode!=='edit',
    recovery:{when:s=>s.mode==='expired',reach:s=>s.mode==='closed'}
  }
}
const open={name:'Read',steps:[
  {action:'open',input:'read',expect:{mode:'read'},expectScreen:'read',
    expectAvailable:['close'],expectUnavailable:['open'],expectUnchanged:['role']},
  {action:'close'}],expect:{mode:'closed'}}
test('scenario-only inputs exercise invariants at intermediate steps beyond the search budget',()=>{
  const edit={...open,steps:[{action:'open',input:'edit'},{action:'close'}]}
  for(const limit of [1,5000]){
    const {properties:p}=evaluate(doc,[edit],limit)
    assert.equal(p.failed[0].name,'safe')
    assert.deepEqual(p.failed[0].steps,[{action:'open',input:'edit'}])
    assert.deepEqual(p.passed,[])
    assert.deepEqual(limit===1?p.inconclusive:p.unexercised,['recovery'])
  }
})
test('replay enforces post-action conditions and rejects misspelled assertions',()=>{
  replay(doc,start(doc),open)
  for(const assertion of [{expect:{mode:'edit'}},{expectScreen:'closed'},{expectUnavailable:['close']},
    {expectAvailable:['open']},{expectUnchanged:['mode']},{expectUnavailable:[]},{expectTypo:true}]){
    assert.throws(()=>replay(doc,start(doc),{...open,steps:[{...open.steps[0],...assertion},open.steps[1]]}),/Read step 1/)
  }
})
test('coverage distinguishes missing, partial, failed and unexercised evidence',()=>{
  const product={requirements:[
    {id:'A',description:'Read',scenarios:['Read'],properties:['safe']},
    {id:'B',description:'Unknown'},
    {id:'C',description:'Partial',scenarios:['Read','Lost']},
    {id:'D',description:'Recovery',properties:['recovery']},
    {id:'E',description:'Failure',scenarios:['Fail']}
  ]}
  const report=assessment(doc,{render(){}},[open,{...open,name:'Fail',expect:{mode:'edit'}}],product)
  assert.equal(report.status,'failed')
  assert.deepEqual(report.coverage.requirements.map(r=>r.status),['covered','missing','partial','unexercised','failed'])
  const viewFailed=assessment(doc,{render(){}},[open],product,50,{failed:[{name:'Read'}],passed:0})
  assert.equal(viewFailed.coverage.requirements[0].status,'failed')
})
function fixture(t){
  const dir=mkdtempSync(join(tmpdir(),'laguna-spec-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const project=install('starter',join(dir,'app'))
  const save=(file,value)=>writeFileSync(join(project,file),JSON.stringify(value))
  const cli=(...args)=>spawnSync(process.execPath,['cli.js','--project',project,...args],
    {encoding:'utf8',env:{...process.env,LAGUNA_NO_SERVER:'1'}})
  return {project,dir,save,cli}
}
test('strict CLI and agent check open decisions and missing or invalid evidence without writing history',async t=>{
  const {project,save,cli}=fixture(t)
  assert.equal(cli('check','--model','--strict').status,0)
  const spec={requirements:[{id:'R1',description:'Order',scenarios:['Order a latte']}],
    decisions:[{id:'D1',question:'Allow cancellation?'}]}
  save('spec.json',spec)
  assert.deepEqual(JSON.parse(cli('requirements').stdout),spec)
  assert.equal(cli('check','--model').status,0)
  assert.equal(cli('check','--model','--strict').status,1)
  const session=createSession(project)
  const ask=op=>session(JSON.stringify({op,strict:true,model:true}))
  assert.equal((await ask('check')).ok,false)
  spec.decisions[0].answer='Yes'
  save('spec.json',spec)
  assert.equal((await ask('check')).ok,true)
  assert.equal(cli('coverage','--strict').status,0)
  spec.requirements[0].scenarios=['Missing']
  save('spec.json',spec)
  const report=await session('{"op":"coverage","strict":true}')
  assert.equal(report.ok,false)
  assert.equal(report.coverage.counts.missing,1)
  spec.requirements.push(spec.requirements[0])
  save('spec.json',spec)
  assert.match(cli('coverage').stderr,/duplicate/)
})
test('strict verification distinguishes truncated exploration and unexercised conditions',t=>{
  const {project,cli}=fixture(t)
  const file=join(project,'model.js')
  writeFileSync(file,readFileSync(file,'utf8').replace('initial:',"properties:{recover:{when:s=>false,reach:s=>true}},initial:"))
  const run=(...args)=>cli('check','--strict','--model',...args)
  assert.equal(run().status,1)
  assert.deepEqual(JSON.parse(run().stdout).properties.unexercised,['recover'])
  assert.deepEqual(JSON.parse(run('--limit','1').stdout).properties.inconclusive,['recover'])
})
test('test export rejects a contradictory authored result before writing a journey',t=>{
  const {save,cli,dir}=fixture(t)
  save('scenarios.json',[{name:'Bad',steps:[{action:'order',input:{drink:'Latte'}}],expect:{drink:'Tea'}}])
  const result=cli('export',join(dir,'bad'),'--tests')
  assert.equal(result.status,1)
  assert.match(result.stderr,/expected drink/)
})

test('the Library template includes a verifiable spec and changing it invalidates agent revisions',async t=>{
  const {dir}=fixture(t)
  const project=install('library',join(dir,'library'))
  const request=createSession(project)
  const report=await request('{"op":"coverage","strict":true}')
  assert.equal(report.coverage.counts.covered,3)
  assert.equal(report.ok,true)
  writeFileSync(join(project,'spec.json'),'{"requirements":[]}')
  const stale=await request(JSON.stringify({op:'inspect',revision:report.revision}))
  assert.equal(stale.ok,false)
  assert.match(stale.error,/changed/)
})
