import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {atlas} from '../dist/atlas.js'
import {checkpoint,step,start} from '../dist/core.js'
import {encode,decode} from '../dist/storage.js'
import pico from '../examples/pico/model.js'
import * as shop from '../examples/pico/view.js'
import relay from '../examples/operations/model.js'
import * as desk from '../examples/operations/view.js'

const cases=name=>JSON.parse(readFileSync('examples/'+name+'/scenarios.json','utf8'))
for(const [name,spec,view,phase,expect,steps] of [
  ['pico',pico,shop,'declined',{screen:'placed',card:'Wallet',code:'PICO5',address:'Work'},2],
  ['operations',relay,desk,'timeout',{phase:'done',selected:'4821'},1],
  ['operations',relay,desk,'denied',{phase:'done',selected:'4816'},3]
]){
  test(name+' review and branch from '+phase,()=>{
    const args=[spec,view,cases(name)]
    const before=atlas(...args)
    const finding=before.review.findings.find(f=>{
      const s=checkpoint(before,f.at).state
      return f.kind==='recovery'&&(s.screen===phase||s.phase===phase)
    })
    assert.ok(finding)
    const from=finding.at
    const g=atlas(...args,before,150,{name:'Recover',from,expect})
    const {goal,findings,journeys}=g.review
    assert.equal(goal.status,'found')
    assert.equal(goal.steps,steps)
    assert.equal(goal.path[0],from)
    assert.equal(goal.path.at(-1),goal.at)
    assert.ok(journeys.some(r=>r.ids.includes(goal.at)))
    for(const f of findings)assert.ok(journeys.some(r=>r.ids.includes(f.at)))
    assert.deepEqual(decode(encode(g)).review,g.review)
    assert.equal(g.active,before.active)
    const branch=step(spec,g,{from,action:checkpoint(g,goal.path[1]).action,fork:true})
    assert.ok(branch.nodes.length>g.nodes.length)
    assert.equal(checkpoint(branch,from).state.phase??checkpoint(branch,from).state.screen,phase)
  })
}

test('find an unscripted Pico branch despite grouped screens and preserve history',()=>{
  const before=atlas(pico,shop,cases('pico'))
  const request={name:'Order four',from:'s3',expect:{bag:[4,0]}}
  const g=atlas(pico,shop,cases('pico'),before,150,request)
  assert.ok(g.review.goal.attempts>0)
  assert.equal(g.review.goal.status,'found')
  assert.deepEqual(checkpoint(g,g.review.goal.at).state.bag,[4,0])
  assert.deepEqual(g.nodes.slice(0,before.nodes.length),before.nodes)
  const again=atlas(pico,shop,cases('pico'),decode(encode(g)))
  assert.equal(again.review.goal.at,g.review.goal.at)
})

test('limited exploration, zero-step success, dead ends, duplicate labels and rejected inputs',()=>{
  const spec={name:'Demo',initial:{page:0},title:s=>'Page '+s.page,actions:s=>s.page?{}:{
    noop:{label:'Next',run:()=>s},
    reject:{label:'Next',run:()=>{throw Error('Retry')}},
    next:{label:'Continue',run:()=>({page:1})}
  }}
  const run=(expect,limit=10)=>atlas(spec,shop,[],start(spec),1,{name:'Find',expect,limit})
  assert.equal(run({page:0}).review.goal.steps,0)
  assert.equal(run({page:2},1).review.goal.status,'limited')
  const g=run({page:2})
  assert.equal(g.review.goal.status,'unseen')
  assert.equal(g.review.goal.rejected,1)
  for(const kind of ['ending','labels','unchanged','blocked'])assert.ok(g.review.findings.some(f=>f.kind===kind))
  assert.throws(()=>run({}),/expect/)
  assert.throws(()=>run({page:1},501),/limit/)
})

test('the audit reads graph shape and declared properties, not wording',()=>{
  // Titles and labels are deliberately not English.
  const go=(label,écran)=>({label,run:s=>({...s,écran})})
  const boutique={name:'Boutique',initial:{écran:'panier'},title:s=>'écran '+s.écran,
    actions:s=>({
      panier:{payer:{label:'Payer',input:'carte',examples:['refus','piège'],run:(s,how)=>({...s,écran:how==='carte'?'reçu':how==='refus'?'refusé':'salle'})}},
      refusé:{retour:go('Retour','panier')},
      reçu:{suite:go('Suite','merci')},merci:{},
      salle:{tourner:go('Tourner','couloir')},couloir:{revenir:go('Revenir','salle')}
    })[s.écran],
    properties:{'Un refus peut être payé':{when:s=>s.écran==='refusé',reach:s=>s.écran==='reçu'},
      'On sort de la salle':{when:s=>s.écran==='salle',reach:s=>s.écran==='merci'}}}
  const g=atlas(boutique,shop,[],start(boutique),100)
  const found=g.review.findings.map(f=>[f.kind,checkpoint(g,f.at).state.écran,f.question])
  const has=(kind,écran,text)=>assert.ok(found.some(f=>f[0]===kind&&f[1]===écran&&f[2].includes(text)),kind+' '+écran+'\n'+JSON.stringify(found,null,1))
  has('recovery','refusé','holds through “Retour”')
  has('recovery','salle','no explored path satisfies “On sort de la salle”')
  has('recovery','refusé','“Payer” can end at')
  has('return','salle','no ending and no way back')
  has('ending','merci','no next action')
  assert.equal(found.filter(f=>f[1]==='reçu').length,0)
})
