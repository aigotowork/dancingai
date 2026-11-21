---
scope: "module-agent-entry"
module: "runtime-browser"
status: "active"
owner: "runtime-browser-maintainers"
related:
  - "README.md"
  - "docs/architecture.md"
  - ".controller/structure.md"
  - ".controller/README.md"
last_updated: "2026-08-09"
---

# Runtime Browser Agent Entry

Use this file to enter Runtime Browser work without replaying task history. A bound
generated Task Guide remains authoritative for required reads and the exact write lease.

## Read Order

1. Read the assigned generated Task Guide and its bound Scene completely.
2. Read the root [`AGENTS.md`](../AGENTS.md) for universal constraints and routing.
3. Read [`packages/AGENTS.md`](../AGENTS.md) for package ownership and dependency rules.
4. Read the package [`README.md`](README.md) for purpose, current capability, public
   contract categories, non-goals, and checks.
5. Read [`docs/architecture.md`](docs/architecture.md) before changing evidence flow,
   privacy, lifecycle, attribution, retention, correlation, or failure behavior.
6. Enter the [local Controller](.controller/README.md) for tasks, status, Requests,
   reports, and historical evidence required by the current Task Guide.
7. For package structure work, read the [structure model](.controller/structure.md) for
   the public/private lifecycle boundary, file ownership, and alignment state.

## Ownership Boundary

Runtime Browser owns browser-specific error, network, and interaction-evidence
production plus reversible hook lifecycle. It consumes Shared record vocabulary and may
consume narrow injected ports. It does not own React internals, the component registry,
timeline/Issue retention, RPC contracts, Server storage, Client composition, DevTools UI,
network replay, or Runtime Visual anomalies.

The Phase 7 collectors are implemented. Do not imply that Client composition, Core
retention/Issue correlation, Protocol projection, or Server persistence is also delivered.

## Source Map

| Path | Primary responsibility |
| --- | --- |
| [`src/index.ts`](src/index.ts) | Package-root export surface. |
| [`src/BrowserCollectors.ts`](src/BrowserCollectors.ts) | Atomic aggregate lifecycle, private ordered child ownership, and construction entry point. |
| [`src/contracts.ts`](src/contracts.ts) | Collector lifecycle, sinks, options, and compatibility filter types. |
| [`src/realm.ts`](src/realm.ts) | Injected browser realm and explicit component-attribution outcomes. |
| [`src/internal.ts`](src/internal.ts) | Bounds, redaction, immutable snapshots, diagnostics, and sink isolation. |
| [`src/error/ErrorCollector.ts`](src/error/ErrorCollector.ts) | Error normalization and reversible window/Promise/console capture. |
| [`src/network/NetworkRecorder.ts`](src/network/NetworkRecorder.ts) | Reversible fetch/XHR capture with configured bounded bodies. |
| [`src/interaction/InteractionRecorder.ts`](src/interaction/InteractionRecorder.ts) | Bounded interaction snapshots and current attribution. |
| [`src/navigation/NavigationCollector.ts`](src/navigation/NavigationCollector.ts) | Reversible history/pop/hash capture. |
| [`src/timeline/TimelineSink.ts`](src/timeline/TimelineSink.ts) | Injected timeline append type with external storage ownership. |
| [`docs/architecture.md`](docs/architecture.md) | Stable producer model, lifecycle, privacy, attribution, and contract routing. |
| [`test/`](test) | Fake-realm and real-Chromium lifecycle/privacy/transparency evidence. |

## Change Routing

| Change | Route |
| --- | --- |
| Browser error, fetch/XHR metadata, interaction capture, or reversible hook implementation | Runtime Browser product task, only after phase authority and contract corrections are accepted. |
| Environment-neutral record shape or field | [`shared` record source](../shared/src/index.ts) through a cross-module Request. |
| Timeline retention, query, ordering, evidence correlation, or Issue assembly | [`runtime-core`](../runtime-core/AGENTS.md) through a cross-module Request. |
| DOM/Fiber association behavior | [Runtime React Controller](../runtime-react/.controller/README.md); adapt it at the Client composition boundary rather than importing internals. |
| Browser module construction or lifecycle wiring | [`client`](../client/AGENTS.md). |
| RPC method, event, envelope, or serialized validation | [`protocol`](../protocol/AGENTS.md). |
| Layout, style, screenshot, relation, or anomaly evidence | [`runtime-visual`](../runtime-visual/AGENTS.md). |
| Cross-module ambiguity or missing contract | Record a Request in [the local outbox](.controller/requests/README.md) and route it through the [root coordinator](../../../.controller/controller.md). |

Do not create a Runtime Browser-local timeline vocabulary, React traversal path, wire
schema, or persistence layer to bypass an unresolved owner decision.

## Checks

Run the smallest checks affected by the assigned task. The available module checks are:

```bash
pnpm exec biome check ../../capabilities/inspection/runtime-browser
pnpm --filter @dancingai/runtime-browser test
pnpm --filter @dancingai/runtime-browser typecheck
pnpm --filter @dancingai/runtime-browser typecheck:consumer
pnpm --filter @dancingai/runtime-browser build
pnpm --filter @dancingai/runtime-browser test:browser
```

Fake-realm tests are the focused contract evidence. The Playwright smoke proves the same
hooks in Chromium and requires a completed package build.

When the public boundary, lifecycle, data flow, or ownership changes, update the package
README and architecture document. Keep task progress, assignments, Requests, and reports
under `.controller/`.

## Current composition ownership

Read [Inspection](../AGENTS.md) and the [runtime migration Task](../../../.controller/tasks/v1-migration/inspection-runtime.md). This package's public contract and local design remain authoritative; historical Controller identities and leases describe earlier work. Run workspace commands above from `.tools/inspection-development`, or package scripts with `corepack pnpm --filter` there. The current root Task owns cross-package migration authority.
