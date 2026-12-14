import React from 'react'
import type {Props} from './view'
export default function Result({state,act}:Props){
  const ok=state.screen==='confirmed'
  return <>
    <h2>{ok?'See you Friday!':'Card declined'}</h2>
    <p>{ok?'Row B · Seats 7 and 8':'Your seats are still reserved.'}</p>
    <button onClick={()=>act('restart')}>{ok?'Book again':'Try another card'}</button>
  </>
}
