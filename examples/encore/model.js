// Encore sells tickets to one fictional concert. Every scenario passes and every property holds
// over the inputs the scenarios use. One combination of inputs the author never wrote breaks a
// property. Run `laguna synth` to find it from this file alone.
const tiers={floor:['Floor',9000],balcony:['Balcony',4500],lawn:['Lawn',2500]}
const fee=300
const initial={screen:'show',tier:null,qty:0,code:'',total:0,seats:0}
const titles={show:'Night Swim · live',seats:'Choose seats',checkout:'Checkout',paid:'Tickets sent',
  invalid:'Code not recognized',soldout:'Floor is sold out',refund:'Refund started'}

function price(tier,qty,code){
  const each=code==='STUDENT'?Math.round(tiers[tier][1]*0.8):tiers[tier][1]
  const group=qty>=6?2000:0
  // Tour crew get $50 off their order.
  const crew=code==='CREW'?5000:0
  return each*qty+fee*qty-group-crew
}

export default {
  name:'Encore · Tickets',initial,
  title:s=>titles[s.screen],
  properties:{
    'Total is never negative':s=>s.total>=0,
    'Paid orders have seats':s=>s.screen!=='paid'||s.seats>0,
    'A rejected code can still be paid':{when:s=>s.screen==='invalid',reach:s=>s.screen==='paid'}
  },
  actions(s){
    const go=(label,patch)=>({label,run:state=>({...state,...patch})})
    switch(s.screen){
      case 'show':return {seats:go('Get tickets',{screen:'seats'})}
      case 'seats':return {
        floor:go('Floor · $90',{screen:'soldout',tier:'floor'}),
        balcony:go('Balcony · $45',{screen:'checkout',tier:'balcony'}),
        lawn:go('Lawn · $25',{screen:'checkout',tier:'lawn'}),
        back:go('Back to the show',{screen:'show',tier:null})
      }
      case 'soldout':return {
        balcony:go('Balcony instead',{screen:'checkout',tier:'balcony'}),
        back:go('Choose again',{screen:'seats',tier:null})
      }
      case 'checkout':return {
        pay:{label:'Pay',input:{qty:1,code:''},examples:[{qty:2,code:''},{qty:6,code:''},{qty:1,code:'STUDENT'},{qty:2,code:'SPRING'}],
          run(state,input){
            const {qty,code}=input??{}
            if(!Number.isInteger(qty)||qty<1||qty>8)throw Error('Choose 1 to 8 tickets')
            if(typeof code!=='string'||code.length>12)throw Error('Codes are up to 12 characters')
            const clean=code.trim().toUpperCase()
            if(clean&&!['STUDENT','CREW'].includes(clean))return {...state,screen:'invalid',qty,code:clean}
            return {...state,screen:'paid',qty,code:clean,seats:qty,total:price(state.tier,qty,clean)}
          }},
        back:go('Change seats',{screen:'seats',tier:null})
      }
      case 'invalid':return {clear:go('Remove code',{screen:'checkout',code:''})}
      case 'paid':return {
        refund:go('Cancel for a refund',{screen:'refund',seats:0}),
        home:go('Done',{...initial})
      }
      case 'refund':return {home:go('Back to the show',{...initial})}
    }
    throw Error('Unknown screen')
  },
  journey:[{action:'seats'},{action:'lawn'},{action:'pay',input:{qty:2,code:''}},{from:'s2',action:'floor'},{from:'s1'}]
}
