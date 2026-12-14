# Laguna

Build an interactive prototype with an agent, then explore its branches yourself.
Node.js 22+ and a modern browser are sufficient. There are no packages to install.

[Walk through the core logic](ARCHITECTURE.md) using Pico’s declined payment flow.

## Private npx preview

Version 0.1.0 is distributed as a private tarball. Use the actual path to the archive.
No registry login, global install or package download is required with the local file.

```sh
npx --offline --yes ./laguna-prototype-0.1.0.tgz list
npx --offline --yes ./laguna-prototype-0.1.0.tgz add pico dinner
npx --offline --yes ./laguna-prototype-0.1.0.tgz export dinner.html --project dinner
```

Open dinner.html. The export includes the explored graph. For a live session, run
`atlas --project dinner` then `dev --project dinner` using the same npx prefix.
To start your own idea, run `init my-app` or `init my-app --template library`.
For a development checkout, substitute `node cli.js` for the npx prefix.

Run `skill codex` or `skill claude` from a destination project to copy a self-contained
skill into .agents/skills/laguna or .claude/skills/laguna. Existing directories are preserved.
For other agents, point to SKILL.md in the checkout.

### Registry

Laguna follows shadcn's source distribution pattern. Templates become ordinary files that
you own and edit. The built-in catalog works offline. The following commands build JSON
for static hosting and copy a template from an item file.

```sh
node cli.js registry build ./r
node cli.js add ./r/pico.json ./lunch
node cli.js registry build ./my-registry --project ./lunch --name lunch
```

The output includes a registry.json index and self-contained registry:block items with
registry:file entries. Laguna reads only its own three-file subset of this format
(model.js, view.js, scenarios.json). Arbitrary shadcn components, npm dependencies,
hooks and custom target paths are unsupported. It generates its own package.json and
agent guidance. The build command writes files locally. Hosting is a separate step.

`add` accepts a built-in name, local item JSON, or direct HTTPS item URL without redirects.
Review copied JavaScript before running it. Installation copies text. Model execution and
checks run trusted code under your account. Make sure an item contains no sensitive data
before sharing it.

## Use the Laguna skill

Keep this entire folder together. The skill bundles the CLI, runtime, templates and examples. Tests live in the repository.
Give a coding agent with filesystem and shell access this folder and Node.js 22 or newer.

| Agent | Project setup |
| --- | --- |
| Codex | Put the folder at `.agents/skills/laguna/` and invoke `$laguna`. |
| Claude Code | Put the folder at `.claude/skills/laguna/` and invoke `/laguna`. |
| Other coding agents | Point the agent to `laguna/SKILL.md` and ask it to follow the instructions. |

For example, from the destination project, if you have access to the private repository:

```sh
git clone --single-branch --branch laguna https://github.com/mohsalsaleem/mockup-maps.git .agents/skills/laguna
```

Alternatively, extract the ZIP and place its laguna folder in the chosen directory.
Check that SKILL.md and cli.js sit directly inside that folder. Start a fresh agent session
if the skill list does not refresh. No global installation is required.

> Use Laguna to prototype a neighborhood tool library. Let me reserve a drill, see what happens
> when it is checked out, and try a different pickup date. Give me a playable HTML file.

Try the bundled library example from the skill directory:

```sh
node cli.js check --project examples/library
node cli.js export library-demo.html --project examples/library
```

The check command replays scenarios.json from a clean initial state for each case. It checks
the seed, expected state fields and view exports without changing the saved graph. It does
not click rendered controls. Use a browser for that last check.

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

To do it manually, run these from the Laguna folder. Replace the two example modules and scenarios.json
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

Read starter/AGENTS.md for the authoring contract. Each project uses two self-contained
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

## Prepopulate the journey map

```sh
node cli.js atlas --project examples/pico
node cli.js dev --project examples/pico
node cli.js export pico-review.html --project examples/pico
```

The **Journeys** tab opens with a searchable list and step timeline. Selecting a journey jumps
to its outcome. Select any step to play that checkpoint. View journey on map isolates its cards.
Map → All branches fits the full tree. Click a heading to zoom to a checkpoint.

HTML export builds this review automatically. Use `export file.html --raw` to skip expansion.
For a local server, atlas adds the review to the project history, retaining forks and the current
selection. Run it again after changing scenarios or adding your own branches. Use a copy if you
want to keep local history separate. The review is a snapshot of the last exploration.

Named paths are replayed from the root and checked against scenarios.json. Additional paths
include uncovered leaf branches, including existing manual branches. They are not assertions.
The explorer walks breadth-first, trying each action's input and optional examples array once
per state, action ID and distinct JSON input. An optional model explorationKey(state) groups
equivalent states. Pico groups by screen and distinguishes kitchens on menus and substitutions.
The same action and input can therefore be skipped on other bags or addresses. Include explicit
scenarios for important combinations. The view receives nextStep with the following action and
input when available in a selected path. This can prefill controls without changing state.

The default budget is 150 extra attempts, adjustable with `atlas 300` up to 500. Named paths
are always replayed. A pending count covers known attempts left in the queue, excluding unknown
descendants. The coverage summary reports rejected attempts and grouping. Free text, unbounded
loops and unprovided inputs are outside this finite review.
