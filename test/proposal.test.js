import test from 'node:test'
import assert from 'node:assert/strict'
import {copyFileSync,existsSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createSession} from '../dist/session.js'
import {comparison,decide} from '../dist/proposal.js'
import {sources} from '../dist/project.js'

function setup(t){
  const project=mkdtempSync(join(tmpdir(),'laguna-review-'))
  t.after(()=>rmSync(project,{recursive:true,force:true}))
  for(const file of ['model.js','view.js','scenarios.json'])copyFileSync(join('starter',file),join(project,file))
  const session=createSession(project)
  return {project,version:sources(project).version,send:msg=>session(JSON.stringify(msg))}
}
const plan={op:'propose',title:'Order another drink',steps:[
  {from:'s2',action:'back',as:'again'},{action:'order',input:{drink:'Espresso'}}
]}

test('review copies are isolated, decisions target a specific proposal, and approval keeps the base',async t=>{
  const {project,version,send}=setup(t)
  const first=await send(plan)
  assert.ok(first.ok,first.error)
  const id=first.proposal.id
  assert.equal((await send({op:'inspect'})).checkpoints,3)
  assert.equal((await send(plan)).ok,false)
  assert.equal(comparison(project,version,id,'saved','s5').graph.active,'s2')
  const preview=comparison(project,version,id,'proposed','s5').graph
  preview.nodes.length=0
  assert.equal(comparison(project,version,id,'proposed','s5').graph.nodes.length,5)
  decide(project,version,id,'request_changes','Focus the menu')
  assert.equal((await send({op:'feedback'})).proposal.feedback,'Focus the menu')
  const updated=await send({...plan,focus:'$again',replaces:id})
  assert.ok(updated.ok,updated.error)
  assert.throws(()=>decide(project,version,id,'approve'))
  decide(project,version,updated.proposal.id,'approve')
  const current=await send({op:'inspect'})
  assert.equal(current.active,'s4')
  assert.equal(current.checkpoints,5)
  assert.ok(existsSync(join(project,'.laguna','history',updated.proposal.id+'.json')))
  assert.throws(()=>decide(project,version,updated.proposal.id,'approve'))
})

test('changed saved graph blocks approval',async t=>{
  const {project,version,send}=setup(t)
  const {proposal}=await send(plan)
  await send({op:'apply',steps:[{from:'s2'}]})
  assert.equal((await send({op:'feedback'})).proposal.stale,true)
  assert.throws(()=>decide(project,version,proposal.id,'approve'),/changed/)
  assert.equal((await send({op:'inspect'})).active,'s2')
})

test('source approval uses reviewed bytes and archives prior files',async t=>{
  const {project,version,send}=setup(t)
  const {folder}=await send({op:'draft'})
  const file=join(project,'model.js')
  const original=readFileSync(file,'utf8')
  const edited=original.replace('Choose a drink','Select coffee')
  writeFileSync(join(folder,'model.js'),edited)
  const review=await send({op:'propose',draft:true,title:'New coffee title'})
  assert.ok(review.ok,review.error)
  assert.deepEqual(review.proposal.files,['model.js'])
  assert.equal(readFileSync(file,'utf8'),original)
  const id=review.proposal.id
  assert.equal(comparison(project,version,id,'proposed','s1').code.model,edited)
  writeFileSync(join(folder,'model.js'),original)
  decide(project,version,id,'approve')
  assert.equal(readFileSync(file,'utf8'),edited)
  assert.equal(readFileSync(join(project,'.laguna','history',id,'model.js'),'utf8'),original)
  assert.equal((await send({op:'feedback'})).proposal.status,'approved')
})
