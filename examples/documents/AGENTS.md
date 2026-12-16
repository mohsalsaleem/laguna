Build the requested prototype in this folder by editing model.js, view.js and scenarios.json.
Keep model.js and view.js self-contained ES modules. Fake data only. Do not edit the Laguna runtime.
Use `laguna`, or `node /path/to/laguna/cli.js` when it is not installed.

model.js default-exports {name, initial, title(state), actions(state), journey?, properties?}.
- initial: plain JSON. title: a short name for the current screen.
- actions(state): only the actions valid now, as {id: {label, input?, examples?, run(state, input)}}.
  run is pure and returns the whole next state. Throw on invalid input. No DOM, randomness,
  clock, network or shared mutable state. input is the default; examples are other inputs to try.
- journey: [{from?, action, input?}] seeds the map. IDs start at s1. A last {from:'s1'} selects home.
- properties: {name: state => boolean} must hold everywhere. {name: {when, reach}} means every
  state matching when can still reach a state matching reach.

view.js exports render({state, title, actions, h, act, button, ui}) returning a DOM node, and
optionally css (string) or theme.
- h(tag, attributes, ...children). button(id, text?, input?, props?) dispatches an action.
  act(id, input) does the same from a custom handler.
- Cards are 352px wide. Each screen mounts on its own, so keep element references local.
- Form drafts are lost on navigation. Put anything that must persist in model state.

scenarios.json is [{name, steps: [{action, input?}], expect: {field: value}}]. Each starts from
the initial state. expect compares top-level state fields after the last step.

Run `laguna check`, then `laguna atlas`, then `laguna export FILE.html`. Keep existing
scenarios and journeys when revising unless asked to reset.
