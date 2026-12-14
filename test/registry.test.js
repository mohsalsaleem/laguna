import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, existsSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildRegistry,install,catalog } from '../dist/registry.js'

test('registry build copies only editable source and refuses overwrites',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'laguna-templates-'))
  t.after(()=>rmSync(dir,{force:true,recursive:true}))
  const out=join(dir,'registry')
  assert.deepEqual(buildRegistry(out),catalog.map(x=>x.name))
  for(const {name,folder} of catalog){
    const src=join(out,name+'.json'),dst=join(dir,name)
    await install(src,dst)
    for(const file of ['model.js','view.js','scenarios.json']){
      assert.equal(readFileSync(join(dst,file),'utf8'),readFileSync(join(folder,file),'utf8'))
    }
    assert(!existsSync(join(dst,'.laguna')))
    await assert.rejects(install(src,dst),/exists/)
  }
  const file=join(out,'pico.json')
  const data=JSON.parse(readFileSync(file,'utf8'))
  data.files[0].target='../oops'
  writeFileSync(file,JSON.stringify(data))
  await assert.rejects(install(file,join(dir,'bad')),/target/)
  assert(!existsSync(join(dir,'bad')))
})
