# @dancingai/inspection-page

Page presentation, inspection workspace/control and shared Feedback UI.

Read [root instructions](../../AGENTS.md), [usage](../../README.md) and [migration design](../../.docs/designs/inspection-feedback-migration.md). package.json exports own the current public surface; src directories are internal boundaries, not compatibility packages. Build from the root workspace, and regenerate projections from executable contracts. Keep Node providers out of browser entry graphs and preserve caller authority, identity and lifetime rules.

Original owner documentation under docs is historical context; obsolete source paths and historical Task links do not establish a second maintenance location. Current implementation acceptance and limits are in the [migration task](../../.controller/tasks/inspection-feedback-migration.md).

The public Page mount and React/browser entries share the Inspection Studio workspace and feedback panel. Hosts supply data and capabilities. Do not add UI-version selectors, alternate panel composition, or imports from `.archived/`. Verify this boundary with `node --test packages/page/test/panel-distribution.test.mjs`.

For the verified React inspection interaction bottlenecks and proposed acceptance scenarios, see the [selection-to-values task](../../.controller/tasks/react-inspection-selection-to-values.md).

`src/react/portable.ts` provides the typed, credential-free React mount exported by the [React/Vite kit](../../docs/guides/project-quickstart.md#react). It delegates to the ordinary `DancingAI` component. Verify portable changes with `pnpm verify:react-vite`; keep React/React DOM as host dependencies.
