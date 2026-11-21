---
scope: subsystem-architecture
module: runtime-core
subsystem: visual-evidence
status: current-phase-6
owner: runtime-core-maintainers
related: ["architecture.md", ../src/visual/component-visual-service.ts, ../src/visual/component-visual-value.ts]
last_updated: 2026-08-08
---

# Visual Evidence

Runtime Core provides one request-time, environment-neutral visual provider seam. It
owns provider registration, normalized request keys, cache/in-flight coordination,
validation and defensive copies, invalidation, and retained complete-context snapshots.
It does not resolve components to DOM nodes, read CSSOM, install browser listeners, take
screenshots, or own Overlay/UI behavior.

`runtime-visual` remains the browser collection owner. It can bind through the Bus's
single `ComponentVisualProviderRegistration` contract while Core retains only bounded
neutral values. The public types and query methods are exported from
[`src/index.ts`](../src/index.ts).

## Requests And Outcomes

The provider declares supported request kinds: `box`, `context`, `computed-style`, and
`style-sources`. Context options select bounded child, DOM-box, computed-style, and
style-source facts; style queries use bounded canonical property lists. Core normalizes
request options before building cache keys. Callers should use exact mounted IDs from the
component index and should not rely on whitespace normalization behavior.

| Status | Meaning |
| --- | --- |
| `found` | A fresh defensive value with `hit` or `miss` cache status. A found complete context also has a Core snapshot ID. |
| `not-found` | The component is absent from the committed Registry, or a snapshot ID is unknown/evicted. |
| `unavailable` | No provider, unsupported capability, unavailable environment, or unavailable target. |
| `error` | Provider failure, invalid provider result, or collection invalidated before commit. |

Input validation remains Core-owned. No result fabricates a box, CSS fact, provenance,
screenshot, or snapshot reference.

## Value Boundary

The provider returns one component-correlated neutral value: a box, complete context,
computed-style map, or style-source collection. Core validates exact known fields before
storage or return.

| Bound | Maximum |
| --- | --- |
| Child boxes and key DOM boxes | 64 each |
| CSS properties and style hints | 32 each |
| Declarations per style hint | 24 |
| Label or selector | 96 UTF-16 code units |
| CSS value | 512 UTF-16 code units |
| Snapshot ID | 256 UTF-16 code units |

Boxes require finite geometry and non-negative dimensions. Style facts use bounded
canonical property/value forms, and unresolved provenance remains explicitly
`unknown`. Browser objects, accessors, cross-component values, malformed values, and
over-limit results are errors and are never cached or retained.

## Collection, Cache, And Snapshots

```mermaid
flowchart LR
  Q[Visual request] --> R[Registry and provider check]
  R --> K[Canonical request key and token]
  K --> H{Live cache entry?}
  H -->|yes| D[Defensive hit result]
  H -->|no| F{Same key in flight?}
  F -->|yes| W[Await shared collection]
  F -->|no| P[Call one provider lazily]
  P --> V[Validate value and recheck token]
  V --> C[Cache commit]
  V --> S[Append complete context to FIFO]
  C --> D
  S --> D
```

The visual TTL defaults to `250ms` and is bounded to `1..30000ms`. Expiration is lazy;
Core installs no timer, observer, scroll, resize, stylesheet, or DOM listener. The
bounded request cache uses component ID, kind, normalized options, Registry generation,
provider epoch, component revision, and tag/all invalidation epochs. Distinct partial
queries cannot satisfy a complete-context request.

Identical current requests share one in-flight collection. At completion, Core rechecks
component presence, Registry generation, provider generation/epoch, component revision,
and invalidation epochs. A stale collection cannot cache a value or create a snapshot.

Only a successfully committed complete context receives a Core-generated opaque snapshot
ID. Matching cache hits return that same ID. The snapshot store is independent from the
cache: it is an immutable FIFO ring with default `100` and maximum `1000` entries.
Invalidating cache data does not mutate historical snapshots. A cache read retires an
entry whose snapshot has been evicted, and result delivery rechecks snapshot retention
before reporting `found`.

## Invalidation Ownership

| Event | Core behavior |
| --- | --- |
| Provider registration, replacement, or removal | Advances provider lifecycle and invalidates cache/in-flight work. |
| Bus index replacement | Invalidates all visual cache/in-flight work after the Registry commit. |
| `notifyComponentRendered` or visual-change notification | Advances the component visual revision and invalidates matching work. |
| Explicit component/tag/all invalidation | Removes affected cache entries and aborts matching in-flight work. |
| Browser scroll, resize, style/class, or HMR effect | Browser owner reports a neutral visual-change/invalidation event; Core never installs listeners. |

## Extension Rules

- Keep one provider registration. Core is not a collector multiplexer or browser adapter
  registry.
- Keep requests component-only. Region/element targeting, screenshots, relations,
  anomalies, full DOM/style dumps, and caller callbacks are outside this seam.
- Protocol may project Core's validated values into DTOs but does not assign cache or
  snapshot identities.
- Operation evidence may reference a retained snapshot ID without importing visual
  provider internals.
- Add future browser behavior in `runtime-visual` and composition work in `client`.

The accepted [Runtime Visual Response](../.controller/requests/RESP-20260808-003-runtime-visual.md)
is auditable contract and delivery evidence. Mutable implementation reports and current
work remain in the [local Controller](../.controller/README.md).
