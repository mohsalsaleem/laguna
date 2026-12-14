export default {
  name:'Alpine stays',
  initial:{screen:'cabin', guests:2, nights:3},
  title:s=>({cabin:'Cabin details',booking:'Your stay',confirmed:'Booking confirmed',full:'Dates unavailable'})[s.screen],
  actions(s) {
    const go=(label,screen)=>({label,run:()=>({...s,screen})})
    switch(s.screen){
      case 'cabin':return {book:go('Reserve cabin','booking')}
      case 'booking':return {
        confirm:{label:'Confirm booking',input:{guests:2,nights:3},run:(_,input)=>{
          const {guests,nights}=input??s
          if(![1,2,3,4].includes(guests)||![2,3,4].includes(nights))throw Error('Invalid stay')
          return {guests,nights,screen:nights===4?'full':'confirmed'}
        }}
      }
      case 'full':return {retry:go('Change dates','booking')}
      default:return {again:go('Browse stays','cabin')}
    }
  },
  journey:[
    {action:'book'},
    {action:'confirm',input:{guests:2,nights:3}},
    {from:'s2',action:'confirm',input:{guests:2,nights:4}},
    {from:'s2'}
  ]
}
