# @dancingai/service-contract

Native contract metadata and derived caller projections.

Read [root instructions](../../AGENTS.md), [usage](../../README.md) and [migration design](../../.docs/designs/inspection-feedback-migration.md). package.json exports own the current public surface; src directories are internal boundaries, not compatibility packages. Build from the root workspace, and regenerate projections from executable contracts. Keep Node providers out of browser entry graphs and preserve caller authority, identity and lifetime rules.

Read [projection rules](docs/README.md). Keep this package environment-neutral: no providers, storage or Node imports. Domain owners hold schemas; hosts own invocation and lifecycle. Do not maintain a second operation registry.
