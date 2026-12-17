import {Layout,Frames,Selection,Profile,cellSize,regions,visibleRegions,overview} from './canvas.js'
import type {Region} from './canvas.js'
import spec from './model.js'
import * as initialView from './view.js'
import {receive,unpack,encode,decode,type Header,type Batch} from './storage.js'
import {contextFor,resolveViewport,extendIndex,prepareGraph,step,observe,checkpoint,type Graph,type Command,type Journey} from './core.js'
import {mount,h,unmount,type Snapshot,type View} from './sdk.js'
import {connectFeedback} from './feedback.js'
let view:View=initialView
const device=resolveViewport(spec.viewport)
const desktop=device.width>=768
document.body.style.setProperty('--device-width',device.width+'px')
document.body.style.setProperty('--device-height',device.height+'px')
document.body.classList.toggle('desktop',desktop)
interface Session {
  product?:import('./coverage.js').ProductSpec
  verification?:import('./coverage.js').Assessment
  scenarios?:import('./check.js').Scenario[]
  hosted:boolean;version:string;graph:Graph;token?:string;base?:number;chunks?:Batch[]
  proposalIds?:string[];sourceDraft?:boolean
}
declare global {interface Window {lagunaSnapshot?:Session;lagunaProfile:Profile}}
const profile=window.lagunaProfile=new Profile()
const $=(id:string)=>document.getElementById(id) as HTMLButtonElement
const stage=$('stage'),world=$('world'),panel=document.querySelector('aside')!
const icon=(path:string)=>{
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  svg.setAttribute('viewBox','0 0 24 24')
  svg.innerHTML='<path fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" d="'+path+'"/>'
  return svg
}
for(const [id,d] of Object.entries({
  map:'M3 9h6v6H3z M15 3h6v6h-6z M15 15h6v6h-6z M9 12h3V6h3 M12 12v6h3',
  play:'M6 4L20 12 6 20Z',inspect:'M3 4h18v16H3z M14 4v16',
  export:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  feedback:'M4 5h16v11H9l-5 4z',
  fit:'M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5'
}))$(id).prepend(icon(d))
$('name').textContent=spec.name
document.title=spec.name+' • Laguna'
let timer:ReturnType<typeof setTimeout>
function error(e:unknown){
  $('message').hidden=false
  $('message').textContent=e instanceof Error?e.message:String(e)
  clearTimeout(timer)
  timer=setTimeout(()=>$('message').hidden=true,5000)
}
window.addEventListener('error',e=>error(e.error??e))
window.addEventListener('unhandledrejection',e=>error(e.reason))
const scheduler=(window as Window&{scheduler?:{yield?:()=>Promise<void>}}).scheduler
const yieldTask=()=>scheduler?.yield?.()??new Promise<void>(resolve=>setTimeout(resolve,0))
let preview:HTMLElement|undefined
function showPreview(node:Snapshot){
  if(!preview){
    preview=h('div',{class:'surface'})
    preview.inert=true
    Object.assign(preview.style,{width:'min(100%, var(--device-width))',margin:'40px auto'})
    stage.append(preview)
    mount(preview,view,node,()=>{})
  }
}
function progress(header:Header,loaded:number){
  if(header.preview)showPreview(header.preview)
  $('status').textContent='Loading '+loaded+' / '+header.total+' checkpoints'
}
async function* lines(body:ReadableStream<Uint8Array>){
  const reader=body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer='',deadline=performance.now()+5
  try{
    while(true){
      const {done,value}=await reader.read()
      if(done)break
      buffer+=value
      let end
      while((end=buffer.indexOf('\n'))>=0){
        yield buffer.slice(0,end)
        buffer=buffer.slice(end+1)
        if(performance.now()>=deadline){
          await yieldTask()
          deadline=performance.now()+5
        }
      }
    }
    if(buffer)yield buffer
  }finally{await reader.cancel()}
}
let token=''
async function request(command?:Command,previous?:Graph):Promise<Session>{
  const url='./graph'+(previous&&token?'?since='+encodeURIComponent(token):'')
  const response=await fetch(url,{
    headers:{Accept:'application/x-ndjson',...(command?{'Content-Type':'application/json'}:{})},
    ...(command?{method:'POST',body:JSON.stringify({revision:revision(previous!),command})}:{})
  })
  if(response.headers.get('content-type')?.includes('application/x-ndjson')&&response.body){
    return receive(lines(response.body),previous,previous?undefined:progress)
  }
  const data=await response.json()
  if(data.error)throw Error(data.error)
  return data
}
const revision=(g:Graph)=>g.nodes.length+':'+g.active
const session=window.lagunaSnapshot??await request()
const {hosted,version,graph:initial}=session
const proposed=new Set(session.proposalIds)
token=session.token??''
const storage='laguna:'+version
function adopt(data:Session){
  if(graph.review!==data.graph.review)clearTiles()
  if(!data.base)previews.clear()
  else extendIndex(graph,data.graph)
  token=data.token??''
  graph=data.graph
  if(!data.base)selection=undefined
}
let graph=initial, busy=false, play=desktop||innerWidth<700
if(session.chunks){
  let deadline=performance.now()+5
  for(const batch of session.chunks){
    graph.nodes.push(...unpack(batch))
    if(performance.now()>=deadline){await yieldTask();deadline=performance.now()+5}
  }
  delete session.chunks
}
const shipped=graph.nodes.length
if(hosted&&!window.lagunaSnapshot){
  try {const kept=localStorage.getItem(storage);graph=kept?decode(kept):initial}
  catch{error(Error('Browser storage unavailable'))}
}
const tree=new Layout(device)
let layout=tree
// Zoomed out, the map switches to small label cards in tight rows. The same tree then needs
// a fraction of the height, so far more of it is readable at once.
const chip={width:176,height:32},compactZoom=6.25
type Entries=Parameters<Layout['reset']>[0]
let compact=false,slim:Layout|undefined,slimFor:Entries|undefined,layoutList:Entries=[]
function shown(){
  if(!compact)return layout
  if(!slim||slimFor!==layoutList){
    slim=new Layout(chip,{gap:44,head:0,space:8})
    slim.reset(layoutList)
    slimFor=layoutList
  }
  return slim
}
const cardWidth=()=>compact?chip.width:device.width
let treeNodes:Graph['nodes']|undefined
if(graph.nodes.length>=4096){
  $('status').textContent='Indexing '+graph.nodes.length+' checkpoints'
  await prepareGraph(graph,yieldTask)
  if(!graph.review&&!play){
    if(!preview)showPreview(observe(spec,graph))
    $('status').textContent='Laying out '+graph.nodes.length+' checkpoints'
    await layout.prepare(graph.nodes,yieldTask)
    treeNodes=graph.nodes
  }
}
if(preview){unmount(preview);preview.remove();preview=undefined}
async function run(command:Command,focus=false){
  if(busy)return
  busy=true
  try{
    if(hosted){
      graph=step(spec,graph,command)
      try{if(!window.lagunaSnapshot)localStorage.setItem(storage,encode(graph))}catch{error(Error('Changes saved in memory only'))}
    }else{
      const data=await request(command,graph)
      if(data.version!==version)return location.reload()
      adopt(data)
    }
    draw(focus)
  }catch(e){error(e)}finally{busy=false;window.dispatchEvent(new Event('settled'))}
}
if(!hosted){
  const events=new EventSource('./events')
  void import('./review.js').then(m=>m.connectReview(events,error)).catch(error)
  events.addEventListener('reload',()=>location.reload())
  events.addEventListener('view',async()=>{
    try{
      const next:View=await import('./view.js?rev='+Date.now())
      if(typeof next.render!=='function')throw Error('View must export render')
      view=next
      previews.clear()
      for(const id of mounted.keys()) release(id)
      if(reviewing)review()
      else transform()
    }catch(e){error(e)}
  })
  let queued=false
  async function refresh(){
    if(busy){queued=true;return}
    const before=graph
    try{
      const data=await request(undefined,before)
      if(data.version!==version)return location.reload()
      if(!busy&&graph===before&&(data.token!==token||data.graph.active!==graph.active||!data.token)){
        adopt(data)
        draw()
      }
    }catch(e){error(e)}
  }
  events.onmessage=()=>refresh()
  events.onopen=()=>refresh()
  window.addEventListener('settled',()=>{if(queued){queued=false;refresh()}})
}
// Journey selection changes the active checkpoint without replaying side effects.
let reviewing=!!graph.review&&!desktop, selected=0, query='', filter='all', fitAll=false, single=false
const desk=$('review')
const listBox=$('journeyList')
const journeyFor=(id:string)=>graph.review?.journeys.findIndex(r=>r.ids.includes(id))??-1
const lookup=(id:string)=>checkpoint(graph,id)
function jump(id:string){
  if(innerWidth<900)panel.hidden=true
  run({from:id})
}
let questions=false
let markers=new Map<string,string[]>()
function indexPrompts(){
  markers=new Map()
  const {goal,findings=[]}=graph.review!
  function add(id:string,text:string){
    const group=markers.get(id)??[]
    group.push(text)
    markers.set(id,group)
  }
  if(goal){
    const status=goal.status==='found'?goal.steps+' steps from '+(goal.request.from??'s1'):
      goal.status==='limited'?'Search budget reached':'No match in explored inputs'
    add(goal.at,goal.request.name+' · '+status)
  }
  for(const f of findings)add(f.at,f.question)
}
$('questions').onclick=()=>{questions=!questions;directory()}
const routeSelection=new Selection<number>()
const stepSelection=new Selection<string>()
let stepRoute:Journey|undefined
let previousReview:Graph['review'], previousFilter=''
function directory(){
  const state=JSON.stringify([filter,query,questions])
  routeSelection.select(selected)
  if(previousReview===graph.review&&state===previousFilter)return
  routeSelection.clear()
  previousFilter=state
  if(previousReview!==graph.review)indexPrompts()
  previousReview=graph.review

  const {journeys}=graph.review!
  listBox.replaceChildren()
  const toggle=$('questions')
  toggle.hidden=!markers.size
  if(toggle.hidden)questions=false
  toggle.textContent=questions?'← All journeys':'Design review · '+markers.size
  toggle.setAttribute('aria-pressed',String(questions))
  $('filter').hidden=$('search').hidden=questions
  if(questions){
    for(const [id,messages] of markers){
      const i=journeyFor(id)
      if(i<0)continue
      const row=h('button',{class:'journeyRow prompt',onclick:()=>{selected=i;jump(id)}},
        h('span',{},h('b',{},(id===graph.review?.goal?.at?'Goal':'Review')+' · '+id),
          ...messages.map(message=>h('span',{},message))))
      row.classList.toggle('current',id===graph.active)
      row.dataset.checkpoint=id
      listBox.append(row)
    }
    return
  }
  const lower=query.trim().toLowerCase()
  journeys.forEach((r,i)=>{
    if(filter!=='all'&&filter!==r.kind)return
    if(lower&&![r.name,...r.ids.map(lookup).flatMap(n=>[n.label,spec.title(n.state),JSON.stringify(n.input)])]
      .join(' ').toLowerCase().includes(lower))return
    const row=h('button',{class:'journeyRow'+(selected===i?' current':''),onclick:()=>{
      selected=i
      jump(r.ids.at(-1)!)
    }},h('span',{class:'badge '+r.kind,title:r.kind==='checked'?'Scenario passed':'Additional journey'},r.kind==='checked'?'✓':'↗'),
    h('span',{},r.name),h('small',{},String(r.ids.length)))
    row.dataset.journey=String(i)
    routeSelection.subscribe(i,on=>row.classList.toggle('current',on))
    listBox.append(row)
  })
  if(!listBox.children.length)listBox.append(h('p',{},'No matching journeys'))
}
$('search').oninput=e=>{query=(e.target as HTMLInputElement).value;directory()}
$('filter').onchange=e=>{filter=(e.target as HTMLInputElement).value;directory()}
function withNext(node:Snapshot,journey:Journey){
  const idx=journey?.ids.indexOf(node.id)??-1
  const next=idx<0||idx+1>=journey.ids.length?null:lookup(journey.ids[idx+1])
  if(next)node.nextStep={action:next.action,input:structuredClone(next.input)}
  return node
}
let rendered:{journey:Journey;view:View;nodes:Graph['nodes'];id:string}|undefined
function review():void{
  const {journeys,checked,errors,pending,grouped,transitions,screens}=graph.review!
  if(!journeys[selected]?.ids.includes(graph.active))selected=journeyFor(graph.active)
  if(selected<0){reviewing=false;play=true;return draw()}
  const journey=journeys[selected], idx=journey.ids.indexOf(graph.active)
  $('stats').textContent=journeys.length+' journeys · '+graph.nodes.length+' checkpoints'
  $('checks').textContent=checked+' passed'
  $('extras').textContent=(journeys.length-checked)+' additional'
  $('coverage').textContent=transitions+' transitions · '+screens+' screen titles'
  $('limits').textContent=(pending?'Limit reached · '+pending+' pending': 'Queue drained')+
    ' · '+errors.length+' errors. '+(grouped?'Equivalent states grouped by the model. ':'Exact state matching. ')+
    'Only supplied inputs were tried. Loops are shown once per distinct action and input.'
  $('failures').textContent=errors.map(e=>e.from+' / '+e.action+' · '+e.message).join('\n')
  directory()
  if(questions)for(const row of Array.from(listBox.children))
    row.classList.toggle('current',(row as HTMLElement).dataset.checkpoint===graph.active)
  const context=markers.get(graph.active)
  $('context').hidden=!context
  $('context').textContent=context?.join(' ')??''
  $('journeyName').textContent=journey.name
  $('counter').textContent='Journey '+(selected+1)+' of '+journeys.length
  $('type').textContent=journey.kind==='checked'?'✓ Scenario passed':'Additional journey'
  $('type').className=journey.kind
  const steps=$('steps')
  stepSelection.select(graph.active)
  if(stepRoute!==journey){
    stepRoute=journey
    stepSelection.clear()
    steps.replaceChildren()
    for(const [i,id] of journey.ids.entries()){
      const n=lookup(id)
      const input=n.input==null?'':typeof n.input==='object'?Object.entries(n.input).map(([k,v])=>k+' · '+(typeof v==='object'?JSON.stringify(v):v||'—')).join(' / '):String(n.input)
      const row=h('button',{class:'step'+(idx===i?' current':''),onclick:()=>jump(id)},
        h('span',{class:'number'},String(i+1)),
        h('span',{},h('small',{},n.label||'Start'),h('b',{},spec.title(n.state)),
          input?h('small',{class:'payload'},input):null),h('code',{},id))
      if(markers.has(id)){
        row.classList.add('marked')
        row.title=markers.get(id)!.join(' ')
      }
      stepSelection.subscribe(id,on=>row.classList.toggle('current',on))
      steps.append(row)
    }
  }
  const node=observe(spec,graph)
  $('checkpoint').textContent=node.title
  $('progress').textContent=(idx+1)+' / '+journey.ids.length
  for(const [id,offset] of [['prev',-1],['next',1]] as const){
    const target=journey.ids[idx+offset]
    $(id).disabled=!target
    $(id).onclick=()=>jump(target)
  }
  if(rendered?.journey!==journey||rendered.view!==view||rendered.nodes!==graph.nodes||rendered.id!==node.id){
    profile.measure('screen',()=>mount($('screen'),view,withNext(node,journey),run))
    rendered={journey,view,nodes:graph.nodes,id:node.id}
    $('screen').scrollTop=0
  }
  if(!panel.hidden)inspect()
  const activeStep=steps.querySelector<HTMLElement>('.current')
  if(innerWidth>900)activeStep?.scrollIntoView({block:'nearest'})
  else if(activeStep)steps.scrollLeft=activeStep.offsetLeft-steps.offsetLeft-8
  const current=innerWidth<=900?listBox.querySelector<HTMLElement>('.current'):null
  if(current&&innerWidth<=900)listBox.scrollLeft=current.offsetLeft-listBox.offsetLeft-8
}
$('journeys').onclick=()=>{
  if(!graph.review)return
  reviewing=true
  if(journeyFor(graph.active)<0){selected=0;jump(graph.review.journeys[0].ids[0])}
  else draw()
}
function openMap(pathOnly:boolean){
  reviewing=false
  play=false
  single=pathOnly
  fitAll=!!graph.review
  draw()
}
$('one').onclick=$('showMap').onclick=()=>openMap(true)
$('all').onclick=()=>openMap(false)

type Tile={card:HTMLElement;surface:HTMLElement;mode:string;stop:()=>void}
const frames=new Frames(),activeCard=new Selection<string>()
const mounted=new Map<string,Tile>()
const previews=new Map<string,DocumentFragment>()
const wires=icon('')
wires.removeAttribute('viewBox')
wires.setAttribute('class','wires')
wires.replaceChildren()
let layoutKey='',lastNodes:Graph['nodes']|undefined
const line=document.createElementNS(wires.namespaceURI,'path')
line.setAttribute('fill','none')
line.setAttribute('stroke','#809bf1')
line.setAttribute('stroke-width','2')
line.setAttribute('vector-effect','non-scaling-stroke')
wires.append(line)
let previousPath=''
function release(id:string){
  const tile=mounted.get(id)
  if(!tile)return
  tile.stop()
  unmount(tile.surface)
  tile.card.remove()
  mounted.delete(id)
}
function clearTiles(){
  frames.clear()
  for(const id of mounted.keys())release(id)
  wires.remove()
}
function arrange(){
  const mode=play?'play:'+graph.active:single?'path:'+selected:'tree'
  const same=mode===layoutKey&&lastNodes===graph.nodes
  if(same)return
  const extending=mode==='tree'&&mode===layoutKey&&lastNodes&&graph.nodes.length>lastNodes.length&&
    graph.nodes[lastNodes.length-1]===lastNodes.at(-1)
  if(extending&&lastNodes){
    for(let i=lastNodes.length;i<graph.nodes.length;i++){
      // The parent's observed children changed even if its position did not.
      const parent=graph.nodes[i].parent!
      release(parent)
      for(const key of previews.keys())if(key.endsWith(':'+parent))previews.delete(key)
    }
    layout.reconcile(graph.nodes)
    if(slim&&slimFor===lastNodes){slim.reconcile(graph.nodes);slimFor=graph.nodes}
    layoutList=graph.nodes
  }else{
    clearTiles()
    const list=play?[{id:graph.active,parent:null}]:single?graph.review!.journeys[selected].ids.map(lookup):graph.nodes
    // Keep one tree across Play and journey visits. Never reuse coordinates
    // after replacing history, even if checkpoint IDs and counts match.
    if(mode==='tree'){
      layout=tree
      if(treeNodes!==list)layout.reset(list)
    }else{
      if(treeNodes&&treeNodes!==graph.nodes){
        tree.reset([])
        treeNodes=undefined
        previews.clear()
      }
      if(layout===tree)layout=new Layout(device)
      layout.reset(list)
    }
    layoutList=list
    world.prepend(wires)
  }
  if(mode==='tree')treeNodes=graph.nodes
  layoutKey=mode
  lastNodes=graph.nodes
}
function tileMode(){return play?'live':compact?'summary':z>=.55?'live':'preview'}

// Overview in the corner: every checkpoint as a dot and the current view as a rectangle.
const mini=h('canvas',{id:'minimap',hidden:true,title:'Overview. Click or drag to move.','aria-label':'Map overview'}) as HTMLCanvasElement
const zones=h('div',{id:'regions'})
stage.append(zones,mini)
const miniBox={width:184,height:118}
let dots:HTMLCanvasElement|undefined,dotsKey=''
const cardHeight=()=>compact?chip.height:device.height+40
const titles=new WeakMap<object,string>()
function titleOf(id:string){
  const node=lookup(id)
  let name=titles.get(node)
  if(name===undefined)titles.set(node,name=spec.title(node.state))
  return name
}
function layoutVersion(){const map=shown();return layoutKey+':'+compact+':'+map.positions.size+':'+map.width+':'+map.height}
function drawMini(){
  const w=stage.clientWidth,hh=stage.clientHeight,layout=shown(),{width,height}=layout
  // Nothing to orient when the whole map is already in view.
  const whole=x>=-1&&y>=-1&&x+width*z<=w+1&&y+height*z<=hh+1
  mini.hidden=play||reviewing||layout.positions.size<2||whole||w<520
  const ctx=mini.hidden?null:mini.getContext?.('2d')
  if(!ctx)return
  const ratio=devicePixelRatio||1,{scale,left,top}=overview(width,height,miniBox.width,miniBox.height)
  const cw=Math.max(1.5,cardWidth()*scale),ch=Math.max(1.5,cardHeight()*scale)
  const dot=(c:CanvasRenderingContext2D,id:string,grow=0)=>{
    const p=layout.positions.get(id)
    if(p)c.fillRect(left+p.x*scale-grow,top+p.y*scale-ch/2-grow,cw+grow*2,ch+grow*2)
  }
  if(mini.width!==miniBox.width*ratio){mini.width=miniBox.width*ratio;mini.height=miniBox.height*ratio;dotsKey=''}
  const key=layoutVersion()
  if(key!==dotsKey||!dots){
    // All dots are drawn once per layout. Moving the view only redraws the rectangle.
    dots=document.createElement('canvas')
    dots.width=mini.width;dots.height=mini.height
    const c=dots.getContext('2d')!
    c.scale(ratio,ratio)
    c.fillStyle='#a9b8ea'
    for(const id of layout.positions.keys())dot(c,id)
    dotsKey=key
  }
  ctx.setTransform(1,0,0,1,0,0)
  ctx.clearRect(0,0,mini.width,mini.height)
  ctx.drawImage(dots,0,0)
  ctx.scale(ratio,ratio)
  ctx.fillStyle='#315ff7'
  for(const id of graph.review?.journeys[selected]?.ids??[])dot(ctx,id)
  ctx.fillStyle='#f0842c'
  dot(ctx,graph.active,1.5)
  const vx=Math.max(0,left-x/z*scale),vy=Math.max(0,top-y/z*scale)
  const vr=Math.min(miniBox.width,left+(w-x)/z*scale),vb=Math.min(miniBox.height,top+(hh-y)/z*scale)
  ctx.fillStyle='#315ff71f';ctx.strokeStyle='#315ff7';ctx.lineWidth=1.5
  ctx.fillRect(vx,vy,Math.max(4,vr-vx),Math.max(4,vb-vy))
  ctx.strokeRect(vx+.75,vy+.75,Math.max(4,vr-vx)-1.5,Math.max(4,vb-vy)-1.5)
}
function miniMove(e:PointerEvent){
  const {width,height}=shown()
  const box=mini.getBoundingClientRect(),{scale,left,top}=overview(width,height,miniBox.width,miniBox.height)
  // A press beside the map goes to its nearest edge, never to empty space.
  const within=(value:number,max:number)=>Math.min(max,Math.max(0,value))
  x=stage.clientWidth/2-within((e.clientX-box.left-left)/scale,width)*z
  y=stage.clientHeight/2-within((e.clientY-box.top-top)/scale,height)*z
  transform()
}
mini.onpointerdown=e=>{e.stopPropagation();e.preventDefault();mini.setPointerCapture(e.pointerId);miniMove(e)}
mini.onpointermove=e=>{if(mini.hasPointerCapture(e.pointerId))miniMove(e)}
mini.onwheel=e=>e.stopPropagation()

// Labels of a constant size over groups of cards that are too small to read.
let zoneKey='',zoneAt=new Map<string,Region>()
const zoneTags=new Map<string,HTMLElement>()
function drawZones(mode:string){
  // Label cards are readable down to about this scale. Below it, groups get one label.
  if(mode!=='summary'||z>=.45||play||reviewing){
    if(zoneTags.size){zones.replaceChildren();zoneTags.clear()}
    return
  }
  const layout=shown(),cw=cellSize(176,z),ch=cellSize(64,z),key=layoutVersion()+':'+cw+':'+ch
  if(key!==zoneKey){
    const zoneList=regions(layout.positions.values(),titleOf,cw,ch,chip.width)
    zoneKey=key
    zoneAt=new Map(zoneList.map(zone=>[zone.key,zone]))
    zones.replaceChildren();zoneTags.clear()
  }
  const w=stage.clientWidth,hh=stage.clientHeight,seen=new Set<string>()
  const at=layout.positions.get(graph.active)
  const here=at?Math.floor((at.x+chip.width/2)/cw)+','+Math.floor(at.y/ch):''
  for(const zone of visibleRegions(zoneAt,x,y,w,hh,cw*z,ch*z)){
    // Over its own cards when nothing sits beside it, else centered in its cell so labels cannot collide.
    const alone=!zoneAt.has((zone.col-1)+','+zone.row)&&!zoneAt.has((zone.col+1)+','+zone.row)
    const sx=x+(alone?zone.x:(zone.col+.5)*cw)*z,sy=y+Math.min(Math.max(zone.y,zone.row*ch+20/z),(zone.row+1)*ch-20/z)*z
    if(sx<-90||sx>w+90||sy<-30||sy>hh+30)continue
    seen.add(zone.key)
    let tag=zoneTags.get(zone.key)
    if(!tag){
      const more=zone.others?', including '+zone.others+(zone.others>1?' other screens':' other screen'):''
      tag=h('button',{'data-region':zone.key,title:'Zoom to '+zone.count+(zone.count>1?' checkpoints':' checkpoint')+more},
        h('b',{},zone.title),zone.count>1?' · '+zone.count:'')
      zoneTags.set(zone.key,tag)
      zones.append(tag)
    }
    tag.classList.toggle('here',zone.key===here)
    tag.style.transform='translate('+Math.round(sx)+'px,'+Math.round(sy)+'px) translate(-50%,-50%)'
  }
  for(const [key,tag] of zoneTags)if(!seen.has(key)){tag.remove();zoneTags.delete(key)}
}
function zoomToZone(key:string){
  const zone=zoneAt.get(key)
  if(!zone)return
  const w=stage.clientWidth,hh=stage.clientHeight
  const bw=zone.right-zone.left+chip.width,bh=zone.bottom-zone.top+chip.height
  // Close enough to read every label card in the group.
  z=Math.max(.75,Math.min(1,(w-80)/bw,(hh-170)/bh))
  x=w/2-(zone.left+bw/2)*z
  y=hh/2-(zone.top+zone.bottom)/2*z
  transform()
}
function paint(){
  if(reviewing)return
  const viewport=stage.getBoundingClientRect()
  const mode=tileMode()
  profile.measure('overview',()=>{drawZones(mode);drawMini()})
  const layout=shown()
  // Region buttons replace tiny cards and wires. Avoid enumerating even the
  // visible checkpoints when a single viewport can contain the entire graph.
  if(mode==='summary'&&z<.45){
    for(const id of mounted.keys())release(id)
    if(previousPath){line.setAttribute('d','');previousPath=''}
    return
  }
  const keep=new Set(profile.measure('query',()=>layout.visible(x,y,z,viewport)))
  const path=profile.measure('edges',()=>layout.paths(x,y,z,viewport))
  if(path!==previousPath){
    line.setAttribute('d',path)
    previousPath=path
  }

  for(const [id,tile] of mounted)if(!keep.has(id)||tile.mode!==mode)release(id)
  for(const id of keep){
    const tile=mounted.get(id)
    if(tile)place(id,tile)
    else{
      frames.enqueue(id,id===graph.active?0:mode==='live'?1:2,()=>{
        profile.measure('mount',()=>createTile(id,mode))
      })
    }
  }
}
function place(id:string,tile:Tile){
  const pos=shown().positions.get(id)!
  const transform='translate('+pos.x+'px,'+pos.y+'px) translateY(-50%)'
  if(tile.card.style.transform!==transform)tile.card.style.transform=transform
}
function createTile(id:string,mode:string){
  const raw=lookup(id)
  const select=()=>{
    if(graph.review&&!single)selected=journeyFor(id)
    return run({from:id},true)
  }
  const title=h('button',{class:'heading',onclick:select},h('span',{},id.toUpperCase()),spec.title(raw.state))
  if(play&&raw.parent)title.append(h('span',{onclick:(e:Event)=>{e.stopPropagation();run({from:raw.parent!})}},'← Back'))
  const surface=h('div',{class:'surface'})
  const card=h('section',{class:'card '+mode},title,surface)
  if(graph.review?.goal?.at===id||graph.review?.findings?.some(f=>f.at===id)){
    title.append(h('small',{class:'proposalBadge'},graph.review?.goal?.at===id?'Goal':'Review'))
  }
  if(proposed.has(id)){
    card.classList.add('proposalNew')
    title.append(h('small',{class:'proposalBadge'},session.sourceDraft?'Draft':'New'))
  }
  const stop=activeCard.subscribe(id,on=>card.classList.toggle('active',on))
  const tile={card,surface,mode,stop}
  world.append(card)
  mounted.set(id,tile)
  if(mode==='summary'){
    card.title=raw.label||'Start'
    card.onclick=event=>{if(!(event.target as Element).closest('.heading'))select()}
  }else{
    const cacheKey=layoutKey+':'+id
    const cached=mode==='preview'&&previews.get(cacheKey)
    if(cached)surface.attachShadow({mode:'open'}).append(cached.cloneNode(true))
    else{
      const n=observe(spec,graph,id)
      mount(surface,view,single&&!play?withNext(n,graph.review!.journeys[selected]):n,run)
      if(mode==='preview'&&!view.dispose){
        const fragment=document.createDocumentFragment()
        for(const child of Array.from(surface.shadowRoot!.childNodes))fragment.append(child.cloneNode(true))
        previews.set(cacheKey,fragment)
        if(previews.size>48)previews.delete(previews.keys().next().value!)
        unmount(surface)
        surface.shadowRoot!.append(fragment.cloneNode(true))
      }
    }
    if(mode==='preview'){
      surface.inert=true
      card.onclick=event=>{if(!(event.target as Element).closest('.heading'))select()}
    }
  }
  place(id,tile)
}

let x=0,y=0,z=1
function transform(){
  // Every pending mount belongs to the old viewport.
  frames.clear()
  frames.enqueue('viewport',0,()=>profile.measure('paint',paint))
  world.style.transform='translate('+x+'px,'+y+'px) scale('+z+')'
  const real=compact?z/compactZoom:z
  $('percent').textContent=(real<.01?Math.round(real*1000)/10:Math.round(real*100))+'%'
  stage.style.backgroundPosition=x+'px '+y+'px'
}
function fit(force=false){
  const top=$('scope').hidden?0:58
  const w=stage.clientWidth,hh=stage.clientHeight-68-top
  const scale=(most:number)=>Math.max(.000001,Math.min(most,(w-36)/shown().width,(hh-28)/shown().height))
  compact=false
  z=scale(play?1.14:1.05)
  if(z<.52&&!play&&!force)return focusNode()
  // Full cards this small are unreadable. Show the whole map as label cards.
  if(z<.16&&!play){compact=true;z=scale(1)}
  x=(w-shown().width*z)/2;y=top+(hh-shown().height*z)/2+5
  transform()
}
function focusNode(){
  compact=false
  const n=layout.positions.get(graph.active)!
  z=Math.min(1,(stage.clientWidth-28)/device.width,(stage.clientHeight-130)/(device.height+40))
  x=stage.clientWidth/2-(n.x+device.width/2)*z
  y=stage.clientHeight/2-n.y*z
  transform()
}
function zoom(value:number,cx=stage.clientWidth/2,cy=stage.clientHeight/2){
  const floor=compact?Math.min(.002,stage.clientWidth/shown().width,stage.clientHeight/shown().height)*.75:.002
  const next=Math.max(floor,Math.min(2,value))
  x=cx-(cx-x)*next/z;y=cy-(cy-y)*next/z;z=next
  if(!play&&(compact?z>1.12:z<.16))setCompact(!compact,cx,cy)
  transform()
}
// Changes between full cards and label cards. The checkpoint nearest the pointer stays put.
function setCompact(on:boolean,cx=stage.clientWidth/2,cy=stage.clientHeight/2){
  if(on===compact)return
  const from=shown().nearest((cx-x)/z,(cy-y)/z)
  const sx=from?x+(from.x+cardWidth()/2)*z:cx,sy=from?y+from.y*z:cy
  compact=on
  z=on?z*compactZoom:z/compactZoom
  const to=from&&shown().positions.get(from.id)
  if(to){x=sx-(to.x+cardWidth()/2)*z;y=sy-to.y*z}
}
function draw(focus=false):void{
  if(graph.review&&!graph.review.journeys[selected]?.ids.includes(graph.active)){
    const i=journeyFor(graph.active)
    if(i>=0){selected=i;single=false}
  }
  $('journeys').hidden=!graph.review
  if(!graph.review) reviewing=false
  const journey=graph.review?.journeys[selected]
  if(!journey?.ids.includes(graph.active)) single=false
  $('scope').hidden=reviewing||play||!graph.review
  $('one').disabled=!journey?.ids.includes(graph.active)
  $('one').classList.toggle('current',single)
  $('all').classList.toggle('current',!single)
  desk.hidden=!reviewing
  stage.hidden=reviewing
  document.body.classList.toggle('desktopPlay',desktop&&play&&!reviewing)
  document.querySelector('footer')!.hidden=reviewing||desktop&&play
  $('journeys').classList.toggle('on',reviewing)
  if(reviewing){
    clearTiles()
    mini.hidden=true;drawZones('')
    layoutKey=""
    $('map').classList.remove('on')
    $('play').classList.remove('on')
    return review()
  }
  rendered=undefined
  unmount($('screen'))

  $('map').classList.toggle('on',!play)
  $('play').classList.toggle('on',play)
  $('status').textContent=(single&&!play?journey!.ids.length+' steps':graph.nodes.length+' checkpoints')+'  ·  '+(hosted?'Browser session':'Local project')
  $('tools').style.display=play?'none':'flex'
  stage.style.right=panel.hidden||innerWidth<700?'0':'350px'
  activeCard.select(graph.active)
  profile.measure('layout',arrange)
  if(!panel.hidden)inspect()
  // Choose the camera once. Mount the selected card in this task, before
  // yielding to the browser, even when the previous tile was a preview.
  if(focus&&!play)focusNode()
  else fit(fitAll||single&&!play)
  const mode=tileMode()
  const id=graph.active
  const tile=mounted.get(id)
  if(tile?.mode===mode)place(id,tile)
  else{
    release(id)
    profile.measure('mount',()=>createTile(id,mode))
  }
  // A one-card world has no other mounts or connectors to reconcile.
  if(layout.positions.size===1){
    frames.cancel('viewport')
    mini.hidden=true;drawZones('')
    if(previousPath){line.setAttribute('d','');previousPath=''}
  }
  fitAll=false
}
let picking=false
let selection:{from:string;action?:string;label:string;key?:string}|undefined
const pickHint=h('button',{id:'pickHint',hidden:true,onclick:()=>endPick()},'Choose an element in a live screen · Cancel')
document.body.append(pickHint)
function pick(){
  picking=true
  panel.hidden=true
  pickHint.hidden=false
  document.body.classList.add('picking')
}
function endPick(){
  picking=false
  pickHint.hidden=true
  document.body.classList.remove('picking')
  panel.hidden=false
  inspect()
  panel.scrollTop=0
}
window.addEventListener('keydown',e=>{if(picking&&e.key==='Escape')endPick()})
document.addEventListener('click',e=>{
  if(!picking||e.target===pickHint)return
  e.preventDefault()
  e.stopImmediatePropagation()
  const path=e.composedPath()
  const host=path.find(el=>el instanceof HTMLElement&&el.classList.contains('surface'))
  if(!(host instanceof HTMLElement)||host.inert)return
  const from=host.dataset.checkpoint
  if(!from)return
  const target=path.find(el=>el instanceof HTMLElement&&el.dataset.lagunaAction)??path[0]
  if(!(target instanceof Element))return
  const candidate=target.getAttribute('data-laguna-action')
  const action=candidate&&observe(spec,graph,from).actions.some(a=>a.id===candidate)?candidate:undefined
  const label=(target.getAttribute('aria-label')||target.textContent||target.tagName).trim().slice(0,100)
  const key=target.getAttribute('data-laguna-key')??undefined
  selection={from,action,label,key}
  endPick()
},true)
function inspect(){
  const n=observe(spec,graph),box=$('details')
  const btn=(label:string,onclick:()=>void,cls='')=>h('button',{onclick,class:cls},label)
  const heading=(t:string)=>h('h3',{},t)
  box.replaceChildren(h('h2',{},n.id+' · '+n.title))
  const focus=selection??{from:n.id,label:n.title}
  const request={op:'context',from:focus.from,action:focus.action}
  const snippet=h('textarea',{rows:4,readonly:true,'aria-label':'Agent context'})
  snippet.value=JSON.stringify({version,...contextFor(spec,graph,request),element:focus.label,key:focus.key})
  const copy=btn('Copy context',async()=>{
    try{await navigator.clipboard.writeText(snippet.value);copy.textContent='Copied'}
    catch{snippet.focus();snippet.select();copy.textContent='Selected for copying'}
  })
  box.append(heading('Agent context'),btn('Pick element',pick),copy,snippet)
  if(selection)box.append(btn('Clear selection',()=>{selection=undefined;inspect()}))
  const goal=graph.review?.goal
  if(goal?.at===n.id)box.append(heading('Goal'),goal.request.name+' · '+goal.status)
  for(const finding of graph.review?.findings??[])
    if(finding.at===n.id)box.append(heading('Design review'),finding.question)
  if(n.parent)box.append(btn('← '+n.parent+' / '+n.label,()=>run({from:n.parent!})))
  if(n.trigger)box.append(heading('Transition'),n.trigger.on+' · '+n.trigger.id+' · '+n.trigger.reason)
  if(n.input!=null)box.append(heading('Submitted input'),h('pre',{},JSON.stringify(n.input,null,2)))
  box.append(heading('State'),h('pre',{},JSON.stringify(n.state,null,2)),heading('Actions'))
  if(!n.actions.length)box.append('End of journey')
  for(const a of n.actions){
    const field=h('textarea',{rows:3,'aria-label':a.id+' JSON input'},JSON.stringify(a.input,null,2))
    const invoke=(fork:boolean)=>{try{run({action:a.id,input:JSON.parse(field.value),fork})}catch(e){error(e)}}
    box.append(h('label',{},a.id,field),btn(a.label,()=>invoke(false),'primary'),btn('Fork',()=>invoke(true)))
  }
  box.append(heading('Checkpoints'))
  const page=h('div')
  box.append(page)
  function show(start:number){
    page.replaceChildren()
    if(start>0)page.append(btn('← Previous 100',()=>show(start-100)))
    for(const r of graph.nodes.slice(start,start+100)){
      page.append(btn(r.id+' · '+spec.title(r.state),()=>run({from:r.id}),r.id===n.id?'primary':''))
    }
    if(start+100<graph.nodes.length)page.append(btn('Next 100 →',()=>show(start+100)))
  }
  show(Math.floor(Math.max(0,Number(n.id.slice(1))-1)/100)*100)
}
$('inspect').onclick=()=>{panel.hidden=!panel.hidden;draw()}
$('close').onclick=()=>{panel.hidden=true;draw()}
$('play').onclick=()=>{reviewing=false;play=true;draw()}
$('map').onclick=()=>openMap(false)
$('plus').onclick=()=>zoom(z*1.2)
$('minus').onclick=()=>zoom(z/1.2)
$('percent').onclick=()=>{setCompact(false);zoom(1)}
$('fit').onclick=()=>fit(true)
$('help').onclick=()=>document.querySelector('dialog')!.showModal()
// The logo is a link only on Laguna's own site, where it goes back to the landing page.
if(location.hostname==='laguna.mohsal.dev')($('home') as unknown as HTMLAnchorElement).href='/'
$('hint').textContent=spec.name==='Alpine stays'?'Try Oct 12 – 16 for an unavailable cabin, or change the guest count to create a new confirmation.':'Use Export to download the journey as JSON.'
$('export').onclick=()=>{
  const url=URL.createObjectURL(new Blob([JSON.stringify({name:spec.name,version,...graph},null,2)],{type:'application/json'}))
  h('a',{href:url,download:'laguna-map.json'}).click()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
}
connectFeedback({name:spec.name,version,hosted,report:error,shipped:window.lagunaSnapshot?shipped:undefined,
  current:()=>({graph,id:graph.active,title:graph.active+' · '+observe(spec,graph).title})})
// Drag the map from empty canvas or from any part of a card that is not a control. Large
// desktop cards leave little empty canvas, so a card has to be a handle too. A press on a card
// only becomes a pan after a few pixels, so clicks and taps still reach it.
let drag:number[]|null=null,armed:{id:number;x:number;y:number}|null=null,pressed:{key:string;x:number;y:number}|null=null
const controls='button,a,input,select,textarea,label,summary,[contenteditable],[data-laguna-action]'
stage.onpointerdown=e=>{
  if(play||e.button!==0)return
  const path=e.composedPath()
  const card=path.find(el=>el instanceof HTMLElement&&el.classList.contains('card'))
  if(card){
    const inside=path.slice(0,path.indexOf(card))
    if(inside.some(el=>el instanceof Element&&el.matches(controls)))return
    armed={id:e.pointerId,x:e.clientX,y:e.clientY}
    return
  }
  // A press on a region label pans like empty canvas. Released in place, it zooms to the region.
  const zone=path.find(el=>el instanceof HTMLElement&&el.dataset.region)
  pressed=zone?{key:(zone as HTMLElement).dataset.region!,x:e.clientX,y:e.clientY}:null
  // Without this the browser starts selecting text across cards instead of panning.
  e.preventDefault()
  getSelection()?.removeAllRanges()
  stage.setPointerCapture(e.pointerId);drag=[e.clientX-x,e.clientY-y]
}
stage.onpointermove=e=>{
  if(armed&&e.pointerId===armed.id&&Math.hypot(e.clientX-armed.x,e.clientY-armed.y)>5){
    drag=[armed.x-x,armed.y-y];armed=null
    stage.setPointerCapture(e.pointerId)
    getSelection()?.removeAllRanges()
    stage.classList.add('panning')
    panned=true
  }
  if(drag){e.preventDefault();x=e.clientX-drag[0];y=e.clientY-drag[1];transform()}
}
// The release that ends a pan from a card must not also click that card.
let panned=false
stage.onpointerup=stage.onpointercancel=e=>{
  armed=null
  if(panned)setTimeout(()=>panned=false,0)
  const zone=pressed
  pressed=null
  if(zone&&e.type==='pointerup'&&Math.hypot(e.clientX-zone.x,e.clientY-zone.y)<5)zoomToZone(zone.key)
}
addEventListener('click',e=>{if(panned){e.stopPropagation();e.preventDefault()}},true)
// With text already selected, a press inside the selection starts the browser's own drag of
// that text, which cancels the pointer and so the pan.
stage.ondragstart=e=>{if(!play)e.preventDefault()}
stage.onlostpointercapture=()=>{drag=null;stage.classList.remove('panning')}
stage.onwheel=e=>{
  const surface=(e.target as Element).closest('.surface')
  if(play||surface&&(desktop||surface.scrollHeight>device.height))return
  e.preventDefault();zoom(z*Math.exp(-e.deltaY*.001),e.clientX,e.clientY-stage.offsetTop)
}
window.onresize=()=>{if(!reviewing)fit()}
window.onkeydown=e=>{if(!reviewing&&e.key==='f'&&e.target===document.body)fit(true)}
draw()

// Simulation controls live outside the prototype so an incoming event never
// masquerades as a control available to the person using the app.
const rules=Object.values(spec.transitions??{})
const hasEvents=spec.events||rules.some(t=>t.on==='event')
if(spec.actors||spec.clock||hasEvents||rules.some(t=>t.outcomes)){
  const panel=h('dialog',{id:'simulation','aria-labelledby':'simulationTitle'})
  const apply=(command:Command)=>{panel.close();void run(command,true)}
  const open=()=>{
    const {state,actions,outcomes}=observe(spec,graph)
    panel.replaceChildren(h('form',{method:'dialog'},h('button',{'aria-label':'Close simulation'},'×')),
      h('h2',{id:'simulationTitle'},'Simulate · '+graph.active))
    if(outcomes){
      panel.append(h('h3',{},actions[0].label),h('div',{},outcomes.map(outcome=>
        h('button',{onclick:()=>apply({outcome})},outcome))))
      panel.showModal()
      return
    }
    if(spec.actors){
      panel.append(h('h3',{},'View as'),h('div',{},spec.actors.map(actor=>
        h('button',{disabled:state.actor===actor,onclick:()=>apply({actor})},actor))))
    }
    if(hasEvents){
      const events=actions.filter(a=>a.id.startsWith('@event:'))
      panel.append(h('h3',{},'External events'))
      if(!events.length)panel.append(h('small',{},'No events available here'))
      for(const a of events)panel.append(h('button',{onclick:()=>apply({event:a.id.slice(7),input:a.input})},a.label))
    }
    if(spec.clock){
      const next=actions.find(a=>a.id==='@advance')
      panel.append(h('h3',{},'Virtual time · '+state.now+' ms'))
      if(next){
        const input=h('input',{'aria-label':'Duration',value:String(next.input)+'ms',placeholder:'30m or 7d'})
        panel.append(h('p',{},'Next · '+next.label+' in '+next.input+' ms'),
          h('form',{onsubmit:(e:Event)=>{e.preventDefault();apply({advance:input.value.trim()})}},
            input,h('button',{class:'primary'},'Advance')))
      }else panel.append(h('small',{},'Clock horizon reached'))
    }
    panel.showModal()
  }
  document.body.append(panel)
  $('feedback').before(h('button',{id:'simulate',title:'Simulate',onclick:open},
    icon('M12 3a9 9 0 1 0 .01 0 M12 7v5l4 2'),'Simulate'))
}

if(window.lagunaSnapshot?.scenarios){
  try{
    type WebMCPHost={modelContext?:import('./webmcp.js').ModelContext}
    const modelContext=(document as WebMCPHost).modelContext??(navigator as WebMCPHost).modelContext
    if(modelContext?.registerTool){
      const {connectWebMCP}=await import('./webmcp.js')
      connectWebMCP(modelContext,spec,window.lagunaSnapshot.scenarios,()=>graph,(next,journey)=>{
        graph=next
        if(journey!==undefined)selected=journey
        draw(true)
      },session.product,session.verification)
    }
  }catch(e){console.warn('WebMCP unavailable',e)}
}

// Keep export-time evidence separate from the graph the reviewer can change.
if(session.verification){
  const {status,passed,failed,properties,coverage}=session.verification
  const panel=h('dialog',{id:'verification','aria-labelledby':'verificationTitle'},
    h('form',{method:'dialog'},h('button',{'aria-label':'Close coverage'},'×')),
    h('h2',{id:'verificationTitle'},'Model verification · '+status),
    h('p',{},'At export time · '+passed.length+' scenarios passed. Rendered controls and the real product were not checked here.'))
  const row=(name:string,result:string,detail?:string)=>{
    panel.append(h('div',{class:'evidence'},h('strong',{},name),h('span',{'data-result':result},result),
      detail&&h('small',{},detail)))
  }
  if(coverage){
    panel.append(h('h3',{},coverage.counts.covered+' of '+coverage.total+' requirements covered'))
    for(const r of coverage.requirements)row(r.id+' · '+r.description,r.status,
      r.evidence.map(e=>e.kind+' · '+e.name+' ('+e.status+')').join('\n')||'No linked evidence')
    for(const d of session.product?.decisions??[])row(d.id+' · '+d.question,d.answer?'resolved':'open',d.answer)
  }else panel.append(h('p',{},'No product requirements declared.'))
  for(const f of failed)row(f.name,'failed',f.message)
  if(properties){
    panel.append(h('h3',{},'Properties'),h('p',{},properties.states+' states · '+
      (properties.complete?'search complete':'inconclusive, limit '+properties.limit)+
      '. Search covers default inputs, examples and recorded scenario steps.'))
    for(const f of properties.failed)row(f.name,'failed',f.title+' · '+JSON.stringify(f.steps))
    for(const result of ['inconclusive','unexercised','passed'] as const)
      for(const name of properties[result])row(name,result)
  }
  document.body.append(panel)
  const open=h('button',{id:'showVerification',title:'Model coverage',onclick:()=>panel.showModal()},
    icon('M3 5h18v14H3z M7 12l3 3 7-7'),'Coverage')
  $('feedback').before(open)
}
