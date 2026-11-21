---
scope: subsystem-architecture
module: runtime-core
subsystem: component-index
status: current-phase-2
owner: runtime-core-maintainers
related: ["architecture.md", ../src/component/component-index-snapshot.ts, ../src/component/component-registry.ts]
last_updated: 2026-08-08
---

# Component Index

The component index is Runtime Core's one lightweight truth for currently mounted
components. It accepts complete, environment-neutral snapshots and exposes deterministic
component-first queries. It stores neither React/Fiber/DOM handles nor historical
snapshots.

The stable public types and errors are exported from [`src/index.ts`](../src/index.ts).
Shared defines the component and identity value types; the accepted
[Shared identity decision](../../shared/.controller/component-identity-decision.md) is
authoritative for their cross-package form.

## Ownership Flow

```mermaid
sequenceDiagram
  participant C as Client lifecycle
  participant P as Runtime producer
  participant B as ComponentDebugBus
  participant R as ComponentRegistry
  C->>P: capture complete snapshot for next generation
  P-->>C: neutral records or explicit failure
  C->>B: replaceComponentIndex(snapshot)
  B->>R: validate isolated candidate
  alt valid newer candidate
    R->>R: swap one RegistryState reference
    B->>B: invalidate State, Operation, and Visual
  else invalid or stale candidate
    R-->>B: prior state remains observable
  end
```

`client` owns capture timing, generation allocation, and disposal. A producer owns
framework traversal and returns a complete closed neutral graph. Runtime Core owns
validation, canonicalization, atomic commit, stale rejection, and queries. Protocol and
transport may project outcomes but do not mutate the index.

## Snapshot Invariants

- A candidate has a positive safe-integer generation, non-negative capture time, and at
  most `10_000` records by default.
- `generation <= currentGeneration` is `stale`; the Registry does not validate or retain
  that candidate.
- A successful replacement validates the whole candidate first, then swaps exactly one
  `RegistryState` reference. Any invalid input leaves the prior generation observable.
- Every record has a canonical mounted `id` and a required `useSiteId`. They are distinct;
  repeated mounts may share one use-site while remaining separate records.
- Parent/child references must resolve in the same snapshot, agree bidirectionally, and
  form an acyclic forest. The canonical children order is recomputed, not trusted from
  caller insertion order.
- Repeated records for one `useSiteId` must agree on definition-derived display name,
  source, and metadata facts. Core discards validation-local grouping data after the
  candidate is built.
- Stored records and query results are defensive copies. Callers cannot mutate committed
  state through a returned object.

`ComponentIndexSnapshotError` reports invalid envelope, record, identity, relation, or
graph categories. The exact error-code union belongs to the public type in
[`component-index-snapshot.ts`](../src/component/component-index-snapshot.ts).

## Queries

`ComponentRegistry` supplies the implementation behind these Bus queries:

| Query | Result semantics |
| --- | --- |
| `getPageSnapshot` | Committed root records and committed capture time. Logical depth is exactly `1`. |
| `diveIntoComponent` | Direct canonical children. A missing ID is `not-found`; a leaf is `found` with an empty list. |
| `searchComponents` | Filters first, then sorts by code-unit display name and mounted ID, then limits. |
| `getComponentSummary` | `found` with one defensive record or `not-found`. |
| `getComponentSource` | Distinguishes `with-source`, `without-source`, and `not-found`, retaining `useSiteId` for found records. |

Page, dive, and search limits default to `50` and cap at `200`. Truncation is exact: it
is true only when eligible results exceed the effective limit. Input errors remain
Core-owned (`ComponentQueryInputError`) rather than Protocol errors.

Each query captures the current Registry state once, so a single result cannot combine
facts from different committed generations.

## Index Changes And Other Services

Only `ComponentDebugBus.replaceComponentIndex` performs the supported index-wide
transition. A committed swap invalidates State, Operation, and Visual work after the
Registry commit. The Registry is internal to the private Bus graph; production integrations use this facade so they cannot bypass the common fan-out. See [Core architecture](architecture.md#composition-rule) for the composition boundary.

## Boundaries And Extension Rules

- Do not add incremental live writes as a second production path; they cannot preserve
  complete-snapshot rollback semantics.
- Do not import React, Fiber, DOM, manifest, protocol, transport, or UI values into
  stored index state.
- Do not make Core decide which framework records are business components. The producer
  owns the supplied complete snapshot.
- Add history, diffs, Issues, or timeline retention only through the future owning
  domain, not by extending the current-index Registry.

The [Phase 2 design record](../.controller/phase2-index-replacement.md) remains the
auditable decision source and delivery history. This document owns the promoted stable
contract; status and phase gates remain Controller-only.

### Explicit continuation

Roots, direct children and search accept optional `cursor`. Omission preserves the original first-page result exactly. `cursor: null` starts a generation-bound traversal and returns `nextCursor` (a string while more rows remain, `null` on the last page). A cursor includes the original query scope and committed index generation; changing either rejects it rather than merging a new tree. The registry retains no extra snapshots. Each page remains bounded to 200 records; consumers separately bound accumulated pages.
