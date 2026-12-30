import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, existsSync, rmSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { check } from '../dist/check.js'
import library from '../examples/library/model.js'
import * as view from '../examples/library/view.js'

test('scaffold and check in a separate workspace without writing history', t => {
  const dir = mkdtempSync(join(tmpdir(), 'agent test '))
  t.after(() => rmSync(dir, { recursive:true, force:true }))
  const cli = (...args) => execFileSync(process.execPath, [join(process.cwd(),'cli.js'), ...args],
    { cwd:dir, encoding:'utf8', stdio:'pipe' })
  cli('init', 'my app')
  const run = () => JSON.parse(cli('check', '--project', 'my app'))
  assert.equal(run().passed.length, 2)
  writeFileSync(join(dir,'my app/scenarios.json'), JSON.stringify([
    {name:'Regression', steps:[{action:'order',input:{drink:'Latte'}}], expect:{drink:'Tea'}}
  ]))
  assert.throws(run, /Regression: expected drink/)
  assert.equal(existsSync(join(dir,'my app/.laguna')), false)
})

test('skill examples include runnable scenarios and useful failures', () => {
  const cases = JSON.parse(readFileSync('examples/library/scenarios.json','utf8'))
  assert.equal(check(library,view,cases).passed.length,4)
  assert.throws(() => check(library,view,[]), /at least one/)
  assert.throws(() => check(library,{},cases), /render/)
  assert.throws(() => check(library,view,[{...cases[0],steps:[{action:'cancel'}]}]), /step 1/)
})

test('an installed skill carries every module its runtime loads', t => {
  const dir = mkdtempSync(join(tmpdir(), 'laguna-skill-'))
  t.after(() => rmSync(dir, { recursive:true, force:true }))
  execFileSync(process.execPath, [join(process.cwd(),'cli.js'), 'skill', 'claude'], { cwd:dir, stdio:'pipe' })
  const installed = join(dir, '.claude/skills/laguna')
  assert.match(execFileSync(process.execPath, [join(installed,'cli.js'), 'help'], { encoding:'utf8', stdio:'pipe' }), /laguna ui/)
  assert(existsSync(join(installed, 'guide/ui.md')))
  for (const [, name] of readFileSync(join(installed,'dist/cli.js'),'utf8').matchAll(/from '\.\/(\w+\.js)'/g))
    assert(existsSync(join(installed, 'dist', name)), name)
})
