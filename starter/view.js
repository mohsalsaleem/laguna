export const css = `
  main { padding: 26px; color: #502e1c; background: #fff9f1; }
  h2 { font: 28px Georgia; }
  button { background: #502e1c; color: white; padding: 12px; border: 0;
           border-radius: 10px; margin: 4px; }
`
export function render({ h, state, title, button }) {
  return h('main', {}, h('h2', {}, title),
    state.screen === 'menu'
      ? ['Latte','Espresso'].map(drink => button('order', drink, { drink }))
      : h('div', {}, h('p', {}, state.drink + ' ready in 5 minutes'), button('back')))
}
