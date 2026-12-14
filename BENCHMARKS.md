# Laguna v0.3 canvas benchmarks

Run `npm run bench:scale` in a checkout with Node 22.18 or later. The script builds
the current TypeScript sources and compares [v0.2 loops](benchmarks/legacy.mjs) extracted
from commit 393ee70 with the [current layout](src/canvas.ts). The baseline retains the
original map scan, band calculation and SVG path string construction. The harness excludes
DOM operations in both versions.

## Visibility lookup

Median microseconds per query, lower is better. Each query finds checkpoint IDs inside
a 1440 × 900 viewport at 75% zoom with 90 px overscan. All 256 sampled sets of IDs matched.

| Checkpoints | v0.2 scan (µs) | v0.3 index (µs) | Speedup |
| ---: | ---: | ---: | ---: |
| 100 | 21.750 | 2.550 | 8.5× |
| 1,000 | 202.250 | 3.075 | 65.8× |
| 10,000 | 2,127.500 | 4.225 | 504× |
| 100,000 | 20,843.750 | 5.675 | 3,673× |

The speedup applies only to finding visible IDs. It depends on viewport density.
Zooming out to include every checkpoint still requires visiting each result.

## Layout work

Times are milliseconds. Build is a single initial layout, so treat small differences
as noisy. Append is the median of nine individual additions, each extending a different
leaf near the end of the tree. Values below the timer resolution are reported as <1 ms.

| Checkpoints | v0.2 build | v0.3 build | v0.2 append | v0.3 append |
| ---: | ---: | ---: | ---: | ---: |
| 100 | 1 | <1 | <1 | <1 |
| 1,000 | 2 | 1 | <1 | <1 |
| 10,000 | 29 | 11 | 5 | <1 |
| 100,000 | 330 | 113 | 89 | <1 |

v0.2 builds the complete connector string during layout. v0.3 defers visible connector
generation to paint, outside these layout timings. A fork near the top of a tree may move
many existing branches and cost more than a leaf extension.

## Measurement conditions

These measurements used an isolated V8 runtime with TypeScript 5.7.3 transpilation
targeting ES2022 and a millisecond wall clock. Node uses its high-resolution timer when
rerunning the [same workload](benchmarks/scale.mjs). Engine, hardware, garbage collection
and timer differences can substantially change absolute timings and ratios.

Fixtures are deterministic breadth-first four-way trees containing IDs and parent links.
Each scale cycles through 64 camera positions. One warm-up batch precedes seven timed
batches. The median batch time is divided by its iteration count. The scan uses 40,000,
4,000, 400 and 64 iterations respectively. The index uses 40,000 at every scale to
resolve sub-millisecond operations. The harness checks sorted results before reporting.

The measurements exclude graph creation and copying, model actions, network transfer,
storage, DOM updates, browser layout and frame presentation. Server synchronization and
persisting whole snapshots can still take time proportional to the graph size.

## Profile an interactive session

Open Laguna in a browser. In DevTools run `window.lagunaProfile.reset()`, interact with
the prototype, then run `console.table(window.lagunaProfile.report())`. Each phase keeps
the last 256 samples and reports p50 and p95 milliseconds. The paint phase includes query
and edge work. Scheduled card mounts and journey screen renders are measured separately.
Use the browser performance timeline to measure dropped frames and presentation latency.

## Running the browser comparison

Use a full Git checkout containing commit `ea4d6eb`, Node 22.18+ and installed
Google Chrome. Run from the repository root.

```sh
npm install
npm test
npm run bench:browser
```

The current harness compares `ea4d6eb` from Git with the current working tree. Each
profile tests 100, 1,000, 10,000 and 100,000 checkpoints. The default is 96 samples
across four profiles, two revisions and three alternating pairs per size. The terminal
prints median results and each completed sample updates `browser-results.json`. Copy
that file before rerunning if you need to keep the previous result.

| PROFILE | View | Chrome CPU slowdown |
| --- | --- | ---: |
| simple | Original delivery card | 1× |
| pico | Pico restaurant list, menu and bag | 1× |
| simple-4x | Original delivery card | 4× |
| pico-4x | Pico restaurant list, menu and bag | 4× |

For a quick check on macOS or Linux run `PROFILE=simple RUNS=1 npm run bench:browser`.
Set `HEADED=1` to see Chrome and keep it in the foreground. Use `CHROME_BIN` for an
alternative Chromium executable. A 4× slowdown approximates slower main-thread execution.
It does not simulate a specific phone or GPU. The benchmark runs locally without CI.
The GitHub workflow is manual only.

Playwright uses a fresh 1440 × 900 context per sample and fulfills requests in memory.
Both revisions receive identical four-way trees for each profile. Pico uses the checked-out
model, actions, CSS, SVG illustrations and renderer with repeated example states on a
synthetic graph. Gestures use the canvas background for Pico wheel events so tall menu
cards cannot consume the zoom input.

### Read the timing results

- Ready time starts at navigation and ends one animation frame after the active card
  mounts. It includes generating the graph, loading modules and computing layout.
- Pan and zoom p95 measure frame callback intervals during 60 pointer moves and 30 wheel
  inputs. Slow frames exceed 25 ms. Late frames exceed 1.5 times the median interval of
  an idle 12-frame sample. Use the reported cadence to verify high refresh rates.
  These are stutter indicators. Exact presentation timing requires compositor traces.
- Selection measures pointer down on the previous checkpoint through one frame after
  it becomes live and active. The candidate must also have mounted it by the time the
  click reaches the window. A missed synchronous commit fails the run.
- Raw data includes long tasks during gestures and the maximum Event Timing duration
  for Play. Null means Chrome supplied no qualifying event.

Compare the simple profile against the same-machine baseline. The v0.3.1 goals are
median selection at or below 33 ms and small-map readiness at or below 50 ms on the
original 60 Hz test setup. These are targets pending local validation.

### Memory and garbage collection

After all interaction timings, the harness returns to Map, forces collection and records
a starting snapshot. It traces three Play → Map cycles, stops tracing, samples again,
then forces collection and measures retained JavaScript heap, DOM nodes and listeners.
Growth is the signed difference between the two post-collection heaps. Compare the
same profile and size across revisions. A single positive delta can include cache warmup
and is insufficient to establish a leak. Heap values exclude GPU and other process memory.

GC counts and maximum duration use complete Chrome MinorGC and MajorGC trace events
during those cycles. Zero means no matching events were observed. Forced collections
are excluded from the trace. Their raw round-trip times include protocol overhead.
The report gives a starting point for setting per-profile memory budgets after repeat runs.

### Longer memory test

Run `npm run bench:soak` for a separate comparison at 10,000 checkpoints. This
uses Pico, one sample per revision and 300 Play → Map cycles by default. Set
`CYCLES=30` for a shorter run. Use a multiple of three, at least 30. Select
another profile with `PROFILE=pico-4x npm run bench:soak` or change the number of
pairs with `RUNS`. Each group of three cycles uses the same page, records a new
post-collection sample and prints heap bytes, DOM nodes and listeners. Inspect
`history` in `browser-soak.json` for the retained samples (100 by default). The `memory`
field and summary table cover the first group for comparison with normal runs.
Look for sustained growth across multiple runs after warmup.

The Chrome comparison injects an in-memory graph in both revisions. This isolates
runtime work and excludes the development server's incremental transfer, parsing
of offline exports and network latency. Ready time still requires a live card.
A read-only preview during initialization does not count as ready.

### Regression checks

The browser benchmark checks candidate medians against the same machine's
baseline for each size and profile with at least three runs. It exits nonzero
after writing results if a limit is exceeded. These initial guardrails allow
for timing noise and can be adjusted in `benchmarks/budgets.mjs`.

| Metric | Upper limit |
| --- | --- |
| Ready | 1.2 × baseline + 8 ms |
| Selection | Greater of 40 ms and baseline + 8 ms |
| Retained heap | 1.1 × baseline + 1 MiB |
| Late frame share | Baseline + 2 percentage points |
| Median maximum GC event | Greater of 16.7 ms and baseline + 5 ms |

For each candidate soak run, compare the median of samples 2–4 with the
median of the last three. Growth above 1 MiB of JS heap, 150 DOM nodes or
16 listeners fails the check. The benchmark stops collecting frame and input
history before tracing and disposes the view readiness handles on every switch.
A failure calls for inspecting retained objects in Chrome before attributing
growth to the app or to the runner.

### Streaming and agent edits

Run `npm run bench:stream` to measure the current checkout on loopback with
Chrome and the real development CLI. The runner creates a temporary Pico project
per sample and leaves your project files untouched. It loads 100, 1,000, 10,000
and 100,000 checkpoints three times each by default. Set `RUNS=1` for a smoke test.
The runner records results in `browser-stream.json`.

Ready time includes navigation, the initial graph fetch and live card rendering.
After the initial event stream connects, separate CLI processes append a checkpoint
and restore the previous selection. Update latency includes process startup, disk
access, change detection, transfer and the next frame after the active view appears.
Byte counts are uncompressed graph response bodies. The benchmark verifies the
initial checkpoint count, one transmitted addition and zero transmitted checkpoints
on restore. Server disk reads and prefix hashing still scale with graph size.

## Historical v0.2 versus v0.3 run on December 14, 2026

Candidate `47a2d3f` and baseline `393ee70`, tested on macOS 26.5.2 (arm64)
with Node 22.20.0, npm 10.9.3, and Chrome 159.0.8154.58. All 16 tests passed.

[Raw Chrome results](benchmarks/results/2026-12-14-47a2d3f/browser-results.json)
contain all 24 samples. The [scale output](benchmarks/results/2026-12-14-47a2d3f/scale-results.txt)
records all four graph sizes.

| Checkpoints | Chrome ready (ms), baseline → candidate | Chrome selection (ms), baseline → candidate |
| ---: | ---: | ---: |
| 100 | 40.3 → 74.1 | 32.8 → 48.6 |
| 1,000 | 45.6 → 50.9 | 32.2 → 48.7 |
| 10,000 | 44.7 → 50.0 | 31.5 → 48.2 |
| 100,000 | 206.1 → 149.4 | 31.9 → 49.7 |

Chrome pan and zoom p95 stayed between 16.7 and 16.8 ms across all sizes.
At 100,000 checkpoints, scale build time went from 114.60 to 24.20 ms and
the median visibility query went from 633.73 to 0.188 µs.

## v0.3.1 browser run on December 14, 2026

Candidate `0e5e331` and baseline `47a2d3f`, tested on macOS 26.5.2 (arm64) with Node 22.20.0, npm 10.9.3, and Chrome 159.0.8154.58. All 18 tests passed.

[Raw browser results](benchmarks/results/2026-12-14-0e5e331/browser-results.json) contain all 96 samples, including frame timing, checkpoint selection, retained JavaScript heap, and garbage collection events. Each size and profile includes three samples per revision.

The original v0.3.1 terminal table pooled samples across profiles. The current summary groups by profile, size and revision. The table below calculates medians separately from the raw rows for each profile.

| Profile | Ready at 100,000 (ms) | Select at 100,000 (ms) | Retained heap at 100,000 (MiB) |
| --- | ---: | ---: | ---: |
| simple | 138.7 → 136.5 | 48.1 → 31.4 | 36.6 → 36.6 |
| pico | 498.2 → 472.9 | 48.9 → 32.2 | 137.6 → 137.6 |
| simple-4x | 538.6 → 506.0 | 48.4 → 32.4 | 36.6 → 36.6 |
| pico-4x | 2051.9 → 1961.0 | 49.5 → 31.7 | 137.6 → 137.6 |

Values are medians shown as baseline → candidate. At 100 checkpoints on the simple profile, readiness was 56.5 → 36.6 ms and selection was 48.1 → 32.6 ms.

## Browser and soak run on December 14, 2026

Candidate `ea4d6eb` and baseline `0e5e331`, tested on macOS 26.5.2 (arm64) with Node 22.20.0, npm 10.9.3, and Chrome 159.0.8154.58. All 24 tests passed.

[Raw browser results](benchmarks/results/2026-12-14-ea4d6eb/browser-results.json) contain all 96 samples.
At 100,000 checkpoints, the medians were:

| Profile | Ready (ms), baseline → candidate | Selection (ms), baseline → candidate | Retained heap (MiB), baseline → candidate |
| --- | ---: | ---: | ---: |
| simple | 132.4 → 68.6 | 31.8 → 31.9 | 36.6 → 24.8 |
| pico | 473.4 → 72.2 | 32.3 → 31.5 | 137.6 → 28.9 |
| simple-4x | 511.5 → 264.0 | 32.4 → 31.4 | 36.6 → 24.8 |
| pico-4x | 2006.0 → 286.7 | 30.1 → 33.1 | 137.6 → 28.9 |

[Raw soak results](benchmarks/results/2026-12-14-ea4d6eb/browser-soak.json) contain ten post-collection
snapshots per revision for Pico at 10,000 checkpoints. Each run used 30 Play → Map cycles.
The first and last snapshots were recorded after cycles 3 and 30.

| Revision | Heap (MiB), first → last | Heap range (MiB) | DOM nodes, first → last | JS listeners, first → last |
| --- | ---: | ---: | ---: | ---: |
| Baseline | 16.0 → 16.2 | 16.0–16.2 | 2751 → 4857 | 102 → 318 |
| Candidate | 5.2 → 5.4 | 5.2–5.4 | 2751 → 4857 | 102 → 318 |
Both soak runs added 234 DOM nodes and 24 JavaScript listeners between each
successive sample. The candidate retained less JavaScript heap while the node
and listener counts grew at the same rate in this run.

### GC investigation for the December 14 results

Of 41 additional GC events in the candidate, 30 occurred at 100,000 checkpoints.
All six MajorGC events were at that size. The trace spans repeated mode switches.
Returning to Map reconstructed the tree even when the checkpoint array was unchanged.
The current runtime keeps one map layout across mode switches and uses a separate
layout for Play or a single route. This trades memory while playing for fewer
rebuilds. A new trace is needed to quantify the effect. The previous growth in
DOM and listener counts also warrants retesting with the corrected readiness checks.

## Browser, soak and stream run on December 14, 2026

Candidate `974cb78` and comparison baseline `ea4d6eb`.
Measured on macOS 26.5.2 (arm64) with Node 22.20.0, npm 10.9.3, and Chrome 159.0.8154.58. All 25 tests passed.

The first browser invocation stopped because the soak-only cycle guard rejected
the normal three-cycle run. The browser results use the corrected guard. The
first stream run reached 100,000 checkpoints, where Chrome evicted the initial
response from the inspector cache. The reported stream run uses a larger
capture buffer. All three runs use the same application code.

### Browser

[Browser JSON](benchmarks/results/2026-12-14-974cb78/browser-results.json) contains 96 samples.
Medians at 100,000 checkpoints:

| Profile | Ready (ms), baseline → candidate | Selection (ms), baseline → candidate | Retained heap (MiB), baseline → candidate |
| --- | ---: | ---: | ---: |
| simple | 68.5 → 65.9 | 31.8 → 31.7 | 24.8 → 24.8 |
| pico | 71.3 → 69.1 | 32.1 → 32.1 | 28.8 → 28.8 |
| simple-4x | 262 → 261.3 | 30.4 → 31.9 | 24.8 → 24.8 |
| pico-4x | 280.7 → 285.4 | 30.5 → 32.4 | 28.8 → 28.8 |

All browser performance budgets passed.

### Soak

[Soak JSON](benchmarks/results/2026-12-14-974cb78/browser-soak.json) contains 100 post-collection snapshots
per revision from 300 Play → Map cycles on a 10,000-checkpoint Pico map.
The change columns use the retention check’s comparison of samples 2–4 with the final three.

| Revision | Heap (MiB), first → last | Heap change (KiB) | DOM node change | Listener change |
| --- | ---: | ---: | ---: | ---: |
| Baseline | 5.2 → 5.5 | 284.0 | 0 | 0 |
| Candidate | 5.2 → 5.5 | 284.2 | 0 | 0 |

The candidate passed all three soak retention budgets.

### Stream

[Stream JSON](benchmarks/results/2026-12-14-974cb78/browser-stream.json) contains 12 samples against the real
development server. Each append transferred one checkpoint, and each restore transferred
zero checkpoints. The table reports medians.

| Checkpoints | Ready (ms) | Initial graph (MiB) | Append (ms) | Append response (bytes) | Restore (ms) | Restore response (bytes) |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 58.7 | 0.016 | 79.6 | 705 | 83.3 | 247 |
| 1,000 | 56.6 | 0.163 | 79.3 | 712 | 83.5 | 251 |
| 10,000 | 75.5 | 1.660 | 139.7 | 719 | 149.3 | 255 |
| 100,000 | 309.1 | 16.880 | 374.9 | 726 | 348.6 | 259 |
