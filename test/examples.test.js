import {test} from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {copyFileSync,existsSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {catalog} from '../dist/templates.js'
import {browserPath} from '../dist/rendered.js'

// Every example a person can start from passes its own scenarios through the rendered controls.
test('every template passes its scenarios in the browser',{skip:!browserPath()&&'No browser found',timeout:300000},t=>{
  const dir=mkdtempSync(join(tmpdir(),'laguna-examples-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  for(const {name,folder} of catalog){
    const project=join(dir,name)
    mkdirSync(project)
    for(const file of ['model.js','view.js','scenarios.json','spec.json'])
      if(existsSync(join(folder,file)))copyFileSync(join(folder,file),join(project,file))
    const report=JSON.parse(execFileSync(process.execPath,['cli.js','check','--project',project],
      {encoding:'utf8',env:{...process.env,LAGUNA_NO_SERVER:'1'},timeout:120000}))
    assert.equal(report.view.skipped,undefined,name)
    assert.deepEqual(report.view.failed,[],name)
    assert.deepEqual(report.failed,[],name)
    assert.equal(report.view.passed,report.passed.length,name)
  }
})
