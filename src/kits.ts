import type {h as factory,RenderContext} from './sdk.js'
type Factory=typeof factory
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
    notice:(kind:string,content?:[string,string])=>content&&box('notice '+kind,h('strong',{},content[0]),el('div',content[1])),
    timeline:(events:string[])=>el('ol',events.slice().reverse().map(event=>el('li',event))),
    toolbar:(include:(id:string)=>boolean)=>box('actions',actions.filter(a=>include(a.id)).map(a=>button(a.id)))
  }
}
