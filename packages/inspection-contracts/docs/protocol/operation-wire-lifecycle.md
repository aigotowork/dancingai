---
scope: protocol-operation-wire-lifecycle
status: implemented
owner: protocol
related:
  - ../README.md
  - "architecture.md"
  - "wire-contracts.md"
last_updated: 2026-08-09
---

# Operation Wire Lifecycle

## Boundary

Protocol serializes and validates the public lifecycle for component operation
discovery, invocation, and recent traces. Runtime Core remains authoritative for
provider selection, discovery freshness, safety policy, execution, settling, evidence
collection, and immutable trace creation.

Server owns session lookup and forwarding. The runtime adapter maps Core outcomes to
fresh DTOs and applies Protocol guards. Client and DevTools own composition and
presentation. Protocol is not an operation engine and holds no operation state.

## Delivered Methods

| Method | Wire responsibility |
| --- | --- |
| `get_component_operations` | One component, opaque discovery revision, bounded canonical descriptors, provider failures, cache observation, and explicit success or non-success discovery outcomes |
| `invoke_component_operation` | Component/operation/revision correlation, bounded arguments, explicit confirmation intent, initiator, policy, terminal result, trace identity, and optional evidence |
| `get_recent_operation_traces` | Bounded operation-specific trace history with optional component filter and explicit `empty`/`found`/`truncated` status |

The operation-specific recent-trace method does not claim the generic Phase 7 timeline
contract. Generic timeline, issue, review, and UI composition remain downstream work.

## Discovery To Invocation

```mermaid
sequenceDiagram
  participant Caller
  participant Adapter as Runtime adapter
  participant Core
  participant Protocol
  Caller->>Adapter: get_component_operations(componentId)
  Adapter->>Core: discover public operations
  Core-->>Adapter: descriptors + opaque revision + provider outcomes
  Adapter->>Protocol: validate discovery result
  Protocol-->>Caller: bounded discovery result
  Caller->>Adapter: invoke(componentId, operationId, revision, args, confirmed)
  Adapter->>Protocol: validate and normalize request
  Adapter->>Core: invoke against discovered revision
  Core-->>Adapter: policy + terminal trace + evidence
  Adapter->>Protocol: validate cross-field correlation
  Protocol-->>Caller: succeeded/rejected/error result
```

Discovery descriptors use canonical Shared operation vocabulary but reject dangerous
and unclassified descriptors as invocable public operations. Collections are bounded
and duplicate-free. Provider failures remain explicit rather than being converted into
an empty discovery result.

## Discovery Outcome Model

Successful discovery retains the existing exact `empty`, `found`, and `truncated`
shapes, including revision, operations, cache status, provider failures, and truncation
facts. A caller must not treat any non-success outcome as an empty successful catalog.

| Status | Exact wire facts | Meaning |
| --- | --- | --- |
| `not-found` | requested `componentId` | The component was absent when discovery began. |
| `unavailable` | requested `componentId`, `reason: "provider-not-registered"` | No operation-discovery provider is registered. |
| `error` | requested `componentId`, bounded `error.code`/`error.message`, bounded provider failures | Discovery could not produce a trustworthy catalog. Codes are `invalid-component-id`, `discovery-failed`, or `collection-invalidated`. |

Each result guard correlates `componentId` with the normalized request and rejects
unknown status, reason, code, extra keys, unbounded diagnostics, duplicate or malformed
provider failures, and success-only fields on a failure. Protocol carries these facts;
Runtime Core owns their production and Client owns the Core-to-wire mapping.

The discovery revision is opaque. Invocation must return facts correlated to the
requested component, operation, revision, arguments, confirmation, and initiator. A
stale revision is an explicit rejection, not implicit rediscovery.

## Policy And Terminal Model

`OperationPolicyDecision` records `outcome`, `safety`, `reason`, and `confirmed`.
Protocol verifies combinations that Core could validly produce; it does not decide
whether an operation should run.

| Policy outcome | Valid high-level meaning | Terminal requirement |
| --- | --- | --- |
| Allowed by default | Read or local-state operation | `succeeded`, execution `error`, or a bounded post-allow rejection such as abort/stale/provider unsupported |
| Allowed after confirmation | Network-read or mutation with explicit confirmation | Same allowed terminal set |
| Denied by policy | Confirmation required, dangerous denied, or unclassified denied | Matching `rejected` terminal |
| Denied before resolved execution | Invalid request/arguments, unavailable component/operations, discovery/operation miss, stale discovery, or abort | Matching `rejected` terminal with the permitted partial identity shape |

The terminal union is exact:

- `succeeded` carries one bounded serialized value;
- `rejected` carries a correlated category, code, and message; and
- `error` carries a bounded execution error code and message.

The top-level invocation result repeats the terminal outcome for caller ergonomics.
Guards require the top-level status/value/rejection/error to match `trace.terminal`, and
require `invocationId === traceId === trace.traceId`.

## Trace Identity And Timing

A fully resolved operation trace contains component, operation, operation name,
provider, and discovery revision. Early denial may omit identity that Core could not
have resolved, but it cannot invent later-stage identity. Allowed traces require the
resolved identity set.

Trace correlation also requires:

- request and trace component/operation/revision facts to match when present;
- the trace initiator to match the request, defaulting to `ai` when omitted;
- trace args to equal request args, except early pre-execution denials use an empty
  argument list in the trace;
- finite non-negative timestamps with `completedAt >= startedAt`; and
- `durationMs === completedAt - startedAt`.

These are serialized invariants. Runtime Core remains the authority that creates the
trace and decides when the lifecycle advances.

## Evidence Model

Before/after evidence is optional in the domain lifecycle but exact when serialized.
State evidence is `captured`, `missing` with a public reason, or `failed` with a bounded
message. Visual evidence contains explicit visual-snapshot references and is likewise
captured, missing, or failed. Provider failures remain bounded and phase-labeled.

Evidence presence follows execution progress:

| Trace outcome | Evidence shape |
| --- | --- |
| Policy denied before execution | Neither `before` nor `after` |
| Allowed, then aborted or stale before completion | `before` only |
| Other allowed success/error/rejection | Both `before` and `after` |

Captured visual evidence requires at least one reference. Missing visual evidence has
no references or provider failures. Failed visual evidence has failures and no
references. Protocol never fabricates screenshots, state snapshots, or successful
evidence when a collector did not provide them.

## Bounds And Trust

Invocation arguments and terminal values use the Shared `SerializedValue` vocabulary
with Protocol-specific limits for depth, total nodes, arrays, objects, keys, strings,
and argument count. The guard rejects functions, accessors, handles, selectors,
prototype-sensitive keys, cycles, and arbitrary executable values without reading
enumerable getters.

Descriptors, provider IDs, revisions, trace IDs, messages, source locations, evidence
collections, and trace history all have named source-level limits. Use the exported
constants from [the public operation exports](../src/index.ts); do not reproduce a numeric limit
ledger in a consumer.

## Extension Rules

- Add a policy reason only with an explicit safety/outcome/confirmation relation and a
  matching terminal rule.
- Add a rejection code only with one unambiguous category and trace-identity stage.
- Add evidence only when Core owns its collection lifecycle and Protocol can express
  captured, missing, and failed without guessing.
- Preserve opaque discovery revisions and immutable trace correlation; do not add a
  hidden rediscovery path to the wire contract.
- Keep generic timeline work out of the operation-specific query until the Phase 7
  owner supplies a forward contract.
- Update params/result guards, correlation fixtures, declarations, and this document in
  the same authorized Protocol contract change.

Exact unions and executable correlation rules are authoritative in
[the public operation exports](../src/index.ts). General envelope, failure, and versioning rules
are in [Wire Contracts](wire-contracts.md).
