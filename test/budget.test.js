import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,rmSync,readFileSync,readdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

// Authoring has to stay cheap for an agent. Sizes are UTF-8 bytes, roughly four per token.
const root=new URL('../',import.meta.url).pathname
const size=file=>readFileSync(join(root,file)).length
const cli=(dir,...args)=>execFileSync(process.execPath,[join(root,'cli.js'),...args,'--project',dir],
  {encoding:'utf8',env:{...process.env,LAGUNA_NO_SERVER:'1'}})

test('what an agent must read for a first build stays small',()=>{
  assert.ok(size('skills/laguna/SKILL.md')<=4000,'SKILL.md is '+size('skills/laguna/SKILL.md'))
  assert.ok(size('starter/AGENTS.md')<=2000,'starter/AGENTS.md is '+size('starter/AGENTS.md'))
  for(const page of readdirSync(join(root,'skills/laguna/guide')))
    assert.ok(size('skills/laguna/guide/'+page)<=2600,page+' is '+size('skills/laguna/guide/'+page))
  assert.doesNotMatch(readFileSync(join(root,'skills/laguna/SKILL.md'),'utf8'),/\]\(README\.md\)/)
})

test('the starter and the output of the verify loop stay small',t=>{
  const dir=join(mkdtempSync(join(tmpdir(),'laguna-budget-')),'dinner')
  t.after(()=>rmSync(join(dir,'..'),{recursive:true,force:true}))
  assert.ok(['model.js','view.js','scenarios.json'].reduce((n,f)=>n+size('starter/'+f),0)<=2000)
  execFileSync(process.execPath,[join(root,'cli.js'),'init',dir,'--template','pico'],{stdio:'ignore'})
  // Pico is the largest bundled example: 18 scenarios and 75 mapped checkpoints.
  const check=cli(dir,'check','--model'),atlas=cli(dir,'atlas'),one=cli(dir,'inspect'),all=cli(dir,'inspect','--all')
  assert.ok(check.length<=1200,'check prints '+check.length)
  assert.ok(atlas.length<=1500,'atlas prints '+atlas.length)
  assert.ok(one.length<=800,'inspect prints '+one.length)
  assert.ok(all.length<=8000,'inspect --all prints '+all.length)
  assert.equal(JSON.parse(all).nodes[0].state,undefined)
  assert.ok(cli(dir,'inspect','--all','--raw').length>all.length)
  assert.ok(!check.includes('\n  '),'piped output is one line')
})

test('plugin manifests carry the package version and the skill is reachable from agent folders',()=>{
  const version=JSON.parse(readFileSync(join(root,'package.json'),'utf8')).version
  for(const file of ['plugin.json','.claude-plugin/plugin.json','.codex-plugin/plugin.json'])
    assert.equal(JSON.parse(readFileSync(join(root,file),'utf8')).version,version,file)
  for(const folder of ['.agents','.claude','.opencode'])
    assert.ok(size(folder+'/skills/laguna/SKILL.md')>0,folder)
})
