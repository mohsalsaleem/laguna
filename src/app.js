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
let x=0,y=0,z=1,width,height,positions
function transform(){
  world.style.transform='translate('+x+'px,'+y+'px) scale('+z+')'
  $('percent').textContent=Math.round(z*100)+'%'
  stage.style.backgroundPosition=x+'px '+y+'px'
}
function fit(force=false){
  const w=stage.clientWidth,hh=stage.clientHeight-68
  z=Math.max(.05,Math.min(play?1.14:1.05,(w-36)/width,(hh-28)/height))
  x=(w-width*z)/2;y=(hh-height*z)/2+5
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
  const next=Math.max(.04,Math.min(2,value))
  x=cx-(cx-x)*next/z;y=cy-(cy-y)*next/z;z=next;transform()
}
function draw(){
  $('map').classList.toggle('on',!play)
  $('play').classList.toggle('on',play)
  $('status').textContent=graph.nodes.length+(graph.nodes.length===1?' state':' states')+'  ·  '+(hosted?'Browser session':'Local project')
  $('tools').style.display=play?'none':'flex'
  stage.style.right=panel.hidden||innerWidth<700?'0':'350px'
  world.replaceChildren()
  positions=new Map()
  const list=graph.nodes.filter(n=>!play||n.id===graph.active)
  for(const raw of list){
    const n=observe(spec,graph,raw.id)
    const surface=h('div',{class:'surface'})
    const select=()=>run({from:n.id})
    const title=h('button',{class:'heading',onclick:select},h('span',{},n.id.toUpperCase()),n.title)
    if(play&&n.parent)title.append(h('span',{onclick:e=>{e.stopPropagation();run({from:n.parent})}},'← Back'))
    const card=h('section',{class:'card'+(n.id===graph.active?' active':'')},title,surface)
    world.append(card)
    mount(surface,view,n,run)
    positions.set(n.id,{card,h:card.offsetHeight,children:play?[]:n.children})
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
  fit()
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
$('play').onclick=()=>{play=true;draw()}
$('map').onclick=()=>{play=false;draw()}
$('plus').onclick=()=>zoom(z*1.2)
$('minus').onclick=()=>zoom(z/1.2)
$('percent').onclick=()=>zoom(1)
$('fit').onclick=fit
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
window.onresize=()=>fit()
window.onkeydown=e=>{if(e.key==='f'&&e.target===document.body)fit(true)}
draw()
