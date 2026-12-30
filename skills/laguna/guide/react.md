# Check a React app

laguna react applies the rules in ui.json ([format](ui.md)) to a running React 18 or 19 app.
It needs no Laguna model. Start the app's development server first.

    laguna react --suggest URL URL URL   # draft ui.json from at least three pages
    laguna react --strict URL ...        # check pages against ui.json in this folder

A part can be a component instead of a selector:

    "parts": {
      "title": {"component": "PageTitle"},
      "primary": {"component": "Button", "props": {"variant": ["primary", null]}},
      "Button": {"component": "Button"},
      "button": "button"
    }

- null means the prop was not passed. Include it when the component defaults to that value.
- {"known": "button", "as": ["Button"]} finds raw buttons that bypass the design system.
- "on" and "except" take paths such as "/team".
- Failures give "component" and, in a development build, "source": the file and line to edit.

Check states behind a login or a click from a browser test that already reaches them:

    import {expectUI} from '@mohsalsaleem/laguna/react/test'
    await expectUI(page, {spec: 'ui.json'})

It throws with every broken rule. Rules whose components are not on the page do not fail it.
checkUI(page) returns the same report without throwing.

Minified builds shorten component names. If a report has "missing", follow its "hint": use a
development build, or register the design system once in the app:

    import {register} from '@mohsalsaleem/laguna/react'
    register({PageTitle, Button})

Registering also makes --suggest name your components rather than the pieces inside them.
Server Components are recognized only in development builds.

Only pages and states you open are checked. Say which ones, and look at them yourself too.
