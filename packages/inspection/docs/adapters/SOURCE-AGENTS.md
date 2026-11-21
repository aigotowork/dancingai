---
scope: module-agent-guide
status: stable
module: adapters
owner: adapters maintainers
related:
  - "../AGENTS.md"
  - "../AGENTS.md"
  - ".controller/README.md"
  - "docs/architecture.md"
  - ".controller/status.md"
  - ".controller/structure.md"
last_updated: 2026-08-08
---

# Adapters Agent Guide

This is the local routing entry for work in `packages/adapters`. Read the project
[Agent entry](../AGENTS.md) and [package guide](../AGENTS.md) first. Then read the
[module architecture](docs/architecture.md), the [module Controller entry](.controller/README.md),
and [current status](.controller/status.md). Inspect source only after this context
pass; the public export boundary is [`src/index.ts`](src/index.ts).

## Ownership

Adapters owns extension contracts, immutable adapter manifests, lazy loading,
request-scoped discovery and execution isolation, normalized failures, and the
reference media adapter. It depends on `@dancingai/shared` and injected runtime
context. It must not inspect React Fiber, traverse arbitrary DOM, reach into private
ecosystem internals, or take ownership of Runtime Core policy, evidence, traces,
caches, or invalidation.

The stable contract and lifecycle model has one home:
[docs/architecture.md](docs/architecture.md). Mutable task state, requests, reports,
and ownership remain under [`.controller/`](.controller/README.md). The accepted target
and implementation alignment are recorded in [`.controller/structure.md`](.controller/structure.md).

## Source Map

| Path | Responsibility |
| --- | --- |
| [`src/contracts.ts`](src/contracts.ts) | Adapter manifests, state/component/style contracts, lifecycle, invocation, diagnostics, and result types. |
| [`src/component/component-public-api.ts`](src/component/component-public-api.ts) | Shared fail-closed selection of one runtime-owned component handle by exposure kind and documented surface. |
| [`src/registry/adapter-registry.ts`](src/registry/adapter-registry.ts) | Sole mutable catalog, lazy-load cache, typed orchestration, health, lifecycle epoch, timeout, and disposal owner. |
| [`src/registry/adapter-contract-boundary.ts`](src/registry/adapter-contract-boundary.ts) | Pure manifest/context/operation/argument/result normalization and complete descriptor equality. |
| [`src/registry/adapter-compatibility.ts`](src/registry/adapter-compatibility.ts) | Shared version-range evaluation and required-entry preflight for discovery and typed execution. |
| [`src/registry/adapter-execution-boundary.ts`](src/registry/adapter-execution-boundary.ts) | Pure bounded failure construction, unsupported diagnostics, run-error classification, and disposed failure mapping. |
| [`src/style/style-attribution.ts`](src/style/style-attribution.ts) | Public copied style input, exact claim, evidence, and per-Adapter outcome vocabulary. |
| [`src/style/style-attribution-boundary.ts`](src/style/style-attribution-boundary.ts) | Pure copied-context and attribution-result validation; no DOM, timers, registry state, or Adapter retention. |
| [`src/component/reference-media-adapter.ts`](src/component/reference-media-adapter.ts) | Public-API-only `HTMLMediaElement` example. |
| [`src/representative-adapters.ts`](src/representative-adapters.ts) | Composition of the existing lazy ecosystem registrations. |
| [`src/index.ts`](src/index.ts) | Sole package export boundary with explicit value and type exports. |
| [`test/adapter-registry.test.ts`](test/adapter-registry.test.ts) | Focused registry and component-adapter regression evidence. |
| [`test/ecosystem-adapters.test.ts`](test/ecosystem-adapters.test.ts) | Representative ecosystem, version, and public-handle fixtures. |
| [`test/adapter-contract-boundary.test.ts`](test/adapter-contract-boundary.test.ts) | Boundary copies, validation, and descriptor-drift equality evidence. |
| [`test/adapter-compatibility.test.ts`](test/adapter-compatibility.test.ts) | Supported, incompatible, unknown, wildcard, and required-range evidence. |
| [`test/adapter-execution-boundary.test.ts`](test/adapter-execution-boundary.test.ts) | Stateless failure/diagnostic mapping evidence; no registry lifecycle is owned here. |
| [`test/style-attribution.test.ts`](test/style-attribution.test.ts) | Copied-context, exact-input, version/epoch, timeout, malformed-result, and sibling-isolation evidence. |

## Change Routing

Keep changes inside this module when they preserve the contracts described in the
architecture guide. A change to Runtime Core policy, Runtime React public-handle
production, Client composition, or another package's contract must be recorded as a
Request through the module [request outbox](.controller/requests/README.md) and routed
by the [root coordinator](../../../.controller/controller.md). Do not reach into another
package's internal files.

For the current documentation-only governance lease, writes are restricted to the
paths named by the assigned Task Guide. Source, tests, package metadata, dependencies,
lockfiles, build output, and generated guidance are outside that lease.

## Focused Checks

Run the package commands from [`package.json`](package.json):

```bash
pnpm --filter @dancingai/adapters typecheck
pnpm --filter @dancingai/adapters build
pnpm exec vitest run ../../capabilities/inspection/adapters/test
```

If a check reveals a cross-module contract issue, record the evidence and route a
Request rather than editing the other owner directly. Keep mutable verification dates
and outcomes in [`.controller/status.md`](.controller/status.md).

## Current composition ownership

Read [Inspection](../AGENTS.md) and the [runtime migration Task](../../../.controller/tasks/v1-migration/inspection-runtime.md). This package's public contract and local design remain authoritative; historical Controller identities and leases describe earlier work. Run workspace commands above from `.tools/inspection-development`, or package scripts with `corepack pnpm --filter` there. The current root Task owns cross-package migration authority.
