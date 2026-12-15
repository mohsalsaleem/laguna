import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawn,spawnSync} from 'node:child_process'
import {mkdtempSync,rmSync,readFileSync,readdirSync,existsSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {once} from 'node:events'

test('agent and canvas share checkpoints in a new project', {timeout:15000}, async t=>{
  const dir=mkdtempSync(join(tmpdir(),'laguna-'))
  const p=join(dir,'my-app')
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const cli=(...args)=>spawnSync(process.execPath,['cli.js','--project',p,...args],{encoding:'utf8'})
  assert.equal(cli('init',p).status,0)
  assert.equal(cli('init',p).status,1)
  const server=spawn(process.execPath,['cli.js','dev','--port','0','--project',p],
    {env:{...process.env,HOST:'127.0.0.1',LAGUNA_HOSTED:'0'}})
  t.after(()=>server.kill())
  const url=String((await once(server.stdout,'data'))[0]).trim().split(' ').at(-1)+'/graph'
  async function stream(since=''){
    const response=await fetch(url+'?since='+encodeURIComponent(since),{headers:{Accept:'application/x-ndjson'}})
    assert.equal(response.status,200)
    const [header,...chunks]=(await response.text()).trim().split('\n').map(line=>JSON.parse(line))
    return {header,count:chunks.reduce((n,chunk)=>n+chunk.nodes.length,0)}
  }
  const full=await stream()
  assert.equal(full.count,3)
  assert.equal((await stream(full.header.token)).count,0)
  const send=()=>fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({revision:'3:s1',command:{action:'order',input:{drink:'Latte'}}})})
  assert.equal((await send()).status,200)
  assert.equal((await send()).status,400)
  assert.equal(JSON.parse(cli('inspect').stdout).state.drink,'Latte')
  assert.equal(cli('act','order','{"drink":"Espresso"}','--fork','--from','s1').status,0)
  assert.deepEqual(JSON.parse(cli('inspect','s1','--diff','s4').stdout).changed.map(c=>c.field),['screen','drink'])
  const {graph}=await (await fetch(url)).json()
  const delta=await stream(full.header.token)
  assert.equal(delta.header.base,3)
  assert.equal(delta.count,1)
  const replaced=await stream('3.invalid.invalid')
  assert.equal(replaced.header.base,0)
  assert.equal(replaced.count,4)
  assert.equal(graph.active,'s4')
  assert.equal(graph.nodes.at(-1).state.drink,'Espresso')
  const out=join(dir,'demo.html')
  assert.equal(cli('export',out).status,0)
  assert.match(readFileSync(out,'utf8'),/lagunaSnapshot=.*Espresso/)
  // The commands above ran inside the server. One run in its own process appends to the log,
  // and the server reads only the new lines.
  const record=join(p,'.laguna','server.json')
  assert.equal(JSON.parse(readFileSync(record,'utf8')).pid,server.pid)
  const own=spawnSync(process.execPath,['cli.js','--project',p,'act','back'],{encoding:'utf8',env:{...process.env,LAGUNA_NO_SERVER:'1'}})
  assert.equal(JSON.parse(own.stdout).id,'s5')
  const log=readFileSync(join(p,'.laguna',readdirSync(join(p,'.laguna')).find(f=>/^[0-9a-f]+\.json$/.test(f))),'utf8')
  assert.match(log.trimEnd().split('\n').at(-2),/^\{"n":\{"id":"s5"/)
  const tail=await stream(delta.header.token)
  assert.deepEqual([tail.header.base,tail.count,tail.header.active],[4,1,'s5'])
  // A record left by a stopped server is ignored.
  server.kill()
  await once(server,'exit')
  assert.equal(existsSync(record),false)
  writeFileSync(record,JSON.stringify({port:9,token:'x',pid:1}))
  assert.equal(JSON.parse(cli('inspect').stdout).id,'s5')
})
