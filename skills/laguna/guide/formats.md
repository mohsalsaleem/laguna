# Desktop, React and TypeScript

## Desktop workspace

    laguna init desk --template operations

Set `viewport:'desktop'` in the model for 1280 × 800 cards and use the `desk` theme. Keep the
queue, selection, service outcomes and activity in state. Cover switching queues after a
failure, cancelling a confirmation, retrying and an empty queue. Keep narrow panes usable.

## React or multi-file TypeScript

    laguna init app --template react
    cd app && npm install && npm run typecheck

Use model.ts, view.tsx and relative imports. Keep the React root disposal hook from the
template, isolate per-card state and lazy-load rarely used screens. Read the project's
AGENTS.md. Live source drafts are not supported here; branch proposals are.

## Isolated review

`laguna export FILE.html --sandbox` wraps the export so the prototype's code runs in a
sandboxed frame. Run only trusted project code in Node.
