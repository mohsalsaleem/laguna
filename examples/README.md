# Examples

Each example is a complete prototype: `model.js`, `view.js` and `scenarios.json`, and for some a
`spec.json`. Start one with `laguna init DIR --template NAME`, or run `npm run tour` in a checkout
to see the most surprising results from all of them in about ten seconds.

| Template | Example | What it shows |
| --- | --- | --- |
| `encore` | [Encore tickets](encore/) | A bug that every check misses and `laguna synth` finds from the code alone. |
| `pico` | [Pico food delivery](pico/) | The full workflow on a 20-screen phone flow: 18 scenarios become 36 journeys over 75 checkpoints, three rules proved over 16,695 states with `check --synth`, agent plans and a proposal to review live. |
| `documents` | [Margin shared notes](documents/) | Two people, external edits and a clock. Invitations expire after a day, and five rules hold in every reachable state. |
| `operations` | [Relay service desk](operations/) | A desktop workspace where requests are denied or time out, and retrying keeps your place. |
| `library` | [Fieldnotes Library](library/) | Requirements and decisions in `spec.json`, linked to scenarios, reported by `laguna coverage`. |
| `starter` | [Coffee pickup](../starter/) | The smallest prototype the runtime can run. |
| `alpine` | [Alpine stays](../sample/) | Book a cabin, find the dates gone and change the stay without starting over. |
| `react` | [Evening cinema](../templates/react/) | `model.ts` and `view.tsx` with local imports. |

## Try these first

**Find a bug from the code.** Encore's scenarios, rules and requirements all pass.

```sh
laguna init tickets --template encore && cd tickets
laguna synth && laguna check --synth
```

**Find failure screens with no tests at all.** Delete every scenario from Pico and synthesis still
reaches "Outside delivery zone", "Card declined" and "Invalid promo".

```sh
laguna init dinner --template pico && cd dinner
echo '[]' > scenarios.json
laguna synth
```

**Turn "ran out of budget" into a proof.** In Pico, plain `check` stops at 5,000 states and reports
the rules as inconclusive. `check --synth` covers every reachable state, 16,695 of them.

```sh
laguna check --model          # "status":"inconclusive"
laguna check --model --synth  # "status":"passed","complete":true
```

**See every journey one number moves.** Save Pico's behavior, change the PICO5 discount from 500
to 600 cents in `model.js`, and diff.

```sh
laguna baseline save --limit 50000
laguna diff                   # 6 approved scenarios break, each with the field that moved
```

**Simulate two people and a day passing.**

```sh
laguna init notes --template documents && cd notes
laguna act invite --actor Alice
laguna actor Bob
laguna advance 1d
laguna check --strict
```

**Review an agent's change before it lands.**

```sh
laguna init dinner --template pico && cd dinner
laguna dev                      # leave it running, open the printed address
laguna agent propose.json       # in a second terminal, then click Review proposal
```

The website's [live examples](https://laguna.mohsal.dev/#try) are exports of these folders,
rebuilt by CI whenever an example or the runtime changes.
