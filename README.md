# Mock-up Maps

A React Flow canvas where each node is a live instance of a web app. Actions connect a source node to a new state. Repeating an action from the same source state follows the existing link. Click any earlier node’s actual buttons or inputs to explore a different path.

## Run locally

From this directory with Node.js 22:

```sh
npm ci
npm run build
npm start
```

Open [the local workspace](http://127.0.0.1:4173). In the workshop, click **Choose a ticket**, then try **Attend in person** and **Join online** on the same ticket node. Both paths stay on the map. Drag the background to pan, or use the zoom controls to fit the graph.

**Run agent test** makes the built-in driver exercise the actual controls, check registration details, and select the restored form. Start typing in that form to take over. Draft typing is grouped on an untested node. Editing a node that already has children or checks opens a draft branch and keeps the original intact.

## Drive the map from an agent

```sh
node agent.mjs observe
node agent.mjs act '{"checkpoint":"s1","control":"choose-ticket"}'
node agent.mjs act '{"checkpoint":"s2","control":"online"}'
node agent.mjs expect '{"field":"value.attendance","value":"Online"}'
node agent.mjs restore '{"checkpoint":"s2"}'
```

| Tool | Contract |
| --- | --- |
| `observe` | Reports the selected node or a specified `checkpoint`, including title, visible values, controls, outgoing branches, and the map revision. |
| `act` | Clicks a tagged control or fills a tagged text field. Accepts a `checkpoint` to target any node, and `atRevision` to reject actions if the map has changed. A transition reports its source, destination, and whether it reused a link. |
| `expect` | Checks exact equality on `title` or `value.<key>` at the selected or specified checkpoint. Failed assertions make the CLI exit with status 1. |
| `restore` | Selects an existing playable node and makes it the target for subsequent agent calls. |
| `fork` | Selects a node and asks the next state change from it to create a new branch, even if an equivalent link exists. |

The loopback API exposes `GET /api/sessions` and `POST /api/tools` with JSON fields `session`, `tool`, and `args`. The CLI selects the tab when exactly one is connected. For multiple tabs, copy the intended tab’s session and set `MOCKUP_MAPS_SESSION`. The same CLI also works with the hosted demo.

## Connect another web app

Add a trusted ES module in `public/apps/` and open `/?app=/apps/your-app.mjs`, or set `MOCKUP_MAPS_APPS` to another directory of adapters and build assets. Set `MOCKUP_MAPS_PORT` on the server and CLI to use a different port.

Export a display `title` and `mount(root, { changed })`. The runtime mounts one independent instance per node. Keep state and DOM listeners scoped to that instance. For routing, use per-instance memory navigation. A new instance might initially mount in a detached root before the canvas attaches it. Return these methods:

- `snapshot()` returns the cloneable state required to restore the app. Use data such as local routes, form values, and open dialogs.
- `restore(state)` synchronously restores this instance. Restoration should be free of writes.
- `describe()` reports `{ title, values }` with stable keys and scalar values suitable for display and assertions.
- Optional `settle()` waits for asynchronous rendering after an agent action.

Tag controls with unique `data-map-control` IDs inside each instance. After a state change, call `changed({ label, action })`, using the control ID as the stable `action`. On draft input call `changed({ label, action, checkpoint: false })`. Previously linked clicks select the destination before executing the app handler. Apply `data-map-replay="evaluate"` if a control needs to re-evaluate its result each time. Snapshots use structural JSON equality, with sorted object fields. For a different snapshot format, export a `stateKey(snapshot)` that returns a deterministic string. An optional `runExample(invoke, initialCheckpoint)` supplies the built-in agent run.

The canvas preserves local app state in the browser tab. Use fixtures or isolated services for backend side effects. See [the workshop adapter](public/apps/workshop.mjs) for a complete example.

## Coolify staging

Open [Mock-up Maps Staging](https://mockup-maps-staging.mohsal.dev). To drive the hosted tab, use **Copy agent session** and set `MOCKUP_MAPS_SESSION` privately for the agent. Set `MOCKUP_MAPS_URL=https://mockup-maps-staging.mohsal.dev` for the CLI. Hosted sessions are scoped to the tab and expire when it closes or reloads.

The [manifest](.coolify/deploy.yaml) records the resource IDs. Generate the staged image definition with `node .coolify/bundle.mjs https://mockup-maps-staging.mohsal.dev`. Coolify stores the generated Dockerfile because this workspace has no Git remote. The image builds React Flow from the included source and lockfile. Changes require a bundle update and redeploy. The app has no database, migrations, volumes, background workers, or durable data to back up.

Verify staging with `MOCKUP_MAPS_URL=https://mockup-maps-staging.mohsal.dev node test/browser.mjs`. For a local server, omit the URL. Set `MOCKUP_MAPS_CHROME` if Chrome is in a custom location.
