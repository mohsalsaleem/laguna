import spec from './model.js'
import * as view from './view.js'
import {step,observe} from './core.js'
import {mount,h} from './sdk.js'
const $=id=>document.getElementById(id)
const stage=$('stage'),world=$('world'),panel=document.querySelector('aside')
const icon=path=>{
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  svg.setAttribute('viewBox','0 0 24 24')
  svg.innerHTML='<path fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" d="'+path+'"/>'
  return svg
}
for(const [id,d] of Object.entries({
  map:'M3 9h6v6H3z M15 3h6v6h-6z M15 15h6v6h-6z M9 12h3V6h3 M12 12v6h3',
  play:'M6 4L20 12 6 20Z',inspect:'M3 4h18v16H3z M14 4v16',
  export:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  fit:'M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5'
}))$(id).prepend(icon(d))
$('name').textContent=spec.name
document.title=spec.name+' • Laguna'
let timer
function error(e){
  $('message').hidden=false
  $('message').textContent=e.message
  clearTimeout(timer)
  timer=setTimeout(()=>$('message').hidden=true,5000)
}
window.addEventListener('error',e=>error(e.error??e))
window.addEventListener('unhandledrejection',e=>error(e.reason))
async function request(command){
  const response=await fetch('./graph',command?{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({revision:revision(graph),command})}:{})
  const data=await response.json()
  if(data.error) throw Error(data.error)
  return data
}
const revision=g=>g.nodes.length+':'+g.active
const {hosted,version,graph:initial}=window.lagunaSnapshot??await request()
const storage='laguna:'+version
let graph=initial, busy=false, play=innerWidth<700
if(hosted&&!window.lagunaSnapshot){
  try {graph=JSON.parse(localStorage.getItem(storage))??initial}
  catch{error(Error('Browser storage unavailable'))}
}
async function run(command){
  if(busy)return
  busy=true
  try{
    if(hosted){
      graph=step(spec,graph,command)
      try{if(!window.lagunaSnapshot)localStorage.setItem(storage,JSON.stringify(graph))}catch{error(Error('Changes saved in memory only'))}
    }else graph=(await request(command)).graph
    draw()
  }catch(e){error(e)}finally{busy=false}
}
if(!hosted)setInterval(async()=>{
  if(busy)return
  const before=graph
  try{
    const data=await request()
    if(data.version!==version)return location.reload()
    if(!busy&&graph===before&&JSON.stringify(data.graph)!==JSON.stringify(graph)){graph=data.graph;draw()}
  }catch{}
},1000)
// Journey selection changes the active checkpoint without replaying side effects.
let reviewing=!!graph.review, selected=0, query='', filter='all', fitAll=false, single=false
const desk=$('review')
const listBox=$('journeyList')
const routeFor=id=>graph.review?.routes.findIndex(r=>r.ids.includes(id))??-1
const lookup=id=>graph.nodes.find(n=>n.id===id)
function jump(id){
  if(innerWidth<900)panel.hidden=true
  run({from:id})
}
function directory(){
  const {routes}=graph.review
  listBox.replaceChildren()
  const lower=query.trim().toLowerCase()
  routes.forEach((r,i)=>{
    if(filter!=='all'&&filter!==r.kind)return
    const nodes=r.ids.map(lookup)
    if(lower&&![r.name,...nodes.flatMap(n=>[n.label,spec.title(n.state),JSON.stringify(n.input)])]
      .join(' ').toLowerCase().includes(lower))return
    const row=h('button',{class:'journeyRow'+(selected===i?' current':''),onclick:()=>{
      selected=i
      jump(r.ids.at(-1))
    }},h('span',{class:'badge '+r.kind,title:r.kind==='checked'?'Scenario passed':'Additional path'},r.kind==='checked'?'✓':'↗'),
    h('span',{},r.name),h('small',{},String(nodes.length)))
    listBox.append(row)
  })
  if(!listBox.children.length)listBox.append(h('p',{},'No matching journeys'))
}
$('search').oninput=e=>{query=e.target.value;directory()}
$('filter').onchange=e=>{filter=e.target.value;directory()}
function withNext(node,route){
  const idx=route?.ids.indexOf(node.id)??-1
  const next=idx<0?null:lookup(route.ids[idx+1])
  if(next)node.nextStep={action:next.action,input:structuredClone(next.input)}
  return node
}
function review(){
  const {routes,checked,errors,pending,grouped,transitions,screens}=graph.review
  if(!routes[selected]?.ids.includes(graph.active))selected=routeFor(graph.active)
  if(selected<0){reviewing=false;play=true;return draw()}
  const route=routes[selected], idx=route.ids.indexOf(graph.active)
  $('stats').textContent=routes.length+' journeys · '+graph.nodes.length+' checkpoints'
  $('checks').textContent=checked+' passed'
  $('extras').textContent=(routes.length-checked)+' additional'
  $('coverage').textContent=transitions+' transitions · '+screens+' screen titles'
  $('limits').textContent=(pending?'Limit reached · '+pending+' pending': 'Queue drained')+
    ' · '+errors.length+' errors. '+(grouped?'Equivalent states grouped by the model. ':'Exact state matching. ')+
    'Only supplied inputs were tried. Loops are shown once per distinct action and input.'
  $('failures').textContent=errors.map(e=>e.from+' / '+e.action+' · '+e.message).join('\n')
  directory()
  $('journeyName').textContent=route.name
  $('counter').textContent='Journey '+(selected+1)+' of '+routes.length
  $('type').textContent=route.kind==='checked'?'✓ Scenario passed':'Additional path'
  $('type').className=route.kind
  const steps=$('steps')
  steps.replaceChildren()
  for(const [i,id] of route.ids.entries()){
    const n=lookup(id)
    const input=n.input==null?'':typeof n.input==='object'?Object.entries(n.input).map(([k,v])=>k+' · '+(typeof v==='object'?JSON.stringify(v):v||'—')).join(' / '):String(n.input)
    steps.append(h('button',{class:'step'+(idx===i?' current':''),onclick:()=>jump(id)},
      h('span',{class:'number'},String(i+1)),
      h('span',{},h('small',{},n.label||'Start'),h('b',{},spec.title(n.state)),
        input?h('small',{class:'payload'},input):null),h('code',{},id)))
  }
  const node=observe(spec,graph)
  $('checkpoint').textContent=node.title
  $('progress').textContent=(idx+1)+' / '+route.ids.length
  for(const [id,offset] of [['prev',-1],['next',1]]){
    const target=route.ids[idx+offset]
    $(id).disabled=!target
    $(id).onclick=()=>jump(target)
  }
  mount($('screen'),view,withNext(node,route),run)
  $('screen').scrollTop=0
  if(!panel.hidden)inspect()
  const activeStep=steps.querySelector('.current')
  if(innerWidth>900)activeStep?.scrollIntoView({block:'nearest'})
  else if(activeStep)steps.scrollLeft=activeStep.offsetLeft-steps.offsetLeft-8
  const current=listBox.querySelector('.current')
  if(current&&innerWidth<=900)listBox.scrollLeft=current.offsetLeft-listBox.offsetLeft-8
}
$('journeys').onclick=()=>{
  if(!graph.review)return
  reviewing=true
  if(routeFor(graph.active)<0){selected=0;jump(graph.review.routes[0].ids[0])}
  else draw()
}
function openMap(pathOnly){
  reviewing=false
  play=false
  single=pathOnly
  fitAll=!!graph.review
  draw()
}
$('one').onclick=$('showMap').onclick=()=>openMap(true)
$('all').onclick=()=>openMap(false)

let x=0,y=0,z=1,width,height,positions
function transform(){
  world.style.transform='translate('+x+'px,'+y+'px) scale('+z+')'
  $('percent').textContent=Math.round(z*100)+'%'
  stage.style.backgroundPosition=x+'px '+y+'px'
}
function fit(force=false){
  const top=$('scope').hidden?0:58
  const w=stage.clientWidth,hh=stage.clientHeight-68-top
  z=Math.max(.002,Math.min(play?1.14:1.05,(w-36)/width,(hh-28)/height))
  x=(w-width*z)/2;y=top+(hh-height*z)/2+5
  if(z<.52 && !play && !force)focusNode()
  else transform()
}
function focusNode(){
  const n=positions.get(graph.active)
  z=Math.min(1,(stage.clientWidth-28)/352,(stage.clientHeight-76)/n.h)
  x=stage.clientWidth/2-(n.x+176)*z
  y=(stage.clientHeight-64)/2-(n.y+n.h/2)*z
  transform()
}
function zoom(value,cx=stage.clientWidth/2,cy=stage.clientHeight/2){
  const next=Math.max(.002,Math.min(2,value))
  x=cx-(cx-x)*next/z;y=cy-(cy-y)*next/z;z=next;transform()
}
function draw(){
  if(graph.review&&!graph.review.routes[selected]?.ids.includes(graph.active)){
    const i=routeFor(graph.active)
    if(i>=0){selected=i;single=false}
  }
  $('journeys').hidden=!graph.review
  if(!graph.review) reviewing=false
  const route=graph.review?.routes[selected]
  if(!route?.ids.includes(graph.active)) single=false
  $('scope').hidden=reviewing||play||!graph.review
  $('one').disabled=!route?.ids.includes(graph.active)
  $('one').classList.toggle('current',single)
  $('all').classList.toggle('current',!single)
  desk.hidden=!reviewing
  stage.hidden=reviewing
  document.querySelector('footer').hidden=reviewing
  $('journeys').classList.toggle('on',reviewing)
  if(reviewing){
    world.replaceChildren()
    $('map').classList.remove('on')
    $('play').classList.remove('on')
    return review()
  }
  $('screen').shadowRoot?.replaceChildren()

  $('map').classList.toggle('on',!play)
  $('play').classList.toggle('on',play)
  $('status').textContent=(single&&!play?route.ids.length+' steps':graph.nodes.length+' checkpoints')+'  ·  '+(hosted?'Browser session':'Local project')
  $('tools').style.display=play?'none':'flex'
  stage.style.right=panel.hidden||innerWidth<700?'0':'350px'
  world.replaceChildren()
  positions=new Map()
  const list=play?[lookup(graph.active)]:single?route.ids.map(lookup):graph.nodes
  for(const raw of list){
    const n=observe(spec,graph,raw.id)
    const surface=h('div',{class:'surface'})
    const select=async()=>{
      if(graph.review&&!single)selected=routeFor(n.id)
      await run({from:n.id})
      if(!play&&positions.has(n.id))focusNode()
    }
    const title=h('button',{class:'heading',onclick:select},h('span',{},n.id.toUpperCase()),n.title)
    if(play&&n.parent)title.append(h('span',{onclick:e=>{e.stopPropagation();run({from:n.parent})}},'← Back'))
    const card=h('section',{class:'card'+(n.id===graph.active?' active':'')},title,surface)
    world.append(card)
    mount(surface,view,single&&!play?withNext(n,route):n,run)
    positions.set(n.id,{card,h:card.offsetHeight,children:play?[]:single?n.children.filter(id=>route.ids.includes(id)):n.children})
  }
  width=0
  // Subtrees occupy disjoint vertical bands, with the parent centered on its band.
  function measure(id){
    const n=positions.get(id)
    n.band=Math.max(n.h,n.children.reduce((sum,c)=>sum+measure(c)+44,-44))
    return n.band
  }
  function place(id,left,top){
    const n=positions.get(id)
    n.x=left;n.y=top+(n.band-n.h)/2
    Object.assign(n.card.style,{left:left+'px',top:n.y+'px'})
    width=Math.max(width,left+352)
    let cursor=top+(n.band-n.children.reduce((sum,c)=>sum+positions.get(c).band+44,-44))/2
    for(const c of n.children){
      place(c,left+464,cursor)
      cursor+=positions.get(c).band+44
    }
  }
  height=measure(list[0].id)
  place(list[0].id,0,0)
  const wires=icon('')
  wires.removeAttribute('viewBox')
  wires.setAttribute('class','wires')
  wires.innerHTML=''
  for(const n of positions.values())for(const id of n.children){
    const c=positions.get(id),a=n.x+352,b=n.y+n.h/2+17,d=c.x,e=c.y+c.h/2+17
    wires.innerHTML+='<path d="M'+a+' '+b+' C'+(a+72)+' '+b+' '+(d-72)+' '+e+' '+d+' '+e+'" stroke="#7194ff" fill="none" stroke-width="2.5"/><circle cx="'+a+'" cy="'+b+'" r="5" fill="#426bf7"/><circle cx="'+d+'" cy="'+e+'" r="5" fill="#426bf7"/>'
  }
  world.append(wires)
  if(!panel.hidden)inspect()
  if(fitAll||single)fit(true)
  else fit()
  fitAll=false
}
function inspect(){
  const n=observe(spec,graph),box=$('details')
  const btn=(label,onclick,cls='')=>h('button',{onclick,class:cls},label)
  const heading=t=>h('h3',{},t)
  box.replaceChildren(h('h2',{},n.id+' · '+n.title))
  if(n.parent)box.append(btn('← '+n.parent+' / '+n.label,()=>run({from:n.parent})))
  if(n.input!=null)box.append(heading('Submitted input'),h('pre',{},JSON.stringify(n.input,null,2)))
  box.append(heading('State'),h('pre',{},JSON.stringify(n.state,null,2)),heading('Actions'))
  if(!n.actions.length)box.append('End of journey')
  for(const a of n.actions){
    const field=h('textarea',{rows:3,'aria-label':a.id+' JSON input'},JSON.stringify(a.input,null,2))
    const invoke=fork=>{try{run({action:a.id,input:JSON.parse(field.value),fork})}catch(e){error(e)}}
    box.append(h('label',{},a.id,field),btn(a.label,()=>invoke(false),'primary'),btn('Fork',()=>invoke(true)))
  }
  box.append(heading('Checkpoints'))
  for(const r of graph.nodes)box.append(btn(r.id+' · '+spec.title(r.state),()=>run({from:r.id}),r.id===n.id?'primary':''))
}
$('inspect').onclick=()=>{panel.hidden=!panel.hidden;draw()}
$('close').onclick=()=>{panel.hidden=true;draw()}
$('play').onclick=()=>{reviewing=false;play=true;draw()}
$('map').onclick=()=>openMap(false)
$('plus').onclick=()=>zoom(z*1.2)
$('minus').onclick=()=>zoom(z/1.2)
$('percent').onclick=()=>zoom(1)
$('fit').onclick=()=>fit(true)
$('help').onclick=()=>document.querySelector('dialog').showModal()
$('hint').textContent=spec.name==='Alpine stays'?'Try Oct 12 – 16 for an unavailable cabin, or change the guest count to create a new confirmation.':'Use Export to download the journey as JSON.'
$('export').onclick=()=>{
  const url=URL.createObjectURL(new Blob([JSON.stringify({name:spec.name,version,...graph},null,2)],{type:'application/json'}))
  h('a',{href:url,download:'laguna-map.json'}).click()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
}
let drag
stage.onpointerdown=e=>{
  if(play||e.target.closest('.card'))return
  stage.setPointerCapture(e.pointerId);drag=[e.clientX-x,e.clientY-y]
}
stage.onpointermove=e=>{if(drag){x=e.clientX-drag[0];y=e.clientY-drag[1];transform()}}
stage.onlostpointercapture=()=>drag=null
stage.onwheel=e=>{
  if(play||e.target.closest('.surface')?.scrollHeight>720)return
  e.preventDefault();zoom(z*Math.exp(-e.deltaY*.001),e.clientX,e.clientY-stage.offsetTop)
}
window.onresize=()=>{if(!reviewing)fit()}
window.onkeydown=e=>{if(!reviewing&&e.key==='f'&&e.target===document.body)fit(true)}
draw()
