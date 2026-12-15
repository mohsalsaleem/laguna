# Changelog

## 0.4.0

First public release.

- `check` clicks the rendered controls for every scenario step in headless Chrome, Chromium
  or Edge, and verifies model `properties` with a shortest path to each violation.
- Exports have a Feedback panel. `laguna feedback FILE` imports a reviewer's notes and the
  paths they explored.
- The saved graph is an append-only log. A running `dev` server answers CLI commands and
  agent requests for its project.
- The design review reads graph shape and declared properties instead of English wording.
- The CLI has twelve commands. `goal`, `audit`, `coverage`, `fork`, `diff`, `map`, `doctor`
  and others became flags of `atlas`, `act`, `inspect` and `check`.
- Removed the template registry and the `add` command. Use `init DIR --template NAME`.
- Kits no longer include illustrations. `ui.art` and `ui.routeMap` were removed.
- Saved reviews and the API say `journeys` where they said `routes`.
