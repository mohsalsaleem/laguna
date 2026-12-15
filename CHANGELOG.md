# Changelog

## Unreleased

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
