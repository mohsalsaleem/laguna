# Laguna

Laguna is a runtime for prototypes, with first-class support for coding agents.

You describe a flow. Your agent writes a small state model and a view. Laguna runs every
path through it, keeps the state of every step, checks your rules on every reachable state,
and reads the model's own code for inputs nobody thought to try. You get a map you can click
through, a list of journeys with the design questions they raise, and the same data as JSON,
so an agent can inspect, check and change the prototype without a browser.

**[Try six live prototypes in your browser](https://laguna.mohsal.dev/#try)**, with nothing to install.

![The Journeys view lists every checked journey beside the live screen](docs/journeys.png)

## It finds what your tests don't

Encore is a ticket checkout that ships with this repository. Its six scenarios pass. Its three
rules hold on every one of its 28 reachable states. All four of its requirements are covered.
It also has a bug.

```sh
laguna init tickets --template encore && cd tickets
laguna synth
laguna check --synth
```

`synth` runs the model under V8 block coverage and tries values taken from its own source.
In well under a second it finds the string `CREW` in the price function, an input no
scenario or example uses, and sees that it runs a branch nothing else ran. `check --synth`
then searches every state again with that input:

```json
"failed":[{"name":"Total is never negative","kind":"always",
  "steps":[{"action":"seats","input":null},{"action":"lawn","input":null},{"action":"pay","input":{"qty":1,"code":"CREW"}}],
  "title":"Tickets sent","state":{"screen":"paid","tier":"lawn","qty":1,"code":"CREW","total":-2200,"seats":1}}]
```

A $50 crew discount on a $28 ticket, and the three clicks that get there. Nobody wrote a test for it.

The same search needs no tests at all. Delete every scenario from Pico, the food delivery
example, and `synth` still reaches "Outside delivery zone", "Card declined" and "Invalid promo"
from the literals in its payment rules. With Pico's scenarios in place, plain `check` stops
at its 5,000-state budget and calls its rules inconclusive. `check --synth` proves all three
over all 16,695 reachable states in about two seconds.

In a clone of this repository, `npm run tour` runs all of this on fresh copies of the
examples, plus a behavioral diff and a two-person flow with a clock, and prints what it found.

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
laguna synth                         # inputs the examples miss
laguna atlas                         # map every journey and raise design questions
laguna dev                           # open the workspace
laguna export dinner.html            # one file to share
```

Templates: `starter`, `pico`, `encore`, `library`, `documents` (people, events and time),
`operations` (desktop), `alpine` and `react`. [examples/](examples/README.md) says what each one shows.

Run [`laguna gaps`](docs/reference.md#find-missing-behavior) to find untested outcomes,
unresolved waiting states and missing requirement evidence. Use
[`--conformance`](docs/reference.md#compare-screens-and-available-actions) when exporting
Playwright tests to compare each product screen and its available actions with the model.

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

The agent can preview a branching plan in memory, apply it, turn any checkpoint into a
scenario, or propose a change for you to approve in the open workspace, all as JSON through
`laguna agent`.

## What you get

[docs/features.md](docs/features.md) shows every feature with the command and its real output.

| | |
| --- | --- |
| **[Journeys and Map](docs/features.md#the-workspace)** | Every checked scenario and every extra path the explorer found. Step back to any decision and choose differently. |
| **[`check`](docs/features.md#rules-on-every-path)** | Runs the scenarios, proves rules on every reachable state with the shortest path to any violation, and clicks the real controls in a headless browser. |
| **[`ui`](docs/features.md#design-rules-on-the-rendered-ui)** | Measures spacing, alignment, type, color and components in every reachable state, or on product pages, against a design system in `ui.json`. |
| **[`react`](docs/features.md#design-rules-for-react-apps)** | Checks a running React app against the same rules, by component, and names the line to edit. |
| **[`synth`](docs/features.md#synth-inputs-nobody-wrote)** | Finds inputs nobody wrote by watching which branches of the model each input runs. `check`, `atlas` and `coverage` take `--synth`. |
| **[Declarative transitions](docs/features.md#declarative-transitions)** | Model automatic steps and named outcomes. Each intermediate state stays playable. |
| **[Behavioral gaps](docs/features.md#behavioral-gaps)** | Find untested outcomes, missing evidence, and counterexamples. Use `explain` to see the path to a finding. |
| **[`atlas`](docs/features.md#atlas-journeys-nobody-wrote)** | Explores beyond the scenarios, raises design questions about dead ends, loops and recovery, and finds a path to any goal you describe. |
| **[Requirements](docs/features.md#requirements-and-coverage)** | Link requirements to scenarios and rules in `spec.json`. `coverage` finds gaps and `check --strict` enforces them. |
| **[Behavioral versioning](docs/features.md#behavioral-versioning)** | Save approved behavior with `baseline save`. After an edit, `diff` lists every journey it moved and `check --affected` reruns only those. |
| **[People and time](docs/features.md#people-events-and-time)** | Actors, external events and a virtual clock, checked like everything else. |
| **[Live review](docs/features.md#live-review-of-agent-proposals)** | An agent proposes a change; you play the saved and proposed versions side by side and approve or send it back. |
| **[One file](docs/features.md#one-file-to-share)** | `export` writes a single offline HTML file with the whole map, the journeys and [WebMCP tools](docs/features.md#webmcp). |
| **[Feedback](docs/features.md#reviewer-feedback)** | Reviewers pin notes to screens in the exported file. Import the notes and the paths they explored. |
| **[Product tests](docs/features.md#testing-the-real-product)** | `export DIR --tests` turns journeys into Playwright tests. Add `--conformance` to compare the screens and all available actions. |
| **[Native app tests](docs/native/README.md)** | `laguna native DIR` prepares one journey plan for iOS UI tests and Android instrumentation. A project can supply its own journeys independently of a prototype. |

![One journey on the map: a declined card recovered with a wallet payment](docs/map.png)

## Who it is for

- **A designer or product manager** who wants to try a flow, including what happens when a
  card is declined or a request times out, before anyone builds it.
- **A developer working with a coding agent** who wants the agent's prototype to be
  checkable: named scenarios that must pass, rules that must hold on every path, inputs found
  from the code, and a review step before changes are saved.
- **A reviewer** who receives one file, opens it in a browser with nothing to install,
  clicks through any branch and sends notes back.

A design-tool prototype has screens and links but no state, so it cannot show what a
discount does to a total or what a retry does after a timeout. A generated app has state
but only one path is visible at a time, and nothing tells you which paths were never tried.
Laguna keeps the state, shows all the paths, and goes looking for the ones nobody tried.

## Words used here

| Word | Meaning |
| --- | --- |
| Checkpoint | One saved state of the prototype, such as `s4`. Every action creates one. |
| Journey | The steps from the start to a checkpoint. Scenarios are journeys that must pass. |
| Map | All checkpoints and how they branch. |
| Atlas | The command that explores the model, lists journeys and raises design questions. |
| Property | A rule the model must satisfy on every path, checked by `check`. |
| Synthesized input | An input `synth` found in the model's code that no example or scenario uses. |

## Learn more

- [Features](docs/features.md): every feature, with the command and its real output.
- [Examples](examples/README.md): what each template shows and the commands to see it.
- [Reference](docs/reference.md): the view kit, exploration, live review, product tests, the agent protocol, TypeScript and React projects.
- [How Laguna works](ARCHITECTURE.md): the core logic, followed through a declined payment.
- [Benchmarks](BENCHMARKS.md) and [authoring cost](AUTHORING.md).
- [Changelog](CHANGELOG.md) and [contributing](CONTRIBUTING.md).

Only run prototypes you trust: model code runs as your user in Node, and views run as
JavaScript in the browser. Laguna is released under the [MIT licence](LICENSE).
