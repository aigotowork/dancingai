---
scope: module-agent-guide
module: shared
status: active
owner: shared
last_updated: 2026-08-08
---

# Shared Agent Guide

Use this file to enter the Shared module. It is a routing guide, not a second copy
of the project rules.

## Read Order

1. [Project Agent rules](../AGENTS.md) for universal constraints and routing.
2. [Package guide](../AGENTS.md) for dependency direction and cross-package ownership.
3. [Project architecture](../docs/architecture.md) for the global topology.
4. [Shared module overview](README.md) for the stable public model.
5. [Component identity](docs/component-identity.md) when identity, definitions,
   or mounted-record links are involved.
6. [Safe serialization](docs/safe-serialization.md) when previews, markers,
   limits, redaction, or hostile values are involved.
7. [Module Controller](.controller/README.md), then its linked tasks, status,
   requests, or reports only when the assigned task requires mutable delivery context.

Read source and tests as evidence for an authorized task. Do not treat Controller
history as a substitute for the stable docs above.

## Ownership and Dependency Direction

Shared has no package dependencies. Its source must stay host-neutral and must not
import React, DOM, browser, socket, server, DevTools, or adapter implementations.
Consumers depend on Shared values and utilities; Shared does not reach into consumer
lifecycles. The [package guide](../AGENTS.md) is authoritative for cross-package
ownership, and the [root architecture](../docs/architecture.md) is
authoritative for the complete dependency graph.

## Source Map

| Path | Primary responsibility | Stable contract |
| --- | --- | --- |
| [`src/index.ts`](src/index.ts) | Explicit package-root facade | Public import surface; export changes require ownership review |
| [`src/contracts/`](src/contracts) | Host-neutral contract families split by domain ownership | Identity, serialized value, state, operation, browser, visual, timeline, and Issue-type contracts |
| [`src/create-id.ts`](src/create-id.ts) | Prefixed opaque ID generation with a Web Crypto fallback | Uniqueness-oriented local IDs; no authentication guarantee |
| [`src/safe-serialize.ts`](src/safe-serialize.ts) | Bounded JSON-safe conversion, markers, redaction, failure isolation | `docs/safe-serialization.md` |
| [`test/`](test) | Focused package behavior and compile-time fixtures | Verification evidence, not a second contract source |
| [`package.json`](package.json) | Package metadata and check scripts | Read-only metadata unless separately leased |

## Change Routing

- Identity aliases, definition fields, snapshot generations, or safe-value markers:
  update the relevant stable document first, then use the Shared Controller for an
  authorized implementation task.
- Export ownership or a feature-specific type family: record the decision and route
  a Request before moving types or changing the explicit facade. Protocol, runtime-browser,
  and runtime-visual owners must confirm their contracts before Shared pruning.
- React/Fiber or Hook association: route to runtime-react. Client snapshot lifecycle:
  route to client. RPC and wire DTOs: route to protocol. Browser and visual evidence
  collection: route to their owning packages.
- Cross-module changes must use the module Controller request outbox and the root
  coordinator. Do not edit another package from a Shared lease.

## Checks

Run these commands from `.tools/inspection-development`, the current pnpm workspace owner.

Run the smallest relevant check after an authorized change. The package-wide set is:

```text
corepack pnpm exec biome check ../../capabilities/inspection/shared
corepack pnpm --filter @dancingai/shared typecheck
corepack pnpm exec vitest run ../../capabilities/inspection/shared/test
corepack pnpm --filter @dancingai/shared build
```

Build output and source changes require an explicit lease. Documentation-only work
must not alter `src/**`, `test/**`, `dist/**`, package metadata, dependencies,
lockfiles, or generated guidance.

## Controller Navigation

- [Controller entry](.controller/README.md): source links and task routing only.
- [Status](.controller/status.md): delivered checks and active risks; mutable.
- [Tasks](.controller/tasks.md): assignment state; mutable.
- [Requests](.controller/requests/README.md): cross-module communication; mutable.
- [Shared context review](.controller/README.md):
  audit evidence and findings; mutable review history.

Keep those records authoritative for delivery state. Stable module facts belong in
`README.md` or `docs/**` and should link to Controller records instead of copying them.
