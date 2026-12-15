# How Laguna works

An author writes two modules and a set of examples. The runtime turns actions into a tree of
playable checkpoints. The same model drives the agent, the scenario runner and the canvas.

```mermaid
flowchart LR
  R[Template or agent] --> M[model.js]
  R --> V[view.js]
  R --> S[scenarios.json]
  M --> C[Core]
  S --> A[Checks and exploration]
  A --> C
  C --> G[Checkpoint tree]
  G --> J[Journey index]
  G --> U[Canvas]
  V --> U
  U -->|action and input| C
  CLI --> C
  J --> U
```

## Follow a declined payment

1. **Authoring** — [Pico's model](examples/pico/model.js) describes the initial state, screen titles
   and actions available at each state. The [view](examples/pico/view.js) contains the checkout
   inputs. Its submit handler dispatches pay with address, card and promo code.
2. **Decision** — [The core](src/core.ts) observes the source checkpoint, checks the action exists,
   and runs it on copies of the state and input. The model calculates prices in cents. With Home,
   Debit and PICO5, the first pizza order costs 1650 + 250 − 500 = 1400 cents. The card declines.
3. **History** — A checkpoint stores its parent, incoming action, input and full state. The source
   checkout remains available. Repeating an identical transition from the same parent reuses its
   child unless a fork was requested. A different card produces a sibling outcome. Switching to
   Wallet from the decline creates a recovery path with the bag and discount retained.
4. **Verification** — [Scenarios](examples/pico/scenarios.json) are executable journeys with expected
   final fields. [The checker](src/check.ts) starts fresh for each case. It checks model behavior.
   A browser test is still needed to verify that the view sends the expected payload.
5. **Discovery** — [Atlas](src/atlas.ts) replays the named cases into one tree and breadth-first
   explores additional actions. Distinct state keys, action IDs and representative inputs bound
   repeats. An optional explorationKey groups equivalent states. The search budget and examples
   define what was attempted. A discovered branch has no independent assertion unless a test says so.
6. **Review** — [The canvas](src/app.ts) uses ordered checkpoint IDs for the timeline and parent
   relationships for the map. [The SDK](src/sdk.ts) mounts each view in its own shadow root.
   The next step can prefill a form. Its draft becomes durable when an action is submitted.
7. **Storage** — [The CLI](src/cli.ts) saves local graph JSON under .laguna keyed by a hash of model.js.
   A dev server and local agent share that file. [The HTML exporter](src/export.ts) embeds the
   graph, code and UI so another person can explore offline. Reloading the file restores the
   exported starting graph.

## Trace this path locally

From the repository root, with a fresh destination folder, run these commands. The final inspect
shows the successful branch. The full graph shows the declined sibling.

```sh
node cli.js init trace --template pico
node cli.js act checkout --from s3 --project trace
node cli.js act pay '{"address":"Home","card":"Debit","code":"PICO5"}' --project trace
node cli.js act pay '{"address":"Home","card":"Wallet","code":"PICO5"}' --from s5 --project trace
node cli.js inspect --project trace
node cli.js inspect --all --project trace
```

## Distribution

npm packages the runtime and built-in templates. npx launches the laguna executable.
[Templates](src/templates.ts) are copied into a new project as editable files.

## View checks and reviewer feedback

[rendered.ts](src/rendered.ts) starts a headless Chromium-family browser over the DevTools
protocol and loads a page that inlines the model, view and [drive.ts](src/drive.ts). The
driver mounts each scenario checkpoint, clicks candidate controls and compares the command
each one sends with the scenario step. It changes one form field at a time to find the field
behind a differing input value. No automation package is required.

[feedback.ts](src/feedback.ts) is the notes panel in the workspace and in exports. A note
stores the actions from the start to its screen, because checkpoint IDs differ between
graphs. [inbox.ts](src/inbox.ts) saves imported notes in .laguna/feedback.json and replays
each path against the current model when listing them. The agent skill explains how to author, test and deliver those files. There is
no AI provider or model call inside the state engine.

## Runtime performance in 0.2

A WeakMap associates each graph spine with ID, child, canonical state and transition indexes.
The newest branch extends its index in place. Access to an older retained graph reconstructs
the earlier index, preserving snapshot semantics. Disk encoding records changed and deleted fields.
Atlas shares the scenario replay code with check, and CLI exploration runs in a worker thread.

On this development machine, nine alternating runs of the original and migrated implementations
gave the following median in-process timings. They exclude package startup, worker startup, I/O
and browser rendering. Use npm run bench to measure the current revision locally.

| Workload | 0.1 | 0.2 |
| --- | ---: | ---: |
| Pico exploration | 74.0 ms | 27.2 ms |
| 1,000 observations | 64.6 ms | 23.6 ms |
| 1,000 forced forks | 351.4 ms | 81.3 ms |

The browser lays out fixed-size slots before mounting views. It reuses spatial positions on
selection, releases out-of-viewport cards and schedules zoom/pan rendering with animation frames.
Live development uses filesystem events and server-sent notifications.

## Canvas performance in 0.3

[Layout](src/canvas.ts) stores columns in depth order. Each column is sorted by vertical
position. Binary search locates the first candidate and iteration stops below the viewport.
The parent centers also follow this order, so the same technique clips connector bounds.
A long connector can cross the viewport even if neither endpoint is visible.

The app checks for a retained prefix before reconciling new checkpoints. Extending a leaf
reuses its vertical space. A fork adds one row to ancestor bands and shifts the following
sibling subtrees. Existing column order survives these moves. More than 64 additions at once
use a linear rebuild to avoid repeatedly shifting large subtrees. Inserting into a column
can still move an array suffix. Switching map scope or replacing history rebuilds layout.

Selection changes notify listeners on the old and new keys. Card listeners are removed on
release. Journey and timeline listeners are scoped to their current lists. A parent card
is invalidated on append because its observed children changed.

Frames coalesce viewport changes and prioritize the active checkpoint, live cards, then
previews and summaries. A new transform cancels queued card mounts. The scheduler yields between jobs. A single slow view or a large synchronous layout can still
exceed that budget. The inspector displays checkpoints in groups of 100.

See [measurements and profiling](BENCHMARKS.md) for the scope of these improvements.

## Critical rendering in 0.3.1

After a graph update, draw chooses a single camera position. Heading clicks request
focus directly. The active card mounts or moves in the same task as the graph commit.
A hosted click can therefore activate a live card during event dispatch. Local project
mode must first await the graph response. Reusing a compatible tile preserves its view.

Panning and wheel input still coalesce onto the next animation frame. Pending jobs
belonging to the previous viewport are discarded. The frame scheduler takes 36% of
the shortest recent valid frame interval, capped at 6 ms and floored at 1 ms. That
gives about 3 ms at 120 Hz. The deadline uses the frame timestamp so earlier callbacks
consume the available time. At least one job runs to avoid starving background work.

## Large graph loading and synchronization

The engine builds ID and child indexes from checkpoint metadata. The first action
at a parent indexes that parent's existing transitions. Reading a checkpoint
does not hash every state. New snapshots retain a length in an insertion-ordered
log. Agent replay can append repeatedly without copying the whole array each time.
Reading `graph.nodes` materializes the prefix once. A fork from an older prefix
gets an independent index. Treat snapshots as immutable.

The development client requests newline-delimited JSON from `/graph`. Its header
includes the active ID, count, review metadata and a token. A SHA-256 digest covers
the model version and existing checkpoint prefix. Review metadata has its own digest.
When a client presents a matching prefix, only additions are transferred. Selection
alone can reuse the same array. A reset, rewrite or mismatch triggers a full transfer.
The client checks the expected count before committing updates. Existing JSON clients
can keep using the original endpoint without the streaming Accept header.

The saved graph is an append-only log in disk format 3. The first line names the format.
Each later line is one record: a checkpoint with the fields that differ from its parent, the
active selection or the review. A new checkpoint or selection is one appended line. Atlas
results, resets and agent plans replace the file by rename, as does a log holding many
superseded selection records. Readers ignore an unfinished last line. Formats 1 and 2 are
still read and are rewritten as a log by the next full write.

A running dev server keeps the decoded graph and recent prefix digests. When another
process appends, the server reads and decodes only the new lines. It identifies a file that
merely grew by its inode, creation time and the last bytes it read. A replaced file causes
one full read.

## One owner per project

A dev server writes its port and a random token to .laguna/server.json and removes the
record when it stops. [client.ts](src/client.ts) is the entry point. For check, atlas,
export, feedback, inspect, act, restore and reset it sends the parsed command to that server
and prints the reply. The server already holds the sources, the graph and one headless
browser for view checks, which closes after five idle minutes. The client loads the full CLI
and runs the command itself when no server answers, when the token is refused, or when the
model on disk is newer than the one the server has loaded. Set LAGUNA_NO_SERVER=1 to always
run in the calling process. `laguna agent` forwards each request to the same server.
Both endpoints accept only requests that carry the token and no Origin header.

A compiled TypeScript project is kept in .laguna/bundle.json with the stamps of every file
that contributed, so a new process skips the compiler until one of them changes. Exports
encode each runtime module once and link them with an import map.

## Properties

[verify.ts](src/verify.ts) searches breadth first over distinct states from the initial
state, trying each action's input and examples, up to 5,000 states. A function property
must hold in every state found. A `{when, reach}` property requires some `reach` state to be
reachable from every `when` state. Because the search is breadth first, each reported
counterexample is a shortest path. When the limit stops the search, unexpanded states count
as able to reach anything, so a reported dead end is always real and `complete` is false.

New checkpoints keep their parent's field order followed by any new fields, the order a
save and reload produces, so in-memory and reloaded checkpoints hash to the same token.
Canonical state keys are computed once per recorded state. Project sources are reread,
and TypeScript projects recompiled, only when a contributing file's stamp changes. A new
file that would shadow an existing import is picked up after any tracked file changes.

Each batch of up to 256 checkpoints stores equal serialized states once. State getters
parse and freeze these values on demand. Observation and action inputs remain detached.
Exports of at least 256 checkpoints embed the same batches. For graphs of at least
4,096 checkpoints the browser yields between portions of metadata indexing and initial
tree layout. These tasks run cooperatively on the main thread. The loading preview is
inert until the graph is ready. Views with side effects should implement disposal.
