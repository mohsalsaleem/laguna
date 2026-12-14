export const css = `
main{padding:24px;background:#fffdf6;color:#302b24;font:15px/1.45 Arial,sans-serif}
small{font:700 11px monospace;text-transform:uppercase;letter-spacing:1.5px;color:#805036}
h2{font:normal 30px/1.1 Georgia,serif;letter-spacing:-.8px;margin:15px 0 8px}
p{color:#645c50;margin:0 0 16px}
.cover{background:radial-gradient(circle at 68% 30%,#ffdc8a 0 32px,transparent 33px),
 radial-gradient(ellipse at 10% 150%,#293e35 0 57%,transparent 57.5%),
 radial-gradient(ellipse at 98% 128%,#61704d 0 53%,transparent 53.5%),#ef9262;
 height:150px;border-radius:8px;margin-top:16px}
button{padding:12px;color:#fffdf6;background:#283d35;font-weight:bold;border:1px solid #283d35;border-radius:8px;width:100%;margin-top:8px}
button+button{color:#283d35;background:transparent}
button:hover{box-shadow:0 0 0 2px #e69d78}
button:focus-visible{outline:3px solid #b44613;outline-offset:2px}
`
export function render({ state, button, h }) {
  function card(title, body, ...controls) {
    return h('main', {}, h('small', {}, 'Fieldnotes  /  Library'),
      state.screen === 'book' && h('div', { class: 'cover' }),
      h('h2', {}, title), h('p', {}, body), ...controls)
  }
  switch (state.screen) {
    case 'book': return card('The Quiet Range', 'Mira Bell · Essays on walking',
      button('ebook'), button('print'))
    case 'loan': return card('Yours for 14 days', 'The Quiet Range is in your digital library. It returns automatically.',
      button('return'))
    case 'unavailable': return card('All copies out', 'Two readers are waiting for the print edition. You can borrow the ebook today.',
      button('queue'), button('ebook'))
    case 'hold': return card('Third in line', 'We’ll hold The Quiet Range at River Street for three days when your turn comes.',
      button('cancel'))
  }
}
