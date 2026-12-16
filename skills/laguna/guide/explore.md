# Explore and review the model

## Properties

    properties:{
      'Total is never negative': s=>s.total>=0,
      'A declined card can still be paid': {when:s=>s.screen==='declined', reach:s=>s.screen==='placed'}
    }

`check` searches declared examples and scenario paths (default budget 5,000) and reports the shortest steps to each
violation. `complete:false` means the limit was reached. Unproven rules are inconclusive. A conditional rule with no trigger in a complete search is unexercised.

## Atlas

`laguna atlas` replays the scenarios, explores further and saves the map. Read:
- `findings`: questions about endings, duplicate labels, actions that change nothing, loops,
  traps and recovery. Each names a checkpoint in `at`. They are questions, not defects.
- `pending`: known attempts left when the budget ran out. Raise it with `laguna atlas 300` (max 500).
- `errors`: action examples the model rejected. Fix the example or the action.

`laguna atlas --dry` reports without saving. Exploration tries each action's `input` and
`examples`; it does not enumerate free text. Add examples for inputs that change the outcome.

## Synthesized inputs

`laguna synth` finds inputs the examples miss. It runs the model under block coverage and keeps
an input when it runs a new branch or reaches a new screen. Read `screens` (reached only this
way), `discoveries` (with `steps` to replay) and `rejections` (inputs the model throws on; the
view must prevent them). `check --synth` and `atlas --synth` then explore them too. Add a
discovery that matters to the action's `examples` or a scenario so it is kept on purpose.

## Goals

Ask whether an outcome is reachable and record the path:

    laguna atlas --goal '{"screen":"placed","card":"Wallet"}' --name "Pay by Wallet" --from s4

`found` includes the path. `limited` and `unseen` are inconclusive, not proof of impossibility.
Point the reviewer to Journeys → Design review.

## Large or cyclic models

Define `explorationKey(state)` on the model to group states that behave the same. Include
every field that changes which actions exist or what they do. Say what was grouped when you report.

## Seeding

`journey` in the model seeds a few checkpoints: `{from:'s2', action:'choose', input:{...}}`
branches from s2. The same action and input from the same parent reuse a checkpoint. In
`render`, `nextStep?.input` can prefill the outgoing action's form on a selected journey.
