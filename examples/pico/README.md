# Pico

A Laguna food delivery prototype with fictional restaurants, addresses, payments and couriers.
From the Laguna checkout, use Node.js 22+.

```sh
node cli.js check --project examples/pico
node cli.js export Pico.html --project examples/pico
node cli.js dev --project examples/pico
```

Open Pico.html for an independent copy, or use http://127.0.0.1:3000 for the local session.
Choose Play for one screen and Map to revisit a previous choice.

- From Ciao Roma, compare Hot honey pie with Truffle white. The latter sells out.
- At checkout, try Beach, an expired code, or Debit. Recover with Home, PICO5 or Pico Wallet.
- From Order received, compare canceling for a refund with following the order.
- Simulate a delay during preparation. Wait for a new courier or cancel for a full refund.
- After arrival, report a missing dish or place the same order again.

All monetary values in the model are integer cents. The demo uses fixed fees, one restaurant
per bag and a maximum of five units per dish. Payouts and credits are simulated receipts.
