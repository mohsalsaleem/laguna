# Benchmarks

Measured on version 0.5.1, on an Apple M2 Max with Node 22.20 and Chrome 159. Times are
medians. They will differ on other hardware, so rerun the commands below to compare.

## Commands

One command from start to exit on the Pico example (18 scenarios, 75 mapped checkpoints).
Starting Node alone takes 34 ms. "Served" means a `laguna dev` server is running for the
project and answers the command; it keeps the sources, the graph and one browser loaded.

| Command | Own process | Served |
| --- | ---: | ---: |
| `inspect` | 44 ms | 41 ms |
| `inspect --all` | 43 ms | 41 ms |
| `act` | 44 ms | 41 ms |
| `atlas` | 78 ms | 73 ms |
| `check --model` (scenarios and rules) | 128 ms | 116 ms |
| `check` (adds the rendered controls) | 693 ms | 175 ms |

Most of an unserved `check` is launching the browser. The rules search in `check` covers
Pico's 2,004 reachable states. Relay reaches the 5,000-state limit and reports `complete: false`.

## Engine

`npm run bench`, in process, without startup or disk.

| Workload | Time |
| --- | ---: |
| Explore Pico with atlas | 4.8 ms |
| 1,000 observations | 5.7 ms |
| 1,000 forced forks | 12.7 ms |

## Map layout

`npm run bench:scale`. A deterministic four-way tree, a 1440 × 900 viewport at 75% zoom.
Build is one initial layout. Query finds the checkpoints inside the viewport. Append
extends a leaf near the end of the tree. DOM work is excluded.

| Checkpoints | Build | Query | Append |
| ---: | ---: | ---: | ---: |
| 100 | 0.02 ms | 0.11 µs | under 0.01 ms |
| 1,000 | 0.15 ms | 0.10 µs | under 0.01 ms |
| 10,000 | 1.75 ms | 0.14 µs | under 0.01 ms |
| 100,000 | 28 ms | 0.18 µs | under 0.01 ms |

A fork near the top of a large tree moves many branches and costs more than a leaf append.
Zooming out far enough to show every checkpoint still visits each one.

## Live updates

`npm run bench:stream` needs Chrome. It runs the real dev server on a project of the given
size, then has a separate CLI process add a checkpoint and restore a selection while a
browser tab watches. Ready is the time for the tab to load the graph. Append and Restore
run from the CLI command starting to the tab showing the change. Three runs per size.

| Checkpoints | Ready | Initial graph | Append | Sent on append | Restore | Sent on restore |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 63 ms | 17 KB | 80 ms | 705 bytes | 84 ms | 247 bytes |
| 1,000 | 58 ms | 167 KB | 79 ms | 712 bytes | 85 ms | 251 bytes |
| 10,000 | 81 ms | 1.7 MB | 82 ms | 719 bytes | 85 ms | 255 bytes |
| 100,000 | 340 ms | 17 MB | 83 ms | 726 bytes | 83 ms | 259 bytes |

An edit costs the same at 100 checkpoints as at 100,000 because the saved graph is an
append-only log and the server sends only what changed.

## Size

| Thing | Size |
| --- | ---: |
| npm package | 157 KB packed, 95 files, no dependencies |
| Pico export (phone, 75 checkpoints) | 175 KB |
| Relay export (desktop, 644 checkpoints) | 534 KB |
| Coffee starter export | 125 KB |

What an agent has to read and write is in [AUTHORING.md](AUTHORING.md).

## Not measured here

Frame timing, memory and garbage collection in the browser are not reported for this
version. `npm run bench:browser` and `npm run bench:soak` measure them against an older
commit and have not been rerun. To profile a session by hand, open the workspace, run
`window.lagunaProfile.reset()` in DevTools, interact, then
`console.table(window.lagunaProfile.report())` for p50 and p95 per phase.
