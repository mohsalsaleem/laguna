import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { install,catalog } from '../dist/templates.js'

test('templates copy only editable source and refuse overwrites',t=>{
  const dir=mkdtempSync(join(tmpdir(),'laguna-templates-'))
  t.after(()=>rmSync(dir,{force:true,recursive:true}))
  for(const {name,folder} of catalog){
    const dst=join(dir,name)
    install(name,dst)
    for(const file of ['model.js','view.js','scenarios.json'])
      assert.equal(readFileSync(join(dst,file),'utf8'),readFileSync(join(folder,file),'utf8'))
    assert(!existsSync(join(dst,'.laguna')))
    assert.throws(()=>install(name,dst),/exists/)
  }
  assert.throws(()=>install('missing',join(dir,'bad')),/Unknown template/)
  assert(!existsSync(join(dir,'bad')))
})
