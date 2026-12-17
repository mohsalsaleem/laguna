import {test} from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'

// The README and docs/features.md quote these results. If one changes, update both.
test('the tour finds what the README says it finds',{timeout:120000},()=>{
  const facts=JSON.parse(execFileSync(process.execPath,['scripts/tour.mjs','--json'],{encoding:'utf8',timeout:120000}))
  const {encore,picoBare,pico,diff,margin}=facts
  assert.equal(encore.status,'passed')
  assert.equal(encore.complete,true)
  assert.equal(encore.covered,encore.requirements)
  assert.ok(encore.found.some(input=>input.code==='CREW'))
  assert.equal(encore.broken.property,'Total is never negative')
  assert.deepEqual(encore.broken.steps.map(s=>s.action),['seats','lawn','pay'])
  assert.ok(encore.broken.total<0)
  assert.deepEqual(encore.failedRequirements,['ENC-02'])
  for(const screen of ['Outside delivery zone','Card declined','Invalid promo'])assert.ok(picoBare.screens.includes(screen),screen)
  assert.equal(pico.plain.complete,false)
  assert.equal(pico.synth.status,'passed')
  assert.equal(pico.synth.complete,true)
  assert.equal(pico.synth.passed,3)
  assert.equal(diff.status,'failed')
  assert.equal(diff.regressions,6)
  assert.equal(margin.properties,5)
})
