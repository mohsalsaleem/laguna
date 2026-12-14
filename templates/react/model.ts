export type Order = {screen:'ready'|'declined'|'confirmed';tickets:number}
const initial:Order={screen:'ready',tickets:2}
export default {
  name:'Evening cinema',
  initial,
  title:(state:Order)=>({ready:'Reserve seats',declined:'Card declined',confirmed:'Tickets ready'})[state.screen],
  actions(state:Order){
    if(state.screen==='ready')return {
      pay:{label:'Reserve',input:'Visa',examples:['Debit'],run:(s:Order,card:string):Order=>{
        if(!['Visa','Debit'].includes(card))throw Error('Unknown card')
        return {...s,screen:card==='Debit'?'declined':'confirmed'}
      }}
    }
    return {restart:{label:state.screen==='declined'?'Try another card':'Book again',run:()=>({...initial})}}
  }
}
