# @dancingai/vite-plugin

Development-only source instrumentation and authenticated host integration.

Read [root instructions](../../AGENTS.md), [usage](../../README.md) and [migration design](../../.docs/designs/inspection-feedback-migration.md). package.json exports own the current public surface; src directories are internal boundaries, not compatibility packages. Build from the root workspace, and regenerate projections from executable contracts. Keep Node providers out of browser entry graphs and preserve caller authority, identity and lifetime rules.

Original owner documentation under docs is historical context; obsolete source paths and historical Task links do not establish a second maintenance location. Current implementation acceptance and limits are in the [migration task](../../.controller/tasks/inspection-feedback-migration.md).

The [source-only integration](../../docs/guides/project-quickstart.md#inspect-source) uses the same objectSources entry in the workspace and in the portable React/Vite kit. The Vite wrapper owns transform order and upstream maps; the transform owns the source syntax. Keep objectSources after route splitting and before JSX lowering.

[build-react-vite.mjs](../../scripts/build-react-vite.mjs) bundles the plugin with its adjacent browser helper. Run `pnpm build:react-vite` to regenerate both and `pnpm verify:react-vite` to check the kit in an external Vite app.
