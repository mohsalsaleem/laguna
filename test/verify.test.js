import { test } from 'node:test'
import assert from 'node:assert/strict'
import { verify } from '../dist/verify.js'

const go=(label,patch,extra={})=>({label,...extra,run:s=>({...s,...patch})})
const shop=fix=>({
  name:'Shop',initial:{screen:'cart',paid:false,credit:10},title:s=>s.screen,
  actions:s=>s.screen==='cart'?{browse:go('Browse',{screen:'cart'}),checkout:go('Checkout',{screen:'pay'})}:
    s.screen==='pay'?{pay:{label:'Pay',input:'card',examples:['gift','expired'],run:(s,how)=>{
      if(how==='expired')throw Error('Card expired')
      return how==='gift'?{...s,screen:'done',paid:true,credit:s.credit-25}:{...s,screen:fix?'done':'declined',paid:fix}
    }}}:
    s.screen==='declined'&&fix?{retry:go('Retry',{screen:'pay'})}:{},
  properties:{
    'Credit is never negative':s=>s.credit>=0,
    'Declined payments recover':{when:s=>s.screen==='declined',reach:s=>s.paid},
    'Always titled':s=>!!s.screen
  }
})

test('properties report the shortest path to each violation',()=>{
  const report=verify(shop(false))
  assert.deepEqual(report.passed,['Always titled'])
  assert.equal(report.complete,true)
  assert.equal(report.states,4)
  const [credit,recover]=report.failed
  assert.deepEqual([credit.kind,credit.steps],['always',[{action:'checkout',input:null},{action:'pay',input:'gift'}]])
  assert.equal(credit.state.credit,-15)
  assert.deepEqual([recover.kind,recover.title,recover.steps.at(-1)],['reach','declined',{action:'pay',input:'card'}])
})

test('a bounded search never reports an unproven dead end',()=>{
  const counter={name:'Count',initial:{n:0},title:s=>'n'+s.n,actions:s=>({up:go('Up',{n:s.n+1})}),
    properties:{'Reaches a million':{when:s=>s.n===0,reach:s=>s.n===1e6},'Stays small':s=>s.n<50}}
  const report=verify(counter,20)
  assert.equal(report.complete,false)
  assert.deepEqual(report.passed,[])
  assert.deepEqual(report.inconclusive,['Reaches a million','Stays small'])
  assert.equal(verify(counter,100).failed[0].steps.length,50)
  assert.equal(verify({...counter,properties:undefined}),undefined)
  assert.throws(()=>verify({...counter,properties:{bad:{when:()=>true}}}),/when, reach/)
})
