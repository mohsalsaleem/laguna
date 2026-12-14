# Live proposal review verification

Tested Laguna commit `cedde53c346eefdf0cf65594e7830c90a0117259` on
December 14, 2026, with Node 22.20.0 and headless Google Chrome
159.0.8154.58 on macOS 26.5.2 (arm64). Both projects were disposable
and ran on a local development server.

## Results

- **Passed** · `npm test` ran all 32 tests. [Test output](npm-test.txt)
- **Passed** · `npm run test:review` verified the Coffee example’s live
  proposal, sandbox isolation, feedback, revision, and approval.
  [Chrome review output](chrome-review.txt)
- **Passed** · The bundled Pico proposal completed its review and
  revision in Chrome, including the JavaScript source draft path.
  [Pico review output](pico-review.txt)

## Pico observations

| Check | Observed in Chrome or the local agent CLI |
| --- | --- |
| Submit the bundled Wallet proposal while the canvas is open | **Review proposal** appeared. Desktop comparison showed the saved branch point, the proposed Wallet receipt, the $14.00 order total, and changed state fields. |
| Explore cancellation in the proposed pane and reset it | The proposed pane reached the cancellation screen. The saved graph revision and checkpoint count stayed stable. **Reset preview** returned to the submitted receipt. |
| Request changes, retrieve feedback, and submit a revision | The agent read the reviewer’s note and used the original proposal ID to submit a revision focused on the direct Visa branch. |
| Review at 390 × 844 and approve | Both comparison panes were reachable through the Saved and Proposed controls. The saved graph gained exactly the submitted checkpoints and opened the $14.00 Visa receipt. |
| Stage and approve a JavaScript view draft | The saved and proposed headings differed during comparison. Approval installed the submitted view, archived the original, and preserved a later unsubmitted edit in the draft. |

Chrome reported no page errors during the Pico checks.
