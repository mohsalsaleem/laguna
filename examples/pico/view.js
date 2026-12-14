export const theme={base:'shop'}
const money=c=>'$'+(c/100).toFixed(2)
const addresses={Home:'18 Willow St',Work:'9 Market Sq',Beach:'48 Coast Rd'}
const cards={Visa:'Visa • 4242',Debit:'Debit • 0002',Wallet:'Pico Wallet'}
export function render({state:s,h,act,ui,nextStep}){
  const {el,box:div,tag,b,ghost,has,title,p,bold,sub,copy,art,routeMap,progress,select}=ui
  const frame=(...kids)=>el('main',el('header',div('brand','pico.'),s.shop?s.shop.name:'Portland, OR'),...kids)
  const kind=s.shop?.name==='Ciao Roma'?'pizza':'burger'
  const item=i=>s.shop.items[i]
  const units=s.bag[0]+s.bag[1]
  const subtotal=s.bag.reduce((v,q,i)=>v+(q?item(i)[1]*q:0),0)
  const summary=()=>div('note',bold(s.shop.name),s.bag.map((q,i)=>q?div('row',q+' × '+item(i)[0],money(q*item(i)[1])):null),
    sub(addresses[s.address]+' · '+cards[s.card]))
  const bill=(discount=s.code==='PICO5')=>div('bill',div('row','Subtotal',money(subtotal)),div('row','Delivery','$2.50'),
    discount&&div('row','PICO5','−$5.00'),div('line',bold('Total'),bold(money(subtotal+250-(discount?500:0)))))
  const state=(symbol,t,body,...kids)=>frame(div('status'+(symbol==='✓'?' ok':''),symbol),title(t),p(body),...kids)
  switch(s.screen){
    case 'home':{
      const shop=(id,name,desc,rating,hero=false)=>h('button',{class:'shop'+(hero?' hero':''),'data-laguna-action':id,onclick:()=>act(id)},
        art(id,hero),div('row',copy(bold(name),sub(desc)),tag(rating,id!=='ramen')))
      return frame(title('What’s for dinner?'),sub('3 spots near 18 Willow St'),
        shop('pizza','Ciao Roma','Wood-fired pizza  ·  20–30 min','★ 4.9',true),
        shop('burger','Stack House','Burgers  ·  15–25 min','★ 4.8'),
        shop('ramen','Nori Club','Ramen  ·  Opens at 6','Closed'))
    }
    case 'closed':return frame(art('ramen',true),title('Nori Club is closed'),p('The kitchen opens at 6 pm. Stack House can deliver in 15–25 minutes.'),b('alternative'),ghost('home'))
    case 'menu':return frame(art(kind,true),div('row',bold('Most popular'),sub(s.shop.eta+' min  ·  $2.50 delivery')),
      ['first','second','special'].map((id,i)=>h('button',{class:'item',disabled:!has(id),'data-laguna-action':id,onclick:()=>act(id)},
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
      const address=select({Home:'Home · 18 Willow St',Work:'Work · 9 Market Sq',Beach:'Beach · 48 Coast Rd'},draft.address)
      const card=select(cards,draft.card)
      const code=h('input',{value:draft.code,placeholder:'Try PICO5',maxlength:16,autocomplete:'off'})
      const cost=div('',bill(draft.code.trim().toUpperCase()==='PICO5'))
      const pay=h('button',{'data-laguna-action':'pay',onclick:()=>act('pay',{address:address.value,card:card.value,code:code.value})},'Place order')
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
    case 'prep':return frame(art(kind,true),progress(2),title('Cooking now'),p('Your food is being prepared. Standard cancellation has closed.'),b('route'),ghost('delay'))
    case 'delay':return state('!','Running 20 min late','We’re finding another courier. Wait for the next pickup or cancel at no cost.',b('route','Wait for new courier'),ghost('refund'))
    case 'route':return frame(routeMap(),progress(3),title('8 minutes away'),p('Jo picked up your order and is cycling to '+addresses[s.address]+'.'),summary(),b('arrive'))
    case 'delivered':return frame(progress(4),title('Dinner’s here!'),p('Delivered to '+addresses[s.address]+'. How did it go?'),summary(),b('rate'),ghost('issue'),ghost('again','Order again'))
    case 'issue':return frame(title('What’s missing?'),p('Choose one missing item for instant credit, up to the amount paid.'),
      s.bag.map((q,i)=>q?b('missing'+i,item(i)[0]+' · '+money(Math.min(s.total,item(i)[1]))):null),ghost('back'))
    case 'credit':return state('✓',money(s.credit)+' credited','Sorry about the missing '+s.missing+'. We issued credit to your Pico account.',b('home'))
    case 'rated':return state('✓','Thanks for sharing!','We’ll pass the good news along to '+s.shop.name+'.',b('home'))
  }
}
