import type {h as factory,RenderContext} from './sdk.js'
type Factory=typeof factory
type Food='pizza'|'burger'|'ramen'
export const themes={
  shop:{accent:'#df391a',ink:'#282520',muted:'#6c665e',paper:'#fffdf8',font:'Arial,sans-serif',radius:'14px',gap:'10px',rail:'#322d24'},
  desk:{accent:'#116855',ink:'#192d35',muted:'#617373',paper:'white',font:'system-ui,sans-serif',radius:'7px',gap:'12px',rail:'#102d31'}
}
export type Theme={base:keyof typeof themes;tokens?:Partial<typeof themes.shop>}
const sheets={shop:`
:host{color:var(--ink);font:14px/1.4 var(--font);background:var(--paper)}
main{padding:19px 20px 20px}
header,.row,.line,.shop,.item,.brand,.steps{display:flex;align-items:center;gap:var(--gap)}
header,.row,.line{justify-content:space-between}
header{margin-bottom:16px;font-size:12px;font-weight:700}
.brand{font:bold italic 32px/.95 Georgia;color:var(--accent);letter-spacing:-2px;gap:4px}
h1{font:800 27px/1.09 Arial;letter-spacing:-1.15px;margin:6px 0 12px}
h2{font-size:16px;margin:16px 0 7px;letter-spacing:-.5px}
p{color:var(--muted);margin:5px 0 16px;line-height:1.5}
button{background:var(--accent);color:white;border:0;border-radius:var(--radius);font-weight:bold;width:100%;padding:14px 8px;margin-top:9px}
button:hover{filter:brightness(.94)}button:active{transform:scale(.99)}
button:focus-visible,select:focus-visible,input:focus-visible{outline:3px solid #1573bb;outline-offset:2px}
.ghost{background:#f3efe7;color:#322d24}
.shop,.item{position:relative;text-align:left;background:transparent;color:inherit;padding:9px 0;margin:0;border-radius:8px}
.shop:hover,.item:hover{background:#f7f3e9}
.art{border-radius:var(--radius);overflow:hidden;flex:none;width:77px;height:76px;display:grid;place-items:center}
.art svg{display:block;height:100%;width:100%}
.banner{width:100%;height:126px;background:#ffd676;margin-bottom:12px;position:relative}
.banner svg{width:100%}
.hero{display:block;padding:0 0 6px;margin-top:14px}
.hero .banner{margin-bottom:9px}
.copy{flex:1;min-width:0}
b{display:block;font-size:15px;letter-spacing:-.3px}
small{display:block;font:normal 12px/1.4 Arial;color:var(--muted);margin-top:3px}
.cost{color:#242015;font-weight:bold;font-size:13px;margin-top:4px}
.tag{display:inline-block;font:bold 11px/1.2 Arial;letter-spacing:.3px;padding:6px 9px;border-radius:20px;background:#ffedc8;color:#7d4712}
.tag.good{background:#deefdb;color:#2e6437}
.plus{border-radius:50%;background:#ffebdf;color:#cc3419;font-size:22px;line-height:31px;min-width:31px;text-align:center}
.line{border-top:1px solid #eee8de;padding:12px 0}
.count{display:flex;gap:8px;align-items:center}
.count button{margin:0;padding:3px;background:#f3eee5;color:#31251b;width:29px;height:29px;font-size:17px}
label{display:block;font-size:12px;font-weight:bold;margin-top:12px}
input,select{display:block;border-radius:10px;border:1px solid #dfd9d0;width:100%;background:white;color:#24211d;font-size:14px;font-weight:400;padding:11px;margin-top:5px}
.bill{margin:16px 0 4px}.bill .row{margin:5px 0;font-size:13px}.bill .line{padding-bottom:4px;margin-top:9px}
.note{background:#f5efe2;padding:13px;border-radius:12px;margin:12px 0;font-size:13px}
.status{background:#ffedce;color:#ad431e;border-radius:16px;width:52px;height:52px;display:grid;place-items:center;font:bold 24px Arial;margin:8px 0 16px}
.ok{background:#ddf0df;color:#24663b}
.steps{gap:5px;margin:16px 0}.steps i{height:5px;border-radius:6px;flex:1;background:#e8e2d9}.steps i.on{background:var(--accent)}
`,desk:`
:host{container-type:inline-size;height:100%;font:14px/1.5 var(--font);color:var(--ink)}
.workspace{display:grid;grid-template-columns:206px minmax(0,1fr);height:100%;background:var(--paper);overflow:auto}
nav{background:var(--rail);color:#bdd1cf;display:flex;flex-direction:column;padding:24px 14px;gap:5px}
.logo,.agent,.meta,.top,.actions,.row,nav button{display:flex;align-items:center;gap:var(--gap)}
.logo{font-size:23px;font-weight:700;color:white;letter-spacing:-1px;padding:0 10px 26px}
.logo b{color:#79e4bd;font-size:30px}
.agent{margin-top:auto;border-top:1px solid #335052;padding:20px 6px 0;font-size:13px}
.agent b{background:#b6e8d8;color:#173f3e;border-radius:50%;padding:8px}
.agent small{display:block;color:#8bd4ba}
button{border:0;color:inherit;background:none;text-align:left;border-radius:var(--radius);padding:11px 14px}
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
small,code{font-size:12px;color:var(--muted)}
.row{width:100%;border-radius:0;border-top:1px solid #ebefef;padding:18px 24px}
.row:hover{background:#f5f9f9}
.row[aria-pressed=true]{background:#e9f7f3;box-shadow:inset 3px 0 var(--accent)}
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
.actions button,.empty button{background:var(--paper);border:1px solid #ccdad7;font-weight:600;font-size:13px;text-align:center}
.actions button:first-child,.empty button{background:var(--accent);color:white;border-color:var(--accent)}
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
`}
export function themeCSS(theme?:Theme){
  if(!theme)return ''
  if(!Object.hasOwn(themes,theme.base))throw Error('Unknown theme '+theme.base)
  const tokens={...themes[theme.base]}
  for(const [name,value] of Object.entries(theme.tokens??{})){
    if(!Object.hasOwn(tokens,name)||typeof value!=='string'||/[;{}]/.test(value))
      throw Error('Invalid theme token '+name)
    tokens[name as keyof typeof tokens]=value
  }
  return ':host{'+Object.entries(tokens).map(([k,v])=>'--'+k+':'+v).join(';')+'}'+sheets[theme.base]
}

// Static illustrations. Only predefined drawings and numeric transforms enter SVG.
function pizza(leaf:boolean){
  return `<circle cy="4" r="53" fill="#c05923"/><circle r="53" fill="#ee9433"/><circle r="49" fill="#ffbf54"/>
  <circle r="44" fill="#c53d18"/><circle r="41" fill="#ffda66"/>
  ${Array.from({length:18},(_,i)=>'<ellipse transform="rotate('+i*137+') translate(0 '+(i%3===0?46:11+i*1.6)+')" rx="4" ry="2" fill="#dc681e"/>').join('')}
  ${[[0,0],[0,-29],[26,-14],[26,16],[0,30],[-26,15],[-25,-14]].map(([x,y],i)=>`<g transform="translate(${x} ${y}) rotate(${i*43})"><circle r="11" fill="${leaf?'#fff7cb':'#b12e16'}"/><circle r="9.5" fill="${leaf?'#fff6df':'#e24a20'}"/><path d="M-5 -3l3 1m4 6 2 -2M2 -5h1" stroke="#ffc089" stroke-width="2"/></g>`).join('')}
  ${[10,130,230,285].map(r=>`<path transform="rotate(${r}) translate(10 7)" d="M0 0Q-3 16 14 10Q11 -2 0 0" fill="#397849"/>`).join('')}`
}
const burger=`<path d="M-46 25H46Q45 45 28 45H-28Q-44 45 -46 25" fill="#ed8c32"/>
<rect x="-49" y="9" width="98" height="21" rx="10" fill="#6b321d"/><path d="M-49 6L-6 4 19 25 47 6" fill="#ffb91e"/>
<rect x="-47" y="-6" width="94" height="17" rx="8" fill="#442319"/>
<path d="M-48 -9H48" stroke="#d53517" stroke-width="9" stroke-linecap="round"/>
<path d="M-50 -14q6 -8 13 0t14 0t14 0t14 0t14 0t14 0t14 0" stroke="#579733" stroke-width="9" fill="none"/>
<path d="M-49 -19Q-45 -49 0 -49T49 -19Z" fill="#fbac3b"/>
<path d="M-31 -30l4 -2m8 -7 5 1m5 10 4 -2m10 -11 4 2m10 7 4 -2m7 7 4 2" stroke="#fff2c6" stroke-width="3"/>`
const ramen=`<circle r="52" fill="#fff9e3"/><circle r="45" fill="#99451d"/><circle r="39" fill="#e78931"/>
${Array.from({length:8},(_,i)=>`<path transform="translate(0 ${i*5-17})" d="M-33 0q9 -9 17 0t17 0t17 0t17 0" stroke="#ffd569" fill="none" stroke-width="3"/>`).join('')}
<circle cx="15" cy="12" r="16" fill="#fff8df"/><circle cx="17" cy="11" r="9" fill="#ffad11"/>
<path d="M-36 -19l16 -17 18 21 -17 17Z" fill="#28553b"/><path d="M-7 28L55 -47M-3 32L63 -38" stroke="#48251c" stroke-width="4"/>`
function art(h:Factory,kind:Food,wide=false,alt=false){
  const box=h('div',{class:'art'+(wide?' banner':''),'aria-hidden':'true'})
  const color={pizza:'#ffcf73',burger:'#b2d6bd',ramen:'#fac0aa'}[kind]
  const drawing=kind==='pizza'?pizza(alt):kind==='burger'?burger:ramen
  const scene=wide?`<path fill="#fff5cd" opacity=".7" d="M0 0h75L0 93ZM310 36v90h-70Z"/>
    <g transform="translate(36 80) rotate(-18) scale(.78)">${drawing}</g>
    <g transform="translate(274 35) rotate(18) scale(.78)">${drawing}</g>
    <g transform="translate(156 63) rotate(-12) scale(1.42)">${drawing}</g>`:
    `<g transform="translate(60 60) rotate(-9)">${drawing}</g>`
  box.style.background=color
  box.innerHTML=`<svg viewBox="0 0 ${wide?'310 126':'120 120'}">${scene}</svg>`
  return box
}
function map(h:Factory){
  const box=h('div',{class:'art banner','aria-label':'Simulated route from restaurant to delivery address'})
  box.innerHTML=`<svg viewBox="0 0 310 126"><rect width="310" height="126" fill="#e7e4d6"/>
    <path d="M0 0H81V47H0M229 80h81v46h-81" fill="#bbd8ad"/>
    <path d="M110 -10L181 140" stroke="#aad9e8" stroke-width="27"/>
    <path d="M0 50H310M0 104H310M39 0V126M87 0V126M191 0V126M241 0V126M0 90L310 7" stroke="white" stroke-width="8"/>
    <path d="M39 85V50H191V26H241" stroke="#e13d1b" stroke-width="5" fill="none"/>
    <circle cx="39" cy="85" r="8" fill="#292621"/><circle cx="241" cy="26" r="9" fill="#dd3819" stroke="white" stroke-width="3"/>
    <circle cx="155" cy="50" r="12" stroke="white" stroke-width="3" fill="#e13d1b"/><path d="M151 44L161 50 151 56Z" fill="white"/></svg>`
  return box
}

export function components(h:Factory,button:RenderContext['button'],actions:{id:string}[]){
  const el=(tag:keyof HTMLElementTagNameMap,...kids:unknown[])=>h(tag,{},...kids)
  const box=(cls:string,...kids:unknown[])=>h('div',{class:cls},...kids.map(k=>cls==='row'&&typeof k==='string'?el('span',k):k))
  const has=(id:string)=>actions.some(a=>a.id===id)
  const choice=(id:string,label:unknown[],pressed:boolean,input?:string,cls='')=>{
    const props={class:cls,'data-laguna-key':input,'aria-pressed':String(pressed)}
    return has(id)?button(id,label,input,props):h('button',{...props,disabled:true},label)
  }
  const b=(id:string,text?:string,cls='',props={})=>button(id,text,undefined,{class:cls,...props})
  return {el,box,has,b,choice,
    ghost:(id:string,text?:string)=>b(id,text,'ghost'),
    tag:(text:string,good=false)=>h('span',{class:good?'tag good':'tag'},text),
    title:(t:string)=>el('h1',t),p:(t:string)=>el('p',t),bold:(t:string)=>el('b',t),sub:(t:string)=>el('small',t),
    copy:(...kids:unknown[])=>box('copy',...kids),
    progress:(n:number,total=4)=>box('steps',Array.from({length:total},(_,i)=>h('i',{class:i<n?'on':''}))),
    select:(options:Record<string,string>,value:string)=>h('select',{},Object.entries(options).map(([k,label])=>h('option',{value:k,selected:k===value},label))),
    art:(kind:Food,wide=false,alt=false)=>art(h,kind,wide,alt),
    routeMap:()=>map(h),
    notice:(kind:string,content?:[string,string])=>content&&box('notice '+kind,h('strong',{},content[0]),el('div',content[1])),
    timeline:(events:string[])=>el('ol',events.slice().reverse().map(event=>el('li',event))),
    toolbar:(include:(id:string)=>boolean)=>box('actions',actions.filter(a=>include(a.id)).map(a=>button(a.id)))
  }
}
