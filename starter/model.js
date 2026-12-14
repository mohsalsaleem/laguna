export default {
  name: 'Coffee pickup',
  initial: { screen: 'menu', drink: null },
  title: s => s.screen === 'menu' ? 'Choose a drink' : 'Order received',
  actions(s) {
    if (s.screen === 'menu') return {
      order: {
        label: 'Order', input: { drink: 'Latte' },
        run(state, input) {
          if (!['Latte','Espresso'].includes(input?.drink)) throw Error('Choose a drink')
          return { ...state, screen: 'receipt', drink: input.drink }
        }
      }
    }
    return { back: { label: 'New order', run: () => ({ screen: 'menu', drink: null }) } }
  },
  journey: [
    { action:'order', input:{ drink:'Latte' } },
    { from:'s1', action:'order', input:{ drink:'Espresso' } },
    { from:'s1' }
  ]
}
