# @dancingai/api

Common service, SDK, native Server, hosted application and projections.

Read [root instructions](../../AGENTS.md), [usage](../../README.md) and [migration design](../../.docs/designs/inspection-feedback-migration.md). package.json exports own the current public surface; src directories are internal boundaries, not compatibility packages. Build from the root workspace, and regenerate projections from executable contracts. Keep Node providers out of browser entry graphs and preserve caller authority, identity and lifetime rules.

Original owner documentation under docs is historical context; obsolete source paths and historical Task links do not establish a second maintenance location. Current implementation acceptance and limits are in the [migration task](../../.controller/tasks/inspection-feedback-migration.md).

Explicit local Source text files use `local-source/contract.ts` as the native authority, browser-safe `/local-source`, and `/local-source/node` as a binding on the focused Workbench's existing listener. This capability uses configured source IDs and the discovered host instance; it never transfers Project/Space authority or accepts system paths from the browser. Keep UTF-8, path/link, readonly, original-version, partial knowledge and same-instance receipt limits with that owner. Consumer flow and external-writer concurrency limits are in [Workbench's model](../../workbench/.docs/domain-model.md#source-文本的完整调用供给).
