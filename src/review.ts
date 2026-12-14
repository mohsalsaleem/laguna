import type {summary} from './proposal.js'
type Pending=ReturnType<typeof summary>&{stale?:boolean}
type Side='saved'|'proposed'
const byId=(id:string)=>document.getElementById(id) as HTMLButtonElement

// The outer dev canvas owns the decision. Each sandbox gets a local snapshot.
export function connectReview(events:EventSource,report:(e:unknown)=>void){
  const open=byId('proposalOpen'),dialog=document.getElementById('proposalDialog') as HTMLDialogElement
  const note=document.getElementById('proposalNote') as HTMLTextAreaElement
  const approve=byId('proposalApprove'),request=byId('proposalRequest')
  const notice=byId('proposalNotice'),steps=byId('proposalSteps'),frames=byId('proposalFrames')
  let pending:Pending|null=null,selected='',sequence=0,saving=false
  let mode:Side|'both'='proposed'
  const panes=new Map<Side,HTMLElement>()
  function display(next:typeof mode){
    mode=next
    for(const [side,button] of [['saved','showSaved'],['both','showBoth'],['proposed','showProposed']] as const){
      byId(button).setAttribute('aria-pressed',String(side===mode))
    }
    for(const [side,pane] of panes)pane.hidden=mode!=='both'&&side!==mode
  }
  function reset(){
    const p=pending
    frames.replaceChildren()
    panes.clear()
    if(!p||p.stale)return
    for(const side of ['saved','proposed'] as const){
      const pane=document.createElement('div'),label=document.createElement('strong')
      label.textContent=side==='saved'?'Saved · comparison point':'Proposed · interactive draft'
      const frame=document.createElement('iframe')
      frame.title=side==='saved'?'Saved prototype':'Proposed prototype'
      frame.setAttribute('sandbox','allow-scripts')
      const params=new URLSearchParams({id:p.id,side})
      if(selected)params.set('at',selected)
      frame.src='./proposal/page?'+params
      pane.append(label,frame)
      frames.append(pane)
      panes.set(side,pane)
    }
    display(mode)
  }
  function render(){
    const p=pending
    if(!p)return
    byId('proposalTitle').textContent=p.title
    byId('proposalCount').textContent=p.added.length+(p.files?' draft':' new')+' checkpoint'+(p.added.length===1?'':'s')
    approve.textContent=p.files?'Approve file changes':'Approve proposal'
    steps.replaceChildren()
    for(const change of p.changes){
      const button=document.createElement('button')
      const path=document.createElement('small'),name=document.createElement('b'),fields=document.createElement('span')
      path.textContent=(change.addedPath?'New · ':'')+change.parent+' → '+change.id+' · '+change.action
      name.textContent=change.title
      fields.textContent=change.fields.length?'Changed '+change.fields.join(', '):p.files?'Same state · review screen':'Same state · new branch'
      button.append(path,name,fields)
      if(change.delta.length){
        const details=document.createElement('code')
        details.textContent=change.delta.join('\n')
        button.append(details)
      }
      button.setAttribute('aria-pressed',String(change.id===selected))
      button.onclick=()=>{
        selected=change.id
        for(const el of Array.from(steps.children))el.setAttribute('aria-pressed',String(el===button))
        reset()
      }
      steps.append(button)
    }
    approve.disabled=!!p.stale||saving
    request.disabled=saving
    notice.textContent=p.stale?'Saved project changed. Ask the agent to refresh this proposal.':
      p.files?'Approval replaces '+p.files.join(', ')+'. Previous files and history are backed up.':
      'Explore freely. Approval saves the submitted branches only.'
    reset()
  }
  function start(){
    if(!pending)return
    selected=pending.added.includes(pending.focus)?pending.focus:pending.added[0]
    note.hidden=true
    note.value=''
    request.textContent='Request changes'
    mode=innerWidth>=1100?'both':'proposed'
    dialog.showModal()
    render()
  }
  async function sync(){
    const ticket=++sequence
    try{
      const response=await fetch('./proposal')
      if(!response.ok)throw Error('Unable to load proposal')
      const value:Pending|null=await response.json()
      if(ticket!==sequence||saving)return
      const previous=pending
      pending=value?.status==='pending'?value:null
      open.hidden=!pending
      if(!pending){if(dialog.open)dialog.close();return}
      open.textContent='Review proposal · '+(pending.files?pending.files.length+' files':pending.added.length+' new')
      open.title=pending.title
      if(dialog.open){
        if(previous?.id!==pending.id)dialog.close()
        else if(previous.stale!==pending.stale)render()
      }
    }catch(e){report(e)}
  }
  async function decide(decision:'approve'|'request_changes'){
    if(!pending||saving)return
    if(decision==='request_changes'&&(note.hidden||!note.value.trim())){
      note.hidden=false
      note.focus()
      request.textContent='Send feedback'
      return
    }
    saving=true
    approve.disabled=request.disabled=true
    try{
      const response=await fetch('./proposal',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({id:pending.id,decision,feedback:note.value})})
      const data=await response.json()
      if(!response.ok)throw Error(data.error??'Unable to save decision')
      dialog.close()
      if(decision==='approve')location.reload()
      else report('Feedback saved for the agent')
    }catch(e){
      notice.textContent=e instanceof Error?e.message:String(e)
    }finally{
      saving=false
      request.disabled=false
      approve.disabled=!!pending?.stale
      await sync()
    }
  }
  open.onclick=start
  byId('proposalClose').onclick=()=>dialog.close()
  dialog.onclose=()=>{frames.replaceChildren();panes.clear()}
  byId('showSaved').onclick=()=>display('saved')
  byId('showProposed').onclick=()=>display('proposed')
  byId('showBoth').onclick=()=>display('both')
  byId('restartProposal').onclick=reset
  approve.onclick=()=>decide('approve')
  request.onclick=()=>decide('request_changes')
  events.addEventListener('proposal',sync)
  events.addEventListener('open',sync)
  for(const type of ['message','view'])events.addEventListener(type,()=>{if(pending)void sync()})
  void sync()
}
