const queues=['Inbox','Mine','Escalated','Resolved']
const notices={
  confirm:['Resolve this ticket?','This closes the incident and notifies the reporting team.'],
  timeout:['No acknowledgement','The service timed out. Retry the same request or hand it off to your lead.'],
  denied:['Finance approval required','Your role cannot release a payout. Ask Finance to review the hold.'],
  sent:['Awaiting review','The reviewer has the full activity history.'],
  done:['Resolution confirmed','The ticket is now in Resolved.']
}
export function render({h,state:s,button,actions}){
  const selected=s.tickets.find(t=>t.id===s.selected)
  const rows=q=>s.tickets.filter(t=>t.status===q)
  const visible=rows(s.queue)
  const box=(cls,...children)=>h('div',{class:cls},...children)
  const has=id=>actions.some(a=>a.id===id)
  const badge=t=>h('span',{class:'badge '+t.priority},t.priority)
  const channel=q=>{
    const id='queue'+q
    const label=[h('span',{},q),h('small',{},rows(q).length)]
    return has(id)?button(id,label,undefined,{'aria-pressed':q===s.queue?'true':'false'}):h('button',{disabled:true},label)
  }
  function row(t){
    const label=[badge(t),box('subject',h('strong',{},t.title),h('small',{},'#'+t.id+'   /   '+t.service)),h('small',{},t.age)]
    return has('open')?button('open',label,t.id,{class:'row','aria-pressed':t===selected?'true':'false'}):h('button',{class:'row',disabled:true},label)
  }
  function detail(t){
    const notice=notices[s.phase]
    return h('section',{class:'detail'},
      box('meta',h('code',{},'INC-'+t.id),h('span',{class:'pill'},t.status)),
      h('h2',{},t.title),box('meta service',badge(t),t.service,'·',t.age+' ago'),
      h('p',{},t.description),
      notice&&box('notice '+s.phase,h('strong',{},notice[0]),h('div',{},notice[1])),
      box('actions',actions.filter(a=>a.id!=='open'&&!a.id.startsWith('queue')).map(a=>button(a.id))),
      h('h3',{},'Activity'),
      h('ol',{},t.history.slice().reverse().map(event=>h('li',{},event))))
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

export const css=`
:host{container-type:inline-size;height:100%;font:14px/1.5 system-ui,sans-serif;color:#192d35}
.workspace{display:grid;grid-template-columns:206px minmax(0,1fr);height:100%;background:white;overflow:auto}
nav{background:#102d31;color:#bdd1cf;display:flex;flex-direction:column;padding:24px 14px;gap:5px}
.logo,.agent,.meta,.top,.actions,.row,nav button{display:flex;align-items:center;gap:12px}
.logo{font-size:23px;font-weight:700;color:white;letter-spacing:-1px;padding:0 10px 26px}
.logo b{color:#79e4bd;font-size:30px}
.agent{margin-top:auto;border-top:1px solid #335052;padding:20px 6px 0;font-size:13px}
.agent b{background:#b6e8d8;color:#173f3e;border-radius:50%;padding:8px}
.agent small{display:block;color:#8bd4ba}
button{border:0;color:inherit;background:none;text-align:left;border-radius:7px;padding:11px 14px}
button:focus-visible{outline:3px solid #289dce;outline-offset:-3px}
nav button,.meta,.top{justify-content:space-between}
nav button:hover,nav button[aria-pressed=true]{background:#26494a;color:white}
nav small{color:#a1decb}
nav h3{color:#90afad;padding-left:14px}
main{display:grid;grid-template-rows:auto minmax(0,1fr);min-height:0}
.top{padding:22px 28px;border-bottom:1px solid #dee6e6;color:#647879;white-space:pre}
.top strong{color:#173837}
.panes{display:grid;grid-template-columns:minmax(330px,1.1fr) minmax(320px,1fr);min-height:0}
section{overflow:auto}
.list{border-right:1px solid #dce4e3}
.listHead{padding:24px 26px}
h1,h2,h3{margin:0;line-height:1.2;letter-spacing:-.04em}
h1{font-size:26px}
h2{font-size:24px;margin:18px 0 14px}
h3{font-size:11px;letter-spacing:.12em;text-transform:uppercase;margin:16px 0;color:#67797a}
small,code{font-size:12px;color:#617373}
.row{width:100%;border-radius:0;border-top:1px solid #ebefef;padding:18px 24px}
.row:hover{background:#f5f9f9}
.row[aria-pressed=true]{background:#e9f7f3;box-shadow:inset 3px 0 #11846b}
.subject{flex:1}
.subject small{display:block;white-space:pre;margin-top:4px}
.badge,.pill{font-size:11px;font-weight:700;border-radius:5px;padding:3px 7px;background:#e7edf9;color:#415b94}
.P1{background:#ffe4e1;color:#ae3830}
.P2{background:#fff0d2;color:#905200}
.pill{border-radius:20px;padding:5px 12px;background:#def4ea;color:#11634e}
.detail{padding:32px;background:#fafcfb}
.service{justify-content:start;color:#56706d;font-size:13px}
p,.notice,li{color:#47615f;line-height:1.65}
p{margin:22px 0}
.notice{background:#def4ea;padding:15px;border-radius:9px;margin:16px 0}
.timeout,.denied{background:#fff1d7;color:#78451c}
.actions{flex-wrap:wrap;border-bottom:1px solid #dfe7e6;padding-bottom:26px;margin-bottom:28px}
.actions button,.empty button{background:white;border:1px solid #ccdad7;font-weight:600;font-size:13px;text-align:center}
.actions button:first-child,.empty button{background:#116855;color:white;border-color:#116855}
.actions button:hover,.empty button:hover{box-shadow:0 2px 6px #18393233}
ol{list-style:none;margin:0;padding:0 0 0 6px}
li{border-left:1px solid #ccdbd7;padding:0 0 16px 18px;font-size:13px}
li:before{content:'';display:inline-block;background:#a4bab4;width:9px;height:9px;margin:0 14px 0 -23px;border-radius:100%}
li:first-child:before{background:#18846b}
.empty{padding:30px;text-align:center;color:#59716e}
.empty button{display:block;margin:20px auto}
@container(max-width:930px){
.workspace{display:flex;flex-direction:column}
nav{flex-direction:row;align-items:center;overflow:auto;flex:none;padding:10px}
nav h3,.agent,.top{display:none}
.logo{padding:0;font-size:18px}
nav button{padding:9px;gap:6px}
main{flex:1;display:flex}
.panes{width:100%}
}
@container(max-width:670px){
.logo{display:none}
nav button{font-size:12px}
.panes{display:flex;flex-direction:column}
.list{flex:none;max-height:35%;border-bottom:1px solid #dce4e3}
.listHead,.row{padding:10px 14px}
h1{font-size:19px}
.detail{padding:18px;flex:1}
.empty{padding:6px}
.empty h2,.empty button{margin:4px auto}
}
`
