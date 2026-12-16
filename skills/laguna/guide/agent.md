# Agent protocol

`laguna agent` reads one JSON request per line and writes one response per line.
`laguna agent FILE.json` runs a single request. A failed request returns `ok:false` and the
session continues. An optional `id` is echoed. `{"op":"help"}` lists operations.

| op | Does |
| --- | --- |
| `context` | Smallest read: `from`, `action`, `fields` |
| `inspect` | State, action IDs, defaults and examples at the selection or `from` |
| `preview` | Run `steps` in memory; nothing is saved |
| `apply` | Save a plan; include the preview's `revision` |
| `capture` | Turn the path to `from` into a scenario: `name`, `fields` |
| `requirements` | Read the optional product spec |
| `coverage` | Evaluate evidence and decisions. Supports strict and limit like check |
| `diff` | Replay laguna.baseline.json against current behavior. Optional `against` reads it from a Git revision. |
| `check` | Same as the command; `"model":true` skips the browser |
| `atlas` | Same as the command; optional `limit` |
| `goal` | `name`, `expect`, optional `from` |
| `draft`, `propose`, `feedback` | See review.md |

See [simulation](simulation.md) for actor, event and advance steps. Plans also accept the scenario assertions.

A step is `{from?, action?, input?, as?, expect?, fork?}`. `as` names the resulting checkpoint;
later steps and `focus` refer to it as `$name`. Omitted input uses the action's default.
Repeating a transition reuses its checkpoint unless `fork:true`.

    {"op":"preview","steps":[{"from":"s1","action":"order","input":{"drink":"Espresso"},"as":"receipt","expect":{"drink":"Espresso"}}],"focus":"$receipt"}
    {"op":"capture","from":"s3","name":"Espresso receipt","fields":["screen","drink"]}

A failed step reports its number and the available action IDs. Preview IDs are provisional.
To save, resend with `op:"apply"` and the returned `revision`; on a conflict, inspect again.
Merge captured scenarios into scenarios.json without dropping existing ones, then run
`check` and `atlas`. A Pico project includes author.json as a worked plan.

When revising a project with a baseline, use diff and check with affected:true. Read
regressions, changed paths, permissions and requirements. A changed view selects every
scenario. Run the full check before delivery. Keep the approved baseline intact unless
asked to approve new behavior. Use laguna baseline save for initial approval and --replace
only after review. The file includes state and inputs.
