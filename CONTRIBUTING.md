# Contributing

Laguna needs Node.js 22.18 or later. The runtime has no dependencies. Development uses
TypeScript for type checking and playwright-core for the browser benchmarks.

```sh
npm install
npm test             # builds dist/ by stripping types, then runs the tests
npm run typecheck
npm run test:pack    # packs the package and runs it through npx offline
```

Tests that drive a browser use an installed Chrome, Chromium or Edge and are skipped
without one. Set CHROME_BIN to choose a binary.

Source lives in src/ as TypeScript that Node can run after type stripping, so avoid
enums, namespaces and parameter properties. Keep the runtime free of dependencies.
[ARCHITECTURE.md](ARCHITECTURE.md) explains how the pieces fit.

Run `npm test` and `npm run typecheck` before opening a pull request. Add a test for a
behaviour change and update README.md or skills/laguna/SKILL.md when a command or its output changes.
