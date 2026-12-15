Build the requested interactive prototype here. Adapt the starting template in model.js and view.js.
Keep these two files self-contained ES modules. Use fake data only. Do not modify the Laguna runtime.

model.js exports a default object with name, initial (plain JSON), title(state), actions(state)
and optional journey. Each available action has a stable ID, label, optional example input and a pure
run(state, input) returning the entire next JSON state. Reject invalid inputs. No DOM, randomness,
real requests, shared mutable state or wall clock in the model. Keep meaningful intermediate states
and recovery paths available. Include a short journey of {from,action,input} commands to illustrate
the main path and a failure or alternative. Checkpoint IDs start at s1. A final {from:'s1'} selects home.

view.js exports css (string) and render({state,title,actions,h,act,button}). Return a DOM node.
h(tag,attributes,...children) accepts strings, nodes and arrays, lower-case event handlers and style objects.
button(id,text?,input?,props?) dispatches a model action. Use act(id,input) in custom handlers.
Cards are 352px wide. Use local element references. Every screen is mounted independently.
Draft form values are transient until submitted. Put anything that must survive navigation in the model.

Use laguna from this directory. When the laguna command is not installed, use node /path/to/laguna/cli.js. Run inspect ID and act ACTION
'{"key":"value"}' --from ID to verify at least two paths, then inspect --all for the graph. Test with a
temporary copy if the user already has a graph. Start dev and give the user a short walkthrough.
The dev server reloads after model edits. Preserve existing journeys unless the user requests a reset.

Use laguna agent for a JSON-lines session or laguna agent plan.json for a single request.
Start with {"op":"inspect"}. Preview a batch before saving it with apply and the returned
revision. Label steps with as and reference those labels as $name in later from or focus
fields. Use capture to turn the selected path into a replayed scenario. Merge it into
scenarios.json and run check and atlas. Never discard prior cases when revising a project.

Replace scenarios.json with named test cases for your model. Each starts from the initial state.
Specify steps as an array of {action,input?}, and expect as the top-level fields to compare after
the final step. Run laguna check before export. This does not write to the user's history.

For live approval use the agent's propose operation with a title and steps. For source
changes in a JavaScript project, use draft and edit the returned copies, then propose
with draft set to true. Read feedback before replacing a proposal. The reviewer decides
in the dev canvas. Do not run apply or atlas against the saved project during review.

Use viewport: 'desktop' for a full-window workspace with 1280 × 800 map cards.
Keep narrow review panes usable. Store selections and service outcomes in model state.

Prefer the injected ui helpers, shop or desk theme, and deterministic services in run(state,input,services).
Ask the agent protocol for context with only the checkpoint, action and fields relevant to the edit.
