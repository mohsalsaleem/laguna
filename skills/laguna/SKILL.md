---
name: laguna
description: Turn a product idea, feature request, or user journey into an interactive Laguna prototype. Use when asked for a clickable mockup, branching UX flow, playable state map, or changes to an existing Laguna prototype. Build and verify the experience, then deliver a self-contained HTML file.
---

# Laguna

Build a small working prototype a person can click through and branch. Start with three
files: model.js (state and actions), view.js (one screen from state) and scenarios.json
(journeys that must pass). Keep it small. This page is all you need for a first build.
Open a guide page from the index only when its topic comes up. Do not read README.md.

## Command

Run `command -v laguna` once. If it prints a path, use `laguna`. Otherwise, if cli.js sits
next to this file, use `node "$L/cli.js"`, where L is this file's folder. Otherwise use
`npx --yes @mohsalsaleem/laguna`. Use the same choice all session and install nothing globally.
Node.js 22.18+ is required. Output is compact JSON.

## Plan

Before modeling, write requirements and open decisions in optional spec.json ([guide](guide/coverage.md)). Link them to named scenarios or properties.

Name the user, their goal and the one decision worth testing. Pick one complete slice: the
shortest useful path, one real alternative and one recovery (declined, sold out, timed out).
State assumptions in a line and continue. Use synthetic data and simulate services locally.

## Build

    laguna init "$P"        # P: a new folder in the user's workspace, outside this skill
    cd "$P"

Read the project's AGENTS.md (the file contract, about 500 tokens) and replace the starter
content in all three files. For a revision, skip init and edit the existing files; keep the
user's files, exports and .laguna history. A model edit starts a new history. A view edit keeps it.

- Model first. One descriptive title per screen. Expose only actions valid in that state.
  Model errors and retry as states. Give an action `examples` for inputs that change the outcome.
- View second. Prefer the `ui` helpers and a theme over custom CSS ([kit](guide/kit.md)).
  Every visible control must dispatch a model action. No remote assets.
- Scenarios: the main journey, a different outcome and the recovery.
- Add `properties` to the model for rules that must hold on every path ([explore](guide/explore.md)).

## Verify

    laguna coverage         # review missing evidence and decisions
    laguna check --strict   # scenarios, properties and the rendered controls
    laguna atlas            # map journeys; read findings, pending and errors
    laguna export preview.html

Fix every `failed` entry in `check`, including `view.failed` (the view cannot perform a
scenario step), and repeat. `check` cannot judge layout. Look up one checkpoint with
`laguna inspect ID`. Avoid `inspect --all --raw`; it prints every state.

## Deliver

Lead with the HTML file. Add the project folder, two choices to try from the same checkpoint,
your assumptions, what you verified, and what is simulated or untested. Report checked
scenarios and additional journeys separately. A finished exploration is not proof of every path.
Do not publish anything externally unless asked.

## Guide index

| Open | When |
| --- | --- |
| [guide/simulation.md](guide/simulation.md) | Transitions, outcomes, actors, time |
| [guide/kit.md](guide/kit.md) | Writing a view: `ui` helpers, themes, service fixtures |
| [guide/explore.md](guide/explore.md) | Properties, findings, goals, large models, seeding the map |
| [guide/agent.md](guide/agent.md) | `laguna agent`: inspect, preview, apply, capture |
| [guide/review.md](guide/review.md) | Live approval with `dev`, drafts, proposals, reviewer feedback |
| [guide/ui.md](guide/ui.md) | UI spacing, alignment, tokens |
| [guide/tests.md](guide/tests.md) | Journeys as Playwright tests for the product |
| [guide/formats.md](guide/formats.md) | Desktop workspaces, React and TypeScript projects |
