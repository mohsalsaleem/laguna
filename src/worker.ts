import {workerData,parentPort} from 'node:worker_threads'
import {atlas} from './atlas.js'
import {moduleURL} from './project.js'
import {withSynthesized} from './synth.js'
const {model,view,cases,graph,limit,goal,found}=workerData
try{
  const authored=(await import(moduleURL(model))).default
  // Synthesized inputs join each action's examples. The search itself is unchanged.
  const spec=found?.length?withSynthesized(authored,found):authored
  const renderer=await import(moduleURL(view))
  parentPort!.postMessage({result:atlas(spec,renderer,cases,graph,limit,goal)})
}catch(error){parentPort!.postMessage({error:error.message})}
