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
      return {name:spec.name,scenarios,rules:review?.rules,journeys:review?.journeys??[],findings:review?.findings??[]}
    },true)
  if(spec.actors){
    register('laguna_get_actors','List simulated actors and the active perspective.',{},[],
      ()=>({actors:spec.actors,current:inspect().state.actor}),true)
    register('laguna_switch_actor','Switch perspectives at this checkpoint without changing shared data.',
      {actor:{type:'string',enum:spec.actors}},['actor'],({actor})=>{
        if(typeof actor!=='string')throw Error('Expected an actor')
        show(step(spec,current(),{actor}))
        return inspect()
      })
  }
  const rules=Object.values(spec.transitions??{})
  if(rules.some(t=>t.outcomes))register('laguna_choose_outcome','Choose a named outcome from the current checkpoint.',
    {outcome:{type:'string'}},['outcome'],({outcome})=>{
      if(typeof outcome!=='string')throw Error('Expected an outcome')
      show(step(spec,current(),{outcome}))
      return inspect()
    })
  if(spec.events||rules.some(t=>t.on==='event'))register('laguna_emit_event','Deliver an external event using its name without the @event: prefix.',
    {event:{type:'string'},input:{description:'Event input'}},['event'],({event,input})=>{
      if(typeof event!=='string')throw Error('Expected an event')
      show(step(spec,current(),{event,input}))
      return inspect()
    })
  if(spec.clock)register('laguna_advance_time','Advance virtual time, firing all deadlines in order.',
    {duration:{type:'string',description:'Positive duration such as 30m or 7d'}},['duration'],({duration})=>{
      if(typeof duration!=='string')throw Error('Expected a duration')
      show(step(spec,current(),{advance:duration}))
      return inspect()
    })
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
