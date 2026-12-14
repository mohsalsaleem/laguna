// Paired medians allow for different hardware. Give readiness half a 60 Hz
// frame of slack for scheduling noise in short samples.
export function violations(before,after){
  const errors=[]
  for(const [metric,limit] of [
    ['readyMs',before.readyMs*1.2+8],
    ['selectMs',Math.max(40,before.selectMs+8)],
    ['heapMiB',before.heapMiB*1.1+1],
    ['latePct',before.latePct+2],
    ['maxGcMs',Math.max(16.7,before.maxGcMs+5)]
  ]){
    if(!Number.isFinite(after[metric])||!Number.isFinite(limit)||after[metric]>limit)
      errors.push(after.profile+' '+after.size+' '+metric+' '+after[metric]+' exceeds '+limit.toFixed(2))
  }
  return errors
}

export function retention(history){
  if(history.length<10)return ['Need at least 30 cycles to assess retention']
  const errors=[]
  for(const [metric,limit] of [['heapBytes',1048576],['nodes',150],['jsEventListeners',16]]){
    const median=points=>points.map(p=>p[metric]).sort((a,b)=>a-b)[1]
    const delta=median(history.slice(-3))-median(history.slice(1,4))
    if(!Number.isFinite(delta)||delta>limit)errors.push(metric+' growth '+delta+' exceeds '+limit)
  }
  return errors
}
