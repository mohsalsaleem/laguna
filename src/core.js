// JSON snapshots make journeys portable across Node and browser hosts.
export function json(value) {
  return JSON.stringify(value, (_, v) => {
    if (v !== null && !['string','number','boolean'].includes(typeof v) &&
        !Array.isArray(v) && Object.getPrototypeOf(Object(v)) !== Object.prototype)
      throw Error('Expected JSON data')
    if (v === undefined || typeof v === 'function' || typeof v === 'symbol' ||
        typeof v === 'bigint' || typeof v === 'number' && !Number.isFinite(v))
      throw Error('Expected JSON data')
    return v
  })
}
const clone = value => JSON.parse(json(value))
export function key(value) {
  if (Array.isArray(value)) return '['+value.map(key).join(',')+']'
  if (value && typeof value === 'object')
    return '{'+Object.keys(value).sort().map(k=>json(k)+':'+key(value[k])).join(',')+'}'
  return json(value)
}
export function definePrototype(spec) {
  if (!spec.name || !spec.initial || typeof spec.title !== 'function' ||
      typeof spec.actions !== 'function') throw Error('Incomplete prototype definition')
  json(spec.initial)
  return spec
}
function actions(spec, state) {
  const entries = spec.actions(clone(state))
  for (const [id,a] of Object.entries(entries)) {
    if (!id || typeof a.run !== 'function' || typeof a.label !== 'string')
      throw Error('Invalid action '+id)
  }
  return entries
}
export function observe(spec, graph, id=graph.active) {
  const n = graph.nodes.find(n=>n.id===id)
  if (!n) throw Error('Unknown checkpoint '+id)
  const available = Object.entries(actions(spec,n.state)).map(([id,a]) =>
    ({id,label:a.label,input:a.input??null}))
  return clone({...n,title:spec.title(clone(n.state)),actions:available,
    children:graph.nodes.filter(x=>x.parent===id).map(x=>x.id)})
}
export function step(spec,graph,{from=graph.active,action,input=null,fork=false}) {
  const src=observe(spec,graph,from)
  if (!action) return {...graph,active:from}
  const set=actions(spec,src.state)
  if (!Object.hasOwn(set,action)) throw Error('Unavailable action '+action+' at '+from)
  const a=set[action]
  const payload=clone(input)
  const state=clone(a.run(clone(src.state),clone(payload)))
  if (!state || Array.isArray(state) || typeof state!=='object') throw Error('Return a complete state object')
  const prior=!fork && graph.nodes.find(n=>n.parent===from && n.action===action &&
    key(n.input)===key(payload) && key(n.state)===key(state))
  if (prior) return {...graph,active:prior.id}
  const id='s'+(graph.nodes.length+1)
  const next={...graph,active:id,nodes:[...graph.nodes,{id,parent:from,action,label:a.label,input:payload,state}]}
  observe(spec,next)
  return next
}
export function start(spec,seed=true) {
  let g={active:'s1',nodes:[{id:'s1',parent:null,state:clone(spec.initial)}]}
  observe(spec,g)
  if (seed) for(const cmd of spec.journey??[]) g=step(spec,g,cmd)
  return g
}
// Breadth first over distinct states. Authors supply representative inputs.
export function explore(spec,g,limit=30) {
  if(!Number.isInteger(limit)||limit<1||limit>500) throw Error('Limit must be 1–500')
  const queue=[g.active], seen=new Set()
  let attempts=0
  while(queue.length && attempts<limit) {
    const from=queue.shift(), n=observe(spec,g,from)
    if(seen.has(key(n.state))) continue
    seen.add(key(n.state))
    for(const a of n.actions) {
      if(attempts>=limit) break
      attempts++
      g=step(spec,g,{from,action:a.id,input:a.input})
      queue.push(g.active)
    }
  }
  return g
}
