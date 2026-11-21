---
scope: "module-agent-entry"
module: "runtime-ws-client"
status: "active"
owner: "runtime-ws-client-maintainers"
related:
  - "../AGENTS.md"
  - "../AGENTS.md"
  - "README.md"
  - "docs/transport-lifecycle.md"
  - ".controller/README.md"
last_updated: "2026-08-08"
---

# Runtime WS Client Agent Guide

This file narrows the project and package guidance for work under
`packages/runtime-ws-client`. A task's generated Task Guide and explicit write lease
override this general module map.

## Required Read Order

| Order | Read | When |
| --- | --- | --- |
| 1 | [Project Agent router](../AGENTS.md) | Always; route the current action and load its generated Scene or Task Guide. |
| 2 | [Package ownership guide](../AGENTS.md) | Always; preserve cross-package dependency direction. |
| 3 | [Module overview](README.md) | Always; establish purpose, public surface, and non-goals. |
| 4 | [Transport lifecycle](docs/transport-lifecycle.md) | For connection, registration, dispatch, handler, event, failure, disposal, or extension work. |
| 5 | [Local Controller](.controller/README.md) | When assigned module work; read only the task/status/decision files routed there. |
| 6 | [`package.json`](package.json) and [`src/index.ts`](src/index.ts) | Before changing exports, package checks, or public contracts. |

## Ownership Boundary

Runtime WS Client owns the browser WebSocket state machine and the adaptation between
Protocol envelopes and runtime-owned handlers. Keep transport state, dispatch policy,
socket side effects, and terminal cleanup inside this package.

Do not define wire vocabulary locally, reach into another package's internals, import
Server or Client implementation, or make this package own Runtime Core query semantics.
The allowed dependency direction is `protocol`, `runtime-core`, and `shared` into this
package; Client may consume the public facade.

## Source Map

For authenticated runtime work, read [Authenticated runtime epoch](docs/authenticated-runtime.md) for the structural model, bootstrap and Client adoption boundary. Protocol remains the wire authority.

| Source | Primary responsibility |
| --- | --- |
| [`src/index.ts`](src/index.ts) | Explicit package facade. |
| [`src/contracts.ts`](src/contracts.ts) | Public options, connection, handler/context, explicit handler-failure, readiness, socket, and remote-error contracts. |
| [`src/connection/runtime-ws-connection.ts`](src/connection/runtime-ws-connection.ts) | Socket construction, registration state, parse/correlation queue, outbound pending requests, events, and terminal cleanup. |
| [`src/connection/lifecycle-observers.ts`](src/connection/lifecycle-observers.ts) | Connection-owned observer collection: ordered publication, synchronous replay, listener isolation, and terminal listener release. |
| [`src/connection/runtime-authentication.ts`](src/connection/runtime-authentication.ts) | Trusted bootstrap snapshots and Protocol-based auth/registration correlation policy; no sockets, timers or producer construction. |
| [`src/request/inbound-request-executor.ts`](src/request/inbound-request-executor.ts) | Serialized inbound execution, validated explicit failure serialization, timeout, cooperative abort, safe fallback, and late-result suppression. |
| [`src/request/runtime-handlers.ts`](src/request/runtime-handlers.ts) | Reserved-before-custom dispatch, runtime information, handler context propagation, and JSON-safe custom result conversion. |
| [`src/request/component-query-adapter.ts`](src/request/component-query-adapter.ts) | Component request validation, live readiness gate, Runtime Core projection, and release. |
| [`test/runtime-ws-client.test.ts`](test/runtime-ws-client.test.ts) | Connection, registration, generic dispatch, event, and terminal lifecycle evidence. |
| [`test/runtime-authentication.test.ts`](test/runtime-authentication.test.ts) | Explicit profiles, pre-ready gating, binding correlation, expiry and terminal races. |
| [`test/component-query-adapter.test.ts`](test/component-query-adapter.test.ts) | Reserved component-query ordering, projection, readiness, and release evidence. |

The stable behavioral authority is [Transport Lifecycle](docs/transport-lifecycle.md),
not old task reports. Update it when an authorized change alters a lifecycle or
extension rule.

## Change Routing

| Change concerns | Owner / next action |
| --- | --- |
| Socket lifecycle, local dispatch, handler execution, event publication, or cleanup | Change this module under an explicit lease. |
| RPC method, envelope, validation, error code, or wire payload | Route a Request to [Protocol](../protocol/AGENTS.md); do not duplicate it here. |
| Runtime endpoint, server-issued session, request forwarding, or server timeout | Route a Request to [Server](../../../apps/inspection-server/AGENTS.md). |
| Browser installation, identity state, provider composition, or replacement reconnect | Route a Request to [Client](../client/AGENTS.md). |
| Component registry or query semantics | Route through the owner listed in the [project architecture](../docs/architecture.md#package-ownership). |
| Automatic reconnect or heartbeat | Check current Controller tasks first; this is deferred transport scope, not an incidental patch. |
| Cross-module dependency or public contract change | Record a Request in the local Controller outbox and wait for the owner response. |

## Checks

```bash
pnpm exec biome check ../../capabilities/inspection/runtime-ws-client
pnpm --filter @dancingai/runtime-ws-client typecheck
pnpm --filter @dancingai/runtime-ws-client test
pnpm --filter @dancingai/runtime-ws-client build
node ../../capabilities/inspection/runtime-ws-client/scripts/check-declarations.mjs
```

Use the focused test or typecheck while iterating. Add consumer or Server integration
checks only when the authorized change affects those public seams.

## Controller Navigation

- [Controller entry](.controller/README.md): routes stable docs, current state, tasks,
  Requests, Proposals, and reports.
- [Current status](.controller/status.md) and [task ledger](.controller/tasks.md):
  mutable delivery state; never copy it into stable docs.
- [Structure model](.controller/structure.md): stable responsibility, dependency, and
  lifecycle ownership map; consult it before moving a transport seam.
- [Requests](.controller/requests/README.md): cross-module changes and owner responses.
- [Accepted design history](.controller/design.md): decision evidence; current stable
  lifecycle semantics live in `docs/transport-lifecycle.md`.

## Current composition ownership

Read [Inspection](../AGENTS.md) and the [runtime migration Task](../../../.controller/tasks/v1-migration/inspection-runtime.md). This package's public contract and local design remain authoritative; historical Controller identities and leases describe earlier work. Run workspace commands above from `.tools/inspection-development`, or package scripts with `corepack pnpm --filter` there. The current root Task owns cross-package migration authority.
