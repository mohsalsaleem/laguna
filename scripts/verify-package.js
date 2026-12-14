import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const cwd=mkdtempSync(join(tmpdir(),'laguna-package-'))
const env={...process.env,npm_config_cache:join(cwd,'cache'),npm_config_offline:'true'}
try{
  const pack=JSON.parse(execFileSync('npm',['pack','--json','--pack-destination',cwd],{env,encoding:'utf8'}))[0]
  assert(!pack.files.some(f=>/\.laguna\/|node_modules|\.env|\.tgz|\.zip/.test(f.path)))
  const cli=(...args)=>execFileSync('npx',['--offline','--yes','./'+pack.filename,...args],
    {env,cwd,encoding:'utf8',stdio:'pipe'})
  const json=(...args)=>JSON.parse(cli(...args))
  assert.equal(cli('--version').trim(),pack.version)
  assert.ok(json('list').some(item=>item.name==='operations'))
  cli('add','pico','fresh project')
  const flags=['--project','fresh project']
  assert.equal(json('check',...flags).passed.length,18)
  assert.equal(json('atlas',...flags).pending,0)
  cli('export','demo.html',...flags)
  const html=readFileSync(join(cwd,'demo.html'),'utf8')
  const snapshot=JSON.parse(html.split('window.lagunaSnapshot=')[1].split('</script>')[0])
  assert.equal(snapshot.graph.review.checked,18)
  assert(snapshot.graph.nodes.some(n=>n.state.screen==='declined'))
  cli('skill','codex')
  const installed=join(cwd,'.agents/skills/laguna')
  assert(existsSync(join(installed,'SKILL.md')))
  execFileSync(process.execPath,[join(installed,'cli.js'),'check'],{cwd,env})
  cli('registry','build','r',...flags,'--name','takeout')
  cli('add','r/takeout.json')
  assert.equal(json('check','--project','takeout').passed.length,18)
  console.log('PASS: offline npx, template, checks, exploration, HTML, skill, registry round trip')
}finally{rmSync(cwd,{recursive:true,force:true})}
