export const css=`
:host{font:15px Arial,sans-serif;color:#21332c;background:#fff}
main{padding:24px}svg{display:block;width:100%}h2{font:normal 31px/1.1 Georgia;margin:8px 0 9px;letter-spacing:-1px}
small{font-size:11px;letter-spacing:1.6px;text-transform:uppercase;font-weight:bold;color:#507061}
p{color:#68756e;line-height:1.5;margin:4px 0 16px}
button{background:#204d3d;border:0;border-radius:10px;color:white;width:100%;padding:14px;font-weight:600;font-size:15px}
button:hover{background:#14372b}button.light{background:#eff4f1;color:#204d3d}
.row{display:flex;justify-content:space-between;align-items:center;gap:12px}
.price{margin:22px 0 17px;border-top:1px solid #e3e8e5;padding-top:18px}
strong{font-size:20px}aside{border-radius:12px;overflow:hidden;width:79px;flex:none}
aside svg{height:66px;width:115px;transform:translateX(-20px)}
label{display:block;margin-top:18px;font-size:13px;font-weight:bold}
select{font-size:15px;font-weight:400;display:block;width:100%;color:inherit;background:white;padding:11px;border:1px solid #d9dfdb;border-radius:9px;margin-top:7px}
.summary{margin:20px 0 4px;display:flex;align-items:center;gap:14px}.summary p{margin:4px 0 0;font-size:14px}
.mark{display:grid;place-items:center;width:46px;height:46px;background:#dcf4e7;color:#17734f;border-radius:50%;font-size:24px;margin-bottom:17px}
.warn{background:#fff0d8;color:#b66b19} .result h2{font-size:28px}
`
function landscape(h){
  const box=h('div')
  const trees=(x,y,num,scale,color)=>Array.from({length:num},(_,i)=>{
    const a=x+i*13,b=y+Math.sin(i*42)*9,z=scale*(.5+.5*Math.abs(Math.cos(i*74)))
    return '<path fill="'+color+'" transform="translate('+a+' '+b+') scale('+z+')" d="M0 0L-17 0 -9 -17 -14 -17 -6 -36 -10 -36 0 -68 10 -36 6 -36 14 -17 9 -17 17 0Z"/>'
  }).join('')
  box.innerHTML=`<svg role="img" aria-label="A timber cabin beneath snowy peaks" viewBox="0 0 480 284" xmlns="http://www.w3.org/2000/svg">
  <defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#8fc2d3"/><stop offset=".62" stop-color="#ffe5bc"/></linearGradient></defs>
  <path fill="url(#sky)" d="M0 0h480v284H0z"/><circle cx="350" cy="68" r="37" fill="#fff4c5"/>
  <path fill="#7694a0" d="M0 125L73 70 113 94 197 18 233 57 252 45 349 141 420 79 480 99V210H0"/>
  <path fill="#42677a" d="M197 18L162 105 217 87 280 146 343 139 252 45 233 57M73 70L56 107 113 94"/>
  <path fill="#fff4df" d="M113 94L197 18 233 57 252 45 311 102 256 71 266 91 219 63 198 44 182 82 176 65 155 86 162 70M35 101L73 70 111 94 76 83 65 92 66 83"/>
  <path fill="#476f67" d="M0 102Q150 150 207 166L480 94V284H0"/>
  ${trees(0,199,39,.94,'#31594f')}
  <path fill="#bbbd76" d="M0 187Q208 235 480 166V284H0"/>
  <path fill="#889957" d="M0 216Q300 200 480 244V284H0"/>
  <path fill="#e5bd79" d="M215 284Q350 253 265 217L278 216Q403 253 295 284"/>
  ${trees(339,198,13,1.8,'#143e38')}
  <path fill="#693924" d="M113 161H240V220H113Z"/>
  <path fill="#ae5d30" d="M227 161L275 105 323 161V220H227Z"/>
  <path fill="#3d3430" d="M91 171L142 102H276L222 171Z"/><path fill="#ba663b" d="M140 99H280L276 106H135"/>
  <path fill="none" stroke="#3a3025" stroke-width="10" d="M217 172L275 101 333 172"/>
  <path fill="#382b23" d="M254 165h39v55h-39zM157 81h16v42h-16z"/>
  <path fill="#ffce76" d="M260 172h11v41h-11zM275 172h11v41h-11zM147 180h19v22h-19zM172 180h19v22h-19zM268 135h14v17h-14z"/>
  <path fill="#466139" d="M0 197Q106 202 241 284H0M480 195L480 284H336Z"/>
  ${trees(-2,248,8,2.95,'#133731')}${trees(414,268,6,3.4,'#102f2c')}
  </svg>`
  return box
}
const dates=n=>'Oct 12 – '+(12+n)
const guests=n=>n+' guest'+(n===1?'':'s')
export function render({state:s,h,button,act}){
  const el=(tag,...kids)=>h(tag,{},...kids)
  const row=(cls,...kids)=>h('div',{class:'row '+cls},...kids)
  if(s.screen==='cabin')return el('div',landscape(h),el('main',
    el('small','Dolomites, Italy'),el('h2','Rifugio Verde'),el('p','4 guests  ·  2 bedrooms  ·  1 bath'),
    row('price',el('div',el('strong','$245'),' / night'),el('b','★ 4.96')),button('book')))
  if(s.screen==='booking'){
    const select=(list,v,fmt)=>el('select',list.map(n=>h('option',{value:n,selected:n===v},fmt(n))))
    const range=select([2,3,4],s.nights,n=>dates(n)+'   ·   '+n+' nights')
    const count=select([1,2,3,4],s.guests,guests)
    range.name='nights';count.name='guests'
    const total=el('strong','$'+245*s.nights)
    range.onchange=()=>total.textContent='$'+245*range.value
    return el('main',el('small','Reservation'),el('h2','Your stay'),
      h('div',{class:'summary'},el('aside',landscape(h)),el('div',el('b','Rifugio Verde'),el('p','Dolomites, Italy'))),
      el('label','Dates',range),el('label','Guests',count),row('price',el('b','Total'),total),
      h('button',{'data-laguna-action':'confirm',onclick:()=>act('confirm',{guests:+count.value,nights:+range.value})},'Confirm booking'))
  }
  const ok=s.screen==='confirmed'
  return h('main',{class:'result'},h('div',{class:'mark'+(ok?'':' warn')},ok?'✓':'!'),
    el('h2',ok?'You’re booked!':'Dates unavailable'),
    el('p',ok?'Rifugio Verde · '+dates(s.nights)+' · '+guests(s.guests):dates(s.nights)+' is fully booked. Try a shorter stay.'),
    button(ok?'again':'retry',null,null,{class:'light'}))
}
