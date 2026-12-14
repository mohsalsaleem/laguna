# Laguna

Build an interactive prototype with an agent, then explore its branches yourself.
Node.js 22+ and a modern browser are sufficient. There are no packages to install.

## Try it

From this folder, run `node cli.js dev` and open http://127.0.0.1:3000.
In Alpine stays, confirm a four-night booking to see the unavailable path.
Change dates on that result and try two nights. Change the guest count on the original
form and submit again. All confirmed branches stay playable. Map shows the history,
Play focuses one checkpoint, and Inspect exposes its state and actions. Select a card
by its heading. Press F to fit, drag to pan, or use the zoom controls.

## Give this folder to a coding agent

> Read README.md and starter/AGENTS.md. Use node cli.js init delivery to create a
> food delivery prototype in Laguna. Build a restaurant menu, basket and checkout.
> Include a sold-out item, payment failure and a working recovery flow. Seed a short
> map that shows both outcomes. Verify them with the CLI, run the project, then
> export a playable delivery.html so I can try it.

To do it manually, run these from the Laguna folder. Replace the two example modules
in your new directory. Restart the server after a model edit and reload the page.

```sh
node cli.js init delivery
node cli.js dev --project delivery --port 3001
```

In a second terminal, before replacing the starter coffee example:

```sh
node cli.js inspect s1 --project delivery
node cli.js act order '{"drink":"Latte"}' --from s1 --project delivery
node cli.js expect drink '"Latte"' --project delivery
node cli.js fork order '{"drink":"Espresso"}' --from s1 --project delivery
node cli.js restore s1 --project delivery
node cli.js explore 10 --project delivery
node cli.js map --project delivery
node cli.js export delivery.html --project delivery
```

Use a new filename for each HTML export. The HTML embeds the model, UI, and graph.
It runs without a server. Opening the export again restores its original graph.
The canvas Export button downloads the current graph as JSON for analysis.
A failed expectation returns exit code 1. Use `node cli.js help` for all commands.
Optionally run `npm link` in the runtime folder to use the laguna command.
Run `node --test` from the runtime folder to check the core and CLI integration.

## SDK and runtime

Read starter/AGENTS.md for the authoring contract. Each project is two self-contained
JavaScript modules. The model exports a plain object. The view exports render and
optional CSS. Do not import third-party packages or relative files into those modules.
The current renderer uses DOM elements and Shadow DOM. No JSX compilation is needed.

- src/core.js exposes definePrototype, start, step, observe and explore.
  Step returns a new graph. Selecting a checkpoint is a step with just a from ID.
  The same action, submitted input and resulting state from the same parent reuse a
  checkpoint unless fork is true. Explore visits distinct states breadth-first
  using one representative input per action. It does not enumerate all field values.
- src/sdk.js mounts a fresh view per checkpoint. UI controls can have local drafts.
  Only model transitions are recorded. Use actions for edits that must persist.
- Local dev stores a graph per model file hash under the project's .laguna directory.
  Changes to model.js start another graph. View edits leave the history intact.
  The CLI and local browser share the same file. The browser checks once per second.
  Use reset only to intentionally replace the current model's saved graph.
- LAGUNA_HOSTED=1 runs a read-only seed server for a demo. Visitors keep their
  changes in browser storage on that origin. CLI commands cannot control hosted tabs.
  HOST and PORT configure the listener. Keep normal dev on loopback.

Only run trusted prototypes. Model code runs as your Node user, and views run as
JavaScript in the browser. Use synthetic data. Exports contain the state and inputs.
