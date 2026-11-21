---
scope: module-architecture
module: runtime-core
status: current-phase-2-7
owner: runtime-core-maintainers
related: [../README.md, ../AGENTS.md, "../../docs/architecture.md"]
last_updated: 2026-08-09
---

# Runtime Core Architecture

Runtime Core is the environment-neutral boundary between component-centric consumers
and runtime-specific producers. It owns one current component index, lazy State,
Operation, and Visual orchestration, plus bounded Timeline/Issue lifecycle. The package
imports only
`@dancingai/shared`; framework/browser inspection, transport, wire contracts, and UI
remain outside the boundary.

This document owns the stable cross-subsystem model. The subsystem documents own their
individual contracts: [component index](component-index.md),
[state collection](state-collection.md), [operation lifecycle](operation-lifecycle.md),
[visual evidence](visual-evidence.md), and [Timeline/Issues](issue-timeline.md).
Project-level package ownership remains authoritative in
[the project architecture](../../docs/architecture.md).

[Retained sources](retained-sources.md) extends the Issue domain with one private source store. Shared audit/anomaly values cross the producer boundary under a scope/generation stamp; the same IssueService owns invalidation, explicit promotion and committed lifecycle emission. No second Issue authority or browser collection path is introduced.

## Composition And Data Flow

```mermaid
flowchart LR
  P[Client and runtime producers] --> B[ComponentDebugBus]
  B --> R[ComponentRegistry]
  R --> X[Candidate validator and canonical graph]
  B --> S[ComponentStateService]
  S --> SC[One primary collector and adapter slots]
  B --> O[ComponentOperationService]
  O --> OP[Ordered operation and evidence providers]
  O --> S
  B --> V[ComponentVisualService]
  V --> VP[One neutral visual provider]
  O --> T[Operation trace ring]
  V --> VS[Visual snapshot FIFO]
  B --> TL[Timeline ring]
  B --> IS[Issue assembler and store]
  TL --> IS
  S --> IS
  O --> IS
  V --> IS
  SH[Shared types and safe values] --> X
  SH --> S
  SH --> O
  SH --> V
  B --> Q[Runtime WebSocket query adapter]
```

`client` constructs the Bus, schedules complete index captures, allocates producer
generations, and calls `replaceComponentIndex`. `runtime-ws-client` consumes the Bus as
a component-query port. Runtime-specific packages provide neutral collectors/providers;
they retain framework and browser implementation details. `protocol` owns serialized
contracts around these domain results.

## Subsystem Ownership

| Subsystem | Owns | Does not own |
| --- | --- | --- |
| `ComponentRegistry` | One committed `RegistryState`, atomic index swap, deterministic component queries | React traversal, capture scheduling, source resolution beyond supplied neutral records |
| `ComponentStateService` | One primary state collector, adapter slots, short TTL cache, state commit token | Hook inspection, adapter loading, raw runtime-value retention |
| `ComponentOperationService` | Provider discovery, safety policy, invocation/evidence sequence, trace retention | Operation discovery internals, arbitrary invocation, general Issue storage |
| `ComponentVisualService` | One neutral visual provider, normalized request cache, in-flight coordination, context snapshots | DOM/CSSOM, screenshots, browser listeners, layout or style collection |
| `TimelineStore` | Bounded immutable timeline records, ordering, filtering, and disposal | Browser listeners, persistence, wire DTOs |
| `IssueService` | Scoped mutation authority, atomic component/evidence assembly, immutable Issue retention, versioned resolution, and session lifecycle | Browser collection, persistence, wire/schema, UI |
| `ComponentDebugBus` | Public runtime facade, capability leases, and common index/render invalidation fan-out | Wire/schema/session routing and browser lifecycle scheduling |

The two common Bus transitions preserve cross-subsystem coherence:

1. A committed `replaceComponentIndex` first swaps the Registry, then invalidates State,
   Operation, and Visual caches.
2. `notifyComponentRendered` advances State's render revision and informs Operation and
   Visual that their component-scoped facts changed.

Provider registration remains lazy. Constructing the Bus, replacing the index, or
invalidating a cache never calls a State, Operation, or Visual provider.

## Composition Rule

The intended runtime graph contains one Registry shared by the Bus and all subsystem
services. This makes component identity, generation checks, cache invalidation, and
evidence refer to the same committed truth.

The package root exposes only the Bus plus public contracts, errors, and limits. The Bus
constructs the Registry and all subsystem services privately, so one graph is enforced by
the public type and runtime shape. Tests that need a concrete owner import its source module
directly; production consumers do not mutate or replace subsystem instances.

## Lifecycle Authorities

| Concern | Authority | Guard against stale or invalid work |
| --- | --- | --- |
| Runtime capability advertisement | Bus constructor baseline and per-registration lease owners | Canonical bounded names, duplicate coalescing, caller-scoped idempotent release, deterministic copied reads |
| Mounted ID, `useSiteId`, canonical graph, committed generation | Registry and its pure candidate validator | Full validation before one reference swap; stale generations do not mutate state |
| Index-wide invalidation | Bus after a committed replacement | State/Operation/Visual each clear or advance their owned lifecycle state |
| Render-driven invalidation | Bus fan-out | Each service advances its own component revision/token |
| State result commit | State service | Registry generation, service epoch, render, collector, and adapter generations |
| Operation discovery/invocation | Operation service | Registry/provider/component revision and request-scoped policy checks |
| Visual result commit | Visual service | Registry/provider/component/tag/all invalidation token and request key |
| Retained evidence | Operation trace store, Visual snapshot store, TimelineStore, and IssueService | Each store owns its value boundary and retention; Issue captures copy upstream values |
| Issue mutation claim and commit | IssueService and IssueMutationStore | Canonical client identity, authoritative project/session scope, normalized request fingerprint, one in-flight capture, registry generation, active session epoch, disposal state, and copied requested lanes |
| Issue resolution | IssueService and IssueMutationStore | Versioned open/resolved transition; stale expected versions do not mutate state |

Do not replace these boundaries with a generic cache or provider manager. The services
share input identity but have materially different query, failure, and retention
semantics.

## Public Facade And Outcomes

The package root is the only supported import surface; its export inventory is
[`src/index.ts`](../src/index.ts). `ComponentDebugBus` groups current public behavior as
follows:

- index replacement plus runtime/page/dive/search/summary/source queries and read-only
  component index generation/count status;
- constructor runtime metadata plus lifecycle-safe capability registration/release;
- State collector and adapter registration, query, and invalidation;
- Operation/evidence provider registration, discovery, guarded invocation, and trace
  lookup;
- Visual provider registration, request-time visual queries, invalidation, and retained
  context lookup; and
- Timeline append/query plus duplicate-safe Issue create/replay/conflict, list, trace,
  resolve, session, optional Screenshot capture-port registration/reference lookup,
  Issue-only disposal, and full Bus disposal lifecycle.

Core differentiates input errors from domain outcomes. Synchronous query input validation
uses Core error types; collector/provider work returns discriminated success, absence,
unavailability, rejection, or error outcomes. All values crossing a provider boundary
are bounded and defensively copied.

## Extension Routing

| Need | Route |
| --- | --- |
| React/Fiber identity or Hook collection | `runtime-react` through neutral index/state/operation contracts |
| DOM/CSSOM layout or visual collection | `runtime-visual` through the one visual provider contract |
| Ecosystem state or operation support | `adapters`, then a neutral State slot or Operation provider |
| Runtime construction, generation scheduling, or provider binding | `client` |
| Wire method, DTO, validation, or RPC error | `protocol`; runtime dispatch follows `runtime-ws-client` |
| Browser event collection or persistence | `runtime-browser` producers and `server` storage; Core accepts Shared records and retains only volatile bounded evidence |
| Timeline/Issue lifecycle | `TimelineStore` and `IssueService`; Protocol/Server/DevTools consume these through later Requests |

Cross-module changes use the [local Request outbox](../.controller/requests/README.md).
Do not import or invoke another package's internal implementation to bridge a missing
contract.

## Verification

```bash
pnpm exec vitest run packages/runtime-core/test
pnpm --filter @dancingai/runtime-core typecheck
pnpm --filter @dancingai/runtime-core build
pnpm exec biome check packages/runtime-core
```

For task status, Requests, reports, and delivery history, use the
[local Controller](../.controller/README.md). They are evidence and coordination
records, not a parallel stable architecture source.


Timeline `network` payloads have a 65,536-byte complete JSON UTF-8 budget and permit strings
within that byte ceiling for finite local body evidence. Depth, node, array and object limits
remain unchanged. Other Timeline types and component state retain the 2,000-character
preview string bound. Core validates/copies neutral data only; Protocol owns NetworkRecord
schema and version admission, and Runtime Browser owns sampling policy and body truncation.
