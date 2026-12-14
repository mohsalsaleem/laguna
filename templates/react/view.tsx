import React, {lazy,Suspense} from 'react'
import {createRoot,type Root} from 'react-dom/client'
import type {Order} from './model'

export type Props={state:Order;act:(action:string,input?:string)=>void}
const Result=lazy(()=>import('./result'))
const roots=new WeakMap<Node,Root>()
export const css='main{padding:24px;background:#201c3e;color:#fff}button{padding:12px;background:#f9c076;border:none;border-radius:12px;margin:6px;color:#21163c}'

function App(props:Props){
  return <main>
    <small>NEIGHBORHOOD CINEMA</small>
    {props.state.screen==='ready'
      ? <><h2>Night at the movies</h2><p>{props.state.tickets} seats · Friday at 8 pm</p>
        {['Visa','Debit'].map(card=><button key={card} onClick={()=>props.act('pay',card)}>Pay with {card}</button>)}</>
      : <Suspense fallback="Loading…"><Result {...props}/></Suspense>}
  </main>
}
export function render(ctx:Props){
  const el=document.createElement('div')
  const root=createRoot(el)
  roots.set(el,root)
  root.render(<App {...ctx}/>)
  return el
}
export function dispose(el:Node){
  roots.get(el)?.unmount()
  roots.delete(el)
}
