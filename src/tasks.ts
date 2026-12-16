import {Worker} from 'node:worker_threads'
import type {Goal,Graph,Review} from './core.js'
import type {Sources} from './project.js'
import type {Scenario} from './check.js'
import type {Recipe} from './synth.js'
export function expand({model,view}:Sources,cases:Scenario[],graph:Graph,limit?:number,goal?:Goal,found?:Recipe[]){
  return new Promise<Graph & {review:Review}>((resolve,reject)=>{
    const worker=new Worker(new URL('./worker.js',import.meta.url),{
      workerData:{model,view,cases,graph,limit,goal,found},resourceLimits:{maxOldGenerationSizeMb:256}
    })
    const timer=setTimeout(()=>{reject(Error('Exploration exceeded 60 seconds'));worker.terminate()},60000)
    worker.once('message',({result,error})=>{
      clearTimeout(timer)
      worker.terminate()
      if(error)reject(Error(error))
      else resolve(result)
    })
    worker.once('error',reject)
    worker.once('exit',code=>{clearTimeout(timer);reject(Error('Exploration exited early: '+code))})
  })
}
