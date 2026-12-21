# One journey on iOS and Android

Laguna prepares a shared plan for two native UI test targets. The app team owns the
test fixture and controls. Each runner drives one named journey, checking where the
app actually landed at launch and after each action. The CLI only generates files.
Xcode and Android instrumentation still run the tests.

## Start from the current app

When a prototype has drifted, describe today's observable behavior directly.
[This example](laguna.journeys.json) opens a workout, inspects its targets and
reaches its management sheet without starting or changing the workout.

From the Laguna checkout, use a new output directory.

```sh
out="$(mktemp -d)"
cp docs/native/laguna.journeys.json "$out/"
node cli.js native "$out"
```

If the prototype is still authoritative, reuse its validated steps instead.

```sh
node cli.js export "$out" --tests --conformance --project starter
node cli.js native "$out"
```

The command writes `laguna.native.json`, `LagunaRunner.swift` and `LagunaRunner.kt`.
The plan contains fixture values. Use synthetic data. Keep bindings in separate files.
Rebuild in a fresh directory when upgrading the runners. A conflicting runner file
stops generation. Only use the output after a successful command.

## Run in a test target

- **iOS**. Include the Swift runner and your driver in the UI test target. Load the
  plan from a bundled test resource or send a small plan through a test environment
  variable. The [RaFit XCUITest example](RaFitWorkout.swift) reads `LAGUNA_PLAN`.
  From the shell, export `TEST_RUNNER_LAGUNA_PLAN="$(cat "$out/laguna.native.json")"`
  before running the test with xcodebuild. Use a resource for large plans.
- **Android**. Put the Kotlin runner under `src/androidTest/kotlin/laguna` and the plan
  under `src/androidTest/assets`. The [RaFit Compose example](RaFitWorkout.kt) is a
  method for the existing DefaultTabWalkTest class. It uses that class's seeded
  activity and rule. This fixture clears local test data. Run it on a disposable
  emulator only.
- Create a separate test case and reset the fixture per journey. Call
  `LagunaRunner.run` with the plan, the exact journey name and a driver. Settle
  asynchronous work in your binding before returning. Distinguish an unavailable
  control from a screen that hasn't finished loading.
- The examples assume RaFit's English demo and its existing workout fixture.
  They check navigation and available controls. They do not check pixels, remote
  sync, or whether the listed exercise weights are correct.

## Driver contract

The journey file needs `laguna: "journeys"`, a `start` with a `title`, and named
journeys with nonempty `steps`. Each step declares an `action` and the resulting
`title`. Titles are stable screen identifiers. They need not appear as headings.

- `perform` binds a semantic action to native controls. Its input is JSON text
  (`null` when omitted). Reject unrecognized actions and unsupported inputs.
  Simulated steps go to the separate `simulate` hook, which fails by default.
- `screen` must identify the active screen from the app. Avoid returning a title
  based on the last requested action. The runner checks the title independently.
- `availableActions` returns enabled, usable IDs in the modeled action set.
  `expectAvailable` and `expectUnavailable` check subsets. `actionIds` checks the
  complete set including unexpected IDs. `--conformance` requires that list at
  every checkpoint including launch. Export with conformance to obtain those lists.
- `assertField` must read the product and fail on a mismatch or unknown field.
  Decode the expected JSON to distinguish strings, zero, false and null.
  Explicit step and final `expect` fields are required. `expectUnchanged` checks
  both sides against the previous declared state. `--strict` additionally requires
  every supplied state field. The report lists fields omitted at any checkpoint
  under `unverified`. Keep that report alongside native test results.
- Use an intentionally wrong expected control to check a binding. For example,
  adding `missing-control` to the overview's required actions should fail at
  step 2 on both platforms. Launch is step 0.
