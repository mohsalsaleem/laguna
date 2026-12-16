# Test a product against the prototype

    laguna export tests --tests          # the scenarios
    laguna export tests --tests --all    # plus journeys atlas found

This writes `laguna.journeys.json` (each step with the model's expected title and state),
`laguna.run.mjs`, `laguna.spec.mjs` (one Playwright test per journey), `prototype.html` (the
prototype as a plain page) and `laguna.bindings.mjs`. Run `npx playwright test` in that folder;
it needs `@playwright/test`. As generated, the tests run against prototype.html and should pass.

To test a real product, set `LAGUNA_URL` and edit `laguna.bindings.mjs`, which is never
overwritten:
- `start(page, journey)`: sign in, seed data, open the page.
- `actions.<id>(page, input)`: perform one model action in the product.
- `expect.<field>(page, value, state)`: assert one state field as the product shows it.
- `screen(page, title, state)`: assert the right screen is showing.

Bind every explicitly asserted field. Other fields are reported as unverified unless
`--strict` was used on test export, which requires all fields. Use `available(page, action)`
to return a boolean for action availability assertions. A journey that verifies
nothing fails. The product must be made to behave like the model's simulated services,
for example a test card that declines.

Steps need no binding when the page carries Laguna's markers. `button()` and the `ui`
helpers add them. On a custom control set `data-laguna-action="id"`, plus
`data-laguna-input` with the JSON it sends when that is fixed. Name form fields after the
keys of the action's input (`name="card"`).
