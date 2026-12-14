export const css=`
:host{color:#282520;font:14px/1.4 Arial,sans-serif;background:#fffdf8}
main{padding:19px 20px 20px}
header,.row,.line,.shop,.item,.brand,.steps{display:flex;align-items:center;gap:10px}
header,.row,.line{justify-content:space-between}
header{margin-bottom:16px;font-size:12px;font-weight:700}
.brand{font:bold italic 32px/.95 Georgia;color:#d93919;letter-spacing:-2px;gap:4px}
h1{font:800 27px/1.09 Arial;letter-spacing:-1.15px;margin:6px 0 12px}
h2{font-size:16px;margin:16px 0 7px;letter-spacing:-.5px}
p{color:#6c665e;margin:5px 0 16px;line-height:1.5}
button{background:#df391a;color:white;border:0;border-radius:14px;font-weight:bold;width:100%;padding:14px 8px;margin-top:9px}
button:hover{filter:brightness(.94)}button:active{transform:scale(.99)}
button:focus-visible,select:focus-visible,input:focus-visible{outline:3px solid #1573bb;outline-offset:2px}
.ghost{background:#f3efe7;color:#322d24}
.shop,.item{position:relative;text-align:left;background:transparent;color:inherit;padding:9px 0;margin:0;border-radius:8px}
.shop:hover,.item:hover{background:#f7f3e9}
.art{border-radius:14px;overflow:hidden;flex:none;width:77px;height:76px;display:grid;place-items:center}
.art svg{display:block;height:100%;width:100%}
.banner{width:100%;height:126px;background:#ffd676;margin-bottom:12px;position:relative}
.banner svg{width:100%}
.hero{display:block;padding:0 0 6px;margin-top:14px}
.hero .banner{margin-bottom:9px}
.copy{flex:1;min-width:0}
b{display:block;font-size:15px;letter-spacing:-.3px}
small{display:block;font:normal 12px/1.4 Arial;color:#6c665e;margin-top:3px}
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
.steps{gap:5px;margin:16px 0}.steps i{height:5px;border-radius:6px;flex:1;background:#e8e2d9}.steps i.on{background:#df391a}
`
const money=c=>'$'+(c/100).toFixed(2)
const addresses={Home:'18 Willow St',Work:'9 Market Sq',Beach:'48 Coast Rd'}
const cards={Visa:'Visa • 4242',Debit:'Debit • 0002',Wallet:'Pico Wallet'}
function pizza(leaf){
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
function art(h,kind,wide=false,alt=false){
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
function map(h){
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
export function render({state:s,h,button,act,actions,nextStep}){
  const el=(tag,...kids)=>h(tag,{},...kids)
  const div=(cls,...kids)=>h('div',{class:cls},...kids.map(k=>cls==='row'&&typeof k==='string'?el('span',k):k))
  const tag=(text,good=false)=>h('span',{class:good?'tag good':'tag'},text)
  const b=(id,text,cls='',props={})=>button(id,text,undefined,{class:cls,...props})
  const ghost=(id,text)=>b(id,text,'ghost')
  const has=id=>actions.some(a=>a.id===id)
  const frame=(...kids)=>el('main',el('header',div('brand','pico.'),s.shop?s.shop.name:'Portland, OR'),...kids)
  const title=t=>el('h1',t),p=t=>el('p',t),bold=t=>el('b',t),sub=t=>el('small',t)
  const copy=(...kids)=>div('copy',...kids)
  const kind=s.shop?.name==='Ciao Roma'?'pizza':'burger'
  const item=i=>s.shop.items[i]
  const units=s.bag[0]+s.bag[1]
  const subtotal=s.bag.reduce((v,q,i)=>v+(q?item(i)[1]*q:0),0)
  const summary=()=>div('note',bold(s.shop.name),s.bag.map((q,i)=>q?div('row',q+' × '+item(i)[0],money(q*item(i)[1])):null),
    sub(addresses[s.address]+' · '+cards[s.card]))
  const bill=(discount=s.code==='PICO5')=>div('bill',div('row','Subtotal',money(subtotal)),div('row','Delivery','$2.50'),
    discount&&div('row','PICO5','−$5.00'),div('line',bold('Total'),bold(money(subtotal+250-(discount?500:0)))))
  const state=(symbol,t,body,...kids)=>frame(div('status'+(symbol==='✓'?' ok':''),symbol),title(t),p(body),...kids)
  const progress=n=>div('steps',[1,2,3,4].map(i=>h('i',{class:i<=n?'on':''})))
  switch(s.screen){
    case 'home':{
      const shop=(id,name,desc,rating,hero=false)=>h('button',{class:'shop'+(hero?' hero':''),onclick:()=>act(id)},
        art(h,id,hero),div('row',copy(bold(name),sub(desc)),tag(rating,id!=='ramen')))
      return frame(title('What’s for dinner?'),sub('3 spots near 18 Willow St'),
        shop('pizza','Ciao Roma','Wood-fired pizza  ·  20–30 min','★ 4.9',true),
        shop('burger','Stack House','Burgers  ·  15–25 min','★ 4.8'),
        shop('ramen','Nori Club','Ramen  ·  Opens at 6','Closed'))
    }
    case 'closed':return frame(art(h,'ramen',true),title('Nori Club is closed'),p('The kitchen opens at 6 pm. Stack House can deliver in 15–25 minutes.'),b('alternative'),ghost('home'))
    case 'menu':return frame(art(h,kind,true),div('row',bold('Most popular'),sub(s.shop.eta+' min  ·  $2.50 delivery')),
      ['first','second','special'].map((id,i)=>h('button',{class:'item',disabled:!has(id),onclick:()=>act(id)},
        copy(bold(item(i)[0]),sub(item(i)[2]),div('cost',money(item(i)[1]))),
        i===2?tag('Last few'):has(id)?div('plus','+'):tag('Max 5'))),
      units?b('bag','View bag · '+units+(units===1?' item':' items')):ghost('home','All restaurants'))
    case 'sold':return state('!','Just sold out',item(2)[0]+' is no longer available. Your bag hasn’t changed.',
      has('swap')&&b('swap','Add '+item(1)[0]+' · '+money(item(1)[1])),ghost('menu','Back to menu'))
    case 'bag':return units?frame(title('Your bag'),
      s.bag.map((q,i)=>q?div('line',copy(bold(item(i)[0]),sub(money(item(i)[1]*q))),
        div('count',b('less'+i,'−','',{'aria-label':'Remove one '+item(i)[0]}),q,
          q===5?sub('Max'):b('more'+i,'+','',{'aria-label':'Add one '+item(i)[0]}))):null),
      bill(),b('checkout'),ghost('menu','Add more items')):
      frame(title('Your bag is empty'),p('Pick something else from '+s.shop.name+' or try another kitchen.'),b('menu'),ghost('home'))
    case 'checkout':{
      const draft=nextStep?.action==='pay'?nextStep.input:s
      const select=(options,value)=>el('select',Object.entries(options).map(([k,label])=>h('option',{value:k,selected:k===value},label)))
      const address=select({Home:'Home · 18 Willow St',Work:'Work · 9 Market Sq',Beach:'Beach · 48 Coast Rd'},draft.address)
      const card=select(cards,draft.card)
      const code=h('input',{value:draft.code,placeholder:'Try PICO5',maxlength:16,autocomplete:'off'})
      const cost=div('',bill(draft.code.trim().toUpperCase()==='PICO5'))
      const pay=h('button',{onclick:()=>act('pay',{address:address.value,card:card.value,code:code.value})},'Place order')
      code.oninput=()=>cost.replaceChildren(bill(code.value.trim().toUpperCase()==='PICO5'))
      return frame(title('Checkout'),el('label','Deliver to',address),el('label','Payment',card),
        el('label','Promo code',code),cost,pay,ghost('bag'),sub('Demo · Beach is out of range. Debit declines.'))
    }
    case 'range':return state('!','Too far to deliver','48 Coast Rd is outside the delivery area. Choose Home or Work to keep your bag.',b('homeAddress'),ghost('edit'))
    case 'promo':return state('%','Code not recognized','Try PICO5 for $5 off, or continue without the discount.',b('edit','Edit promo code'),ghost('clear'))
    case 'declined':return state('!','Payment declined','Your debit card wasn’t charged. Your bag and discount are saved.',summary(),b('wallet'),ghost('edit','Try a different card'))
    case 'placed':return frame(tag('ORDER #1042',true),progress(1),title('Order received'),p('Arriving in '+s.shop.eta+' minutes. You can cancel before the kitchen starts.'),summary(),bill(),b('prepare'),ghost('cancel'))
    case 'cancel':return frame(title('Cancel this order?'),p('Get the full '+money(s.total)+' back to '+cards[s.card]+'.'),summary(),b('keep'),ghost('confirm'))
    case 'refund':return state('✓','Refund started',money(s.refund)+' is on its way back to '+cards[s.card]+'. Allow 3–5 business days.',b('again','Reorder'),ghost('home'))
    case 'prep':return frame(art(h,kind,true),progress(2),title('Cooking now'),p('Your food is being prepared. Standard cancellation has closed.'),b('route'),ghost('delay'))
    case 'delay':return state('!','Running 20 min late','We’re finding another courier. Wait for the next pickup or cancel at no cost.',b('route','Wait for new courier'),ghost('refund'))
    case 'route':return frame(map(h),progress(3),title('8 minutes away'),p('Jo picked up your order and is cycling to '+addresses[s.address]+'.'),summary(),b('arrive'))
    case 'delivered':return frame(progress(4),title('Dinner’s here!'),p('Delivered to '+addresses[s.address]+'. How did it go?'),summary(),b('rate'),ghost('issue'),ghost('again','Order again'))
    case 'issue':return frame(title('What’s missing?'),p('Choose one missing item for instant credit, up to the amount paid.'),
      s.bag.map((q,i)=>q?b('missing'+i,item(i)[0]+' · '+money(Math.min(s.total,item(i)[1]))):null),ghost('back'))
    case 'credit':return state('✓',money(s.credit)+' credited','Sorry about the missing '+s.missing+'. We issued credit to your Pico account.',b('home'))
    case 'rated':return state('✓','Thanks for sharing!','We’ll pass the good news along to '+s.shop.name+'.',b('home'))
  }
}
