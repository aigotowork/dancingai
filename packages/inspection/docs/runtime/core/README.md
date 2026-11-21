---
scope: module-overview
module: runtime-core
status: current-phase-2-7
owner: runtime-core-maintainers
audience: users-and-maintainers
related: ["../docs/architecture.md", "docs/architecture.md", "AGENTS.md"]
last_updated: 2026-08-09
---

# `@dancingai/runtime-core`

`@dancingai/runtime-core` is DancingAI's environment-neutral component-debug domain.
It keeps one lightweight mounted-component index, coordinates request-time state,
operation, and visual evidence, and assembles bounded volatile Timeline/Issue evidence
behind `ComponentDebugBus`.

The package depends only on `@dancingai/shared`. It does not inspect React/Fiber or the
DOM, collect browser styles, define RPC messages, own WebSocket sessions, render UI, or
inject production code. Those boundaries follow the
[current package ownership](../docs/architecture.md#package-ownership).

## Capability Model

```mermaid
flowchart LR
  C[Client composition] --> B[ComponentDebugBus]
  B --> X[Atomic component index]
  B --> S[Lazy state collection]
  B --> O[Guarded operations]
  B --> V[Lazy visual evidence]
  B --> T[Bounded timeline]
  B --> I[Immutable Issues]
  R[Runtime producers] -->|neutral providers and snapshots| B
  B --> W[Runtime RPC adapter]
```

`ComponentDebugBus` is the canonical runtime facade. It owns runtime metadata, delegates
queries to subsystem owners, and fans common lifecycle events out to the affected
services. Read [the architecture](docs/architecture.md) before composing providers or
changing a cross-subsystem transition.

| Capability | Public entry points | Stable design |
| --- | --- | --- |
| Runtime and component index | `getRuntimeInfo`, `registerRuntimeCapability`, `replaceComponentIndex`, page/dive/search/summary/source queries | [Component index](docs/component-index.md) |
| State | collector and adapter registration, `getComponentState`, state invalidation | [State collection](docs/state-collection.md) |
| Operations | provider discovery, guarded invocation, evidence providers, terminal trace queries | [Operation lifecycle](docs/operation-lifecycle.md) |
| Visual evidence | one visual provider, box/context/style queries, retained snapshot lookup | [Visual evidence](docs/visual-evidence.md) |
| Timeline and Issues | immutable timeline append/query, causal atomic Issue creation, optional reference-only Screenshot artifact retrieval, trace/list, versioned resolution, session/disposal lifecycle | [Timeline and Issues](docs/issue-timeline.md) |
| Audit/anomaly sources | scoped capture stamps, bounded immutable retention/lookup and explicit promotion into the same Issue lifecycle | [Retained sources](docs/retained-sources.md) |

The authoritative export inventory is [`src/index.ts`](src/index.ts). The package root
exports `ComponentDebugBus`, public contracts, errors, and limits; concrete Registry,
service, and store classes remain internal implementation. The Bus constructs and owns
one private subsystem graph. `getComponentIndexStatus()` exposes bounded index metadata,
while `disposeIssueLifecycle()` terminates only Issue/Timeline capability without exposing
their mutable owners.

The [source structure map](.controller/structure.md) locates component identity, State, Operation, Visual and Issue domains, their canonical contracts, and their private lifecycle owners. Domain directories are internal and add no package subpaths.

## Contract Conventions

- Work that can be expensive is request-driven. Registration, construction, index
  replacement, and startup do not call state, operation, or visual providers.
- The component index is generation-bound and atomically replaced. Failed or stale
  candidates do not partially change the committed tree.
- Public query results use explicit discriminants such as `found`, `not-found`,
  `unavailable`, `error`, `succeeded`, and `rejected`; missing evidence is never
  fabricated.
- Provider output is validated, bounded, and defensively copied before it is cached,
  retained, or returned.
- Runtime capabilities have two ownership classes: constructor capabilities remain a
  stable baseline, while `registerRuntimeCapability` leases a canonical bounded name
  until its idempotent release is called. Duplicate live leases coalesce, and runtime
  info returns a fresh deterministic capability list on every read.
- State, operation, and visual caches intentionally have different tokens and retention
  rules. They share lifecycle signals through the Bus, not one generic cache authority.
- Timeline and Issue stores are bounded and volatile. Issue creation binds a required
  client mutation identity to authoritative project/session scope and one normalized
  request, coalesces exact concurrent replay, copies retained upstream evidence, records
  explicit partial/unavailable lanes, and rejects mixed registry/session commits.
- Callers should pass exact mounted IDs returned by the component index. Do not depend
  on service-specific whitespace normalization.

## Ownership And Relationships

| Relationship | Responsibility |
| --- | --- |
| `@dancingai/shared` | Owns environment-neutral component, state, operation, browser-record, timeline, identity, and serialized-value types consumed by Core. |
| `runtime-browser` | Produces bounded browser evidence records; Core owns their timeline retention and Issue correlation, not browser hooks. |
| `runtime-react` and adapter producers | Discover framework-specific state/operations and map them into neutral Core contracts. Core never imports their internals. |
| `runtime-visual` | Owns DOM/CSSOM collection and later binds it through Core's single neutral visual provider. |
| `client` | Constructs the browser runtime, allocates index generations, schedules complete captures, and commits them through the Bus. |
| `runtime-ws-client` | Maps validated runtime RPC requests to Bus methods. Core does not own wire DTOs or sessions. |
| `protocol` | Owns serialized methods, schemas, validation, and RPC errors; it projects Core domain outcomes rather than defining Core state. |

Cross-package ownership and dependency direction remain authoritative in
[`packages/AGENTS.md`](../AGENTS.md). Runtime Core does not reach into downstream
packages to complete a provider or consumer change.

## Non-Goals

- React/Fiber traversal, Hook source mapping, DOM resolution, layout/CSS collection, or
  screenshot capture.
- Protocol DTOs, transport/session routing, DevTools or Overlay behavior.
- Eager page-wide state, operation, or visual indexing.
- Browser event collection, persistent storage, server authorization, or Issue/Review UI.
- Arbitrary JavaScript, selectors, private closures, or unclassified operations.

## Verification

Run the smallest checks relevant to a Runtime Core change:

```bash
pnpm exec vitest run ../../capabilities/inspection/runtime-core/test
pnpm --filter @dancingai/runtime-core typecheck
pnpm --filter @dancingai/runtime-core build
pnpm exec biome check ../../capabilities/inspection/runtime-core
```

Agents working in this module should start with [`AGENTS.md`](AGENTS.md). Mutable
delivery state and review history remain in the
[local Controller](.controller/README.md), not in these stable module docs.

集成者用法与恢复场景见[使用指南](docs/usage.md)；准确 API 以本页所链接的公开声明为准。
