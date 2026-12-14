---
name: laguna
description: Turn a product idea, feature request, or user journey into an interactive Laguna prototype. Use when asked for a clickable mockup, branching UX flow, playable state map, or changes to an existing Laguna prototype. Build and verify the experience, then deliver a self-contained HTML file.
---

# Laguna

Give the person a working experience they can explore before deciding what to build.
Use the bundled runtime. No global CLI, build tool, dependency download, AI key or server account is needed.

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
    node "$L/cli.js" init "$P"

For React or multi-file TypeScript requests, use init with --template react instead.
Install project dependencies and run npm run typecheck in that directory. Use model.ts, view.tsx
and relative imports. Keep the React root disposal hook, isolate per-card state and lazy-load
infrequent screens. For default JS projects, keep using the self-contained template below.
Use doctor for machine-readable validation, coverage for a non-mutating report and diff ID ID
to compare state and action changes. A browser-isolated review can use export --sandbox.
Run only trusted project code in Node.

Pick a descriptive short name. For a revision, locate the existing model.js and view.js, inspect
the existing map and skip init. Preserve user files, prior exports, and .laguna history.
Model edits start a fresh history keyed by the model source. View edits reuse the current history.
If the bundle is incomplete, locate the user's Laguna checkout or request the complete folder.

Read [the authoring contract](starter/AGENTS.md) and the scaffold. For a second worked example,
see [the library model](examples/library/model.js) and [view](examples/library/view.js).
Replace all starter content in the project, including the example checks. Keep the runtime unchanged.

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

    node "$L/cli.js" check --project "$P"
    node "$L/cli.js" atlas --project "$P"
    node "$L/cli.js" map --project "$P"
    node "$L/cli.js" inspect s1 --project "$P"
    node "$L/cli.js" export "$P/preview.html" --project "$P"

Run atlas before handing over the canvas. It adds the checked scenarios and explores beyond them.
Review pending counts and errors. Fix invalid action examples and add scenarios for overlooked
outcomes. Supply an action's examples array for representative inputs beyond its default input
(e.g. a declined card). In render, nextStep?.input can prefill the outgoing action's draft in a
selected journey. Keep original checkpoint state intact. For large or cyclic models define
explorationKey(state) only when grouped states have equivalent action outcomes. Include any
flags that affect behavior. Increase the additional action budget with atlas 300 if needed.
Report the number of named checks and additional paths separately. Explain grouping, skipped
branches and input limits. Never equate a drained queue with proof of every possible journey.

Fix failures and repeat. Choose a fresh export filename for revisions. The check command tests
behavior in memory and validates view exports. It cannot confirm the layout or button wiring.
When browser testing is available, open the exported file or serve it locally, exercise both paths,
check Map and Play, and fix runtime errors, overflow or unusable controls. For live local review run
`node "$L/cli.js" dev --project "$P" --port 3000` on an available port. Restart after model edits.
A local URL on a remote machine may be inaccessible to the user. Prefer a downloadable HTML artifact.
Do not publish externally unless requested.

Lead with the playable file or working preview link. Include the editable project location, a brief
walkthrough of two choices from the same checkpoint, assumptions, and what you verified. Explicitly
mention simulated behavior or untested UI. The HTML opens at the exported graph each time.
