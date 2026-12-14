// Run after timed interaction samples. CDP heap inspection, tracing and
// explicit collections can all perturb latency and allocation behavior.
export async function memoryTrial(page,cdp,tick,cycles=3){
  async function snapshot(){
    const {usedSize}=await cdp.send('Runtime.getHeapUsage')
    const {nodes,jsEventListeners}=await cdp.send('Memory.getDOMCounters')
    return {heapBytes:usedSize,nodes,jsEventListeners}
  }
  async function collect(){
    const start=performance.now()
    await cdp.send('HeapProfiler.collectGarbage')
    const roundTripMs=performance.now()-start
    return {roundTripMs,...await snapshot()}
  }
  async function show(mode){
    await page.locator('#'+mode).click()
    const ready=await page.waitForFunction(mode=>Boolean(document.querySelector('#'+mode+'.on')&&
      document.querySelector('.active.live .surface')?.shadowRoot?.querySelector('article,main')),mode)
    await ready.dispose()
    await tick()
  }
  await show('map')
  const initial=await collect()
  const events=[]
  const listener=({value})=>{
    for(const e of value){
      if(e.ph==='X'&&(e.name==='MajorGC'||e.name==='MinorGC'))events.push({kind:e.name,ms:e.dur/1000})
    }
  }
  cdp.on('Tracing.dataCollected',listener)
  await cdp.send('Tracing.start',{categories:'devtools.timeline,v8',transferMode:'ReportEvents'})
  try{
    for(let cycle=0;cycle<cycles;cycle++){
      await show('play')
      await show('map')
    }
  }finally{
    const done=new Promise(resolve=>cdp.once('Tracing.tracingComplete',resolve))
    await cdp.send('Tracing.end')
    await done
    cdp.off('Tracing.dataCollected',listener)
  }
  const beforeGC=await snapshot()
  const retained=await collect()
  return {initial,beforeGC,retained,deltaBytes:retained.heapBytes-initial.heapBytes,
    reclaimedBytes:beforeGC.heapBytes-retained.heapBytes,events}
}
