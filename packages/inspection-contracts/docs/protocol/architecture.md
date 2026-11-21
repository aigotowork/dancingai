---
scope: protocol-architecture
status: implemented
owner: protocol
related:
  - ../README.md
  - "wire-contracts.md"
  - "operation-wire-lifecycle.md"
last_updated: 2026-08-09
---

# Protocol Architecture

## Scope

Protocol owns the stable, transport-neutral representation of facts that cross a wire.
This document describes the implemented contract families and their package-internal organization. It does not
claim that a Server route, browser collector, runtime handler, or UI exists merely
because a name or DTO exists in Protocol.

The public facade is the package root. Internal source modules organize ownership; they
are not package subpath APIs.

## Responsibility Model

Source is organized into `transport/`, `component/`, `issue/`, `operation/`, `review/`, `visual/` and `service/`. Each directory owns its declarations and pure validators. `evidence.ts` remains the cross-family evidence contract, `internal/validation.ts` supplies genuinely shared private primitives, and `contracts.ts` only aggregates types. Domain-specific validation lives with Review, Visual and authenticated Service owners.

| Module | Owns | Must not own |
| --- | --- | --- |
| `service/asset-model.ts`, `service/assets.ts`, `service/external-activity.ts` | [P04](asset-event-contracts.md) identities, original producer/read correlation and minimized deterministic signing input | Canonical evidence ownership, persistence, cryptography, network/retry execution |
| `service/origin.ts` | Canonical role-specific HTTP(S)/Chrome extension origin grammar | Origin observation, grants, native eligibility or host approval |
| `service/model.ts`, `service/auth.ts`, `service/management.ts`, `service/history.ts`, `service/request.ts`, `service/validation.ts` | [Authenticated Server](saas-contracts.md) model, authentication/publication, administration, canonical history and adapter composition, respectively | Auth enforcement, state, provider dependencies, second Issue or timeline representation |
| `transport/catalog.ts` | Protocol version, connection roles, RPC method/event/error registries | DTO validation or capability delivery |
| `transport/json.ts` | Bounded JSON vocabulary and traversal | Method-specific shapes |
| `transport/envelope.ts` | Generic request, response, event, and error envelopes; parsing and response builders | Session lookup or domain dispatch |
| `transport/errors.ts` | Generic errors and component readiness/not-found error shapes | Runtime retry or readiness state |
| `transport/foundation.ts` | Foundation method types, registration/public-session/runtime-info DTOs and guards; Server-origin project/session publication and unique session-list IDs; foundation request validation | WebSocket lifecycle, session allocation, or authorization |
| `transport/event-association.ts` | Explicit set/clear association DTOs, request validation, and params/result correlation | Association registry state, session lookup, socket cleanup, or DevTools selection state |
| `transport/document-association.ts` | Fixed document challenge/acknowledgement and scoped proof DTOs; explicit-clock deadline predicate and correlated guards | Document observations, nonce generation/consumption, Chrome sender authentication or connection/command lifecycle |
| `component/use-site.ts` | Canonical use-site ID pattern and predicate | Component DTOs, queries, or Issue correlation |
| `component/query.ts` | Bounded component summaries, query contracts, readiness semantics, and correlation guards | Component registry/search/source behavior |
| `component/overlay.ts`, `component/interaction-control.ts` | Inspect/highlight command DTOs, selection event, and opaque interaction lease wire outcomes | Browser overlay behavior, arbitration state, or connection lifecycle |
| `evidence.ts` | Scoped immutable evidence references, availability, and limitations | Evidence collection or retention |
| `issue/model.ts`, `issue/evidence.ts`, `issue/timeline.ts` | Online Issue records, evidence shapes, and ordered timeline events | Shared correlation, commands, queries, or storage |
| `issue/correlation.ts` | Sole online Issue identity, scope, target, evidence, revision, annotation, and trace correlation authority | Command/query ownership or persistence |
| `issue/capture.ts` | Bounded producer receipts and exact command/evidence/lifecycle correlation | Capture, mutation replay, storage or authorization |
| `issue/commands.ts`, `issue/queries.ts` | Create/resolve and list/trace/recent-timeline contracts | Shared correlation or request dispatch |
| `issue/request.ts` | Issue method dispatch | Duplicate DTO or guard authority |
| `issue/recovery.ts` | Persistent retained-scope discovery/list/trace DTOs, read-only selectors, bounds, and authorization/result correlation | Session authorization, storage indexing, persistence, or historical mutation |
| `review/capture-plan.ts` | Eight-lane capture-plan DTO, causal default, readiness semantics, request validation, and result correlation | Capture policy evaluation, readiness ownership, collection, or storage |
| `review/context.ts`, `review/audit.ts`, `review/anomaly.ts`, `review/promotion.ts` | One canonical review workflow: context, explicit audit trigger and retained lookup, anomalies and promotion with trusted-scope guards; see [the contract](review-contracts.md) | Collection, trigger coordination, storage, authorization decisions or mutation execution |
| `review/request.ts`, `review/availability.ts`, `review/validation.ts` | Review method composition, bounded availability vocabulary and private validation helpers | A second review DTO/guard family or legacy compatibility behavior |
| `issue/screenshot.ts` | Screenshot getter DTO, PNG/WebP bounds, exact retrieval outcomes, and scope/result correlation | Capture, artifact retention, Server blob persistence, or UI decoding |
| `component/state.ts` | Component-state params, bounded Shared snapshot projection, explicit Core outcome DTOs, and correlation guards | Hook discovery, serialization, caching, invalidation, or runtime mapping |
| `visual/component.ts` | Component visual DTOs, bounds, provenance, and correlation guards | Browser collection, screenshots, relations, or anomaly detection |
| `visual/style-attribution.ts` | Grouped runtime/hint/Adapter source identities, property outcomes, unresolved groups, bounds, stable-order and result guards | CSSOM reads, Vite generations, Adapter execution, attribution assembly, or winner inference |
| `visual/correlation.ts` | Sole visual snapshot identity, target/scope, limitation, and reference correlation authority | Collection, storage, detection, or comparison execution |
| `visual/anomaly.ts`, `visual/snapshot.ts`, `visual/diff.ts` | Anomaly, immutable snapshot, and diff DTOs and guards | Shared correlation authority or runtime execution |
| `visual/request.ts` | Visual-evidence method dispatch | Duplicate DTO or guard authority |
| `component/adapter-health.ts` | Version compatibility, bounded failure, and adapter-health DTOs and guards | Adapter loading, detection, execution, or health counters |
| `operation/values.ts`, `operation/trace.ts` | Bounded operation values plus sole policy, terminal, trace, and evidence correlation authority | Provider selection, policy execution, invocation, or evidence collection |
| `operation/discovery.ts`, `operation/invocation.ts`, `operation/history.ts` | Discovery, invocation, and recent-trace contracts | Shared trace/value authority or runtime execution |
| `operation/request.ts` | Operation method dispatch | Duplicate DTO or trace authority |
| `contracts.ts` | Type-only aggregate map for delivered feature methods | Runtime logic or domain validation |
| `internal/validation.ts`, `visual/css.ts` | Reusable non-public exact-record, scalar, identity, and canonical CSS-property checks | Public domain DTOs or decisions |
| `index.ts` | Stable export-only package facade | Implementation logic |

This table is the stable ownership model. Exact exports and executable guard behavior
remain authoritative in [`src/index.ts`](../src/index.ts) and its owner modules.

## Dependency Direction

```mermaid
flowchart BT
  Shared["@dancingai/shared"] --> OperationValues["operation/values.ts"]
  Validation["internal/validation.ts"] --> Json["transport/json.ts"]
  Catalog["transport/catalog.ts"] --> Envelope["transport/envelope.ts"]
  Json --> Envelope
  Validation --> Envelope
  Envelope --> Foundation["transport/foundation.ts"]
  Envelope --> Association["transport/event-association.ts"]
  Envelope --> Domains["component / overlay / evidence / state / visual / adapter-health"]
  Domains --> IssueFamily["Issue owner modules"]
  Domains --> VisualEvidenceFamily["visual-evidence owner modules"]
  OperationValues --> OperationFamily["operation owner modules"]
  Catalog --> Domains
  Json --> Domains
  Validation --> Domains
  Foundation --> Contracts["contracts.ts: type-only aggregation"]
  Association --> Contracts
  Domains --> Contracts
  IssueFamily --> Contracts
  VisualEvidenceFamily --> Contracts
  OperationFamily --> Contracts
  Catalog --> Barrel["index.ts"]
  Envelope --> Barrel
  Foundation --> Barrel
  Association --> Barrel
  Domains --> Barrel
  IssueFamily --> Barrel
  VisualEvidenceFamily --> Barrel
  OperationFamily --> Barrel
  Contracts --> Barrel
  Barrel --> Consumers["Server / runtime adapter / DevTools / external clients"]
```

Domain composition is explicit and one-way: Issue consumes component, overlay, and evidence
vocabulary; visual evidence consumes base visual/evidence vocabulary; operation consumes Shared
operation vocabulary. Runtime Review owners consume existing selection, evidence, Issue, and
visual vocabulary without changing those authorities. The package root explicitly re-exports domain owners; internal imports target those owners directly. The Issue recovery
subdomain depends one way on canonical Issue DTOs and guards; online Issue modules do not depend
back on recovery. `contracts.ts` may type-import domain DTOs; domain validators must not depend
back on the aggregate map. This prevents validation cycles and keeps changes local to one contract
family.

The only package dependency is `@dancingai/shared`. Shared supplies canonical domain
vocabulary; Protocol projects it into bounded wire shapes rather than exporting runtime
records wholesale. Adding an upstream dependency requires a package-ownership decision
through the project [architecture](../../docs/architecture.md#dependency-rule).

## Public Facade And Projection

`src/index.ts` re-exports the supported public surface, and `package.json` publishes
only `.`. Consumers must not deep-import source modules. A source file is an ownership
boundary, not a separate public entry.

Wire DTOs are deliberate projections:

- Component summaries expose bounded identity, display, relationship count, metadata,
  source, flags, and timestamps; they do not expose registry records, Fiber, DOM, props,
  state, or definition collections.
- Component-state results expose bounded canonical Shared Hook/adapter previews and
  Core's explicit found/not-found/unavailable/error facts; they do not expose raw Hook
  values, collectors, cache tags, abort signals, Fiber handles, or serializer policy.
- Visual DTOs expose finite geometry, curated CSS, explicit provenance, and immutable
  snapshot references; they do not expose collectors or guessed file locations.
- Issue/timeline DTOs preserve project/session identity plus optional runtime-captured
  route/URL in portable Issue records. Persistent recovery separates the current live
  authorization scope from the retained project/session selector and exposes only
  bounded discovery/list/trace reads. Core's `captured | unavailable | error |
  not-requested` outcomes, partial/truncated limitations, immutable references, and
  resolution version remain intact.
- Runtime Review capture plans expose intent/readiness rather than predicted capture;
  Screenshot DTOs keep bytes behind one scoped on-demand getter; grouped attribution
  preserves independent source identities and explicit conflict/unresolved outcomes.
- Phase 8 anomaly, snapshot/diff, and adapter-health DTOs preserve measured identities,
  confidence, screenshot-change evidence, supported-version metadata, and normalized
  failures without exposing runtime handles or adapter objects.
- Operation DTOs reuse canonical Shared operation/value vocabulary, then apply
  Protocol-specific bounds and cross-field correlations.

This projection rule prevents an additive runtime or Shared field from silently
becoming a wire commitment.

## Stateless Data Flow

```mermaid
sequenceDiagram
  participant Peer
  participant Transport
  participant Protocol
  participant Owner as Runtime/Server domain owner
  Peer->>Transport: JSON message
  Transport->>Protocol: parse generic envelope
  Protocol-->>Transport: bounded envelope or RpcError
  Transport->>Protocol: validate and normalize method request
  Protocol-->>Transport: normalized DTO or RpcError
  Transport->>Owner: invoke owned behavior
  Owner-->>Transport: domain outcome
  Transport->>Protocol: validate correlated wire result
  Protocol-->>Transport: accepted DTO or rejection
  Transport-->>Peer: response with original request ID
```

Protocol owns no socket, timer, retry loop, cache, subscription, persistence, resource,
or disposal lifecycle. It validates immutable wire facts. Server and runtime adapters
own when and where those checks run, and they preserve request/session correlation.

## Consumer Boundaries

| Consumer | Owns | Protocol supplies |
| --- | --- | --- |
| Server | Connection roles, session allocation and isolation, request forwarding, timeouts | Generic envelopes, registration/session DTOs, names, and errors |
| Runtime WebSocket adapter | Method dispatch and Core-to-wire mapping | Normalized request validators and result guards |
| Runtime Core and feature packages | Component/index state, operations, collectors, evidence, lifecycle | Transport-neutral projections only |
| DevTools and external clients | Pending-call state, result handling, presentation | Names, DTO types, caller-side guards, and failure vocabulary |

Downstream runtime, Server, Client, browser, Overlay, and UI integration remains
separate work. The Phase 7/8 Protocol contracts are delivered, but this package alone
does not claim storage, collection, routing, runtime capability advertisement, or UI
behavior.

## Extending Protocol

1. Confirm that the fact must cross a process boundary. Environment-neutral reusable
   domain meaning belongs in Shared; execution or collection belongs in its runtime
   owner; session behavior belongs in Server.
2. Classify the method as catalog-reserved, delivered typed contract, and/or advertised
   runtime capability. Do not treat these states as interchangeable.
3. Change one owner domain module with exact DTOs, named bounds, pure params/result
   guards, normalization, correlation, and explicit failure semantics.
4. Add cross-domain type wiring only in `contracts.ts`; keep validators independent of
   that aggregate.
5. Re-export through `index.ts` without creating a package subpath or importing a
   consumer implementation.
6. Route consumer adoption through the owning modules. A Protocol contract does not
   authorize Server, runtime, or UI changes.
7. Apply the compatibility rules in [Wire Contracts](wire-contracts.md#versioning)
   and run the focused tests, typecheck, build, declaration-consumer, and public-surface
   checks required by the authorizing task.

## Design Choices

- One package facade keeps consumers isolated from internal organization.
- Cohesive domain modules provide real ownership without one-file-per-symbol
  fragmentation.
- Pure guards keep trust-boundary behavior reusable across transports.
- Explicit DTO projections protect wire compatibility from runtime model growth.
- Protocol remains transport-neutral rather than becoming a dispatcher or client SDK.

The implemented modularization decision and its historical verification remain in
Controller records; this document owns the stable architecture that maintainers need.
