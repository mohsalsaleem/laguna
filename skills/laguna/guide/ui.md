# Hold the rendered UI to a design system

For a React app, read this, then [react.md](react.md).

laguna ui measures what the browser drew and compares it with ui.json.

    laguna ui --suggest          # draft rules from what most screens do, list outliers
    laguna ui --strict           # every reachable state, up to --limit 500
    laguna ui --strict URL ...   # product pages, against ui.json in this folder

Write rules from the product's design system when there is one. Otherwise edit the --suggest
draft: it records what exists, not what is right. Settle each outlier with the user or the
design source. Keep the few rules a designer would defend.

    {
      "extends": "../design-system/ui.json",
      "tokens": {"space": [4, 8, 16], "ink": ["#1b1424", "var(--muted)"]},
      "parts": {"title": "h1", "lead": "h1 + p", "button": "button", "primary": "button.primary"},
      "rules": [
        {"id": "title-lead", "gap": ["title", "lead"], "is": 8},
        {"id": "rhythm", "gap": ["title", "next"], "is": "$space"},
        {"id": "left", "align": ["title", "lead", "primary"], "edge": "left"},
        {"id": "primary", "style": "primary", "is": {"height": 48}},
        {"id": "ink", "style": "@text", "is": {"color": "$ink"}},
        {"id": "same", "same": "primary", "of": ["font-size", "padding"]},
        {"id": "known", "known": "button", "as": ["primary"]}
      ]
    }

- parts are CSS selectors. @text is every element with its own words, @surface every visible
  box, next (in a gap) whatever is seen below. A list in "is" allows several values.
- gap: pixels. Add "axis":"x" for side by side. Invisible padding counts as spacing.
  "adjacent": true skips pairs with something else between them.
- align: left, right, center, top, bottom or middle. "within": part compares inside each card.
- style: numbers are pixels, strings are CSS values.
- same: the value on the most screens is the convention.
- known: finds components outside the listed parts.
- Any rule takes on or except (screen titles or URLs), tolerance and note (the reason).

Failures give the element, both values and the steps to the screen. Fix the view, not the rule.
Change ui.json only when the design changed, and say so. An unexercised rule matched nothing:
fix its selector. Passing means these rules hold, not that the screen looks good. Look at it too.
