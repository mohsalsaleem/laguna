# Encore

A ticket checkout for one fictional concert. It has a bug. Every check passes anyway.

```sh
laguna init tickets --template encore
cd tickets
laguna check --model      # 6 scenarios pass, 3 rules hold on all 28 states
laguna coverage           # 4 of 4 requirements covered
laguna synth              # finds the code CREW in the model's source
laguna check --synth      # "Total is never negative" fails, with the three clicks that break it
```

The author tested two lawn tickets, a sold-out floor, a student code, a group of six, an unknown
code and a refund. The price function also gives tour crew $50 off, and nothing caps that discount.
One crew ticket on the lawn costs $28, so the order total comes out at −$22.00.

No scenario, example or rule mentions the crew code, and the rule search was complete over the
inputs it had. `laguna synth` runs the model under block coverage, tries the string `CREW` because
it appears in the code, sees that it runs a branch nothing else ran, and keeps it. `check --synth`
then searches every state again with that input and returns the shortest path to the broken rule.
`coverage --synth` reports requirement ENC-02 as failed.

Play it with `laguna dev`, or export it with `laguna export encore.html`. In the workspace, pay for
one lawn ticket with the code CREW to see the negative total on the receipt.

The bug is deliberate. To fix it, cap the discount in `price()` with `Math.max(0, …)`, run
`laguna check --synth` again and watch the rule pass.
