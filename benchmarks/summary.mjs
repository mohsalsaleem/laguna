const median=values=>{
  const runs=values.length
  const sorted=values.sort((a,b)=>a-b)
  return Math.round((sorted[Math.floor((runs-1)/2)]+sorted[Math.floor(runs/2)])*5)/10
}
export function summarize(report,profile,sizes){
  return sizes.flatMap(size=>['before','after'].map(revision=>{
  const rows=report.runs.filter(row=>row.profile===profile.name&&row.size===size&&row.revision===revision)
  return {profile:profile.name,size,revision,readyMs:median(rows.map(r=>r.readyMs)),
    panP95Ms:median(rows.map(r=>r.pan.p95Ms)),zoomP95Ms:median(rows.map(r=>r.zoom.p95Ms)),
    selectMs:median(rows.map(r=>r.selectionMs)),
    frameMs:median(rows.map(r=>r.intervalMs)),
    latePct:median(rows.map(r=>100*(r.pan.late+r.zoom.late)/(r.pan.frames+r.zoom.frames))),
    heapMiB:median(rows.map(r=>r.memory.retained.heapBytes/1048576)),
    growthMiB:median(rows.map(r=>r.memory.deltaBytes/1048576)),
    gcCount:median(rows.map(r=>r.memory.events.length)),
    majorGc:median(rows.map(r=>r.memory.events.filter(e=>e.kind==='MajorGC').length)),
    totalGcMs:median(rows.map(r=>r.memory.events.reduce((sum,e)=>sum+e.ms,0))),
    maxGcMs:median(rows.map(r=>Math.max(0,...r.memory.events.map(e=>e.ms)))),
    slowFramePct:median(rows.map(r=>100*(r.pan.over25+r.zoom.over25)/(r.pan.frames+r.zoom.frames)))}
}))
}
