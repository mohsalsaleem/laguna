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
2. **Decision** — [The core](src/core.js) observes the source checkpoint, checks the action exists,
   and runs it on copies of the state and input. The model calculates prices in cents. With Home,
   Debit and PICO5, the first pizza order costs 1650 + 250 − 500 = 1400 cents. The card declines.
3. **History** — A checkpoint stores its parent, incoming action, input and full state. The source
   checkout remains available. Repeating an identical transition from the same parent reuses its
   child unless a fork was requested. A different card produces a sibling outcome. Switching to
   Wallet from the decline creates a recovery path with the bag and discount retained.
4. **Verification** — [Scenarios](examples/pico/scenarios.json) are executable journeys with expected
   final fields. [The checker](src/check.js) starts fresh for each case. It checks model behavior.
   A browser test is still needed to verify that the view sends the expected payload.
5. **Discovery** — [Atlas](src/atlas.js) replays the named cases into one tree and breadth-first
   explores additional actions. Distinct state keys, action IDs and representative inputs bound
   repeats. An optional explorationKey groups equivalent states. The search budget and examples
   define what was attempted. A discovered branch has no independent assertion unless a test says so.
6. **Review** — [The canvas](src/app.js) uses ordered checkpoint IDs for the timeline and parent
   relationships for the map. [The SDK](src/sdk.js) mounts each view in its own shadow root.
   The next step can prefill a form. Its draft becomes durable when an action is submitted.
7. **Storage** — [The CLI](cli.js) saves local graph JSON under .laguna keyed by a hash of model.js.
   A dev server and local agent share that file. [The HTML exporter](src/export.js) embeds the
   graph, code and UI so another person can explore offline. Reloading the file restores the
   exported starting graph.

## Trace this path locally

From the repository root, with a fresh destination folder, run these commands. The final inspect
shows the successful branch. Inspect the map to see the declined sibling.

```sh
node cli.js add pico trace
node cli.js act checkout --from s3 --project trace
node cli.js act pay '{"address":"Home","card":"Debit","code":"PICO5"}' --project trace
node cli.js expect screen '"declined"' --project trace
node cli.js act pay '{"address":"Home","card":"Wallet","code":"PICO5"}' --from s5 --project trace
node cli.js inspect --project trace
node cli.js map --project trace
```

## Distribution

npm packages the runtime and built-in templates. npx launches the laguna executable.
[The registry](src/registry.js) distributes editable project files independently of the
runtime. The agent skill explains how to author, test and deliver those files. There is
no AI provider or model call inside the state engine.
