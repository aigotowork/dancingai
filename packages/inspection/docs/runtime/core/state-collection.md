---
scope: subsystem-architecture
module: runtime-core
subsystem: state-collection
status: current-phase-4
owner: runtime-core-maintainers
related: ["architecture.md", ../src/state/state-contracts.ts, ../src/state/component-state-service.ts, ../src/state/state-snapshot.ts]
last_updated: 2026-08-08
---

# State Collection

Runtime Core collects component state only when requested. It owns one primary collector,
neutral adapter slots, bounded snapshot validation, a short-lived cache, and stale-work
suppression. It does not inspect React Hook nodes, load adapters, retain raw runtime
objects, or define RPC serialization.

The public collector, slot, options, result, and validation types are exported from
[`src/index.ts`](../src/index.ts). Runtime-specific owners supply Shared
`ComponentStateSnapshot` and `StateAdapterSnapshot` values through the Bus. [state-contracts.ts](../src/state/state-contracts.ts) owns provider authoring and query declarations independently of the service implementation.

## Collection Model

```mermaid
flowchart LR
  Q[getComponentState] --> R[Registry summary and generation]
  R --> C[One primary collector]
  C --> A[Ordered adapter slots]
  A --> V[Validate and clone known state values]
  V --> T{Commit token current?}
  T -->|yes| K[Tagged TTL cache and found result]
  T -->|no| E[collection-invalidated]
```

Registration stores callbacks and invalidates affected work; it never calls a collector.
The primary collector is singular so Core does not merge competing Hook snapshots.
Adapter slots are separately registered, deterministically ordered by ID, and can only
add validated related state.

## Results And Failure Isolation

`getComponentState(componentId)` returns one of the following domain outcomes:

| Status | Meaning |
| --- | --- |
| `found` | A fresh defensive primary snapshot, `hit` or `miss` cache status, and any isolated adapter errors. |
| `not-found` | The committed component index has no selected mounted component. |
| `unavailable` | No primary collector is registered. |
| `error` | The component ID is invalid, the primary collector failed, a value was invalid, or work was invalidated before commit. |

An adapter failure is bounded structured evidence and never removes a valid primary
snapshot. A malformed adapter contribution is rejected as a unit; Core does not
fabricate a replacement value.

## Cache And Invalidation

The State cache defaults to a `250ms` TTL (construction-time bounded to `1..10000ms`).
Expiration is lazy against an injected/read clock; Core creates no background timer or
startup sweep.

A collection captures one commit token containing Registry generation, service epoch,
component render revision, primary collector generation, and adapter generation. Before
cache commit, the service rechecks every token part. Late work therefore cannot populate
the cache after an index swap, collector/adapter replacement, render event, or explicit
invalidation.

| Event | Effect |
| --- | --- |
| Primary collector or adapter registration/removal | Advances service generation/epoch and clears cached state. |
| `notifyComponentRendered` | Advances that component's render revision and invalidates its entries. |
| Component invalidation | Advances the component revision and removes its entries. |
| Tag invalidation | Advances the service epoch and removes matching tagged entries. |
| Bus index replacement | Invalidates all State cache entries after the Registry commits. |
| Direct Registry replacement | Cache hits still require the matching Registry-generation tag, but new code should not bypass Bus fan-out. |

Entries carry State, component, collector, adapter, Registry-generation, and
registration-supplied tags. The service, not the shared cache utility, owns which tags
represent state validity.

## Defensive Value Boundary

`state-snapshot.ts` accepts only known Shared state fields and clones them before storage
or return. Default limits bound Hook and adapter counts, serialized depth, containers,
strings, source paths, and total nodes. Cycles, accessors, non-plain objects, malformed
timestamps, duplicate Hook indices, duplicate adapter IDs, mismatched component IDs, and
non-JSON-safe values are explicit invalid-snapshot failures.

Every successful result receives fresh arrays and nested values. A later Issue/evidence
owner may retain that returned value without gaining a mutation handle to Core state.

## Extension Rules

- `runtime-react` maps its fail-closed Hook inspection result into the one primary
  collector; it does not expose Fiber or private closure values to Core.
- `adapters` may bind ecosystem-specific support through neutral slots. Adapter loading,
  ownership, and failure policy stay outside Core.
- A provider must use the supplied mounted component and abort signal as request context,
  then return a bounded Shared value only.
- Do not add eager collection, a page-wide cache, or a generic provider merger.

The [Phase 4 design record](../.controller/phase4-state-collection.md) remains decision
and delivery evidence. Current task state and implementation reports remain in the
[local Controller](../.controller/README.md).

## Provider authoring and request termination

Collector callbacks return a `ComponentStateSnapshot` or an explicit `ComponentStateProviderFailure`; adapter slots return one or more `StateAdapterSnapshot` values or the same failure outcome. These authoring types are enforced at compile time, while received values still pass unknown-value guards. Client maps ordinary React absence/failure into the declared outcome. The existing query error envelope preserves bounded provider diagnostics; throwing an Error remains supported for exceptional failures and legacy diagnostics.

Each cache miss owns one AbortController and a total collection deadline (`timeoutMs`, default 5000ms, bounded to 1..30000ms). Provider/adapter replacement, render/index changes, explicit invalidation and Bus disposal abort affected in-flight requests and settle their waiters even if a provider ignores its signal. Invalidation returns `collection-invalidated`; deadline expiry returns `collector-failed` with `providerReason: collection-timeout`. Neither result commits a snapshot. Late values cannot populate the cache or start subsequent adapter slots. Completion releases the timer and abort listener. TTL expiry remains lazy and separate from this request-only deadline; synchronous non-terminating JavaScript cannot be preempted.
