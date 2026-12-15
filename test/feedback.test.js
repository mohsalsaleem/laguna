import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { install } from '../dist/templates.js'
import { addNotes, listNotes, clearNotes, mergeBranches } from '../dist/inbox.js'
import { standalone } from '../dist/export.js'
import { driveView, browserPath } from '../dist/rendered.js'
import { sources, moduleURL } from '../dist/project.js'
import { start } from '../dist/core.js'

const root=new URL('../',import.meta.url).pathname
function project(t){
  const dir=mkdtempSync(join(tmpdir(),'laguna-feedback-'))
  t.after(()=>rmSync(dir,{force:true,recursive:true}))
  return install('starter',join(dir,'coffee'))
}

test('reviewer notes are imported once and replayed against the current model',async t=>{
  const dir=project(t)
  const spec=(await import(moduleURL(sources(dir).model))).default
  const note={title:'s2 · Receipt',text:' Show the pickup time. ',at:'2026-01-01T00:00:00.000Z',
    path:[{action:'order',input:{drink:'Latte'}}]}
  const file={laguna:'feedback',name:spec.name,version:'old',notes:[note,{...note,text:'Gone',path:[{action:'missing'}]}]}
  assert.deepEqual(addNotes(dir,file),{added:2,total:2})
  assert.deepEqual(addNotes(dir,file),{added:0,total:2})
  const [current,stale]=listNotes(dir,spec)
  assert.equal(current.text,'Show the pickup time.')
  assert.equal(current.state.drink,'Latte')
  assert.equal(current.state.screen,'receipt')
  assert.match(stale.stale,/no longer exists/)
  assert.throws(()=>addNotes(dir,{text:'',path:[]}),/characters/)
  assert.throws(()=>addNotes(dir,{text:'No path'}),/path/)
  assert.deepEqual(clearNotes(dir),{cleared:2})
  assert.deepEqual(listNotes(dir,spec),[])
})

test('paths a reviewer explored are merged once and bad ones are skipped',async t=>{
  const dir=project(t)
  const spec=(await import(moduleURL(sources(dir).model))).default
  const saved=start(spec)
  const order=drink=>({action:'order',input:{drink}})
  const file={branches:[[order('Latte'),{action:'back'},order('Espresso')],[{action:'missing'}],[order('Latte')]]}
  const first=mergeBranches(spec,saved,file)
  assert.deepEqual([first.merged,first.checkpoints,first.skipped.length],[2,2,1])
  assert.equal(first.graph.active,saved.active)
  assert.equal(first.graph.nodes.at(-1).state.drink,'Espresso')
  assert.equal(mergeBranches(spec,first.graph,file).checkpoints,0)
  assert.deepEqual(addNotes(dir,file),{added:0,total:0})
})

test('exports carry the feedback panel without unresolved imports',async t=>{
  const dir=project(t)
  const code=sources(dir)
  const spec=(await import(moduleURL(code.model))).default
  const html=standalone(root,dir,start(spec),code.version)
  assert.match(html,/id="feedbackPanel"/)
  const app=Buffer.from(html.split('<script type="module" src="data:text/javascript;base64,')[1].split('"')[0],'base64').toString()
  assert.doesNotMatch(app,/from '\.\//)
})

test('check drives the rendered controls and reports payloads the view cannot send',{skip:!browserPath()&&'No browser found'},async t=>{
  const dir=project(t)
  const cases=JSON.parse(readFileSync(join(dir,'scenarios.json'),'utf8'))
  assert.deepEqual(await driveView(root,sources(dir),cases),{passed:2,failed:[]})
  const view=join(dir,'view.js')
  const original=readFileSync(view,'utf8')
  writeFileSync(view,original.replace("{ drink })","{ drink: drink.toLowerCase() })"))
  const report=await driveView(root,sources(dir),cases)
  assert.equal(report.passed,0)
  assert.equal(report.failed[0].step,1)
  assert.match(report.failed[0].reason,/view sends \{"drink":"latte"\}/)
  writeFileSync(view,original.replace("button('back')","h('span',{},'Back')"))
  const missing=await driveView(root,sources(dir),cases)
  assert.equal(missing.passed,1)
  assert.deepEqual(missing.failed.map(f=>[f.step,f.action,f.reason]),[[2,'back','No control in the rendered view sends this action']])
})
