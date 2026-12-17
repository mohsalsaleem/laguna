// A five-minute tour of what Laguna can do, run for real on fresh copies of the examples.
// Every number it prints comes from the commands it runs. `--json` prints the facts instead,
// which test/tour.test.js uses to keep the README honest.
import {execFileSync} from 'node:child_process'
import {copyFileSync,existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,statSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('../',import.meta.url))
const json=process.argv.includes('--json')
const temp=mkdtempSync(join(tmpdir(),'laguna-tour-'))
const say=(...lines)=>{if(!json)console.log(lines.join('\n'))}
const ms=start=>Math.round(performance.now()-start)

// A fresh copy of an example, so a developer's .laguna history is never read or changed.
function copy(folder,name,{scenarios}={}){
  const project=join(temp,name)
  mkdirSync(project)
  for(const file of ['model.js','view.js','scenarios.json','spec.json']){
    if(existsSync(join(root,folder,file)))copyFileSync(join(root,folder,file),join(project,file))
  }
  if(scenarios)writeFileSync(join(project,'scenarios.json'),JSON.stringify(scenarios))
  return project
}
// Runs one command and returns its JSON. Checks that fail exit with status 1 and still print a report.
function laguna(project,...args){
  try{
    return JSON.parse(execFileSync(process.execPath,[join(root,'cli.js'),...args,'--project',project],
      {cwd:root,encoding:'utf8',env:{...process.env,LAGUNA_NO_SERVER:'1'},stdio:['ignore','pipe','pipe'],timeout:120000}))
  }catch(e){
    if(e.stdout)return JSON.parse(e.stdout)
    throw e
  }
}
const money=cents=>(cents<0?'-$':'$')+(Math.abs(cents)/100).toFixed(2)
const path=steps=>steps.map(s=>s.input==null?s.action:s.action+' '+JSON.stringify(s.input)).join(' → ')
const facts={}

try{
  // 1. A checkout whose checks are green, and the input nobody wrote.
  const encore=copy('examples/encore','encore')
  const green=laguna(encore,'check','--model')
  const covered=laguna(encore,'coverage')
  let t=performance.now()
  const synth=laguna(encore,'synth')
  const synthMs=ms(t)
  const red=laguna(encore,'check','--model','--synth')
  const breach=red.properties.failed[0]
  const redCoverage=laguna(encore,'coverage','--synth')
  facts.encore={
    scenarios:green.passed.length,status:green.status,states:green.properties.states,complete:green.properties.complete,
    covered:covered.coverage.counts.covered,requirements:covered.coverage.total,
    found:synth.discoveries.map(d=>d.input),
    broken:breach&&{property:breach.name,steps:breach.steps,total:breach.state.total},
    failedRequirements:redCoverage.coverage.requirements.filter(r=>r.status==='failed').map(r=>r.id)
  }
  say('1. Encore sells concert tickets.',
    `   laguna check         ${green.passed.length} scenarios pass. ${green.properties.passed.length} rules hold on all ${green.properties.states} reachable states (complete: ${green.properties.complete}).`,
    `   laguna coverage      ${covered.coverage.counts.covered} of ${covered.coverage.total} requirements covered.`,
    `   laguna synth         ${synthMs} ms. Found code ${JSON.stringify(synth.discoveries[0]?.input.code)} in the model's source. No example uses it.`,
    `   laguna check --synth "${breach?.name}" fails:`,
    `                        ${breach&&path(breach.steps)}`,
    `                        total ${breach&&money(breach.state.total)}`,
    `   laguna coverage --synth  ${facts.encore.failedRequirements.join(', ')} now fails.`,'')

  // 2. The examples are optional: Pico's failure screens come out of the code.
  const bare=copy('examples/pico','pico-bare',{scenarios:[]})
  t=performance.now()
  const bareSynth=laguna(bare,'synth')
  facts.picoBare={screens:bareSynth.screens,ms:ms(t)}
  say('2. Pico (food delivery) with every scenario deleted.',
    `   laguna synth         ${facts.picoBare.ms} ms. Reached ${bareSynth.screens.map(s=>'"'+s+'"').join(', ')}`,
    '                        from string literals in the model, with the clicks to get there.','')

  // 3. From "ran out of budget" to proved.
  const pico=copy('examples/pico','pico')
  const plain=laguna(pico,'check','--model')
  t=performance.now()
  const proved=laguna(pico,'check','--model','--synth')
  facts.pico={
    plain:{status:plain.status,states:plain.properties.states,complete:plain.properties.complete},
    synth:{status:proved.status,states:proved.properties.states,complete:proved.properties.complete,passed:proved.properties.passed.length,ms:ms(t)}
  }
  say('3. Pico with its 18 scenarios.',
    `   laguna check         ${plain.status}: the rule search stopped at ${plain.properties.states.toLocaleString('en')} states.`,
    `   laguna check --synth ${proved.status}: all ${proved.properties.passed.length} rules hold on every one of ${proved.properties.states.toLocaleString('en')} states, in ${facts.pico.synth.ms} ms.`,'')

  // 4. Behavior as a versioned artifact: change one number, see every journey it moves.
  laguna(pico,'baseline','save','--limit','50000')
  const model=join(pico,'model.js')
  writeFileSync(model,readFileSync(model,'utf8').replace("s.code==='PICO5'?500:0","s.code==='PICO5'?600:0"))
  const diff=laguna(pico,'diff')
  facts.diff={status:diff.status,regressions:diff.regressions.length,first:diff.regressions[0]?.reason,paths:diff.paths.length}
  say('4. Pico: save the approved behavior, then make PICO5 take $6 off instead of $5.',
    '   laguna baseline save --limit 50000',
    `   laguna diff          ${diff.status}: ${diff.regressions.length} approved scenarios break, ${diff.paths.length} recorded paths change.`,
    `                        ${diff.regressions[0]?.reason}`,'')

  // 5. More than one person, and time.
  const notes=copy('examples/documents','margin')
  const margin=laguna(notes,'check','--model')
  const mapped=laguna(notes,'atlas','500','--dry')
  facts.margin={properties:margin.properties.passed.length,states:margin.properties.states,journeys:mapped.journeys,checkpoints:mapped.checkpoints}
  say('5. Margin (shared notes): two people, invitations that expire, edits that collide.',
    `   laguna check         ${margin.properties.passed.length} rules proved over all ${margin.properties.states} states of two people and a clock.`,
    `   laguna atlas 500     ${mapped.journeys} journeys across ${mapped.checkpoints} checkpoints, each one playable.`,'')

  // 6. One file.
  const file=join(temp,'pico.html')
  execFileSync(process.execPath,[join(root,'cli.js'),'export',file,'--project',copy('examples/pico','pico-export')],
    {cwd:root,env:{...process.env,LAGUNA_NO_SERVER:'1'},stdio:'ignore',timeout:120000})
  facts.export={bytes:statSync(file).size}
  say('6. laguna export pico.html',
    `   ${Math.round(facts.export.bytes/1024)} KB. Every journey, the map, the rules and WebMCP tools. Opens offline, no install.`)
  if(json)console.log(JSON.stringify(facts,null,2))
}finally{rmSync(temp,{recursive:true,force:true})}
