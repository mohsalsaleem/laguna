import type {Assessment,ProductSpec} from './coverage.js'
import {observe,step,type Graph,type Json,type Prototype} from './core.js'
import {replay,type Scenario} from './check.js'

type Args=Record<string,Json>
export interface ModelContext {
  registerTool(tool:{
    name:string;description:string;inputSchema:object;annotations:{readOnlyHint:boolean}
    execute:(args:Args)=>Promise<{content:{type:'text';text:string}[];isError?:boolean}>
  }):void
}

// Only the shared file installs these tools. All changes use the same in-memory
// graph as the reviewer, and are discarded when the document reloads.
export function connectWebMCP(context:ModelContext,spec:Prototype,scenarios:Scenario[],
  current:()=>Graph,show:(graph:Graph,journey?:number)=>void,product?:ProductSpec,verification?:Assessment){
  function register(name:string,description:string,properties:object,required:string[],
    run:(args:Args)=>unknown,readOnlyHint=false){
    context.registerTool({
      name,description,inputSchema:{type:'object',properties,required,additionalProperties:false},
      annotations:{readOnlyHint},
      async execute(args){
        try{return {content:[{type:'text',text:JSON.stringify(run(args))}]}}
        catch(e){return {isError:true,content:[{type:'text',text:String(e.message??e)}]}}
      }
    })
  }
  register('laguna_get_spec','Read the exported product requirements and decisions, if provided.',
    {},[],()=>product??null,true)
  register('laguna_get_coverage','Read model verification, counterexamples, coverage and open decisions at export time.',
    {},[],()=>verification??null,true)
  const inspect=()=>observe(spec,current())
  register('laguna_inspect','Read the current prototype checkpoint, state, actions and example inputs.',
    {},[],inspect,true)
  register('laguna_list','List embedded scenarios with steps and expectations, journeys with checkpoint IDs, and design findings.',
    {},[],()=>{
      const {review}=current()
      return {name:spec.name,scenarios,journeys:review?.journeys??[],findings:review?.findings??[]}
    },true)
  register('laguna_restore','Show an existing checkpoint by ID in the prototype.',
    {id:{type:'string'}},['id'],({id})=>{
      if(typeof id!=='string'||!id)throw Error('Expected a checkpoint ID')
      show(step(spec,current(),{from:id}))
      return inspect()
    })
  register('laguna_act','Run an available prototype action at the current checkpoint and show the result.',
    {action:{type:'string'},input:{description:'JSON input for the action, if needed'}},['action'],({action,input})=>{
      if(typeof action!=='string'||!action)throw Error('Expected an action ID')
      show(step(spec,current(),{action,input}))
      return inspect()
    })
  register('laguna_run_scenario','Replay a scenario from the start, verify expected fields and show its final checkpoint.',
    {index:{type:'integer',minimum:0,description:'Zero-based index in laguna_list scenarios'}},['index'],({index})=>{
      if(typeof index!=='number'||!Number.isInteger(index)||!scenarios[index])throw Error('Unknown scenario index')
      const scenario=scenarios[index]
      const next=replay(spec,current(),scenario)
      const route=next.review?.journeys[index]
      show(next,route?.kind==='checked'&&route.name===scenario.name&&route.ids.at(-1)===next.active?index:undefined)
      return {passed:scenario.name,checkpoint:inspect()}
    })
}
