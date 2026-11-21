---
scope: subsystem-architecture
module: runtime-core
subsystem: operation-lifecycle
status: current-phase-5
owner: runtime-core-maintainers
related: ["architecture.md", ../src/operation/component-operation-service.ts, ../src/operation/operation-policy.ts]
last_updated: 2026-08-08
---

# Operation Lifecycle

Runtime Core exposes only classified public component operations. It owns lazy provider
registration, deterministic discovery, bounded descriptors and arguments, fail-closed
safety decisions, invocation/evidence sequencing, invalidation, and exactly one
immutable terminal trace per attempt. It does not discover framework props/refs, accept
arbitrary JavaScript/selectors, load adapters, or own a general timeline or Issue store.

Public contracts are exported from [`src/index.ts`](../src/index.ts). Operation providers
receive a defensive component record and may return Shared operation descriptors or invoke
only the operation resolved by Core.

## Discovery

`getComponentOperations(componentId)` is request-driven. Providers are ordered by
descending integer priority and then ascending ID. Core validates each provider result as
one bounded set: a malformed provider result becomes isolated provider evidence and does
not suppress healthy providers.

Within a provider, descriptors sort by name then ID. Across providers, the first
descriptor wins when either ID or name duplicates an earlier descriptor. The resulting
opaque revision binds Registry generation, provider epoch, and component operation
revision; an invocation must present that exact revision.

The discovery cache defaults to `1000ms` and is bounded at construction. Its validity
tracks operation/component/provider/Registry tags and component revisions. Provider
changes, render changes, tag/all invalidation, and a committed Bus index replacement make
stale discovery unavailable for invocation.

## Safety Policy

Core evaluates one policy decision for every invocation.

| Safety classification | Default decision |
| --- | --- |
| `read` | Allow. |
| `local-state` | Allow and trace. |
| `network-read` | Require invocation-scoped confirmation. |
| `mutation` | Require invocation-scoped confirmation. |
| `dangerous` | Deny. |
| Missing or invalid classification | Deny as `unclassified`. |

Confirmation is not cached. Arguments must be bounded JSON-safe Shared values that match
the selected descriptor schema. Core retains a validated clone for the trace and sends a
separate clone to the provider, preventing nested provider mutation from changing the
recorded request.

## Invocation Flow

```mermaid
flowchart TD
  A[Validate request] --> B[Resolve selected component and discovery]
  B --> C[Match opaque discovery revision and operation]
  C --> D[Validate arguments and policy]
  D -->|denied| T[Commit one terminal rejection trace]
  D -->|allowed| E[Capture before evidence lazily]
  E --> F[Invoke selected provider]
  F --> G[Invalidate State and Operation facts]
  G --> H[Optional settle hook and after evidence]
  H --> I[Commit one terminal success, rejection, or error trace]
```

Provider `unsupported` is a terminal rejection; thrown or invalid provider results are
terminal errors. Policy denial does not invoke a provider or collect evidence. Evidence
provider failures are captured independently and never rewrite a valid provider result.
Render, provider, or index changes can make discovery terminally stale.

## Evidence And Retention

The service asks the existing State service for before/after snapshots when available and
offers neutral evidence-reference slots for bounded visual snapshot IDs. It does not
invent unavailable State or Visual evidence and does not import browser code.

Each attempt commits exactly one immutable `OperationTerminalTrace` containing identity,
bounded arguments, initiator, policy, one terminal outcome, available before/after
evidence, bounded failures, and timing. The in-memory trace ring defaults to `100` and
is limited to `1000`; recent-trace queries default to `50`, cap at `200`, return newest
first, and report exact truncation. Trace reads return defensive copies.

## Provider And Extension Rules

- Registration and listing never execute provider code.
- Provider code is reached only after Core selects a current descriptor and allows the
  request.
- Runtime-specific operation discovery/execution remains with `runtime-react` or an
  adapter owner. Core owns the safety and lifecycle envelope.
- Visual evidence remains a neutral reference contract; Runtime Visual owns its
  collection implementation.
- Phase 7 may consume traces and defensive evidence as inputs, but owns Issue lifecycle,
  timeline, persistence, and session scope.
- Do not merge State, Operation, and Visual cache lifecycles into one manager.

The [Phase 5 design record](../.controller/phase5-operation-lifecycle.md) remains
auditable decision and delivery evidence. For mutable reports, Requests, and current
status, use the [local Controller](../.controller/README.md).

## Execution receipts and ordinary provider outcomes

The author contracts in [operation-contracts.ts](../src/operation/operation-contracts.ts) require descriptor arrays or explicit discovery failures, and typed invocation success/unsupported/error outcomes. Runtime guards still accept received values as unknown, reject accessors and malformed values, and copy valid results.

A validated success receipt remains the terminal execution fact even when subsequent settle or evidence collection fails. Settle failures appear first in `after.errors` with provider ID `runtime-core:settle` (a numeric suffix avoids a registered-provider collision); they do not replace success. The combined error list remains bounded to 16 entries. When full, the settle message states how many other evidence failures were omitted. An explicit provider error maps to the existing `provider-failed` terminal. Adapter commands dispatched without a valid receipt carry a bounded diagnostic stating that execution is unknown: effects may have occurred and the result does not authorize automatic retry. The wire terminal union remains unchanged. Discovery freshness continues to gate dispatch, independently of post-execution evidence freshness.
