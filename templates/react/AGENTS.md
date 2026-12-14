Run npm install once. Keep model.ts pure and use the render and dispose lifecycle in view.tsx.
Use local modules with relative imports. Use React.lazy for infrequent screens and import React
in JSX files. Run npm run typecheck, then Laguna check, atlas and export. Keep scenarios.json
in sync. Avoid global mutable state, real payment requests and remote side effects.
