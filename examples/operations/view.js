export const theme={base:'desk'}
const queues=['Inbox','Mine','Escalated','Resolved']
const notices={
  confirm:['Resolve this ticket?','This closes the incident and notifies the reporting team.'],
  timeout:['No acknowledgement','The service timed out. Retry the same request or hand it off to your lead.'],
  denied:['Finance approval required','Your role cannot release a payout. Ask Finance to review the hold.'],
  sent:['Awaiting review','The reviewer has the full activity history.'],
  done:['Resolution confirmed','The ticket is now in Resolved.']
}
export function render({h,state:s,button,ui}){
  const {box,choice,notice,timeline,toolbar}=ui
  const selected=s.tickets.find(t=>t.id===s.selected)
  const rows=q=>s.tickets.filter(t=>t.status===q)
  const visible=rows(s.queue)
  const badge=t=>h('span',{class:'badge '+t.priority},t.priority)
  const channel=q=>{
    return choice('queue'+q,[h('span',{},q),h('small',{},rows(q).length)],q===s.queue)
  }
  function row(t){
    const label=[badge(t),box('subject',h('strong',{},t.title),h('small',{},'#'+t.id+'   /   '+t.service)),h('small',{},t.age)]
    return choice('open',label,t===selected,t.id,'row')
  }
  function detail(t){
    return h('section',{class:'detail'},
      box('meta',h('code',{},'INC-'+t.id),h('span',{class:'pill'},t.status)),
      h('h2',{},t.title),box('meta service',badge(t),t.service,'·',t.age+' ago'),
      h('p',{},t.description),
      notice(s.phase,notices[s.phase]),
      toolbar(id=>id!=='open'&&!id.startsWith('queue')),
      h('h3',{},'Activity'),
      timeline(t.history))
  }
  return box('workspace',
    h('nav',{},box('logo',h('b',{},'◩'),'Relay'),h('h3',{},'Queues'),queues.map(channel),
      box('agent',h('b',{},'JM'),box('',h('strong',{},'Jules Morgan'),h('small',{},'On shift')))),
    h('main',{},box('top',h('span',{},'Service desk   /   ',h('strong',{},s.queue)),h('small',{},'Morning shift')),
      box('panes',h('section',{class:'list'},
        box('meta listHead',h('h1',{},s.queue),h('small',{},visible.length+' tickets')),
        visible.length?visible.map(row):box('empty',h('h2',{},'All clear'),'No tickets in this queue.',button('queueInbox','Go to inbox'))),
        selected&&detail(selected))))
}

