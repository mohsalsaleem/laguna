# View kit

`render` receives `ui`. Set a theme and compose helpers; add custom CSS only for what the kit lacks.

    export const theme={base:'shop',tokens:{accent:'#933d29',radius:'10px'}}
    export function render({ui}){
      return ui.el('main',ui.title('Pickup'),ui.progress(2,3),
        ui.p('Your bag is ready.'),ui.b('collect'),ui.ghost('cancel'))
    }

Themes: `shop` (phone flows) and `desk` (workspace panes). Tokens: accent, paper, ink, muted,
font, radius, gap, rail. All helpers work under both themes.

| Helper | Result |
| --- | --- |
| `el(tag, ...kids)` | Element with children |
| `box(className, ...kids)` | div; `row` wraps strings in spans |
| `title(t)`, `p(t)`, `bold(t)`, `sub(t)` | h1, p, b, small |
| `copy(...kids)` | Text block |
| `b(id, text?, className?, props?)` | Primary button for action id |
| `ghost(id, text?)` | Secondary button |
| `choice(id, kids, pressed, input?, className?)` | Selectable row; disabled when the action is unavailable |
| `tag(text, good?)` | Small label |
| `progress(n, total=4)` | Step dots |
| `select(options, value)` | select from {value: label} |
| `notice(kind, [heading, body])` | Callout |
| `timeline(events)` | Newest-first list |
| `toolbar(id => boolean)` | Buttons for matching actions |
| `has(id)` | Whether the action is available |

The kit has an image box style (`.art`) but no illustrations. Draw your own inline SVG if needed.
Custom buttons need `data-laguna-action="id"`; repeated rows need `data-laguna-key`.
Name form fields after the keys of the action's input (`name="card"`) so generated tests can fill them.

## Service fixtures

`run(state, input, services)` receives deterministic fixtures.
- `services.payment(input, rules)`: rules list addresses and cards, with an optional declined
  card, excluded address and promo. Returns normalized values and an outcome. The pico template's model.js uses it.
- `services.request(response, retrying)`: response is ok, denied or timeout. An explicit retry
  clears a timeout. The operations template's model.js uses it.

## Editing one element

Ask for only what the edit needs instead of reading whole files or states:

    {"op":"context","from":"s4","action":"retry","fields":["selected","phase"]}

Send it through `laguna agent`. Omit fields to leave state out.
