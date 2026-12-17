# Laguna

Laguna is a runtime for prototypes, with first-class support for coding agents.

You describe a flow. Your agent writes a small state model and a view. Laguna runs every
path through it, keeps the state of every step, and shows the result three ways: a map you
can click through, a list of journeys with the design questions they raise, and the same
data as JSON so the agent can inspect, check and change the prototype without a browser.

**[Try five live prototypes in your browser](https://laguna.mohsal.dev/#try)**, with nothing to install.

![The Journeys view lists every checked journey beside the live screen](docs/journeys.png)

## Install

Laguna needs Node.js 22.18 or later and a browser. It has no dependencies.

```sh
npx @mohsalsaleem/laguna help            # run it without installing
npm install -g @mohsalsaleem/laguna      # or install the laguna command
```

The rest of this page writes the command as `laguna`.

## Quick start

```sh
laguna init dinner --template pico   # copy an example you can edit
cd dinner
laguna check                         # scenarios, rules and the rendered controls
laguna atlas                         # map every journey and raise design questions
laguna dev                           # open the workspace
laguna export dinner.html            # one file to share
```

Templates: `starter`, `pico`, `library`, [`documents`](docs/reference.md#actors-external-events-and-virtual-time) (actors, events and time), `operations` (desktop), `alpine` and `react`.

Use [declarative transitions](docs/reference.md#declarative-transitions) to model
what happens after a click, when a condition becomes true or when a deadline arrives.
Laguna keeps intermediate states and explores each named outcome as a separate branch.

## Use it with your coding agent

Add the skill, then describe the flow you want. The skill is one short page; a first build
costs an agent about 1,300 tokens of instructions.

```sh
# Any agent: Cursor, Codex, Copilot, Gemini CLI, opencode
npx skills add https://github.com/mohsalsaleem/laguna --skill laguna
```

```
# Claude Code
/plugin marketplace add mohsalsaleem/laguna
/plugin install laguna@laguna
```

```sh
# Codex
codex plugin marketplace add mohsalsaleem/laguna
codex plugin add laguna@laguna
```

`laguna skill claude` (or `skill codex`) copies a self-contained skill with the runtime
bundled into the current project instead.

> Use Laguna to prototype a neighborhood tool library. Let me reserve a drill, see what happens
> when it is checked out, and try a different pickup date. Give me a playable HTML file.

## Who it is for

- **A designer or product manager** who wants to try a flow, including what happens when a
  card is declined or a request times out, before anyone builds it.
- **A developer working with a coding agent** who wants the agent's prototype to be
  checkable: named scenarios that must pass, rules that must hold on every path, and a
  review step before changes are saved.
- **A reviewer** who receives one file, opens it in a browser with nothing to install,
  clicks through any branch and sends notes back.

A design-tool prototype has screens and links but no state, so it cannot show what a
discount does to a total or what a retry does after a timeout. A generated app has state
but only one path is visible at a time, and nothing tells you which paths were never tried.
Laguna keeps the state and shows all the paths.

![One journey on the map: a declined card recovered with a wallet payment](docs/map.png)

## What you get

| | |
| --- | --- |
| **Journeys and Map** | Every checked scenario and every extra path the explorer found. Step back to any decision and choose differently. |
| **`check`** | Runs the scenarios, verifies rules on every reachable state, and clicks the real controls in a headless browser. |
| **`atlas`** | Explores beyond the scenarios and raises design questions: dead ends, loops, failures with no way to recover. |
| **`synth`** | Finds inputs nobody wrote an example for by watching which branches of the model each input runs. `check --synth` and `atlas --synth` explore them. |
| **Live review** | An agent proposes a change; you compare it with the saved version and approve or send it back. |
| **Feedback** | Reviewers pin notes to screens in the exported file. Import the notes and the paths they explored. |
| **One file** | `export` writes a single offline HTML file with the full scenarios and [WebMCP tools](docs/reference.md#webmcp-in-shared-html). |
| **[Requirements](docs/reference.md#requirements-and-verification)** | Link requirements to scenarios and properties in `spec.json`. Run `laguna coverage` to find gaps and `laguna check --strict` to enforce them. |
| **[Behavioral versioning](docs/reference.md#behavioral-versioning)** | Save approved behavior with `laguna baseline save`. After edits, run `laguna diff` and `laguna check --affected`. |
| **Product tests** | `export DIR --tests` turns the journeys into Playwright tests, so the real product can be checked against the prototype. |

## Words used here

| Word | Meaning |
| --- | --- |
| Checkpoint | One saved state of the prototype, such as `s4`. Every action creates one. |
| Journey | The steps from the start to a checkpoint. Scenarios are journeys that must pass. |
| Map | All checkpoints and how they branch. |
| Atlas | The command that explores the model, lists journeys and raises design questions. |
| Property | A rule the model must satisfy on every path, checked by `check`. |

## Learn more

- [Reference](docs/reference.md): the view kit, exploration, live review, product tests, the agent protocol, TypeScript and React projects.
- [How Laguna works](ARCHITECTURE.md): the core logic, followed through a declined payment.
- [Benchmarks](BENCHMARKS.md) and [authoring cost](AUTHORING.md).
- [Changelog](CHANGELOG.md) and [contributing](CONTRIBUTING.md).

Only run prototypes you trust: model code runs as your user in Node, and views run as
JavaScript in the browser. Laguna is released under the [MIT licence](LICENSE).
