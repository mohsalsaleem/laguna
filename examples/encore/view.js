export const css = `
main{min-height:720px;box-sizing:border-box;padding:22px;background:#13111c;color:#f4efe6;font:15px/1.45 system-ui,sans-serif}
small{font:700 11px ui-monospace,monospace;letter-spacing:1.6px;text-transform:uppercase;color:#f2b84b}
h2{font:800 30px/1.05 system-ui,sans-serif;letter-spacing:-.8px;margin:14px 0 8px}
p{color:#b9b2c6;margin:0 0 14px}
.poster{height:150px;border-radius:10px;margin:14px 0 4px;overflow:hidden;background:#2a1f4a}
.poster svg{display:block;width:100%;height:100%}
.row{display:flex;justify-content:space-between;gap:12px;padding:10px 0;border-bottom:1px solid #2e2940}
.row b{color:#f4efe6}
label{display:block;margin:12px 0 4px;color:#b9b2c6;font-size:13px}
select,input{box-sizing:border-box;width:100%;padding:11px;border-radius:8px;border:1px solid #3b3552;background:#1d1a2a;color:#f4efe6;font:inherit}
button{display:block;box-sizing:border-box;width:100%;margin-top:10px;padding:13px;border-radius:999px;border:1px solid #f2b84b;
 background:#f2b84b;color:#1b1424;font:700 15px system-ui,sans-serif;cursor:pointer}
button.quiet{background:transparent;color:#f2b84b}
button:focus-visible,select:focus-visible,input:focus-visible{outline:3px solid #8fd3ff;outline-offset:2px}
.ticket{margin:14px 0;padding:16px;border-radius:12px;background:#f4efe6;color:#1b1424}
.ticket b{font-size:22px}
.bad{color:#ff8b7a}
`
const money=c=>(c<0?'−$':'$')+(Math.abs(c)/100).toFixed(2)
const tiers={floor:'Floor',balcony:'Balcony',lawn:'Lawn'}
// A fixed drawing: rings of sound over a lake at night. Only numbers enter the SVG.
function poster(h){
  const box=h('div',{class:'poster','aria-hidden':'true'})
  const rings=[0,1,2,3,4,5].map(i=>`<circle cx="155" cy="112" r="${18+i*17}" fill="none" stroke="#f2b84b" stroke-opacity="${.9-i*.14}" stroke-width="${3-i*.3}"/>`).join('')
  const stars=[[22,18],[61,40],[98,14],[214,22],[262,48],[290,16],[240,10]].map(([x,y])=>`<circle cx="${x}" cy="${y}" r="1.6" fill="#f4efe6"/>`).join('')
  box.innerHTML=`<svg viewBox="0 0 310 150"><rect width="310" height="150" fill="#2a1f4a"/>${stars}${rings}
    <rect y="112" width="310" height="38" fill="#13111c"/><path d="M0 120q20 -6 40 0t40 0t40 0t40 0t40 0t40 0t40 0t40 0" stroke="#8fd3ff" stroke-opacity=".5" fill="none"/></svg>`
  return box
}
export function render({ state: s, title, h, act, button, nextStep }) {
  const quiet = id => button(id, undefined, undefined, { class: 'quiet' })
  const page = (...children) => h('main', {}, h('small', {}, 'Encore  /  Night Swim'), ...children)
  switch (s.screen) {
    case 'show': return page(poster(h), h('h2', {}, title), h('p', {}, 'Lakeside Amphitheater · Saturday 8 PM. Gates open at 6.'), button('seats'))
    case 'seats': return page(h('h2', {}, title),
      h('p', {}, 'Each ticket has a $3.00 service fee. Groups of six or more get $20 off.'),
      button('floor'), button('balcony'), button('lawn'), quiet('back'))
    case 'soldout': return page(h('h2', {}, title), h('p', {}, 'The balcony has the same view of the stage, and there are seats together.'),
      button('balcony'), quiet('back'))
    case 'checkout': {
      const draft = nextStep?.action === 'pay' && nextStep.input ? nextStep.input : { qty: 1, code: '' }
      const qty = h('select', { name: 'qty' }, ...[1, 2, 3, 4, 5, 6, 7, 8].map(n => h('option', { value: String(n) }, n + (n === 1 ? ' ticket' : ' tickets'))))
      qty.value = String(draft.qty ?? 1)
      const code = h('input', { name: 'code', value: draft.code ?? '', placeholder: 'Try STUDENT', maxlength: 12, autocomplete: 'off' })
      const pay = h('button', { 'data-laguna-action': 'pay', onclick: () => act('pay', { qty: Number(qty.value), code: code.value }) }, 'Pay')
      return page(h('h2', {}, title), h('div', { class: 'row' }, h('span', {}, 'Seats'), h('b', {}, tiers[s.tier])),
        h('label', {}, 'How many', qty), h('label', {}, 'Promo code', code), pay, quiet('back'))
    }
    case 'invalid': return page(h('h2', {}, title), h('p', {}, '“' + s.code + '” is not a code we know. Your seats are still held.'), button('clear'))
    case 'paid': return page(h('h2', {}, title),
      h('div', { class: 'ticket' }, h('div', {}, s.qty + ' × ' + tiers[s.tier] + (s.code ? ' · ' + s.code : '')), h('b', { class: s.total < 0 ? 'bad' : '' }, money(s.total))),
      h('p', {}, 'Your tickets are in the Encore app. Show them at the gate.'), button('home'), quiet('refund'))
    case 'refund': return page(h('h2', {}, title), h('p', {}, 'Your seats are released and the money is on its way back.'), button('home'))
  }
}
