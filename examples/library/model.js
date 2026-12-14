export default {
  name: 'Fieldnotes Library',
  initial: { screen: 'book', format: null, queued: false },
  title: s => ({
    book: 'Choose a format', loan: 'Digital loan', unavailable: 'All copies out',
    hold: 'On the waitlist'
  })[s.screen],
  actions(s) {
    const go = (label, patch) => ({ label, run: state => ({ ...state, ...patch }) })
    const borrow = go('Borrow ebook', { screen: 'loan', format: 'ebook' })
    const home = go('Back to book', { screen: 'book', format: null, queued: false })
    switch (s.screen) {
      case 'book': return {
        ebook: borrow,
        print: go('Check print copies', { screen: 'unavailable', format: 'print' })
      }
      case 'unavailable': return {
        queue: go('Join waitlist', { screen: 'hold', queued: true }),
        ebook: borrow
      }
      case 'hold': return { cancel: { ...home, label: 'Cancel hold' } }
      case 'loan': return { return: { ...home, label: 'Return early' } }
    }
    throw Error('Unknown library screen')
  },
  journey: [
    { action: 'ebook' },
    { from: 's1', action: 'print' },
    { action: 'queue' },
    { from: 's1' }
  ]
}
