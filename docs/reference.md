# Laguna reference

Everything the [README](../README.md) leaves out. Commands are written as `laguna`; use
`npx @mohsalsaleem/laguna` in its place if it is not installed.

- [Tour the workspace](#tour-the-workspace)
- [Reuse a kit and edit a selection](#reuse-a-kit-and-edit-a-selection)
- [Explore a product decision](#explore-a-product-decision)
- [Map journeys with atlas](#map-journeys-with-atlas)
- [Explore a desktop workspace](#explore-a-desktop-workspace)
- [Review an agent proposal live](#review-an-agent-proposal-live)
- [Test the product against the prototype](#test-the-product-against-the-prototype)
- [Author branches with a coding agent](#author-branches-with-a-coding-agent)
- [TypeScript runtime and project formats](#typescript-runtime-and-project-formats)
- [SDK and runtime](#sdk-and-runtime)
- [Drive a project by hand](#drive-a-project-by-hand)

## Tour the workspace

Run `laguna dev` outside a project folder to open the bundled Alpine stays example
at http://127.0.0.1:3000.
In Alpine stays, confirm a four-night booking to see the unavailable path.
Change dates on that result and try two nights. Change the guest count on the original
form and submit again. All confirmed branches stay playable. Map shows the history,
Play focuses one checkpoint, and Inspect exposes its state and actions. Select a card
by its heading. Press F to fit, drag to pan, or use the zoom controls.

Zoomed out below 16%, the map becomes a compact tree of label cards, one line per checkpoint,
so a large map fits the window. Zoom in and it returns to full screens around the same
checkpoint. Further out still, groups of label cards get one label with the screen name and a
count; click it to zoom to that group. Once the map no longer fits
the window, an overview appears in the corner showing where the current view sits. Click or
drag it to move.

## Reuse a kit and edit a selection

Views receive a shared `ui` component library. Choose a theme, override a few tokens
and keep product-specific markup in the view. Existing views can continue using
`h`, `button` and their own styles. A simple shop view might look like this.

```js
export const theme={base:'shop',tokens:{accent:'#933d29',radius:'10px'}}
export function render({ui}){
  return ui.el('main',ui.title('Pickup'),ui.progress(2,3),
    ui.p('Your bag is ready.'),ui.b('collect'),ui.ghost('cancel'))
}
```

The model must provide the actions used by the view. The shop kit includes tags,
an image box, progress and form controls. Illustrations belong to each prototype; Pico's
view draws its own food and route art. The desk kit styles
responsive workspace panes, choices, notices, action bars and timelines. All helpers
are available under both themes. Use `ui.choice(id, children, pressed, input, className)`
for rows, `ui.notice(kind, [heading, body])`, `ui.toolbar(id => ...)` and
`ui.timeline(events)` for details. Compose helpers in local functions, or import shared
modules in TypeScript projects. See [Pico](../examples/pico/view.js) and [Relay](../examples/operations/view.js).
Tokens include accent, paper, ink, muted, font, radius, gap and rail. Overrides are
scoped to each mounted screen. Custom CSS follows the theme.

Action handlers receive `run(state, input, services)`. Use `services.payment(input, rules)`
with address and card lists, an optional declined card, excluded address and promo
as shown in Pico. It returns normalized values and an outcome. Relay uses
`services.request(response, retrying)` with ok, denied or timeout. An explicit
retry clears a timeout. Fixtures are synchronous and have no global call counters.

In **Inspect → Pick element**, click a live screen, then **Copy context**. Picking
suppresses the click and keeps the current history. Press Escape to cancel.
SDK buttons carry action IDs. Add `data-laguna-action` to custom buttons and
`data-laguna-key` to identify repeated rows. Selected text is capped at 100 characters.
Review the copied text before sharing it.

Send `{"op":"context"}` through `laguna agent` for the active checkpoint, or request
one action and specific top-level fields. Here is a fresh Relay timeout.

```json
{"op":"context","from":"s4","action":"retry","fields":["selected","phase"]}
```

Omit fields to exclude state. This operation is read-only.

## Explore a product decision

Ask an agent to “get a declined card order paid by Wallet while keeping the discount.”
The agent translates the outcome into a few state fields. No new files or scripted steps are needed.

```sh
laguna init dinner --template pico
laguna atlas --project dinner
laguna atlas --goal '{"screen":"placed","card":"Wallet","code":"PICO5"}' --name "Pay by Wallet" --project dinner
laguna dev --project dinner
```

In **Journeys → Design review**, select a question or the goal. Step back to a decision,
click through a different choice, or open Inspect to fork. The map labels the same
checkpoints. The last goal and the questions travel with HTML exports. Each new
goal replaces the previous target while retaining branches and the active selection.

For a desktop example, run `laguna init desk --template operations` and
`laguna atlas --project desk`.
Copy the timeout finding’s checkpoint into `--from` to focus the search on retrying
that request. On a fresh Relay project the timeout is at `s4`.

```sh
laguna atlas --goal '{"phase":"done","selected":"4821"}' --from s4 --name "Recover payment" --project desk
laguna export relay-review.html --project desk
```

The equivalent agent requests return compact JSON without the full journey list.

```jsonl
{"op":"audit"}
{"op":"goal","name":"Recover payment","from":"s4","expect":{"phase":"done","selected":"4821"},"limit":80}
```

Both commands refresh and save the atlas. The goal checks exact values for the
supplied top-level fields, starting at the root unless given a checkpoint. It
prefers the shortest recorded match under that checkpoint. Otherwise it tries
distinct states breadth first using action defaults, examples and inputs already
recorded there. The extra search budget defaults to 150 actions (1–500 via
`--limit`), separate from the atlas budget. `found` includes a checkpoint path.
`limited` means the budget ran out. `unseen` means no match among sampled
transitions. Neither proves an outcome impossible.

The audit surfaces up to 24 distinct questions about endings, repeated labels,
unchanged state, short loops, regions with no ending and no way back, rejected samples
and recovery. Recovery questions come from the model's `{when, reach}` properties and from
actions whose outcome depends on the input, where one outcome leads straight back and
another does not. Nothing in titles or labels is interpreted, so the audit works in any
language. These are questions drawn from the shape of the explored graph. They cannot assess visual clarity, accessibility, real user behaviour or
production correctness. Refresh after adding branches with `atlas`.

## Declarative transitions

Declare what creates a child checkpoint in the model's optional `transitions` map.
The key is a stable ID. You can keep `actions(state)` and `events(state)` alongside
it. Use unique names within each kind. The view renders the available actions as usual.

```js
const is = phase => s => s.phase === phase
const go = phase => s => ({...s, phase})
export default {
  name: 'Document sync',
  initial: {phase: 'draft'},
  title: s => s.phase,
  transitions: {
    save: {on: 'action', label: 'Save', when: is('draft'), run: go('queued')},
    send: {on: 'condition', when: is('queued'), reason: 'A draft is waiting to sync',
      run: go('syncing')},
    sync: {on: 'entry', when: is('syncing'),
      outcomes: {success: go('saved'), offline: go('local')}},
    reconnect: {on: 'event', when: is('local'), run: go('queued')}
  }
}
```

| Trigger | When it runs |
| --- | --- |
| `action` | A person or agent invokes an available action. Supports `allowedActors`. |
| `event` | A simulation delivers an external event. Both actions and events accept `input` and `examples`. |
| `condition` | Automatically while the required `when(state)` guard holds. |
| `entry` | Initially if enabled, then only when the guard changes from false to true. |
| `time` | On reaching `at`, an absolute millisecond timestamp or pure function of state. Requires a finite `clock`. |
| `outcome` | Pauses for a named result whenever enabled. Give it an `outcomes` map and leave the waiting state in each branch. |

Guards return booleans. Each `run(state, input, fixtures)` returns a complete new JSON
state. Automatic rules can replace `run` with `outcomes`. Each handler receives its
outcome name as input. For an operation with multiple results, first enter a waiting
state so the operation and its resolution have separate checkpoints.

```json
{"name":"Save through an outage","steps":[
  {"action":"save","expectScreen":"syncing"},
  {"outcome":"offline","expect":{"phase":"local"}},
  {"event":"reconnect"},
  {"outcome":"success"}
],"expect":{"phase":"saved"}}
```

Laguna settles automatic rules before the next command or step assertion. It reports
competing rules, cycles and chains longer than 100 automatic edges. A pending outcome
pauses even a clock jump. Choose a result before advancing again. Use **Simulate**,
`laguna outcome offline`, an agent step such as `{"outcome":"offline"}`, or the
exported WebMCP tool `laguna_choose_outcome`. Inspect lists the possible `outcomes`.

Every intermediate checkpoint is available to properties, Inspect and the timeline.
Inspect reports the trigger ID, kind and reason (defaults to the label or ID).
Agent traces list the transitions fired by each command. Atlas explores named results
as siblings and reports `rules.observed` and `rules.unseen`. An unseen rule may need
another input or a larger exploration budget. Generated product tests check the settled
screen and use a simulation binding named `@outcome:sync` for the result in this example.

## Actors, external events and virtual time

Try the collaboration example with `laguna init notes --template documents`. Run these
commands inside the new folder.

```sh
laguna act invite --actor Alice
laguna actor Bob
laguna act accept
laguna act edit
laguna event remoteEdit
laguna act merge
laguna advance 1d
laguna check --strict
laguna atlas 500
laguna export notes.html
```

In the workspace or the exported file, **Simulate** changes perspective, delivers a
default event or advances time. Inspect lets you edit JSON inputs. Restoring a checkpoint
restores its actor, shared data and clock. These are simulations. Anyone with the file
can inspect all state, and real applications still need their own authorization.

See [the model](../examples/documents/model.js) and [scenarios](../examples/documents/scenarios.json).

| Model field | Behavior |
| --- | --- |
| `actors` | Distinct names. Set `initial.actor` to one of them. Render using `state.actor`. Return only permitted actions, or add `allowedActors: ['Alice']` to restrict an action. |
| `events(state)` | Return the current external events using the same label, input, examples and run contract as actions. |
| `clock` | Set `initial.now` and `clock.until` to nonnegative safe integers in milliseconds. Optional `clock.schedule(state)` returns an array of future timers with `at`, `label` and `run(state)`. |

Actor and time fields belong to the runtime. A timer receives the new time. Timers at
the same deadline run in declaration order within one transition. Return the complete
next state and remove or reschedule fired timers. The runtime recomputes the schedule
after each deadline, so removing a pending timer cancels it. Advances stop at the requested
time and reject jumps beyond the horizon or more than 1,000 clock transitions per command.

Scenario and agent steps can switch perspective alone, perform an action as a particular
actor, deliver an event with optional input, or advance time. Assertions apply after the
whole step. An actor stays selected until switched again.

```json
[
  {"actor":"Alice","action":"invite"},
  {"actor":"Bob","expectUnavailable":["revoke"]},
  {"advance":"23h","expectAvailable":["accept"]},
  {"advance":"1h","expectUnavailable":["accept"]}
]
```

Durations accept positive integer milliseconds or an integer with ms, s, m, h or d.
Atlas and property search try each actor, event samples, the next deadline and the clock
horizon when no timers remain. Include scenarios for arbitrary times between deadlines.
Model competing operations as separate actions to explore different orderings.

Simulation models reserve `@actor`, `@event:NAME` and `@advance` in recorded paths.
These controls are excluded from the prototype view's action list. Generated Playwright
tests use them directly in prototype.html. On a real product provide corresponding
`bindings.actions` entries to switch users, deliver fixtures and advance a test clock.
Actor switches receive the target name and clock steps receive elapsed milliseconds.

Exports register additional WebMCP tools for the features present. Use `laguna_get_actors`,
`laguna_switch_actor` with `actor`, `laguna_emit_event` with `event` and optional `input`,
and `laguna_advance_time` with `duration`.

## Requirements and verification

Define expected behavior before writing the model. Place an optional `spec.json` beside
`scenarios.json`. Try `laguna init books --template library` for a complete example.

```json
{
  "actors": ["reader"],
  "entities": ["book"],
  "requirements": [
    {"id":"LIB-01","description":"Readers can cancel a hold.","scenarios":["Cancel a hold"]},
    {"id":"LIB-02","description":"Hold counts stay valid.","properties":["Nonnegative holds"]}
  ],
  "decisions": [
    {"id":"D-01","question":"Can a reader pause a hold?"}
  ]
}
```

Use unique, stable IDs across requirements and decisions. Link scenarios and model properties
by exact name. Give a decision a nonempty `answer` to resolve it. Actors and entities are
optional lists of names for context. They do not enforce permissions.

| Command | Result |
| --- | --- |
| `laguna requirements` | Reads the spec, or returns null if absent. |
| `laguna coverage` | Evaluates model evidence, reports per-requirement results and lists unresolved decisions. |
| `laguna audit` | Returns design questions from exploration without saving a graph. |
| `laguna check --strict` | Also checks rendered controls and fails on outstanding gaps. |

A requirement is covered when at least one check is linked and all linked checks pass.
No links or unknown names count as missing. Mixed evidence is partial unless a check
failed, which takes precedence. Inspect each evidence entry for details. Coverage only
measures the links you declare. Review whether they actually demonstrate the requirement.

Every scenario has a unique name and a final nonempty `expect`. Actions can also assert
postconditions immediately after the step. For example, inside a scenario:

```json
{"action":"queue","expect":{"queued":true},"expectScreen":"On the waitlist",
 "expectAvailable":["cancel"],"expectUnavailable":["queue"],"expectUnchanged":["format"]}
```

Screen assertions use the model title. Availability uses action IDs. Unchanged fields
must exist before and after the action. The browser check separately tries to send each
scenario command through the rendered controls.

Property search includes defaults, example inputs and recorded scenario transitions at
their source states. Scenario checkpoints are checked even beyond the default budget of
5,000 states. Set `--limit N` on check, coverage or HTML export to change this budget.
A completed search covers that input domain only. A recovery property needs at least one
trigger and a path to recovery from every triggering state. A missing trigger in a complete
search is `unexercised`. A truncated search reports unproven properties as `inconclusive`.
These outcomes are separate from Atlas grouping and pending transitions.

Check and coverage exit nonzero on failures. Add `--strict` to fail on incomplete evidence,
unexercised rules, unresolved decisions or skipped browser checks. `check --model` explicitly
excludes the browser. Projects without a spec can still check scenarios and properties.
Exported HTML includes the spec and decisions. **Coverage** shows model results at export
time, independent of later exploration or product tests.

## Find missing behavior

Run these commands from a project directory. Use the ID returned by the first command.

```sh
laguna gaps
laguna explain GAP-5fcfb54fa3b7
laguna check --gaps --strict
```

The example ID identifies Encore’s negative total property. To reproduce it, run
`laguna gaps --synth` in Encore, then add `--synth` to the explanation command.
The explanation identifies the input, the sequence of actions and the failing state.
Use the same limit and inputs when explaining a finding. IDs depend on the kind of
finding and the subject, so renaming a rule or screen can change its ID.

Laguna searches the exact states produced by default inputs, examples and recorded
scenario steps. The search ignores Atlas grouping and does not change saved journeys.
The usual budget is 5,000 states, or 100,000 with synthesized inputs. Set `--limit N`
to change it. A complete search covers only those inputs.

| Level | Meaning | Effect on the command |
| --- | --- | --- |
| `failure` | A scenario failed or a property has a counterexample. | Fails |
| `evidence` | A named outcome lacks a passing scenario, a property never applied, or a requirement lacks passing checks. | Fails in strict mode |
| `inconclusive` | A search limit leaves a question open. | Fails in strict mode |
| `review` | A potential omission needs product judgment. | Advisory |

Use optional predicates on the model to describe intent. For example, a file transfer
can wait for processing, fail offline or finish successfully.

```js
waiting: s => s.phase === 'processing',
failure: s => s.phase === 'offline',
terminal: s => s.phase === 'saved',
```

Laguna asks about waiting and failure states without a sampled exit, including loops.
An unexplored path keeps the question open. Use a `{when, reach}` property when a
specific recovery is mandatory. An intentional terminal state suppresses the ending
question. Other review prompts cover unused transitions, operations with one named
outcome and, when `failure` is declared, operations with no observed failure result.

Agent requests use `{"op":"gaps","strict":true}`, `{"op":"explain","gap":"GAP-…"}`
and `{"op":"check","gaps":true,"strict":true}`. The first two accept `limit` and
leave project files untouched. For an uncovered reachable outcome, `gap.scenario`
contains a replayed draft when the resulting state has fields to assert. Inspect those
fields against the intended behavior before adding it to scenarios.json. A failed
scenario does not count as coverage. Run the checks again after editing.

## Behavioral versioning

Save an approved model before changing a feature. Run these commands inside a project.

```sh
laguna check --strict
laguna baseline save
git add laguna.baseline.json
```

Review and commit the file with the project. It contains synthetic state, action inputs,
scenarios, requirements and decisions in plain text. Check the contents before sharing.
Saving requires passing model checks and at least one scenario. It does not run a browser.
The saved exploration starts fresh, independent of local edits to the map or selection.
The file includes representative paths from up to 500 exploration attempts. Check
`pending` and `rejected` for limits on that evidence.

After changing the project:

```sh
laguna diff
laguna diff --against main
laguna check --affected
laguna check --affected --against main --model
```

The default comparison reads the local baseline. With `--against REF`, Git reads the
committed baseline at the same project path on that revision. This works in subfolders
and leaves the working tree untouched. Historical model code is never executed.

Laguna replays the approved scenarios with their original assertions against today's model,
even if you edited or deleted their current definitions. It follows recorded actions and
inputs from the root instead of relying on checkpoint IDs. In the report:

- `regressions` lists broken expectations, removed scenarios, properties or requirements,
  lost requirement evidence and invalid seed journeys.
- `paths` shows the commands leading to the first blocked edge on each branch, changed
  fields with their values, screen titles and changes to available actions by actor.
  A newly available action can indicate a permission change. Inspect the path to decide
  whether that change was intended.
- `screens` compares observed titles. Missing titles in a bounded search do not prove
  unreachability. `properties` compares names and function source fingerprints. Current
  properties run again, but a fingerprint alone cannot capture changes to closed-over data.
- `affected` lists impacted scenarios and requirement IDs. Give scenarios an optional unique
  `id` before saving to keep their identity across renames. Otherwise the name identifies
  the scenario. Update links in spec.json when renaming evidence.

`diff` checks the model only. `check --affected` also drives the selected scenarios in
the browser. A changed view selects every scenario. All model scenarios and properties
still run. Use a full check before approval, especially when browser behavior depends on
code outside the view bundle.

Both commands fail on regressions or failed checks. Add `--strict` for a CI gate that also
fails on any observed change or inconclusive comparison. After reviewing an intentional
change, run `laguna baseline save --replace` and review the resulting Git diff. Use
`--limit N` to set the property search budget. Comparisons inherit the saved limit.

## Map journeys with atlas

```sh
laguna atlas --project dinner
laguna dev --project dinner
laguna export pico-review.html --project dinner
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

## Find inputs the examples miss

Exploration, goals and property checks try each action's `input` and `examples` only, so a
complete check is complete over inputs someone already wrote. `laguna synth` looks for the rest.

```sh
laguna synth                    # default 4,000 runs or 20 seconds
laguna synth 20000 --seconds 60
laguna check --synth            # properties over authored and synthesized inputs
laguna atlas --synth            # the map and findings include them too
```

It imports a fresh copy of the model under V8 block coverage, walks reachable states, and for
each action mutates one input field at a time. Candidate values are string and number literals
from the model source, values from the initial state, explored states and scenario inputs,
case and whitespace variants, strings one character past each numeric limit, and numbers next
to each numeric literal. An input is kept when it runs a block of the model, or of the payment
and request fixtures, that no earlier input of that action ran, or reaches a screen title that
action had not reached. Kept single-field changes are then tried in pairs. Each action is
mutated once per screen title; other states with that title reuse what was found there.

The report lists:

| Field | Meaning |
| --- | --- |
| `screens` | Titles reached only through synthesized inputs. |
| `coverage` | Model blocks known, run by authored inputs, and run by all inputs. |
| `discoveries` | The change to the default input, the full input, the screen it was found on, the outcome, why it was kept, and the steps to replay it. |
| `rejections` | Inputs the model threw on, one per action and message. The view must not send them. |
| `complete` | Every state group was visited within the budget. |

Results are saved in `.laguna/synth.json` for the current model version. `check --synth` and
`atlas --synth` reuse them, or run the search first when the model changed. Each discovery is a
recipe: a field path and value applied to the action's default input in any state, offered as
an extra example. `check --synth` raises the default state budget to 100,000 because the extra
inputs reach more states. With no scenarios, Pico's synthesis reaches Outside delivery zone,
Card declined and Invalid promo, and `A declined card can still be paid` goes from unexercised
to passed.

Synthesis runs model code many times in the calling process, like every other command. It
cannot see branches inside other services or the view, and it only tries values of the kind the
default input already has in each field.

## Explore a desktop workspace

With Node 22.18 or newer, run these commands.

```sh
laguna init desk --template operations
laguna check --project desk
laguna atlas --project desk
laguna export relay.html --project desk
laguna dev --project desk
```

Open the printed local URL or open `relay.html` offline. Relay opens in Play.
Assign #4821 to yourself, resolve it and confirm. At the timeout, retry or escalate.
Use Back to try the other option. Open Journeys for eight checked paths and
additional branches. Map shows the checkpoint tree. Ticket updates use local
fixtures. Exploration groups equivalent phases, ownership states and service
responses, so different ticket histories can share the same exploration key.

Set `viewport: 'desktop'` in a model for 1280 × 800 map cards, or provide
`viewport: {width: 1440, height: 900}` with integer dimensions from 240 to 4096.
Omitting the field preserves the 352 × 720 mobile default. At widths of 768
and above, Play fills the available stage. Design for narrower containers in
Journeys and when the inspector is open. The agent inspect operation reports
the map dimensions.

## Review an agent proposal live

Start a fresh Pico project and leave the dev server running.

```sh
laguna init dinner --template pico
laguna dev --project dinner
```

Open the local URL printed by the server. In a second terminal submit the
[Wallet recovery proposal](../examples/pico/propose.json) that came with the template.

```sh
laguna agent dinner/propose.json --project dinner
```

Click **Review proposal**. The selected step opens alongside its saved branch
point on desktop. On smaller screens switch between **Saved** and **Proposed**.
Choose a checkpoint to see its state changes, use Map or Play in either pane,
and use **Reset preview** to discard exploration. Changing the selected step
also resets both panes. Changes in the previews never write to the project.

**Approve proposal** saves the original submitted graph. **Request changes**
returns a note to the agent through the local project. No message is sent to
an external service. Closing the dialog leaves the proposal pending.

### Propose a different screen or behavior

For a default JavaScript project, start `laguna agent --project dinner`.
Send `{"op":"draft"}` to create or reopen the project's private
`.laguna/draft` directory. Edit model.js, view.js and scenarios.json there.
Keep the live files unchanged until the reviewer decides. Only stage trusted code.
The CLI executes the draft model and validates its named scenarios before review.

```jsonl
{"op":"propose","draft":true,"title":"Offer another card after a decline"}
{"op":"feedback"}
```

The response reports the proposal ID, changed files and checkpoints. The
comparison uses action and input paths to align states, falling back to the
closest saved ancestor for a new path. The draft list includes matched screens
so visual changes can be checked even if the JSON state is identical.
**Approve file changes** installs the submitted copies of the listed files
and their graph. Later draft edits are excluded. A new model uses a new history.
Laguna refuses to overwrite an existing history at that target version.
The previous graph and replaced project sources are backed up under
`.laguna/history`. This is a local development workflow. Multi-file installation
uses per-file replacement and rollback on write errors, without crash atomicity.

For TypeScript and React projects, submit branching plans with `steps` against
the current model. Source staging supports the three-file JavaScript format only.

### Iterate on feedback

Read `{"op":"feedback"}` through the same agent session. Use the returned
`proposal.id` as `replaces` on the next proposal in that project. Only one
proposal is pending per model version. Use a fresh inspection after changes to
the saved graph, scenarios or view. Stale proposals cannot be approved.
Feedback stays in the local project until the proposal is replaced. The reviewer
can explore sandboxed copies while the agent works. Hosted and offline exports
do not expose proposal approval.

### Collect feedback from an exported review

Every export has a Feedback button. A reviewer adds notes while playing the prototype. Each
note records the screen and the actions that lead to it. The reviewer then chooses Copy for
the author or Download and sends the result back.

```sh
laguna feedback laguna-feedback.json --project dinner
pbpaste | laguna feedback - --project dinner
laguna feedback --project dinner
laguna feedback clear --project dinner
```

If the reviewer explored paths that were not on the shared map, the file also carries
them as `branches`, and the import adds those checkpoints to the saved graph.

The first two commands import notes and skip ones already saved. Each listed note is replayed
against the current model and shows the screen and state it applies to today, or `stale`
when its path no longer exists. An agent reads the same list as `notes` in the `feedback`
operation. Notes added in the local dev workspace are saved to the project directly.

### WebMCP in shared HTML

Both `laguna export review.html` and `--raw` embed the full contents of `scenarios.json`
in `window.lagunaSnapshot.scenarios`. Anyone with the file can read the inputs and expected
values. Use sample data. The raw option skips exploration, so a saved review can be older
than the scenarios.

In browsers that expose `document.modelContext` or `navigator.modelContext`, the file
registers seven standard WebMCP tools automatically. The prototype also works without WebMCP.

| Tool | What it does |
| --- | --- |
| `laguna_get_spec` | Reads requirements and decisions, or returns null. |
| `laguna_get_coverage` | Reads the model verification and coverage report at export time. |
| `laguna_list` | Lists scenarios, journey checkpoint IDs and design findings. |
| `laguna_inspect` | Reads the active state and available actions. |
| `laguna_restore` | Opens a checkpoint by `id`, such as `s1`. |
| `laguna_act` | Runs an `action` with optional JSON `input` at the active checkpoint. |
| `laguna_run_scenario` | Replays the scenario at zero-based `index` from the root, checks expected fields and shows the outcome on success. |

Tools and clicks share the same in-memory session. Reload to return to the exported graph.

## Test the product against the prototype

For iOS and Android test targets, see [native journeys](native/README.md). Run `laguna native DIR` on a test export or supply a current app journey directly.

The scenarios describe what the product should do. `export --tests` turns them into
Playwright tests, with the model as the source of the expected result after every step.

```sh
laguna export tests --tests --project dinner          # the scenarios
laguna export tests --tests --all --project dinner    # plus the journeys atlas found
cd tests && npx playwright test                       # needs @playwright/test
```

| File | Purpose |
| --- | --- |
| `laguna.journeys.json` | Every journey, with the action, input, expected title and expected state of each step. Plain data for any test tool. |
| `laguna.spec.mjs` | One Playwright test per journey. |
| `laguna.run.mjs` | The runner. It needs only a Playwright `page`. |
| `prototype.html` | The prototype as a plain page, one screen at a time. |
| `laguna.bindings.mjs` | How steps are performed and checked in the page under test. Yours to edit; never overwritten. |

As generated the tests run against `prototype.html`, which proves the journeys and the
runner before a product is involved. To test a product, set `LAGUNA_URL` and fill in the bindings:

```js
export default {
  url: 'https://staging.example.com/checkout',
  async start(page) { await page.goto(this.url) },
  actions: {
    async pay(page, input) {
      await page.getByLabel('Payment').selectOption(input.card)
      await page.getByRole('button', {name: 'Place order'}).click()
    },
  },
  async screen(page, title) { await expect(page.getByRole('heading', {name: title})).toBeVisible() },
  expect: {
    async total(page, cents) { await expect(page.getByTestId('total')).toHaveText('$' + (cents / 100).toFixed(2)) },
  },
}
```

An action without a binding is performed through Laguna's markers: a control with
`data-laguna-action`, an optional `data-laguna-input` holding the JSON it sends, and form
fields named after the keys of the action's input. `button()` and the `ui` helpers add the
markers. A product built from the same components keeps them.

Every explicitly asserted field must be verified, including intermediate expectations and
preserved fields. Provide `bindings.available(page, action)` returning a boolean for action
assertions and `bindings.screen` for title checks. Other unbound fields are reported as
unverified. Use `export DIR --tests --strict` or `LAGUNA_STRICT=1` to require all fields.
A journey that verifies nothing fails. Three things remain yours: mapping actions to the product's UI,
mapping state to what the product shows, and making the product's services behave like the
model's simulated ones, for example with a test card that declines. The tests are a
baseline only while the prototype is kept current.

### Compare screens and available actions

```sh
laguna export tests --tests --all --conformance
cd tests
LAGUNA_URL=https://staging.example.com npx playwright test
```

With `--conformance`, the runner checks the initial screen and every settled step.
It compares the document title and the set of visible, enabled `data-laguna-action`
IDs with the model. It reports the journey, step, wrong screen and missing or unexpected
actions. Hidden controls, disabled controls and simulation commands are excluded.
The comparison allows two seconds for updates. Set `conformanceTimeout` in milliseconds
in the bindings to tune it.

If the product uses different titles, implement `screen(page, title, state)` and throw
on a mismatch. If the product uses other control markers, implement
`actionIds(page)` to return an array of all available model action IDs, including
actions the current journey never invokes. Laguna can only compare controls you expose.
The existing state assertions still apply. Add `--strict` to require every state field
to be verified. Regenerating the suite preserves your bindings.

## Author branches with a coding agent

Write the screens and actions in the project files, then exercise them through
`laguna agent`. It works with any client that can send JSON over standard input.
No provider account or additional service is required. Only run trusted project code.

Try a payment decline, a Wallet recovery and a separate direct payment without
changing saved history. In a Pico project run

```sh
laguna agent dinner/author.json --project dinner
```

The [example plan](../examples/pico/author.json) branches twice from the checkout screen.
The response includes the action trace, changed fields, local names mapped to
checkpoint IDs, number of additions and the final screen with its available actions.

For an interactive session, run `laguna dev --project my-app` and start
`laguna agent --project my-app` in another terminal. Send one JSON object
per line. A file argument accepts one request with optional multiline formatting.
Each response echoes an optional string or number `id`. Send `{"op":"help"}` to
list operations. A failed request returns `ok:false` and the session keeps reading.
The process exits with status 1 at EOF if any request failed.

| Operation | Behavior |
| --- | --- |
| `inspect` | Read the selection or a specific `from` ID, including action defaults and examples. |
| `preview` | Evaluate `steps` in memory and return provisional IDs. |
| `propose` | Stage a plan with a title and steps, or submit a JavaScript source draft for review. |
| `draft` | Create or reopen editable JavaScript source copies. |
| `feedback` | Read the latest decision, proposal ID and reviewer note for this model, and reviewer notes imported from exports. |
| `apply` | Save the entire successful plan once and update connected dev canvases. |
| `capture` | Replay the path to `from` or the selection and return a portable named scenario. |
| `requirements` | Read the optional spec as `product`. |
| `coverage` | Evaluate model evidence. Both coverage and check support `strict:true` and a numeric `limit`. |
| `diff` | Replay the approved baseline. Supports `against`, `strict` and `limit`. Use `check` with `affected:true` for targeted browser checks. |
| `check` | Run the named scenarios, properties and the rendered-view check without saving a graph. `model:true` skips the browser. |
| `atlas` | Map checked and additional journeys, save the review and report coverage. Optional `limit` defaults to 150. |

For example, in the coffee starter send these requests individually.

```jsonl
{"op":"inspect","from":"s1"}
{"op":"preview","steps":[{"from":"s1","action":"order","input":{"drink":"Espresso"},"as":"receipt","expect":{"drink":"Espresso"}}],"focus":"$receipt"}
{"op":"capture","from":"s3","name":"Espresso receipt","fields":["screen","drink"]}
```

To commit, repeat the preview with `op` changed to `apply` and copy its returned
`revision` into the request. The optional revision guards against changes to the
model, saved history and scenario file. View edits preserve history. An open session
reads project sources on each request. Model edits select their own saved history.

Each step can select an ID, label it with `as`, invoke an action, or assert top-level
state fields. Omitted action input uses the model's advertised default. Explicit null
is preserved. Repeating a transition reuses its checkpoint unless `fork:true` is set.
Use `$name` in later `from` fields or in the final `focus` within the same plan.
Failed steps return a one-based step number, source and available action IDs.
Graph writes are atomic. Keep model actions pure because preview executes them.

Merge captured scenarios into scenarios.json after reviewing their inputs and expected
fields. Run `check` and `atlas` to update the journey list after adding new branches.
The TypeScript entry point `laguna/agent` also exports `author`,
`inspectForAgent` and `captureScenario` for in-memory integrations.

## TypeScript runtime and project formats

The engine, CLI, SDK and browser workspace use strict TypeScript. Node 22.18+ strips types
during the local build. In a checkout, use `npm install` for the development type checker,
then `npm run typecheck`, `npm test`, `npm run bench` and `npm run test:pack`.
The distributed CLI uses compiled JavaScript. No compiler install is required to run existing
JavaScript prototypes.

For a multi-file React project:

```sh
laguna init cinema --template react
npm install --prefix cinema
npm run typecheck --prefix cinema
laguna check --project cinema
laguna atlas --project cinema
laguna export cinema.html --project cinema --sandbox
laguna dev --project cinema
```

Use model.ts and view.tsx with local relative imports, classic JSX (`import React from 'react'`),
and optional React.lazy screens. Projects supply TypeScript and React. The small project compiler
transpiles TypeScript and follows literal module references, including production React CommonJS
entry points. Lazy imports defer evaluation. All code still ships inside offline HTML.
Run the project's own type checker separately. This compiler does not replace a full web bundler.
ESM-only package graphs, CSS imports, arbitrary dynamic requires and native dependencies are
unsupported. The three-file JS template path is unchanged.

Each view exposes render(context) and optional dispose(node) for framework cleanup. Use the React
template as a working adapter. For one-click simulations the core exports defineApp, defineAction
and effect(label, outcomes, reducer). effect exposes named deterministic outcomes as example
inputs to Atlas. Reducers remain synchronous. Represent waiting and completion as separate states.

### Agent feedback and runtime behavior

- `inspect ID` shows one checkpoint's state and controls. `inspect s1 --diff s2` compares
  state fields and available action IDs. `inspect --all` lists every checkpoint with its parent, action and title; add `--raw` for the full saved graph. Output is indented in a terminal and one line when piped.
  `atlas --dry` computes an exploration report in a worker without saving it and adds
  counts by title and terminal checkpoints. These commands take the usual --project option.
- The map culls offscreen cards, displays compact labels below 16% zoom and previews below
  55%. Click a preview or heading to focus. DOM previews use a bounded cache. Renderers with
  disposal hooks are remounted instead of cloning live framework roots. Graph structure and
  wire paths are retained across selection changes. Appended nodes update ancestor bands.
  The visibility pass and connector rebuild after topology changes still scan the layout.
- Snapshot objects share unchanged subtrees. Distinct histories keep distinct IDs. The saved
  graph is an append-only log of parent-relative state deltas. Older single-document files are still read. The server
  still sends full graphs when they change. Model edits select a separate history. View edits
  reload the renderer in place and preserve committed checkpoints. Unsaved DOM drafts may reset.
- `export output.html --sandbox` wraps the review in an opaque-origin iframe with network
  restrictions. Trusted code is still required. Node-side imports, checks and workers run with
  the user's permissions. A worker is a scheduling boundary, not a security sandbox.

## SDK and runtime

Read starter/AGENTS.md for the authoring contract. The default JS project uses two self-contained
JavaScript modules. The model exports a plain object. The view exports render and
optional CSS. Do not import third-party packages or relative files into those modules.
The default renderer uses DOM elements and Shadow DOM. No JSX compilation is needed.

- src/core.ts exposes definePrototype, start, step, observe and explore.
  Step returns a new graph. Selecting a checkpoint is a step with just a from ID.
  The same action, submitted input and resulting state from the same parent reuse a
  checkpoint unless fork is true. Explore visits distinct states breadth-first
  using one representative input per action. It does not enumerate all field values.
- src/sdk.ts mounts a fresh view per checkpoint. UI controls can have local drafts.
  Only model transitions are recorded. Use actions for edits that must persist.
- Local dev stores a graph per model file hash under the project's .laguna directory.
  Changes to model.js start another graph. View edits leave the history intact.
  The CLI and local browser share the same file. Server-sent events notify the browser about changes.
  Use reset only to intentionally replace the current model's saved graph.
- LAGUNA_HOSTED=1 runs a read-only seed server for a demo. Visitors keep their
  changes in browser storage on that origin. CLI commands cannot control hosted tabs.
  HOST and PORT configure the listener. Keep normal dev on loopback.

Only run trusted prototypes. Model code runs as your Node user, and views run as
JavaScript in the browser. Use synthetic data. Exports contain the state and inputs.

## Drive a project by hand

Create a project, then replace the two example modules and scenarios.json
in your new directory. Restart the server after a model edit and reload the page.

```sh
laguna init delivery
laguna dev --project delivery --port 3001
```

In a second terminal, before replacing the starter coffee example:

```sh
laguna inspect s1 --project delivery
laguna act order '{"drink":"Latte"}' --from s1 --project delivery
laguna act order '{"drink":"Espresso"}' --from s1 --fork --project delivery
laguna restore s1 --project delivery
laguna atlas 10 --project delivery
laguna inspect --all --project delivery
laguna export delivery.html --project delivery
```

Use a new filename for each HTML export. The HTML embeds the model, UI, and graph.
It runs without a server. Opening the export again restores its original graph.
The canvas Export button downloads the current graph as JSON for analysis.
A failed expectation returns exit code 1. Use `laguna help` for all commands.
