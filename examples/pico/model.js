const shops = {
  pizza: { name:'Ciao Roma', eta:'20–30', items:[
    ['Hot honey pie', 1650, 'Pepperoni, chili, wild honey'],
    ['Margherita', 1400, 'Basil, tomato, mozzarella'],
    ['Truffle white', 1800, 'Mushroom, ricotta, thyme']
  ]},
  burger: { name:'Stack House', eta:'15–25', items:[
    ['Double smash', 1200, 'Cheddar, pickle, special sauce'],
    ['Garden stack', 1100, 'Bean patty, avocado, slaw'],
    ['BBQ brisket', 1500, 'Smoked beef, onion, aioli']
  ]}
}
const initial={screen:'home',shop:null,bag:[0,0],address:'Home',card:'Visa',code:'',total:0}
const titles={home:'Nearby restaurants',closed:'Kitchen closed',menu:'Menu',sold:'Sold out',bag:'Your bag',
  checkout:'Checkout',range:'Outside delivery zone',promo:'Invalid promo',declined:'Card declined',
  placed:'Order received',cancel:'Confirm cancellation',refund:'Refund started',prep:'In the kitchen',
  delay:'Courier delayed',route:'Out for delivery',delivered:'Delivered',issue:'Report a problem',
  credit:'Credit issued',rated:'Thanks for rating'}
function price(s){
  const food=s.bag.reduce((sum,count,i)=>sum+count*s.shop.items[i][1],0)
  return food===0?0:food+250-(s.code==='PICO5'?500:0)
}
export default {
  name:'Pico · Food delivery',initial,
  properties:{
    'Total is never negative':s=>s.total>=0,
    'A declined card can still be paid':{when:s=>s.screen==='declined',reach:s=>s.screen==='placed'},
    'Checkout always has something in the bag':s=>s.screen!=='checkout'||s.bag.some(Boolean)
  },
  // Vary menus and substitutions by kitchen. Downstream flows share action
  // behavior across restaurants. The explorer also keys on action ID and input.
  explorationKey:s=>['menu','sold'].includes(s.screen)?[s.screen,s.shop.name]:s.screen,
  title:s=>s.screen==='menu'?s.shop.name:titles[s.screen],
  actions(s){
    const go=(label,screen,patch={})=>({label,run:()=>({...s,...patch,screen})})
    const home={label:'Browse restaurants',run:()=>({...initial})}
    const edit=go('Review checkout','checkout',{refund:0})
    const change=(i,delta)=>{
      const bag=s.bag.map((n,k)=>k===i?n+delta:n)
      return go(delta>0?'Add '+s.shop.items[i][0]:'Remove one '+s.shop.items[i][0],
        'bag',{bag,total:price({...s,bag})})
    }
    const menu=go('View menu','menu')
    const cancel=go('Cancel order','cancel')
    const route=go('Track courier','route')
    const lines=s.bag.reduce((a,b)=>a+b)
    switch(s.screen){
      case 'home': return {
        pizza:go('Ciao Roma','menu',{shop:shops.pizza}),
        burger:go('Stack House','menu',{shop:shops.burger}),
        ramen:go('Nori Club','closed')
      }
      case 'closed':return {home,alternative:go('Try Stack House','menu',{shop:shops.burger})}
      case 'menu':return {
        ...(s.bag[0]<5?{first:change(0,1)}:{}),
        ...(s.bag[1]<5?{second:change(1,1)}:{}),
        special:go('Check availability','sold'),
        ...(lines?{bag:go('View bag','bag')}:{home})
      }
      case 'sold':return {...(s.bag[1]<5?{swap:change(1,1)}:{}),menu}
      case 'bag':{
        const actions={menu,...(lines?{checkout:go('Checkout','checkout')}:{home})}
        s.bag.forEach((qty,i)=>{
          if(qty)actions['less'+i]=change(i,-1)
          if(qty&&qty<5)actions['more'+i]=change(i,1)
        })
        return actions
      }
      case 'checkout':return {
        bag:go('Edit bag','bag'),
        pay:{label:'Place order',input:{address:s.address,card:s.card,code:s.code},run:(state,input,services)=>{
          const {outcome,...details}=services.payment(input,{
            addresses:['Home','Work','Beach'],cards:['Visa','Debit','Wallet'],
            outside:'Beach',decline:'Debit',promo:'PICO5'
          })
          const next={...state,...details,screen:outcome}
          return {...next,total:price(next)}
        }}
      }
      case 'range':return {edit,homeAddress:go('Use home address','checkout',{address:'Home'})}
      case 'promo':return {edit,clear:go('Remove code','checkout',{code:''})}
      case 'declined':return {edit,wallet:go('Switch to wallet','checkout',{card:'Wallet'})}
      case 'placed':return {prepare:go('Follow order','prep'),cancel}
      case 'cancel':return {confirm:go('Cancel & refund','refund',{refund:s.total}),keep:go('Keep my order','placed')}
      case 'refund':return {again:edit,home}
      case 'prep':return {route,delay:go('Simulate a delay','delay')}
      case 'delay':return {route,refund:go('Cancel for a full refund','refund',{refund:s.total})}
      case 'route':return {arrive:go('Simulate arrival','delivered')}
      case 'delivered':return {rate:go('Everything was great','rated'),issue:go('Report a missing item','issue'),again:edit}
      case 'issue':{
        const actions={back:go('Back to order','delivered')}
        s.bag.forEach((qty,i)=>{
          if(qty)actions['missing'+i]=go(s.shop.items[i][0],'credit',
            {missing:s.shop.items[i][0],credit:Math.min(s.total,s.shop.items[i][1])})
        })
        return actions
      }
      case 'credit':case 'rated':return {home}
      default:throw Error('Unknown screen')
    }
  },
  journey:[{action:'pizza'},{action:'first'},{from:'s2',action:'special'},{from:'s1'}]
}
