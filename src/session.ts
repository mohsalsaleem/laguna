import {specification,propose,openDraft,stageDraft,latest,revisionOf as digest} from './proposal.js'
import {closeSync,existsSync,mkdirSync,openSync,readFileSync,renameSync,unlinkSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {createInterface} from 'node:readline'
import {author,captureScenario,inspectForAgent,StepError} from './agent.js'
import {contextFor,resolveViewport,start,type Graph,type Prototype} from './core.js'
import {compare} from './baseline.js'
import {gaps,checkGaps} from './gaps.js'
import {assessment,requirements} from './coverage.js'
import {replay,type Scenario} from './check.js'
import {driveView,type ViewReport} from './rendered.js'
import {fileURLToPath} from 'node:url'
import {sources,moduleURL} from './project.js'
import {decode,encode} from './storage.js'
import {expand} from './tasks.js'
import {listNotes} from './inbox.js'

const fields={
  gaps:['limit','strict'],explain:['gap','limit'],
  draft:[],propose:['title','steps','focus','replaces','draft'],feedback:[],
  context:['from','action','fields'],inspect:['from'],capture:['from','name','fields'],preview:['steps','focus'],apply:['steps','focus'],requirements:[],coverage:['strict','limit'],diff:['against','strict','limit'],check:['gaps','model','strict','limit','affected','against'],atlas:['limit'],audit:['limit'],goal:['name','expect','from','limit']
}

type ViewCheck=(code:{model:string;view:string},scenarios:Scenario[])=>Promise<ViewReport>
const root=fileURLToPath(new URL('../',import.meta.url))
export function createSession(project:string,viewCheck:ViewCheck=(code,scenarios)=>driveView(root,code,scenarios)){
  const dir=join(project,'.laguna')
  const scenarios=join(project,'scenarios.json')
  const cases=()=>existsSync(scenarios)?readFileSync(scenarios,'utf8'):'[]'
  let cached:{revision:string;graph:Graph}|undefined
  return async function request(raw:string){
    let id:string|number|undefined
    let revision:string|undefined
    try{
      const msg=JSON.parse(raw)
      if(!msg||typeof msg!=='object'||Array.isArray(msg))throw Error('Expected one request object')
      if(msg.id!==undefined&&typeof msg.id!=='string'&&typeof msg.id!=='number')throw Error('Invalid request id')
      id=msg.id
      if(msg.op==='help')return {ok:true,id,operations:fields,optional:['revision','id'],
        example:{op:'preview',steps:[{from:'s1',as:'start'}],focus:'$start'}}
      if(typeof msg.op!=='string'||!Object.hasOwn(fields,msg.op))throw Error('Unknown operation. Send {"op":"help"}')
      for(const k of Object.keys(msg)){
        if(!['op','id','revision',...fields[msg.op as keyof typeof fields]].includes(k))throw Error('Unknown request field '+k)
      }
      if(msg.from!==undefined&&(typeof msg.from!=='string'||!msg.from))throw Error('Invalid from')
      const code=sources(project)
      const version=code.version
      if(msg.op==='feedback')return {ok:true,id,op:msg.op,saved:false,proposal:latest(project,version),
        notes:listNotes(project,(await import(moduleURL(code.model))).default)}
      const path=join(dir,version+'.json')
      const disk=()=>existsSync(path)?readFileSync(path,'utf8'):''
      const saved=disk(),tests=cases(),productFiles=specification(project)
      revision=digest(version,tests,saved,...productFiles)
      if(msg.revision!==undefined&&msg.revision!==revision)throw Error('Project changed. Inspect again before applying edits.')
      if(msg.op==='draft')return {ok:true,id,revision,saved:false,folder:openDraft(project)}
      const spec:Prototype=(await import(moduleURL(code.model))).default
      const info={ok:true,id,op:msg.op,version,revision,saved:false}
      if(msg.op==='gaps'||msg.op==='explain'){
        if(msg.op==='explain'&&typeof msg.gap!=='string')throw Error('Provide a gap ID')
        const report=gaps(spec,JSON.parse(tests),requirements(project),msg.limit,msg.gap)
        const ok=msg.op==='explain'||report.status!=='failed'&&(!msg.strict||report.status==='passed')
        return {...info,...report,ok}
      }
      if(msg.gaps&&msg.affected)throw Error('Use gaps with a full check')
      if(msg.op==='diff'||msg.op==='check'&&msg.affected){
        const result=await compare(project,code,spec,JSON.parse(tests),msg,
          msg.affected&&!msg.model?viewCheck:undefined)
        return {...info,...result}
      }
      const graph=cached?.revision===revision?cached.graph:saved?decode(saved):start(spec)
      cached={revision,graph}
      if(msg.op==='propose'&&msg.draft!==undefined){
        if(msg.draft!==true||msg.steps!==undefined||msg.focus!==undefined)throw Error('Use draft:true without steps or focus')
        const proposal=await stageDraft(project,version,digest(revision,code.view),graph,msg.title,msg.replaces)
        return {...info,proposal}
      }
      if(msg.op==='context')return {...info,context:contextFor(spec,graph,msg)}
      if(msg.op==='inspect')return {...info,name:spec.name,viewport:resolveViewport(spec.viewport),active:graph.active,checkpoints:graph.nodes.length,
        current:inspectForAgent(spec,graph,msg.from)}
      if(msg.op==='capture'){
        const scenario=captureScenario(graph,msg.name,msg.fields,msg.from)
        replay(spec,start(spec,false),scenario)
        return {...info,scenario}
      }
      if(msg.op==='requirements')return {...info,product:requirements(project)??null}
      if(msg.op==='check'&&msg.against!==undefined)throw Error('Use against with affected:true')
      if(msg.op==='check'||msg.op==='coverage'){
        const scenarios=JSON.parse(tests)
        if(msg.op==='check'&&!scenarios.length)throw Error('Provide at least one scenario')
        const view=await import(moduleURL(code.view))
        const rendered=msg.op==='check'&&msg.model!==true?await viewCheck(code,scenarios):undefined
        const report=(msg.gaps?checkGaps:assessment)(spec,view,scenarios,requirements(project),msg.limit,rendered)
        const ok=report.status!=='failed'&&(!msg.strict||report.status==='passed')
        return {...info,...report,ok}
      }
      let next:Graph
      let result:object
      if(msg.op==='atlas'||msg.op==='audit'||msg.op==='goal'){
        const goal=msg.op==='goal'?{name:msg.name,expect:msg.expect,
          ...(msg.from?{from:msg.from}:{}),...(msg.limit!==undefined?{limit:msg.limit}:{})}:undefined
        const mapped=await expand(code,JSON.parse(tests),graph,msg.op==='goal'?150:msg.limit??150,goal)
        const {journeys,...coverage}=mapped.review
        next=mapped
        result=msg.op!=='atlas'?{goal:coverage.goal,findings:coverage.findings,
          pending:coverage.pending,grouped:coverage.grouped}: {coverage,journeys:journeys.map(r=>({name:r.name,kind:r.kind,end:r.ids.at(-1)})),
          checkpoints:next.nodes.length,current:inspectForAgent(spec,next)}
      }else{
        const batch=author(spec,graph,msg)
        if(msg.op==='propose'){
          const proposal=propose(project,version,digest(revision,code.view),spec,graph,batch.graph,msg.title,msg.replaces)
          return {...info,...batch.result,proposal}
        }
        if(msg.op==='preview')return {...info,...batch.result}
        next=batch.graph
        result=batch.result
      }

      // Recheck after slow exploration and under the same lock used by the CLI.
      const encoded=encode(next)
      mkdirSync(dir,{recursive:true})
      const fd=openSync(path+'.lock','wx')
      try{
        if(sources(project).version!==version||cases()!==tests||disk()!==saved||specification(project)[0]!==productFiles[0])
          throw Error('Project changed during authoring. Inspect again.')
        writeFileSync(path+'.tmp',encoded)
        renameSync(path+'.tmp',path)
      }finally{closeSync(fd);unlinkSync(path+'.lock')}
      revision=digest(version,tests,encoded,...productFiles)
      cached={revision,graph:next}
      return {...info,...result,saved:true,revision}
    }catch(e){
      return {ok:false,id,revision,saved:false,error:e instanceof Error?e.message:String(e),
        ...(e instanceof StepError?{step:e.step,from:e.from,actions:e.actions}:{})}
    }
  }
}

// forward hands a request to a running dev server and resolves to undefined when none took it.
export async function agent(project:string,file?:string,forward?:(raw:string)=>Promise<any>){
  const local=createSession(project)
  const request=async(raw:string)=>await forward?.(raw)??local(raw)
  // Keep ordinary prototype logging separate from the JSON protocol.
  console.log=console.error
  async function reply(raw:string){
    const result=await request(raw)
    process.stdout.write(JSON.stringify(result)+'\n')
    if(!result.ok)process.exitCode=1
  }
  if(file&&file!=='-')return reply(readFileSync(file,'utf8'))
  const lines=createInterface({input:process.stdin,crlfDelay:Infinity})
  for await(const line of lines)if(line.trim())await reply(line)
}
