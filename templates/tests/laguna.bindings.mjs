// Yours to edit. `laguna export DIR --tests` never overwrites this file.
// It says how each journey step is performed and checked in the page under test.
// As generated it targets prototype.html, the prototype running as a plain page.

export default {
  // The page under test. LAGUNA_URL overrides it: LAGUNA_URL=https://staging.example.com npx playwright test
  url: new URL('./prototype.html',import.meta.url).href,

  // Optional. Bring the product to the start of a journey: sign in, seed data, open the page.
  // async start(page, journey) { await page.goto(this.url) },

  // One entry per model action whose controls are not marked with data-laguna-action.
  actions: {
    // async pay(page, input) {
    //   await page.getByLabel('Payment').selectOption(input.card)
    //   await page.getByRole('button', {name: 'Place order'}).click()
    // },
  },

  // With --conformance, supply all enabled, visible model action IDs if your
  // product doesn't use data-laguna-action. Use screen below for custom titles.
  // async actionIds(page) { return page.locator('[data-command]:visible:enabled').evaluateAll(els=>els.map(el=>el.dataset.command)) },
  // conformanceTimeout: 2000,

  // Return a boolean for expectAvailable and expectUnavailable assertions.
  // async available(page, action) { return page.locator(`[data-laguna-action="${action}"]:enabled`).count().then(n=>n>0) },

  // Optional. Check that the right screen is showing after every step.
  // async screen(page, title, state) { await expect(page.getByRole('heading', {name: title})).toBeVisible() },

  // One entry per state field the product shows. Fields without an entry are reported as not verified.
  expect: {
    // async total(page, value) { await expect(page.getByTestId('total')).toHaveText('$' + (value / 100).toFixed(2)) },
  },
}
