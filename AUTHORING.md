# Authoring cost for Pico and Relay

Baseline [be4b63b](https://github.com/mohsalsaleem/laguna/commit/be4b63b2c21693b7e379e6830712f2484285f804).
The comparison counts UTF-8 bytes and o200k_base tokens per source file. Scenarios are unchanged.
These are source and JSON payload counts. Actual agent sessions also include instructions, tool
responses, revisions and other conversation history.

| Source | Bytes before | Bytes after | Tokens before | Tokens after |
| --- | ---: | ---: | ---: | ---: |
| Pico model | 5,094 | 4,924 | 1,431 | 1,381 |
| Pico view | 13,456 | 6,421 | 4,473 | 1,867 |
| Pico scenarios | 5,154 | 5,154 | 1,248 | 1,248 |
| Relay model | 4,060 | 4,106 | 1,052 | 1,059 |
| Relay view | 6,596 | 2,235 | 2,042 | 632 |
| Relay scenarios | 2,773 | 2,773 | 768 | 768 |
| **Total** | **37,133** | **25,613** | **11,014** | **6,955** |

The two projects need 31.0% fewer bytes and 36.9% fewer tokens. Together their views
need 62% fewer tokens. The Relay model grew by seven tokens because it now uses
an explicit retry fixture. Model and view line counts fell from 443 to 275, excluding blank trailing lines.

The shared kit adds 13,396 bytes and 4,545 tokens to Laguna. It contains the reusable
styles extracted from these examples. At the time of this measurement it also held the food
illustrations, which have since moved into Pico's own view. Counting that file once
alongside both projects gives 11,500 tokens, 486 above baseline, before other runtime
changes. These savings apply to authors using installed library features. Unique art,
new components and bespoke layouts still cost tokens. Avoid loading the kit source into
every agent request.

## Focused follow-up edits

| Selection | Full inspection | Focused context |
| --- | ---: | ---: |
| Pico declined card → Switch to wallet | 187 | 21 |
| Relay timeout → Retry resolution | 657 | 25 |

Counts cover compact JSON from `inspectForAgent` and `contextFor`, excluding protocol
envelopes and any extra state fields. The focused payload deliberately omits unrelated
records, other actions and input examples. A request for extra fields can cost more.

## Reproduce

With the baseline in local Git history, Node 22.18+, and Python's `tiktoken` package
installed, run `python3 scripts/measure-authoring.py` from the repository root.
The tokenizer may download its public vocabulary on first use. No Python dependency
is needed for Laguna itself. The script rebuilds the current runtime and compares
against the baseline without touching saved projects.

## What an agent reads

Sizes in UTF-8 bytes, about four per token. `test/budget.test.js` fails if these grow past their limits.

| Read | 0.4.0 | Now |
| --- | ---: | ---: |
| Instructions for a first build | SKILL.md 11,933 + README.md 29,782 + AGENTS.md 3,209 | SKILL.md 3,465 + AGENTS.md 1,754 |
| `inspect --all` on mapped Pico | 67,813 | 5,874 |
| `check` on Pico | 1,075 | 881 |
| `atlas` on Pico | 645 | 529 |

Five guide pages of 900 to 2,200 bytes each cover the kit, exploration, the agent protocol,
live review and other project formats. An agent opens one only when its topic comes up.
