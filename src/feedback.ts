// Reviewer notes pinned to a screen. Exports keep them in the browser for copying to the author.
import {checkpoint,type Graph,type Json} from './core.js'
import {h} from './sdk.js'
export interface Note {title:string;path:{action:string;input:Json}[];text:string;at:string}
export interface FeedbackFile {laguna:'feedback';name:string;version:string;notes:Note[];branches?:Note['path'][]}
// Actions from the start to a checkpoint. Checkpoint IDs differ between graphs, paths do not.
export function trail(graph:Graph,id:string){
  const path:Note['path']=[]
  for(let node=checkpoint(graph,id);node.parent;node=checkpoint(graph,node.parent))
    path.unshift({action:node.action!,input:node.input??null})
  return path
}
// Paths to the ends of the branches added after the first size checkpoints.
export function branches(graph:Graph,size:number){
  const added=graph.nodes.slice(size),parents=new Set(added.map(node=>node.parent))
  return added.filter(node=>!parents.has(node.id)).map(node=>trail(graph,node.id))
}
interface Options {
  name:string;version:string;hosted:boolean
  // Number of checkpoints the export shipped with. Later ones are the reviewer's own.
  shipped?:number
  current:()=>{graph:Graph;id:string;title:string}
  report:(e:unknown)=>void
}
export function connectFeedback({name,version,hosted,shipped,current,report}:Options){
  const $=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T
  const open=$('feedback'),box=$<HTMLDialogElement>('feedbackPanel'),text=$<HTMLTextAreaElement>('feedbackText')
  const list=$('feedbackList'),where=$('feedbackWhere'),share=$('feedbackShare'),status=$('feedbackStatus')
  const store='laguna:feedback:'+version
  let notes:Note[]=[]
  if(hosted)try{notes=JSON.parse(localStorage.getItem(store)??'[]')}catch{}
  const save=()=>{try{localStorage.setItem(store,JSON.stringify(notes))}catch{}}
  const explored=()=>shipped?branches(current().graph,shipped):[]
  const file=()=>{
    const paths=explored()
    return JSON.stringify({laguna:'feedback',name,version,notes,...(paths.length?{branches:paths}:{})} satisfies FeedbackFile,null,2)
  }
  const say=(message:string)=>{status.textContent=message}
  function draw(){
    open.dataset.count=notes.length?String(notes.length):''
    open.title=notes.length?notes.length+' feedback notes':'Feedback'
    where.textContent='On: '+current().title
    list.replaceChildren(...notes.map((note,i)=>h('li',{},h('b',{},note.title),h('p',{},note.text),
      hosted&&h('button',{'aria-label':'Remove note',onclick:()=>{notes.splice(i,1);save();draw()}},'×'))))
    const paths=explored().length
    share.hidden=!hosted||!(notes.length||paths)
    $('feedbackBranches').textContent=paths?'Includes '+paths+(paths===1?' path':' paths')+' you explored beyond the shared map.':''
  }
  async function send(body?:object){
    const response=await fetch('./feedback',body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})
    const data=await response.json()
    if(!response.ok)throw Error(data.error??'Feedback was not saved')
    notes=data.notes
  }
  open.onclick=async()=>{
    if(box.open)return box.close()
    box.show()
    if(!hosted)await send().catch(report)
    draw()
    text.focus()
  }
  $('feedbackClose').onclick=()=>box.close()
  text.onfocus=draw
  window.addEventListener('settled',()=>{if(box.open)draw()})
  $('feedbackAdd').onclick=async()=>{
    const value=text.value.trim()
    if(!value)return text.focus()
    const {graph,id,title}=current()
    const note:Note={title,path:trail(graph,id),text:value.slice(0,4000),at:new Date().toISOString()}
    try{
      if(hosted){notes.push(note);save();say('Added. Send your notes to the author when you finish.')}
      else{await send(note);say('Saved to the project for the author and their agent.')}
      text.value=''
      draw()
    }catch(e){report(e)}
  }
  $('feedbackCopy').onclick=async()=>{
    try{await navigator.clipboard.writeText(file());say('Copied. Paste it in a message to the author.')}
    catch{
      // Sandboxed exports cannot reach the clipboard. Offer the text for manual copying.
      text.value=file();text.focus();text.select();say('Copy the selected text and send it to the author.')
    }
  }
  $('feedbackDownload').onclick=()=>{
    const url=URL.createObjectURL(new Blob([file()],{type:'application/json'}))
    h('a',{href:url,download:'laguna-feedback.json'}).click()
    setTimeout(()=>URL.revokeObjectURL(url),1000)
    say('Downloaded laguna-feedback.json. Send it to the author.')
  }
  draw()
}
