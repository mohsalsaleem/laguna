# Define the product before the model

Derive independently testable requirements from the user's goals. Include permissions,
interruptions, recovery and alternate outcomes where relevant. Assign stable IDs and
preserve them across edits. Record unresolved questions instead of silently deciding them.
Use the optional spec.json alongside scenarios.json.

    {
      "requirements": [
        {"id":"DOC-1","description":"Readers can open shared files","scenarios":["Open shared file"]},
        {"id":"DOC-2","description":"Readers cannot edit","properties":["Readers cannot write"]}
      ],
      "decisions": [{"id":"D1","question":"Can readers download files?"}]
    }

Add an "answer" once a decision is made. Link evidence by exact, unique names. A requirement
needs at least one link and all linked checks must pass. Review the links yourself. A passing
test can still miss the user's intent.

Every scenario needs a final nonempty expect object. On an individual action step use
expect for intermediate state, expectScreen for its title, expectUnchanged for a list of
preserved fields, and expectAvailable or expectUnavailable for lists of action IDs.

    laguna requirements
    laguna coverage
    laguna check --strict

Coverage evaluates the model. Check also exercises rendered controls. Inspect failed traces,
missing evidence, partial coverage and unresolved decisions. Strict checks fail for those,
skipped browser checks, inconclusive searches and unexercised rules. Use --limit N to adjust
the default 5,000-state property budget. --model explicitly omits browser checks.

Report gaps honestly. Keep old requirements when a feature regresses. Never delete evidence
or weaken an assertion just to pass. Share the HTML only with appropriate recipients because
it embeds the spec, decisions, scenarios and model verification results.

Run laguna gaps and laguna explain GAP-ID before final checks. Add --synth to both
for extra inputs. Review a suggested outcome scenario against the product goal before
saving it. Use terminal, waiting and failure predicates on the model to mark intentional
endings and states that need a way out. Add a reach property for mandatory recovery.

laguna check --gaps --strict fails on counterexamples, incomplete searches and missing
evidence. Review questions are advisory. Agent requests support {"op":"gaps"},
{"op":"explain","gap":"GAP-ID"} and {"op":"check","gaps":true,"strict":true}.
