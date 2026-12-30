# Changelog

## Unreleased

- `laguna ui` measures the rendered interface in every reachable state, or on product pages given by URL, and checks it against design rules in `ui.json`: gaps, alignment, tokens, consistency and unknown components. `ui --suggest` drafts the rules from what most screens already do and lists what differs.
- `laguna react URL...` checks a running React app against the same `ui.json`, with parts that name components and props. Failures in a development build give the file and line. `expectUI(page)` from `@mohsalsaleem/laguna/react/test` runs the rules inside a browser test, and `register` from `@mohsalsaleem/laguna/react` keeps components recognizable in minified builds.
- `laguna react --suggest` names the components an app reuses, counts each place in the code once and drops rules that do not hold. `--accept` records existing violations so later runs fail only on new ones. `--storage` measures pages behind a login.
- A project's `ui.json` can extend a design system file shared by many products. The Encore example includes one.
- Fix `laguna skill`, which installed a copy that failed to start because the native runner was missing.
- Compile current product journeys or existing test exports with `laguna native DIR`. Swift and Kotlin runners check the same screen, action and field expectations through app-owned test bindings.

## 0.10.0

- Declare guarded transitions that run on actions, external events, conditions, state entry, or clock deadlines. Laguna keeps intermediate checkpoints and explores named outcomes as separate branches.
- `laguna synth` follows automatic transitions and named outcomes when looking for inputs that reach new behavior.
- `laguna gaps` reports counterexamples, untested outcomes, unresolved waiting states, and missing evidence. `laguna explain ID` shows how to reach a finding. Use `check --gaps --strict` to enforce the evidence checks in CI.
- `laguna export DIR --tests --conformance` adds Playwright checks for the screen and its full set of available actions at the start and after each settled step. Product bindings can supply the expected screen and action IDs.

## 0.9.0

- `laguna synth` finds action inputs the examples miss. It runs the model under V8 block coverage, mutates input fields with literals from the model source and boundary values, and keeps inputs that run a new branch or reach a new screen. `check --synth` and `atlas --synth` explore them too. With no scenarios, Pico reaches its three failure screens and proves its recovery rule.
- Save approved behavior with `laguna baseline save`, compare with `laguna diff --against REF`, and rerun affected journeys with `laguna check --affected`.
- Simulations can switch actors, deliver external events, and advance a virtual clock. Scenarios can check action availability and state at each step.
- Link requirements and open decisions to scenario and property evidence in `spec.json`. The CLI and HTML export report coverage, and `check --strict` fails on incomplete evidence.
- Shared HTML embeds scenarios and exposes offline WebMCP tools for operating the prototype, running checks, and reading results.
- At overview scale, the map groups checkpoints using an indexed layout. A worker runs supported model transitions in isolation.
- On the Laguna website's own demos, the logo in the workspace goes back to the landing page. Everywhere else it is not a link.
- The website lists six live prototypes, including the new Encore example.
- Encore is a ticket checkout whose scenarios, rules and requirements all pass while it still lets a discount code push the total below zero. `laguna synth` finds the code and `check --synth` returns the three steps that reach a negative total. `laguna init --template encore` copies the example.
- `docs/features.md` describes every feature with the command that uses it and real output, and `examples/README.md` says what each template shows.
- The README opens with what Laguna finds that tests miss, using Encore and Pico.
- `npm run tour` runs synth, the rule check, coverage, a behavioral diff and a two-person flow on fresh copies of the examples and prints the results. A test checks that the tour still finds what it says it finds, and another, when a browser is present, runs `check` on every template.

## 0.8.0

- The workspace has one visual vocabulary. It uses the system interface font in place of Arial, one blue for selection and primary actions, amber for design review, and the same borders, radii, focus rings and hover states on every button, field and menu.
- Text fields, the journey filter and the JSON inputs in Inspect share one style, with a visible focus ring.
- The help dialog is a short list of what you can do, and the Inspect panel has quieter section labels.
- The website is rebuilt around a live graph of the Pico example and a terminal showing real agent commands.
- The README, website and package descriptions describe Laguna as a prototype runtime with first-class agent support.

## 0.7.0

- Zoomed out below 16%, the map switches to a compact layout of small label cards, one line
  per checkpoint. A map of hundreds of checkpoints now fits the window as a readable tree.
  Zooming in returns to full screens with the same checkpoint under the pointer.
- The map has an overview in the corner once it no longer fits the window. It shows every
  checkpoint, the selected journey, the active checkpoint and the current view. Click or drag
  it to move.
- Zoomed out, groups of cards get a readable label with the screen name and a count. Click a
  label to zoom to that group.

## 0.6.0

- `laguna export DIR --tests [--all]` writes the journeys as Playwright tests with an
  editable bindings file, so a real product can be tested against the prototype.
- Controls made with `button()` carry `data-laguna-input`. Pico and Alpine name their form fields.
- The skill installs through the `skills` CLI and the Claude Code and Codex plugin marketplaces,
  and lives in `skills/laguna/`.
- The README is shorter; detail moved to docs/reference.md. BENCHMARKS.md reports current numbers only.

## 0.5.1

- The Map can be dragged from any part of a card that is not a control. Dragging no longer
  selects text or starts the browser's own drag of selected text.
- The package homepage is https://laguna.mohsal.dev.

## 0.5.0

- `inspect --all` lists each checkpoint's ID, parent, action, input and title. Add `--raw`
  for the full saved graph with every state. This changes the output shape.
- JSON output is indented in a terminal and one line when piped.
- SKILL.md is a short page that indexes five pages in `guide/`. An agent's first build needs
  about 1,300 tokens of instructions, down from about 11,000. `laguna skill` no longer copies
  README.md.
- Agents use the global `laguna` command and fall back to the bundled `cli.js`.
- `init --template pico` includes its sample agent requests.
- Fixed `check` failing on Linux when the browser's temporary profile could not be removed.
- Fixed a garbled instruction in SKILL.md.

## 0.4.0

First public release.

- `check` clicks the rendered controls for every scenario step in headless Chrome, Chromium
  or Edge, and verifies model `properties` with a shortest path to each violation.
- Exports have a Feedback panel. `laguna feedback FILE` imports a reviewer's notes and the
  paths they explored.
- The saved graph is an append-only log. A running `dev` server answers CLI commands and
  agent requests for its project.
- The design review reads graph shape and declared properties instead of English wording.
- The CLI has twelve commands. `goal`, `audit`, `coverage`, `fork`, `diff`, `map`, `doctor`
  and others became flags of `atlas`, `act`, `inspect` and `check`.
- Removed the template registry and the `add` command. Use `init DIR --template NAME`.
- Kits no longer include illustrations. `ui.art` and `ui.routeMap` were removed.
- Saved reviews and the API say `journeys` where they said `routes`.
