// Local service fixtures. Each ticket has a repeatable first response.
const tickets = [
  ['4821','Card authorizations stalled','Payments','P1','3 min','18% of card attempts are timing out after the gateway update.','timeout'],
  ['4819','Delayed courier assignments','Dispatch','P1','7 min','42 orders are waiting for a driver in the North district.','ok'],
  ['4816','Merchant payout on hold','Settlement','P2','14 min','A manual review is required before releasing the Friday payout.','denied'],
  ['4814','Duplicate receipt emails','Messaging','P2','28 min','Customers received two copies of the same confirmation.','ok'],
  ['4811','Address lookup unavailable','Locations','P2','36 min','Postcode suggestions are missing for five delivery zones.','timeout'],
  ['4808','Menu sync lag','Catalog','P3','48 min','Edits from two storefronts have not appeared in search.','ok'],
  ['4803','Missing proof of delivery','Dispatch','P3','1 hr','Photo uploads are waiting for processing.','ok'],
  ['4798','Refund status mismatch','Payments','P3','2 hr','The customer dashboard still shows a pending refund.','ok']
].map(([id,title,service,priority,age,description,response],i)=>({
  id,title,service,priority,age,description,response,
  status:i===3||i===5?'Mine':'Inbox',history:['Alert received from '+service]
}))

function update(s,status,event,phase='detail'){
  return {...s,phase,tickets:s.tickets.map(t=>t.id===s.selected?
    {...t,status,history:[...t.history,event]}:t)}
}
function resolve(s,_,services){
  const t=s.tickets.find(t=>t.id===s.selected)
  const result=services.request(t.response,s.phase==='timeout')
  if(result==='denied')return update(s,'Mine','Approval required by Finance','denied')
  if(result==='timeout')
    return update(s,'Mine','Request timed out before acknowledgement','timeout')
  return update(s,'Resolved','Resolution confirmed by '+t.service,'done')
}

export default {
  name:'Relay',viewport:'desktop',
  initial:{tickets,queue:'Inbox',selected:'4821',phase:'detail'},
  properties:{
    'A timed out request can be completed':{when:s=>s.phase==='timeout',reach:s=>s.phase==='done'},
    'A denied request can be completed':{when:s=>s.phase==='denied',reach:s=>s.phase==='done'},
    'A ticket is selected outside an empty queue':s=>s.selected!==null||!s.tickets.some(t=>t.queue===s.queue)
  },
  title:s=>s.queue+(s.selected?' / #'+s.selected+' · '+s.phase:''),
  // Cover each service behavior once across equivalent queues and ticket IDs.
  explorationKey:s=>{
    const t=s.tickets.find(t=>t.id===s.selected)
    return [s.phase,t?.status??null,t?.response??null]
  },
  actions(s){
    const t=s.tickets.find(t=>t.id===s.selected)
    const actions={}
    const add=(id,label,run)=>{actions[id]={label,run}}
    if(s.phase==='confirm'){
      add('confirm','Confirm resolution',resolve)
      add('cancel','Cancel',s=>({...s,phase:'detail'}))
      return actions
    }
    for(const queue of ['Inbox','Mine','Escalated','Resolved']){
      const first=s.tickets.find(row=>row.status===queue)
      add('queue'+queue,queue,s=>({...s,queue,selected:first?.id??null,phase:'detail'}))
    }
    const ids=s.tickets.filter(row=>row.status===s.queue).map(row=>row.id)
    if(ids.length)actions.open={label:'Open ticket',input:ids[0],examples:ids.slice(1),run(s,id){
      if(!ids.includes(id))throw Error('Ticket outside current queue')
      return {...s,selected:id,phase:'detail'}
    }}
    if(!t)return actions
    if(t.status==='Inbox')add('claim','Assign to me',s=>update({...s,queue:'Mine'},'Mine','Assigned to you'))
    if(t.status==='Mine'){
      if(s.phase==='timeout')add('retry','Retry resolution',resolve)
      else if(s.phase!=='denied')add('resolve','Resolve ticket',s=>({...s,phase:'confirm'}))
      add('escalate',t.response==='denied'?'Request Finance approval':'Escalate to lead',
        s=>update(s,'Escalated',t.response==='denied'?'Sent to Finance for approval':'Sent to shift lead','sent'))
    }
    if(t.status==='Escalated')add('approve','Simulate approval',s=>update(s,'Resolved','Approved and resolved by reviewer','done'))
    if(t.status==='Resolved')add('reopen','Reopen ticket',s=>update({...s,queue:'Mine'},'Mine','Reopened by you'))
    if(t.status!==s.queue)add('next','Back to '+s.queue,s=>actions['queue'+s.queue].run(s))
    return actions
  },
  journey:[{action:'claim'},{action:'resolve'},{action:'confirm'},{action:'retry'},{from:'s1'}]
}
