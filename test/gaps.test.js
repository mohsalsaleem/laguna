import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,rmSync,writeFileSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {gaps} from '../dist/gaps.js'
import {replay} from '../dist/check.js'
import {start} from '../dist/core.js'

function model(){
  const at=name=>s=>s.phase===name
  const go=phase=>()=>({phase})
  return {name:'File sync',initial:{phase:'draft'},title:s=>s.phase,explorationKey:()=>0,
    terminal:at('saved'),failure:at('offline'),transitions:{
      submit:{on:'action',when:at('draft'),run:go('queued')},
      send:{on:'condition',when:at('queued'),run:go('sending')},
      upload:{on:'entry',when:at('sending'),outcomes:{success:go('saved'),error:go('offline')}},
      lost:{on:'event',when:at('never'),run:go('offline')}
    }}
}
const success={name:'Sync',steps:[{action:'submit'},{outcome:'success'}],expect:{phase:'saved'}}
test('exact search distinguishes review questions and evidence and generates a replayable alternative',()=>{
  const spec=model(),cases=[success]
  const report=gaps(spec,cases)
  assert.equal(report.status,'inconclusive')
  assert.deepEqual(report.gaps.map(g=>g.kind).sort(),['outcome','retry','transition'])
  const id=report.gaps.find(g=>g.kind==='outcome').id
  const {gap}=gaps(spec,cases,undefined,5000,id)
  assert.deepEqual(gap.steps,[{action:'submit',input:null},{outcome:'error'}])
  replay(spec,start(spec),gap.scenario)
  assert.equal(gaps(spec,[success,gap.scenario]).status,'passed')
  const failed={...gap.scenario,expect:{phase:'saved'}}
  const again=gaps(spec,[success,failed])
  assert.equal(again.status,'failed')
  assert.ok(again.gaps.some(g=>g.id===id))
  assert.throws(()=>gaps(spec,[success,gap.scenario],undefined,5000,id),/Unknown gap/)
})
test('waiting cycles, exits, terminal states and truncated paths are distinct',()=>{
  const spec={name:'Wait',initial:{n:0},title:()=> 'Preparing',waiting:s=>s.n<2,
    actions:s=>s.n===2?{}:{poll:{label:'Poll',run:s=>({n:1-s.n})}}}
  assert.equal(gaps(spec,[]).gaps[0].kind,'waiting')
  assert.deepEqual(gaps(spec,[],undefined,1).gaps.map(g=>g.kind),['limit'])
  spec.actions=s=>s.n===2?{}:{poll:{label:'Poll',run:s=>({n:s.n+1})}}
  assert.deepEqual(gaps(spec,[]).gaps.map(g=>g.kind),['ending'])
  spec.terminal=s=>s.n===2
  assert.deepEqual(gaps(spec,[]).gaps,[])
})
test('failed reachability, unlinked requirements and one-sided operations have distinct levels',()=>{
  const spec=model()
  spec.properties={recover:{when:spec.failure,reach:s=>s.phase==='draft'}}
  const product={requirements:[{id:'F1',description:'Files can sync'}]}
  const report=gaps(spec,[success],product)
  assert.equal(report.status,'failed')
  assert.equal(report.gaps.find(g=>g.kind==='recovery').level,'failure')
  assert.equal(report.gaps.find(g=>g.kind==='requirement').level,'evidence')
  delete spec.transitions.upload.outcomes.error
  assert.ok(gaps(spec,[success]).gaps.some(g=>g.kind==='alternative'))
})
test('CLI and agent agree on IDs and strict results without saving a graph',t=>{
  const dir=mkdtempSync(join(tmpdir(),'laguna-gaps-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  writeFileSync(join(dir,'model.js'),'export default ('+model.toString()+')()')
  writeFileSync(join(dir,'view.js'),'export function render(){}')
  writeFileSync(join(dir,'scenarios.json'),JSON.stringify([success]))
  const run=(args,input)=>spawnSync(process.execPath,['cli.js',...args,'--project',dir],
    {encoding:'utf8',input,env:{...process.env,LAGUNA_NO_SERVER:'1'}})
  const strict=run(['gaps','--strict'])
  assert.equal(strict.status,1,strict.stderr)
  assert.ok(strict.stdout,strict.stderr)
  const report=JSON.parse(strict.stdout)
  const gap=report.gaps.find(g=>g.kind==='outcome').id
  const detail=JSON.parse(run(['explain',gap]).stdout).gap
  const result=run(['agent'],[{op:'gaps',strict:true},{op:'explain',gap},{op:'check',gaps:true,model:true,strict:true}].map(r=>JSON.stringify(r)).join('\n'))
  const [list,info,check]=result.stdout.trim().split('\n').map(line=>JSON.parse(line))
  assert.equal(list.ok,false)
  assert.deepEqual(list.gaps,report.gaps)
  assert.deepEqual(info.gap,detail)
  assert.equal(check.ok,false)
  assert.deepEqual(check.behavior,report)
  assert.equal(run(['check','--model','--strict']).status,0)
  assert.equal(run(['check','--model','--gaps','--strict']).status,1)
  assert.equal(existsSync(join(dir,'.laguna')),false)
})
