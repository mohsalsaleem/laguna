import {performance} from 'node:perf_hooks'
import {start,step,observe} from './dist/core.js'
import {atlas} from './dist/atlas.js'
import spec from './examples/pico/model.js'
import * as view from './examples/pico/view.js'
import {readFileSync} from 'node:fs'
const cases=JSON.parse(readFileSync('examples/pico/scenarios.json','utf8'))
function measure(label,fn){
  const durations=[]
  for(let i=0;i<9;i++){
    const then=performance.now()
    fn()
    durations.push(performance.now()-then)
  }
  console.log(label,durations.sort((a,b)=>a-b)[4].toFixed(2),'ms')
}
measure('Pico atlas',()=>atlas(spec,view,cases))
let graph=start(spec)
for(let i=0;i<1000;i++)graph=step(spec,graph,{from:'s1',action:'pizza',fork:true})
measure('1000 observations',()=>{for(let i=2;i<=1001;i++)observe(spec,graph,'s'+i)})
measure('1000 forks',()=>{let g=start(spec);for(let i=0;i<1000;i++)g=step(spec,g,{from:'s1',action:'pizza',fork:true})})
