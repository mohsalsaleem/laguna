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

Use a full Git checkout containing commit `393ee70`, Node 22.18+ and installed Google Chrome.
From the repository root run

```sh
npm install
npm run bench:browser
```

For a visible window use `HEADED=1 npm run bench:browser`. Set `CHROME_BIN` to a local
Chromium executable if Chrome is unavailable. Keep the tab in the foreground. The runner
uses Playwright with a fresh context for each sample and a 1440 × 900 viewport. Both
versions use the same local delivery card fixture, with requests fulfilled in memory.
No application server, deployment or credentials are needed.

The harness loads v0.2 from Git and the candidate from the working tree. At each size it
alternates the order across three pairs of runs. Override with `RUNS=5` for more samples.
It writes raw measurements to `browser-results.json` after each sample, replacing any
previous report in that location. The final console table reports medians across runs.

- Ready time starts at navigation and ends one animation frame after the active card mounts.
  This includes creating synthetic checkpoints, loading modules and building the layout.
- Pan and zoom p95 are frame callback intervals in milliseconds during 60 pointer moves
  and 30 wheel inputs. Slow frame percentage counts intervals over 25 ms across both phases.
  This is a proxy for stutter. Compositor presentation and exact dropped frames require tracing.
- Selection time starts at pointer down on the previous checkpoint and ends one frame
  after the corresponding live card is active. It includes the automatic refocus.
- Raw output includes main-thread long tasks during pan and zoom and the maximum reported
  Event Timing duration for Play. A null value means Chrome supplied no qualifying event.

The browser workflow runs when the harness or workflow changes on `laguna`. A successful
run uploads the raw report as the `chrome-measurements` artifact. Compare results on
the same machine and refresh rate. Application-specific rendering and persistence can
change interactive performance.

## Local run on December 14, 2026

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
