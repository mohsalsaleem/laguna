import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync,spawnSync} from 'node:child_process'
import {existsSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {install} from '../dist/templates.js'
import {createSession} from '../dist/session.js'

function project(t,template='library'){
  const dir=mkdtempSync(join(tmpdir(),'laguna-versions-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const path=install(template,join(dir,'my app'))
  const read=name=>readFileSync(join(path,name),'utf8')
  const write=(name,data)=>writeFileSync(join(path,name),typeof data==='string'?data:JSON.stringify(data))
  const run=(...args)=>spawnSync(process.execPath,['cli.js','--project',path,...args],
    {env:{...process.env,LAGUNA_NO_SERVER:'1'},encoding:'utf8',maxBuffer:4<<20})
  const cli=(...args)=>{
    const result=run(...args)
    assert.equal(result.status,0,result.stderr||result.stdout.slice(0,300))
    return JSON.parse(result.stdout)
  }
  const git=(...args)=>execFileSync('git',args,{cwd:dir,encoding:'utf8'})
  return {path,read,write,run,cli,git}
}
test('approved observations are portable, deterministic and never use the saved workspace history',t=>{
  const {path,cli,run,read,write,git}=project(t)
  assert.match(run('diff').stderr,/baseline save/)
  cli('baseline','save')
  const original=read('laguna.baseline.json')
  assert.equal(cli('diff','--strict').status,'unchanged')
  assert.match(run('baseline','save').stderr,/--replace/)
  assert.equal(existsSync(join(path,'.laguna')),false)
  git('init','-b','main')
  git('add','my app/laguna.baseline.json')
  git('-c','user.name=Test','-c','user.email=test@example.invalid','commit','-m','Approve behavior')
  cli('act','ebook','--from','s1')
  const history=cli('inspect','--raw','--all')
  cli('baseline','save','--replace')
  assert.equal(read('laguna.baseline.json'),original)
  write('model.js',read('model.js').replace('Digital loan','Digital shelf'))
  cli('baseline','save','--replace')
  assert.equal(cli('diff').status,'unchanged')
  const result=cli('diff','--against','main')
  assert.deepEqual(result.screens.removed,['Digital loan'])
  assert.deepEqual(result.screens.added,['Digital shelf'])
  assert.deepEqual(result.affected.scenarios,['Borrow immediately','Switch to digital'])
  assert.equal(run('diff','--against','main','--strict').status,1)
  assert.match(run('diff','--against','unknown-ref').stderr,/Cannot read/)
  write('model.js',read('model.js').replace('Digital shelf','Digital loan'))
  assert.deepEqual(cli('inspect','--raw','--all'),history)
})
test('an edited expectation cannot hide a regression against the old scenario',t=>{
  const {cli,read,write,run}=project(t,'starter')
  cli('baseline','save')
  write('model.js',read('model.js').replace("screen: 'receipt'","screen: 'confirmation'"))
  write('scenarios.json',read('scenarios.json').replace('"receipt"','"confirmation"'))
  cli('check','--model')
  const result=run('check','--affected','--model')
  assert.equal(result.status,1)
  const {regressions,paths,verification}=JSON.parse(result.stdout)
  assert.equal(verification.status,'passed')
  assert.equal(regressions[0].id,'Order a latte')
  assert.match(regressions[0].reason,/expected screen/)
  assert.ok(paths.some(p=>p.fields.some(f=>f.before==='receipt'&&f.after==='confirmation')))
})
test('diff reports deleted requirements, scenarios and broken paths even when the seed breaks',t=>{
  const {cli,read,write,run}=project(t)
  cli('baseline','save')
  const spec=JSON.parse(read('spec.json'))
  spec.requirements.splice(1,1)
  write('spec.json',spec)
  write('scenarios.json',JSON.parse(read('scenarios.json')).filter(c=>!c.name.includes('print')))
  write('model.js',read('model.js').replace('queue: go','join: go'))
  const result=run('diff')
  assert.equal(result.status,1)
  const d=JSON.parse(result.stdout)
  assert.deepEqual(d.requirements.removed,['LIB-02'])
  assert.deepEqual(d.scenarios.removed,['Wait for print'])
  assert.ok(d.regressions.some(r=>r.kind==='seed'))
  assert.ok(d.paths.some(p=>p.blocked?.includes('queue')))
  assert.equal(run('baseline','save','--replace').status,1)
})
test('agent limits rendered checks to impacted scenarios and checks all after a view change',async t=>{
  const {path,cli,read,write}=project(t)
  cli('baseline','save')
  const calls=[]
  const session=createSession(path,async(_,cases)=>{
    calls.push(cases.map(c=>c.name))
    return {passed:cases.length,failed:[]}
  })
  const check=()=>session('{"op":"check","affected":true}')
  assert.equal((await check()).ok,true)
  assert.equal(calls.length,0)
  write('model.js',read('model.js').replace('Digital loan','Digital shelf'))
  const report=await check()
  assert.deepEqual(report.affected.requirements,['LIB-01','LIB-03'])
  assert.deepEqual(calls[0],['Borrow immediately','Switch to digital'])
  write('view.js',read('view.js')+'\n// view changed')
  assert.equal((await check()).viewChanged,true)
  assert.equal(calls[1].length,4)
  assert.equal((await session('{"op":"diff","strict":true}')).ok,false)
})
test('an actor gaining access is visible on representative paths outside authored scenarios',t=>{
  const {cli,read,write}=project(t,'documents')
  cli('baseline','save')
  write('model.js',read('model.js').replace("if(s.access!=='shared')return {}",
    "if(s.access==='private')return {download:change('Download',{})}; if(s.access!=='shared')return {}"))
  const result=cli('diff')
  assert.equal(result.status,'changed')
  assert.ok(result.paths.some(p=>p.actor==='Bob'&&p.added.includes('download')))
})
test('an explicit scenario id survives renaming and duplicate ids fail validation',t=>{
  const {cli,run,read,write}=project(t,'starter')
  const cases=JSON.parse(read('scenarios.json'))
  cases[0].id='coffee'
  write('scenarios.json',cases)
  cli('baseline','save')
  cases[0].name='Order coffee'
  write('scenarios.json',cases)
  assert.deepEqual(cli('diff').scenarios,{added:[],removed:[],changed:['coffee']})
  cases[1].id='coffee'
  write('scenarios.json',cases)
  assert.match(run('baseline','save','--replace').stderr,/duplicate scenario ID/)
})
test('a previously covered requirement cannot silently lose its evidence',t=>{
  const {cli,read,write,run}=project(t)
  cli('baseline','save')
  const spec=JSON.parse(read('spec.json'))
  spec.requirements[0].scenarios=['Missing']
  write('spec.json',spec)
  const result=run('diff')
  assert.equal(result.status,1)
  assert.deepEqual(JSON.parse(result.stdout).regressions.map(r=>r.id),['LIB-01'])
})
