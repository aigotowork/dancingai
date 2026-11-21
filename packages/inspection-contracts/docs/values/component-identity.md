---
scope: stable-module-design
module: shared
status: accepted
owner: shared
source_of_truth: ../.controller/component-identity-decision.md
related:
  - "../../docs/architecture.md"
  - "../../runtime-react/.controller/README.md"
  - "../../client/.controller/README.md"
  - "../../runtime-core/.controller/README.md"
last_updated: 2026-08-08
---

# Component Identity

This document publishes the stable Shared portion of the accepted
[component identity decision](../.controller/component-identity-decision.md).
It owns the value meanings and invariants below. The decision's migration sequence,
rejected alternatives, task handoffs, and historical verification remain Controller
records.

## Two Identities

Shared exposes transparent string aliases so generated code, JSON boundaries, and
fixtures do not need casts:

```ts
type ComponentUseSiteId = string;
type ComponentInstanceId = string;
```

They are semantically different values:

| Value | Meaning | Cardinality | Creation/lifecycle owner |
| --- | --- | --- | --- |
| `ComponentUseSiteId` | Compile-time definition identity for one normalized source coordinate and canonical JSX name | One definition can link many mounted records | Vite plugin creates it and owns generation/source registration |
| `ComponentInstanceId` | Opaque identity for one live mounted component instance | One per mounted instance; repeated mounts have distinct IDs | runtime-react creates and retains it across ordinary rerenders |

An instance ID must not be derived from source, React keys, props, DOM/Fiber
addresses, or the use-site ID. Unmount/remount may create a new instance ID while
the use-site ID remains stable.

## Definition and Record Shapes

`DebugUseSiteDefinition` is exactly the host-neutral definition value:

| Field | Rule |
| --- | --- |
| `useSiteId` | Required deterministic use-site ID |
| `displayName` | Required canonical JSX spelling |
| `source` | Required project-relative location with a required column |
| `meta` | Optional statically normalized name, role, domain, and tags |

`DebugDefinitionSnapshot` is a complete replacement with exactly `generation` and
`definitions`. It is not a delta and does not contain module revision, HMR state,
subscriptions, callbacks, readiness, instance IDs, parent/child relations, React,
Fiber, or DOM values. Client owns the snapshot port and subscribe/read/disposal
lifecycle; Vite owns generation and HMR aggregation.

`ComponentIndexRecord.useSiteId` is required. A successful record is definition-backed
and carries a distinct `id`; an optional compatibility field or source-derived
fallback is not part of this contract.

## Canonical Value Rules

Boundary consumers validate these rules fail-closed and atomically:

| Value | Canonical rule |
| --- | --- |
| Use-site ID | `^dus_[0-9a-f]{32}$` |
| Instance ID | Trimmed, non-empty, 1-256 UTF-16 code units; not equal to its use-site ID; producers avoid the `dus_` namespace |
| Display name | Trimmed, non-empty, 1-256 UTF-16 code units |
| Source file | Project-root-relative POSIX path, 1-2,048 code units; no absolute/drive path, backslash, NUL, empty, `.` or `..` segment |
| Source line | Positive safe integer, 1-based |
| Source column | Non-negative safe integer, 0-based; required on definitions |
| Meta strings | Trimmed non-empty values, at most 256 code units |
| Meta tags | At most 32 unique source-order values, each at most 64 code units |
| Snapshot generation | Non-negative safe integer; source-side generations are monotonic |
| Definitions | At most 10,000 entries, sorted by file/line/column/use-site ID; duplicate use-site IDs reject the whole snapshot |

Producers normalize once. Client, runtime-react, Core, and Protocol validate the
canonical value and reject invalid input instead of repairing it. Records sharing a
use-site ID must agree on definition-derived display name, source, and meta; their
instance IDs, relations, flags, and timestamps may differ.

## Ownership and Data Flow

```mermaid
flowchart LR
  V[Vite definitions] --> C[Client validates and applies a full generation]
  C --> R[runtime-react associates mounted instances]
  R --> K[Runtime Core validates and stores records]
  K --> P[Protocol projects exact-key component DTOs]
  S[Shared identity values] -.shape and invariants.-> V
  S -.-> C
  S -.-> R
  S -.-> K
  S -.-> P
```

Shared owns the names and shapes, not the lifecycle around them:

- Vite creates deterministic use-site definitions and owns source/module/HMR state.
- Client owns snapshot read/subscribe, generation readiness, replacement, coalescing,
  rollback, and disposal.
- runtime-react resolves a mounted marker against the applied definition and emits a
  required use-site link plus a distinct instance ID.
- Runtime Core copies and validates records without retaining a definition map.
- Protocol owns the wire projection and must require the use-site link in component
  summaries; it does not expose the full definition snapshot.

## Failure Semantics

`ComponentIndexRecord.locator` is an optional bounded `ComponentLocator` value, separate
from the mounted ID. Version 1 contains at most 64 definition/key ancestry segments,
each at most 260 characters. Runtime React emits it only for unique committed ancestry;
repeated unkeyed ancestors and their descendants have no locator. Keys are copied scalar
React element keys, never Fiber or DOM handles. Matching requires a separately admitted
current project/page and a complete unique candidate set. A locator grants no operation
authority and does not rewrite the original Issue, revision, session or evidence.

`compactOpaqueId` / `expandOpaqueId` provide full-entropy reversible reference tokens.
Known lowercase `issue_`, `session_`, `component_`, `dus_`, `project_`, `annotation_`
32-hex values and canonical lowercase UUIDs use a two-character typed prefix plus
22 base64url characters. No bits are truncated. Other IDs remain unchanged, except
literal `~` prefixes are escaped as `~~`. Invalid types, padding, length or unused tail
bits are rejected. Consumers use a versioned reference grammar (`inspection2` or
`historical-feedback2`) and preserve the old grammar's literal interpretation. These
tokens are whole references, not prefix searches or cross-refresh locators.

- Client rejects invalid, duplicate, oversized, regressing, or conflicting snapshots
  as one unit and retains the prior applied generation and Core snapshot.
- runtime-react reports a missing, malformed, or unknown use-site as a non-ok
  collection result. It does not invent source/meta or reuse the marker as `id`.
- Core rejects missing/invalid links, identity equality, and inconsistent repeated
  definition facts without committing a partial snapshot.
- Protocol treats a missing or malformed `useSiteId` as an invalid result mapping,
  not as an optional field.
- No layer truncates a definition snapshot or silently drops a conflicting definition.

## Non-goals and Routing

Shared does not define a component query lifecycle, React association algorithm,
module/HMR protocol, Client port, Core registry, or Protocol envelope. Route those
changes to the owning package before changing this value contract. The [module Agent
guide](../AGENTS.md) lists the current routes; the Controller decision remains the
authoritative history and source of rejected alternatives.
