# What Laguna can do

Every feature, the command that uses it and what it prints. The output on this page is real:
it comes from the examples in this repository, trimmed where marked with `…`. Run
`npm run tour` in a checkout to see the headline results produced on your own machine.

The [reference](reference.md) has the full detail for each feature. This page is the map.

- [The model](#the-model)
- [Declarative transitions](#declarative-transitions)
- [Checkpoints and branches](#checkpoints-and-branches)
- [The workspace](#the-workspace)
- [Scenarios](#scenarios)
- [Rules on every path](#rules-on-every-path)
- [The rendered-control check](#the-rendered-control-check)
- [Design rules on the rendered UI](#design-rules-on-the-rendered-ui)
- [Design rules for React apps](#design-rules-for-react-apps)
- [Atlas: journeys nobody wrote](#atlas-journeys-nobody-wrote)
- [Design questions](#design-questions)
- [Goals](#goals)
- [Synth: inputs nobody wrote](#synth-inputs-nobody-wrote)
- [Behavioral gaps](#behavioral-gaps)
- [Requirements and coverage](#requirements-and-coverage)
- [Behavioral versioning](#behavioral-versioning)
- [People, events and time](#people-events-and-time)
- [Working with a coding agent](#working-with-a-coding-agent)
- [Live review of agent proposals](#live-review-of-agent-proposals)
- [One file to share](#one-file-to-share)
- [Reviewer feedback](#reviewer-feedback)
- [WebMCP](#webmcp)
- [Testing the real product](#testing-the-real-product)
- [View kits and service fixtures](#view-kits-and-service-fixtures)
- [TypeScript and React](#typescript-and-react)
- [Embedding the engine](#embedding-the-engine)
- [Hosted demos](#hosted-demos)
- [Speed and size](#speed-and-size)
- [What it does not do](#what-it-does-not-do)

## The model

A prototype is three files. `model.js` holds the state and the actions available in each
state. `view.js` draws one screen from a state. `scenarios.json` lists journeys that must
pass. There is no router, no store and no build step.

```js
// examples/encore/model.js, abridged
case 'checkout': return {
  pay: {label: 'Pay', input: {qty: 1, code: ''}, run(state, {qty, code}) {
    if (!Number.isInteger(qty) || qty < 1 || qty > 8) throw Error('Choose 1 to 8 tickets')
    …
    return {...state, screen: 'paid', qty, code: clean, seats: qty, total: price(state.tier, qty, clean)}
  }},
  back: {label: 'Change seats', run: s => ({...s, screen: 'seats', tier: null})}
}
```

Because actions are pure functions of state and input, Laguna can run any of them from any
state, as often as it likes, without a server. Everything else on this page follows from that.

```sh
laguna init tickets --template encore   # starter, pico, encore, library, documents, operations, alpine, react
```

## Declarative transitions

A model can declare what happens when a person acts, an event arrives, a condition
becomes true, a state is entered, or the clock reaches a deadline. Laguna records
each automatic step as a checkpoint and settles the chain before checking a
scenario step. A named outcome pauses the chain so each result can be explored
as its own branch.

In the [document sync example](reference.md#declarative-transitions), saving queues
a draft, an automatic transition starts syncing, and `laguna outcome offline`
chooses the offline result. Reconnecting starts a new attempt. Inspect shows
which rule created each checkpoint, and Atlas reports which rules ran during
exploration.

## Checkpoints and branches

Every action creates a checkpoint: a saved state with its parent, action and input. Nothing is
overwritten. Going back and choosing differently creates a sibling branch, and both stay playable.

```sh
laguna act pizza --from s1
laguna inspect s1 --diff s2
```

```json
{"from":"s1","to":"s2",
 "changed":[{"field":"screen","before":"home","after":"menu"},{"field":"shop","before":null,"after":{"name":"Ciao Roma",…}}],
 "added":["first","second","special","home"],
 "removed":["pizza","burger","ramen"]}
```

`act … --fork` forces a new branch for a transition that already exists. `restore ID` selects a
checkpoint, `inspect --all` lists the tree, and `reset` starts the history again. The history is
an append-only log under `.laguna/`, kept per model version, so editing the view keeps it and
editing the model starts a new one.

## The workspace

`laguna dev` opens the workspace in a browser.

- **Play** shows one live screen. Click through it like the real thing.
- **Map** shows every checkpoint as a live screen in a tree. Drag, zoom, press F to fit. Below 16%
  zoom it turns into a compact tree of labels, so hundreds of checkpoints fit the window, with an
  overview in the corner.
- **Journeys** lists every checked scenario and every extra path the explorer found, with a step
  timeline. Select a step to play from there.
- **Inspect** shows the state and actions of a checkpoint, lets you edit an input as JSON and fork.
  **Pick element** copies a screen element's context for an agent.

The CLI and the browser share one file. An agent's `act` from a terminal appears in the open
workspace within about 80 ms, at 100 or 100,000 checkpoints.

## Scenarios

A scenario is a named journey from the start with expected fields at the end. Steps can assert
along the way: fields, the screen title, which actions are available or unavailable, and fields
that must not change.

```json
{"name":"Unknown code, then pay","steps":[
  {"action":"seats"},{"action":"lawn"},
  {"action":"pay","input":{"qty":2,"code":"SPRING"},"expectScreen":"Code not recognized","expectUnchanged":["tier"]},
  {"action":"clear"},{"action":"pay","input":{"qty":2,"code":""}}],
 "expect":{"screen":"paid","code":"","total":5600}}
```

```sh
laguna check --model
```

```json
{"name":"Encore · Tickets","passed":["Two lawn tickets","Floor sold out, balcony instead","Student discount",
 "Group of six","Unknown code, then pay","Refund"],"failed":[],
 "properties":{"passed":["Total is never negative","Paid orders have seats","A rejected code can still be paid"],
  "states":28,"complete":true},"status":"passed"}
```

## Rules on every path

`properties` in the model are rules the prototype must keep everywhere. `check` searches every
reachable state, not only the scenarios, and returns the shortest path to any state that breaks one.

There are two kinds. A plain function must hold in every state. A `{when, reach}` pair is a
recovery rule: from every state where `when` holds, some path must reach a state where `reach` holds.

```js
properties: {
  'Total is never negative': s => s.total >= 0,
  'A declined card can still be paid': {when: s => s.screen === 'declined', reach: s => s.screen === 'placed'}
}
```

Each rule ends as `passed`, `failed` (with the path), `inconclusive` (the state budget ran out
before the search finished) or `unexercised` (a recovery rule whose trigger was never reached).
The default budget is 5,000 states; `--limit N` changes it. Margin, the shared-notes example,
proves five rules over all 156 of its states. Pico has more states than the default budget, and
says so:

```json
"properties":{"passed":[],"inconclusive":["Total is never negative","A declined card can still be paid",
 "Checkout always has something in the bag"],"limit":5000,"states":5000,"complete":false}
```

[Synth](#synth-inputs-nobody-wrote) is how Pico gets from there to proved.

## The rendered-control check

A model can be right while the view cannot perform it: a button that is missing, or a form that
sends `latte` where the scenario expects `Latte`. Without `--model`, `check` opens each scenario
in headless Chrome, Chromium or Edge and performs every step by clicking the rendered controls and
filling the form fields, then compares what the view sent with what the scenario expects. Here is
the coffee starter with its Back button removed:

```json
"view":{"passed":1,"failed":[{"name":"Start again","step":2,"action":"back",
  "reason":"No control in the rendered view sends this action"}]}
```

`check --strict` also fails on skipped browser checks, inconclusive rules, unexercised recovery
rules, missing requirement evidence and unanswered decisions. Use it in CI.

## Design rules on the rendered UI

A screen can do the right thing and still look wrong. `laguna ui` renders every reachable state
in headless Chrome, measures it, and compares it with the rules in `ui.json`. Encore's says the
line under a title sits 8px below it. Change that margin to 12px and every scenario still passes:

```json
{"rule":"title-lead","note":"The line under a title belongs to it","at":"main > h2","text":"Night Swim · live",
  "to":"main > p","actual":12,"expected":8,"screens":["Night Swim · live","Choose seats",…],"states":16,"steps":[]}
```

Rules cover gaps, alignment, allowed tokens, values that must match across screens, and
components the design system does not know. A product's `ui.json` can extend a shared one.

```sh
laguna ui                                 # the prototype, every reachable state
laguna ui --suggest                       # draft rules from what most screens do, list what differs
laguna ui http://localhost:3000/billing   # a product page, against the same rules
```

`--suggest` needs no spec. On Pico it reports that dish names are weight 900 while the same bold
text is 700 on other screens. The [spec format](../skills/laguna/guide/ui.md) is one page.

Measurements use a fixed viewport with animation off, so repeated runs on one machine agree.
Another machine's fonts can wrap text differently. The rules hold only what they state: `ui`
does not judge whether a design is good. By default it measures up to 500 states and reports
`inconclusive` when there are more, so raise `--limit` for a complete run. `check` does not run it.

## Design rules for React apps

`laguna react` checks a running React app. It needs no model. A part can name a component:

```json
{"parts": {"title": {"component": "Title"}, "lead": {"component": "Lead"}, "button": "button",
           "Button": {"component": "Button"}},
 "rules": [{"id": "title-lead", "gap": ["title", "lead"], "is": 8},
           {"id": "button", "style": "Button", "is": {"height": 40}},
           {"id": "known", "known": "button", "as": ["Button"]}]}
```

```sh
laguna react http://localhost:5173/team            # check pages of the running app
laguna react http://localhost:5173/ … --suggest    # draft rules from what the pages do now
laguna react http://localhost:5173/ … --accept     # record today's violations, fail only on new ones
```

`--suggest` finds the components your app reuses, ignores the ones inside packages, and counts each
place in the code once, however many pages show it. It then checks its own draft and drops rules
that do not hold. Nothing is written: save the parts you agree with as `ui.json`.

`--accept` writes `ui.accepted.json`. Violations are recorded by file rather than line, so moving
code does not bring them back, and one more copy of an accepted mistake still fails.

Pages behind a login need a Playwright storage state: `--storage state.json`. A page that redirects
or fails to load is listed, and the run is `inconclusive` rather than `passed`.

A failure in a development build names the component and the line that used it:

```json
{"rule":"button","at":"main > button:nth-of-type(1)","text":"Invite","component":"Button",
  "source":"src/Team.tsx:7","property":"height","actual":36,"expected":40,"screens":["/team"],"states":1}
```

To check states behind a click, add one line to a Playwright test that already gets there:

```js
import {expectUI} from '@mohsalsaleem/laguna/react/test'
await expectUI(page)   // reads ui.json, throws with every broken rule
```

Development builds need no setup. A minified build shortens component names, so register them once
in the app: `import {register} from '@mohsalsaleem/laguna/react'`, then `register({Title, Lead, Button})`.

React has no public API for this. Laguna reads its internal tree, and tests cover React 18 and 19.
Server Components are matched only in development builds. Use a CSS selector for them elsewhere.

## Atlas: journeys nobody wrote

`atlas` replays the scenarios into one tree and then explores breadth-first from every state,
trying each action's default input and its `examples`. Everything it finds becomes playable.

```sh
laguna atlas
```

```json
{"journeys":36,"checked":18,"checkpoints":75,"screens":20,"transitions":60,"pending":0,"errors":[],
 "byTitle":{"Nearby restaurants":8,"Your bag":12,"Checkout":11,"Card declined":3,…}}
```

Pico's 18 scenarios become 36 journeys over 75 checkpoints. `atlas 500` raises the budget from
150 extra attempts to 500. `--dry` reports without saving. An optional `explorationKey(state)` in
the model tells the explorer which states count as the same.

## Design questions

From the shape of the explored graph, without reading any wording, atlas and `audit` raise
questions about dead ends, loops, regions with no way back, rejected inputs and recovery.

```sh
laguna audit
```

```json
[{"at":"s28","kind":"recovery","question":"At “Card declined”, “A declined card can still be paid” holds through “Switch to wallet”. Does that path keep people’s progress?"},
 {"at":"s25","kind":"recovery","question":"“Place order” can end at “Invalid promo” or “Order received”. From “Invalid promo”, can people recover without losing progress?"}]
```

Each question names a checkpoint. Open it in the workspace and the question is on screen.

## Goals

Describe an outcome as a few fields and atlas finds the path to it.

```sh
laguna atlas --goal '{"screen":"placed","card":"Wallet","code":"PICO5"}' --name "Pay by Wallet"
```

```json
"goal":{"request":{"name":"Pay by Wallet","expect":{"screen":"placed","card":"Wallet","code":"PICO5"}},
 "status":"found","at":"s70","path":["s1","s2","s3","s5","s28","s29","s70"],"steps":6}
```

`--from ID` starts the search at a checkpoint. A goal that is not found reports `limited` or
`unseen`, which are not proofs that the outcome is impossible. The goal travels with HTML exports.

## Synth: inputs nobody wrote

Every search above tries only the inputs someone wrote. `laguna synth` finds the rest. It runs the
model under V8 block coverage, mutates one input field at a time with values taken from the model's
own source (string and number literals, numbers next to each limit, strings one past each length
limit, case and whitespace variants, values seen in states and scenarios), and keeps any input
that runs a block of the model no earlier input ran, or reaches a new screen.

Encore is a ticket checkout. All six scenarios pass, all three rules hold on all 28 states and
every requirement is covered. Then:

```sh
laguna synth
```

```json
{"runs":156,"states":32,"ms":253,"complete":true,
 "coverage":{"blocks":25,"author":20,"synthesized":21},
 "discoveries":[{"action":"pay","set":[{"path":["code"],"value":"CREW"}],"input":{"qty":1,"code":"CREW"},
   "at":"Checkout","outcome":"Tickets sent","reasons":["branch"],"steps":[…]}],
 "rejections":[{"action":"pay","input":{"qty":0,"code":""},"message":"Choose 1 to 8 tickets",…},
   {"action":"pay","input":{"qty":1,"code":"Night Swim · live"},"message":"Codes are up to 12 characters",…}]}
```

It found `CREW` in the price function, a code no scenario or example uses.
`rejections` shows the inputs the model refuses, so the view knows what it must never send. Now
the rule search runs over the synthesized inputs too:

```sh
laguna check --synth
```

```json
"properties":{"failed":[{"name":"Total is never negative",
  "steps":[{"action":"seats"},{"action":"lawn"},{"action":"pay","input":{"qty":1,"code":"CREW"}}],
  "title":"Tickets sent","state":{"screen":"paid","tier":"lawn","qty":1,"code":"CREW","total":-2200,"seats":1}}]},
"status":"failed","synthesized":1
```

A $50 crew discount on a $28 lawn ticket. Three clicks, found in well under a second, from the code alone.

It works without any examples at all. Delete every Pico scenario and synth still reaches
"Outside delivery zone", "Card declined" and "Invalid promo" from the literals in the payment rules.
With Pico's scenarios in place, `check --synth` raises the state budget to 100,000 and proves all
three rules over all 16,695 states in about two seconds, where plain `check` stopped at 5,000.

`atlas --synth`, `coverage --synth` and `audit --synth` use the same inputs. Results are saved in
`.laguna/synth.json` for the current model version and reused until the model changes.
`laguna synth 20000 --seconds 60` gives the search more room.

## Behavioral gaps

In a fresh Encore project, run the gap check and explain its failure.

```sh
laguna gaps --synth
laguna explain GAP-5fcfb54fa3b7 --synth
```

The explanation reports `seats → lawn → pay` and the failing state, where one
lawn ticket with code `CREW` produces a total of `-2200` cents. Gap reports also
flag untested named outcomes, missing requirement evidence, and potential omissions
such as waiting states with no sampled exit. `laguna check --gaps --strict` treats
incomplete evidence as a failure in CI. [Gap types and search limits](reference.md#find-missing-behavior)

## Requirements and coverage

An optional `spec.json` links requirements to the scenarios and rules that demonstrate them, and
records open product decisions.

```json
{"requirements":[{"id":"ENC-02","description":"Discounts lower the price but never below zero.",
  "scenarios":["Student discount","Group of six"],"properties":["Total is never negative"]}, …],
 "decisions":[{"id":"D-01","question":"Do discounts stack?","answer":"Student and group discounts stack. Only one code applies."}]}
```

```sh
laguna coverage           # Encore: 4 of 4 covered
laguna coverage --synth   # Encore: ENC-02 failed
```

A requirement is covered when it has at least one linked check and all of them pass. A decision
without an answer counts as open, and `--strict` fails on it.

## Behavioral versioning

Save the approved behavior next to the code, then see exactly which journeys an edit moves.

```sh
laguna baseline save --limit 50000
# change PICO5 from $5 off to $6 off
laguna diff
```

```json
{"status":"failed",
 "regressions":[{"kind":"scenario","id":"Correct address with promo intact",
   "reason":"Correct address with promo intact: expected total = 1400, got 1300"}, … 6 in all],
 "paths":[{"fields":[{"field":"total","before":1400,"after":1300}],"before":"Outside delivery zone",
   "path":[{"action":"pizza"},{"action":"first"},{"action":"checkout"},
     {"action":"pay","input":{"card":"Visa","code":"PICO5","address":"Beach"}}]}, …]}
```

`laguna.baseline.json` is plain text for review and Git. `diff --against main` compares with the
baseline committed on another revision without running its code. `check --affected` runs only the
scenarios an edit touches, in the browser too. `baseline save --replace` approves a change.
Saving needs conclusive checks, which is why Pico needs a budget above its 5,902 states here.

## People, events and time

A model can declare `actors`, external `events` and a `clock`. The same checks then cover who did
what and when.

```sh
laguna init notes --template documents
laguna act invite --actor Alice
laguna actor Bob
laguna act accept
laguna event remoteEdit
laguna advance 1d
```

```json
{"id":"s5","parent":"s4","action":"@advance","label":"Advance 86400000ms","input":86400000,
 "state":{"actor":"Bob","now":86400000,"access":"shared","owner":"Alice",…},"title":"Editor workspace"}
```

Rules such as "Only owners can revoke" and "Expired links cannot be accepted" are checked in
every reachable state, whoever acts, with each event and each timer. Scenario steps can switch actor, deliver
an event or advance time, and assert actions that must not be available to that person. The
workspace's **Simulate** menu does the same by hand. `atlas 500` maps Margin into 257 journeys.

## Working with a coding agent

Install the skill and describe the flow. The skill is one short page, about 1,300 tokens for a
first build, and opens its guide pages only when a topic comes up.

```sh
npx skills add https://github.com/mohsalsaleem/laguna --skill laguna   # Cursor, Codex, Copilot, Gemini CLI, opencode
laguna skill claude                                                   # or copy it, runtime included, into this project
```

Claude Code and Codex also install it from their plugin marketplaces. Every command prints compact
JSON, so an agent can drive and check the prototype without a browser. `laguna agent` reads one
JSON request per line:

```jsonl
{"op":"preview","steps":[{"from":"s1","action":"pizza"},{"action":"first"},{"action":"checkout"},
  {"action":"pay","input":{"address":"Home","card":"Debit","code":"PICO5"},"as":"declined","expect":{"screen":"declined"}},
  {"from":"$declined","action":"wallet"},
  {"action":"pay","input":{"address":"Home","card":"Wallet","code":"PICO5"},"expect":{"screen":"placed","total":1400}}]}
```

```json
{"ok":true,"op":"preview","saved":false,"trace":[…,
  {"id":"s30","from":"s5","action":"pay","title":"Card declined","changed":["screen","card","code","total"]},
  {"id":"s31","from":"s30","action":"wallet","title":"Checkout","changed":["screen","card"]},
  {"id":"s32","from":"s31","action":"pay","title":"Order received","changed":["screen"]}],
 "aliases":{"declined":"s30"},"revision":"ee9929e0…"}
```

`preview` runs a plan in memory. `apply` with the returned `revision` saves it, and refuses if the
model, history or scenarios changed in between. `capture` turns any checkpoint into a scenario:

```json
{"ok":true,"op":"capture","scenario":{"name":"Declined card","steps":[{"action":"pizza"},{"action":"first"},
 {"action":"checkout"},{"action":"pay","input":{"card":"Debit","code":"PICO5","address":"Home"}}],
 "expect":{"screen":"declined","card":"Debit","total":1400}}}
```

Other operations: `inspect`, `context` (one checkpoint, chosen fields), `check`, `coverage`,
`diff`, `atlas`, `requirements`, `draft`, `propose` and `feedback`. `{"op":"help"}` lists them.

## Live review of agent proposals

An agent can propose a change instead of making it. With `laguna dev` open, the reviewer clicks
**Review proposal** and sees the saved branch and the proposed one side by side, each playable,
with the state changes at every step.

```sh
laguna agent propose.json
```

```json
{"ok":true,"op":"propose","trace":[…,{"id":"s77","from":"s76","action":"pay","title":"Card declined",…},
  {"id":"s78","from":"s77","action":"wallet","title":"Checkout",…},{"id":"s79","from":"s78","action":"pay","title":"Order received",…}]}
```

**Approve proposal** saves it. **Request changes** sends a note back, which the agent reads with
`{"op":"feedback"}`. For changes to the code itself, the agent edits a private draft copy of the
three files (`{"op":"draft"}`) and proposes it; approval installs the files and backs up the old ones.

## One file to share

```sh
laguna export pico.html
```

One offline HTML file, about 240 KB for Pico: the model, the view, the full map, every journey,
the design questions, the last goal, the requirements and coverage, and the Feedback panel. It
needs no install and no server. `--raw` skips exploration. `--sandbox` wraps it in an
opaque-origin iframe with network restrictions.

## Reviewer feedback

A reviewer opens the file, plays it, and pins notes to screens. They copy or download the notes
and send them back.

```sh
laguna feedback laguna-feedback.json
pbpaste | laguna feedback -
```

Each note is replayed against today's model and shows the screen it applies to now, or `stale` if
that path no longer exists. Paths the reviewer explored that were not on the map come back as
branches in the saved graph.

## WebMCP

In a browser that exposes `navigator.modelContext`, an exported file registers tools so an agent
in the browser can drive the prototype the person is looking at: `laguna_get_spec`,
`laguna_get_coverage`, `laguna_list`, `laguna_inspect`, `laguna_restore`, `laguna_act` and
`laguna_run_scenario`. Models with people or time add `laguna_get_actors`, `laguna_switch_actor`,
`laguna_emit_event` and `laguna_advance_time`. Tools and clicks share one session.

## Testing the real product

The prototype becomes the test oracle for the product built from it.

```sh
laguna export tests --tests --all
```

```json
{"wrote":"tests","journeys":36,"checked":18,"additional":18,"steps":202,"bindings":"created",
 "run":"npx playwright test (needs @playwright/test). Set LAGUNA_URL to test a product instead of prototype.html."}
```

That writes one Playwright test per journey, a runner, the journeys as plain JSON, a
`prototype.html` the tests pass against as generated, and `laguna.bindings.mjs`, where you map
each action and field to the product's UI. Controls made with Laguna's `button()` carry
`data-laguna-action` and `data-laguna-input`, so a product built from the same components needs
fewer bindings. `--strict` fails on any asserted field the bindings cannot verify.

Add `--conformance` when exporting to check the initial screen and every settled
step for the expected title and set of visible, enabled actions. A mismatch
reports the journey and step, along with missing or unexpected actions. Use the
`screen` and `actionIds` bindings when the product uses different titles or
control markers. [Conformance reference](reference.md#compare-screens-and-available-actions)

## View kits and service fixtures

Views get a `ui` component library with two themes, `shop` for phone flows and `desk` for
workspaces, and tokens for accent, paper, ink, radius and the rest. `viewport: 'desktop'` in the
model gives 1280 × 800 map cards.

Models get deterministic stand-ins for services. `services.payment(input, rules)` returns an
outcome such as declined, outside the delivery zone or invalid promo. `services.request(response)`
returns ok, denied or timeout. `effect(label, outcomes, reducer)` declares named outcomes that the
explorer tries one by one. Failures become states you can see on the map, not exceptions.

## TypeScript and React

```sh
laguna init cinema --template react
npm install --prefix cinema
laguna check --project cinema
```

`model.ts` and `view.tsx` with local imports and lazy screens. Laguna's own project compiler
transpiles them and follows imports, and the export still ships as one offline file.

## Embedding the engine

```js
import {definePrototype, start, step, observe, explore} from '@mohsalsaleem/laguna'
import {author, inspectForAgent, captureScenario} from '@mohsalsaleem/laguna/agent'
```

`step` returns a new graph and never mutates. `@mohsalsaleem/laguna/sdk` mounts views and
`@mohsalsaleem/laguna/atlas` runs exploration in your own process.

## Hosted demos

`LAGUNA_HOSTED=1 laguna dev` serves a read-only seed of a project. Each visitor's changes stay in
their own browser, and no visitor can change the project. `HOST` and `PORT` set the listener.

## Speed and size

From [BENCHMARKS.md](../BENCHMARKS.md), measured on version 0.5.1 on an Apple M2 Max:

| | |
| --- | ---: |
| `check --model` on Pico, process start to exit | 128 ms |
| Explore Pico in process | 4.8 ms |
| Map layout for 100,000 checkpoints | 28 ms |
| An agent's edit reaching an open workspace, 100,000 checkpoints | 83 ms |
| npm package | 157 KB, no dependencies |

## What it does not do

- It explores the inputs it is given or can derive from the model. A complete search is complete
  over those inputs, not over every possible value. Synth only tries values of the kind each field
  already has.
- Design questions come from the graph's shape. They cannot judge layout (state those rules in `ui.json`), accessibility, wording
  or real user behavior.
- Models run in Node as your user and views run as JavaScript in the browser. Run only prototypes
  you trust, and use made-up data: exports contain the state and inputs.
- It simulates services. A real product still needs its own tests against real services, which
  `export --tests` is a start on.
