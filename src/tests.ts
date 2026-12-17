// Turns a prototype's journeys into tests that run against a real page.
import {copyFileSync,existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {start,observe,checkpoint,automatic,isControl} from './core.js'
import type {Graph,Json,Prototype,State} from './core.js'
import {replay,type Scenario,type Assertions} from './check.js'

interface Step extends Assertions {actionIds?:string[];simulation?:boolean;action:string;label:string;input:Json;title:string;state:State}
interface Journey {name:string;kind:'checked'|'additional';steps:Step[];expect?:State}

// Each step records what the model says is true afterwards. A test compares the page with that.
export function journeysFile(spec:Prototype,scenarios:Scenario[],explored?:Graph,conformance=false){
  const journeys:Journey[]=[]
  const origin=start(spec,false)
  const first=observe(spec,origin)
  const controls=(node:ReturnType<typeof observe>)=>conformance?
    {actionIds:node.actions.filter(a=>!a.simulation).map(a=>a.id).sort()}:{}
  for(const scenario of scenarios){
    // Use the exact checkpoints whose assertions passed. Re-running the model
    // to generate expectations could silently diverge from the validated trace.
    const ends:string[]=[]
    const graph=replay(spec,origin,scenario,undefined,ends)
    const assertions=new Map(ends.map((id,i)=>{
      const {action,actor,event,outcome,advance,input,...checks}=scenario.steps[i]
      return [id,checks]
    }))
    const steps:Step[]=[]
    for(let n=checkpoint(graph);n.parent;n=checkpoint(graph,n.parent)){
      steps.unshift({...assertions.get(n.id),...(conformance?controls(observe(spec,graph,n.id)):{}),action:n.action!,label:n.label??n.action!,input:n.input??null,
        title:spec.title(structuredClone(n.state)),state:n.state})
    }
    journeys.push({name:scenario.name,kind:'checked',steps,expect:scenario.expect})
  }
  // Journeys that exploration found beyond the scenarios. Nobody asserted these by hand.
  for(const journey of explored?.review?.journeys??[]){
    if(journey.kind!=='additional')continue
    const path=[]
    for(let node=checkpoint(explored!,journey.ids.at(-1)!);node.parent;node=checkpoint(explored!,node.parent))path.unshift(node)
    if(!path.length)continue
    journeys.push({name:journey.name,kind:'additional',steps:path.map(node=>{
      const before=observe(spec,explored!,node.parent!),now=observe(spec,explored!,node.id)
      return {...controls(now),action:node.action!,label:before.actions.find(a=>a.id===node.action)?.label??node.action!,input:node.input??null,title:now.title,state:now.state}
    })})
  }
  // A product interaction already runs the entire automatic chain. Assert its
  // settled result without asking the product driver to click a forced edge.
  if(spec.transitions)for(const journey of journeys){
    const steps:Step[]=[]
    for(const edge of journey.steps){
      if(!automatic(edge.action))steps.push(edge)
      else if(steps.length){
        const {action,label,input,...result}=edge
        Object.assign(steps.at(-1)!,result)
      }
    }
    journey.steps=steps
  }
  if(spec.actors||spec.events||spec.clock||spec.transitions)for(const journey of journeys)
    for(const step of journey.steps)if(isControl(step.action))step.simulation=true
  return {laguna:'journeys',name:spec.name,start:{...controls(first),title:first.title,state:first.state},journeys}
}

// The prototype as an ordinary page: one screen at a time, no workspace around it.
export function appPage(root:string,code:{model:string;view:string},spec:Prototype){
  const read=(name:string)=>readFileSync(join(root,'dist',name),'utf8')
  const data=(text:string)=>'data:text/javascript;base64,'+Buffer.from(text).toString('base64')
  const link=(text:string)=>text.replace(/from '\.\/(\w+)\.js'/g,"from 'laguna:$1'")
  const imports:Record<string,string>={'laguna:model':data(code.model),'laguna:view':data(code.view)}
  for(const name of ['core','sdk','kits'])imports['laguna:'+name]=data(link(read(name+'.js')))
  const script=`import spec from 'laguna:model'
import * as view from 'laguna:view'
import {start,step,observe} from 'laguna:core'
import {mount} from 'laguna:sdk'
const host=document.getElementById('app')
let graph
function show(){
  const node=observe(spec,graph)
  document.title=node.title
  mount(host,view,node,command=>{
    try{graph=step(spec,graph,{...command,from:graph.active});laguna.error=null}
    catch(error){laguna.error=String(error.message??error)}
    show()
  })
}
const laguna=globalThis.laguna={error:null,actions:()=>observe(spec,graph).actions.map(a=>a.id),state:()=>observe(spec,graph).state,title:()=>observe(spec,graph).title,
  simulate(action,input){graph=step(spec,graph,{action,input});show()},
  reset(){graph=start(spec,false);show()}}
laguna.reset()`
  const wide=spec.viewport==='desktop'
  const title=spec.name.replaceAll('&','&amp;').replaceAll('<','&lt;')
  return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+title+
    '</title><style>body{margin:0;background:#f6f7fb;font-family:system-ui,sans-serif}#app{margin:0 auto;'+
    (wide?'min-height:100vh':'width:352px;max-width:100%;margin-top:24px;background:#fff;border-radius:20px;overflow:hidden;box-shadow:0 6px 18px #1924481f')+
    '}</style><div id="app"></div><script type="importmap">'+JSON.stringify({imports})+'</script><script type="module">'+script.replaceAll('</','<\\/')+'</script></html>'
}

export function writeTests(root:string,dir:string,code:{model:string;view:string},spec:Prototype,scenarios:Scenario[],explored?:Graph,strict=false,conformance=false){
  const file={...journeysFile(spec,scenarios,explored,conformance),strict,conformance}
  mkdirSync(dir,{recursive:true})
  writeFileSync(join(dir,'laguna.journeys.json'),JSON.stringify(file,null,1)+'\n')
  writeFileSync(join(dir,'prototype.html'),appPage(root,code,spec))
  for(const name of ['laguna.run.mjs','laguna.spec.mjs'])copyFileSync(join(root,'templates/tests',name),join(dir,name))
  // The bindings belong to the person testing a product. Keep theirs.
  const bindings=join(dir,'laguna.bindings.mjs'),kept=existsSync(bindings)
  if(!kept)copyFileSync(join(root,'templates/tests/laguna.bindings.mjs'),bindings)
  const checked=file.journeys.filter(j=>j.kind==='checked').length
  return {journeys:file.journeys.length,checked,additional:file.journeys.length-checked,
    steps:file.journeys.reduce((n,j)=>n+j.steps.length,0),bindings:kept?'kept':'created',
    run:'npx playwright test (needs @playwright/test). Set LAGUNA_URL to test a product instead of prototype.html.'}
}
