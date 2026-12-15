---
name: laguna
description: Turn a product idea, feature request, or user journey into an interactive Laguna prototype. Use when asked for a clickable mockup, branching UX flow, playable state map, or changes to an existing Laguna prototype. Build and verify the experience, then deliver a self-contained HTML file.
---

# Laguna

Give the person a working experience they can explore before deciding what to build.
No build tool, dependency download, AI key or server account is needed.

## Choose the command

Run `command -v laguna` once. If it prints a path, use the global `laguna` command as written below.
If it prints nothing, use the bundled runtime: substitute `laguna` for `laguna` in every command,
where L is the absolute directory containing this SKILL.md and cli.js. Do not install anything to get the global command.
Use the same choice for the whole session.

## Keep edits small

Start with `{"op":"context"}` for the current checkpoint. Add `from`, `action` and only relevant `fields` from a picked element. Use the installed `ui` helpers with `export const theme={base:'shop'}` or `desk`. Reuse payment and request fixtures via the third argument of `run`. See the README for signatures. Avoid copying bundled styles, artwork or full state into prompts.

## Desktop prototypes

For a service desk or other multi-pane workflow, start with `init desk --template operations`.
Use `viewport: 'desktop'` in the model. Keep queue, selection, service outcomes and
activity in checkpoint state. Test switching queues after a failure, cancelling a
confirmation, retrying and returning to an empty queue. Check Play, Journeys and
Map with the inspector open. Report which histories exploration groups together.

## Review a product decision

Run `atlas` and read `findings` for compact checkpoint questions. Send `{"op":"goal","name":"Pay by Wallet","expect":{"screen":"placed","card":"Wallet"}}` via the agent protocol. Add `from` to start at a finding. Reuse the existing model and inputs. Skip extra files and full map dumps. Point the reviewer to Journeys → Design review. Treat findings as prototype questions and an unseen outcome as inconclusive.

## Start from the idea

Identify who is using the product, their goal, the decision worth testing and what success looks like.
If the idea is broad, pick a complete vertical slice. State assumptions briefly and continue unless
a missing decision would make the result unusable. Honor explicit constraints, design references
and the user's language. Use synthetic data and simulate external services locally.

Sketch the shortest useful path, a meaningful alternative, and recovery where appropriate. Choose a
specific moment where the reviewer can return to the same checkpoint and make a different choice.
Treat prototype work as separate from production implementation.

## Create or revise

Resolve L to the absolute directory containing this SKILL.md and cli.js. P is a writable project
directory in the user's workspace, outside the skill. The commands below use shell variables.
Adapt paths and syntax to the host. Check Node.js 22.18+ first.

    node --version
    L="/absolute/path/to/laguna"
    P="$PWD/prototypes/short-name"
    laguna init "$P"

For React or multi-file TypeScript requests, use init with --template react instead.
Install project dependencies and run npm run typecheck in that directory. Use model.ts, view.tsx
and relative imports. Keep the React root disposal hook, isolate per-card state and lazy-load
infrequent screens. For default JS projects, keep using the self-contained template below.
Use check for machine-readable validation, atlas --dry for a non-mutating report and
inspect ID --diff ID to compare state and action changes. A browser-isolated review can use export --sandbox.
Run only trusted project code in Node.

Pick a descriptive short name. For a revision, locate the existing model.js and view.js, inspect
the existing map and skip init. Preserve user files, prior exports, and .laguna history.
Model edits start a fresh history keyed by the model source. View edits reuse the current history.
If the bundle is incomplete, locate the user's Laguna checkout or request the complete folder.

Read [the authoring contract](starter/AGENTS.md) and the scaffold. For a second worked example,
see [the library model](examples/library/model.js) and [view](examples/library/view.js).
Replace all starter content in the project, including the example checks. Keep the runtime unchanged.

## Stage a proposal for live approval

When the user wants to compare changes before committing, run dev against the
saved project and keep an agent session open. Start with inspect and feedback.
For existing actions, send an operation named propose with a short title,
steps and optional focus. See [the payment proposal](examples/pico/propose.json).
Use a deliberate fork if you need a new branch for an already recorded outcome.
A proposal stages a review. The saved graph remains unchanged.

For new screens, model changes or new interactions in a default JavaScript project,
send `{"op":"draft"}`. Inspect the returned folder because it may contain earlier
draft work. Modify only its model.js, view.js and scenarios.json. Use
check against the draft directory, then submit a proposal to the **original**
project with `{"op":"propose","title":"Describe the change","draft":true}`.
TypeScript and React support branch proposals only. Explain that limit before
revising their source if the user wants staged source review.

Tell the reviewer which branch to try in Review proposal. Keep decisions in
the reviewer's hands. Read `{"op":"feedback"}` when resuming. For requested changes,
revise the plan or draft and include the prior proposal ID in `replaces`. If the
project changed, inspect the saved state again and account for those changes before
resubmission. Avoid apply, atlas and direct edits to the saved files while waiting.
After approval, check the updated project and export the approved experience.

## Iterate with a reviewer

Edit the project’s model and view to define new behavior and visuals. Use the agent
session to exercise that behavior. For a live review keep dev running in a separate
process. Send one JSON object per line to the agent process and read one response at
a time. For agents without a persistent shell, save one request as JSON and supply
its path immediately after `agent`.

    laguna dev --project "$P"
    laguna agent --project "$P"

Start with `{"op":"inspect"}` to see the current state, action IDs, inputs, examples
and revision. Use `from` to inspect a different checkpoint without moving the reviewer.
Build a preview from actions the model actually exposes. Give shared checkpoints
short local names with `as`, branch using `from:"$name"`, and assert consequential
fields with `expect`. See [the Pico payment plan](examples/pico/author.json).

    laguna agent "$L/examples/pico/author.json" --project "$L/examples/pico"

Read the trace and repair the indicated step if it fails. Preview IDs are provisional.
To save a reviewed plan, resend its steps with `op` set to `apply` and include the
preview's `revision`. Use `focus` to select the checkpoint the reviewer should see.
On a conflict, inspect again and update the plan against the new state. Use one
apply per meaningful milestone so the live canvas shows coherent intermediate work.

When the reviewer discovers a useful path, request `capture` with a scenario name
and a list of state fields to assert. Inspect the resulting scenario and merge it
into scenarios.json, preserving existing cases. Run `check` and `atlas` before
delivery. Use the protocol documentation in README.md for details.

## Build for exploration

1. Write model.js first. Give each screen a descriptive title and only expose currently valid actions.
   Store consequential input, selections and simulated outcomes in plain JSON. Model success, errors
   and retry explicitly. Reuse the same data when retrying unless the user changes it.
2. Seed a compact starting journey with a shared decision point and distinct playable outcomes. Use
   {from:'s2', action:'choose', input:{...}} to branch. Finish with {from:'s1'} or select the
   decision point. Repeated identical transitions reuse IDs. Confirm the actual IDs with map.
3. Build view.js using the SDK. Design a coherent visual identity, realistic copy, clear hierarchy,
   visible focus and labeled inputs. Each card is 352px wide. Keep the primary action within reach.
   Use inline assets and system fonts for offline use. Every apparent control must work.
   Connect controls to the model through button or act. Keep DOM references local to the card.
   Avoid remote imports, global selectors, arbitrary HTML from input, real transactions and secrets.
4. Keep screens useful in both Map and Play. Provide an intentional completion state and a way
   back when it makes sense. Avoid fake buttons that only change a caption or jump to unrelated screens.

## Verify and deliver

Write scenarios.json using [the example](examples/library/scenarios.json). Each case begins at
the initial state. Supply a name, steps with action and optional input, and expect with the exact
top-level state fields to check at the end. Include the main journey and at least one materially
different outcome. Test recovery and retained inputs when applicable.

    laguna check --project "$P"
    laguna atlas --project "$P"
    laguna inspect --all --project "$P"
    laguna inspect s1 --project "$P"
    laguna export "$P/preview.html" --project "$P"

Run atlas before handing over the canvas. It adds the checked scenarios and explores beyond them.
Declare `properties` on the model for rules that must hold on every path: a function of
state for an invariant, or `{when, reach}` for recovery (every declined payment can still
reach a paid order). `check` reports the shortest steps to each violation. Fix the model or
add the missing action. Review pending counts and errors. Fix invalid action examples and add scenarios for overlooked
outcomes. Supply an action's examples array for representative inputs beyond its default input
(e.g. a declined card). In render, nextStep?.input can prefill the outgoing action's draft in a
selected journey. Keep original checkpoint state intact. For large or cyclic models define
explorationKey(state) only when grouped states have equivalent action outcomes. Include any
flags that affect behavior. Increase the additional action budget with atlas 300 if needed.
Report the number of named checks and additional paths separately. Explain grouping, skipped
branches and input limits. Never equate a drained queue with proof of every possible journey.

Fix failures and repeat. Choose a fresh export filename for revisions. The check command tests
behavior in memory, then clicks the rendered controls for every scenario step when Chrome,
Chromium or Edge is installed. Treat a `view.failed` entry as a failure and fix the view or the
scenario. It cannot confirm the layout. When the user returns feedback copied or downloaded from
an export, import it with `laguna feedback FILE.json --project "$P"` and address each note.
When browser testing is available, open the exported file or serve it locally, exercise both paths,
check Map and Play, and fix runtime errors, overflow or unusable controls. For live local review run
`laguna dev --project "$P" --port 3000` on an available port. The dev server reloads when the model changes.
A local URL on a remote machine may be inaccessible to the user. Prefer a downloadable HTML artifact.
Do not publish externally unless requested.

Lead with the playable file or working preview link. Include the editable project location, a brief
walkthrough of two choices from the same checkpoint, assumptions, and what you verified. Explicitly
mention simulated behavior or untested UI. The HTML opens at the exported graph each time.
