import {workerData,parentPort} from 'node:worker_threads'
import {atlas} from './atlas.js'
import {moduleURL} from './project.js'
const {model,view,cases,graph,limit,goal}=workerData
try{
  const spec=(await import(moduleURL(model))).default
  const renderer=await import(moduleURL(view))
  parentPort!.postMessage({result:atlas(spec,renderer,cases,graph,limit,goal)})
}catch(error){parentPort!.postMessage({error:error.message})}
