---
scope: protocol-package
status: active
owner: protocol
related:
  - "docs/architecture.md"
  - "docs/executable-contract.md"
  - "docs/wire-contracts.md"
  - "docs/operation-wire-lifecycle.md"
last_updated: 2026-11-04
---

# `@dancingai/protocol`

## Purpose And Non-Goals

`@dancingai/protocol` is Inspection's transport-neutral executable contract and wire
authority. Native Zod schemas define public values and oRPC `inspectionContract`
defines all 76 current RPC operations. Public DTOs, method params/results and the
official `InspectionClient` derive from those schemas and operations. The contract
also carries tool metadata, errors and request-specific correlation constraints for
Runtime, Server, Page, Workbench, browser and SDK consumers. Start with the
[executable contract](docs/executable-contract.md) for caller binding and tool projection.

The package is pure and stateless. It does not open sockets, allocate sessions, inspect
React, execute operations, collect browser evidence, store state, or render UI.

## Public Entry

Consumers import the package root only:

```ts
import {
  inspectionContract,
  type InspectionClient,
  parseRpcMessage,
  RPC_METHODS,
  validateComponentQueryRequest,
} from "@dancingai/protocol";
```

[`src/index.ts`](src/index.ts) is an export-only facade, and
[`package.json`](package.json) publishes no subpath exports. The root exposes native
value and event schemas, `inspectionContract`, `InspectionClient`, and the derived
`RpcMethodParams<M>` / `RpcMethodResult<M>` maps alongside raw wire parsers and guards.
Exact schemas, limits and names are defined by source; this README is an orientation
layer, not a second declaration authority. The borrowed WS and same-process callers
are provided by [`@dancingai/inspection-client-transport`](../client-transport/README.md).

The [architecture](docs/architecture.md#responsibility-model) maps the source domains. Root exports explicitly name supported symbols; internal consumers import the owning module without intermediate family barrels.

## Delivered Contract Families

| Family | Delivered public contract | Does not imply |
| --- | --- | --- |
| Persisted asset and external event | Original-reference persisted screenshot metadata/read/removal, explicit persistence and versioned signed activity; [owner contract](docs/asset-event-contracts.md) | Storage, signing/verification execution, live producer or consumer adoption |
| Authenticated Server | Explicit authenticated profiles, bearer/ticket handshake, trusted runtime association, project/review/credential administration and no-live canonical history; [owner contract](docs/saas-contracts.md) | Credential verification, hosted deployment, storage or consumer adoption |
| Foundation | Version and roles; bounded JSON and RPC envelopes; typed runtime registration, public sessions, runtime info, response builders, readiness errors, and public guards | Session allocation, authorization, readiness state, or transport lifecycle |
| Server coordination | Explicit `server.set_event_association` set/clear DTOs, typed result correlation, and strict request guards | Association registry state, session lookup, socket cleanup, or DevTools selection lifecycle |
| Component query | Page snapshot, dive, search, summary, and source DTOs; normalized requests; correlated results; readiness and not-found errors | Registry behavior, source discovery, or live readiness ownership |
| Overlay | Inspect-mode and component-highlight commands; component-selected event | Browser overlay behavior or session routing |
| Review and evidence | Review-mode/selection, portable Issue route/URL scope, scoped Issue/timeline lifecycle, four-state evidence, immutable references, capture-plan truth, optional Screenshot request/retrieval, and resolution outcomes | Runtime planning, capture, artifact storage, or UI presentation |
| Canonical review workflow | Context projection, explicit component audit trigger, retained audit-run lookup, component anomaly detection and explicit promotion; exact params and mandatory trusted-scope result guards | Handler registration, trigger coordination, run/finding retention, collection, promotion policy or UI readiness |
| Persistent Issue recovery | Current-session-authorized retained-scope discovery, Issue listing, and trace retrieval with bounded read-only selectors | Session authorization, persistence, scope indexing, or historical mutation |
| Component state | Session-scoped `get_component_state` params; bounded Shared Hook/adapter snapshots; correlated found/not-found/unavailable/error results | Hook discovery, serialization, cache/invalidation, dispatch, or UI state |
| Operations | Discovery, invocation, and recent-operation-trace DTOs with bounded policy, terminal, identity, argument, timing, and evidence correlations | Provider discovery, safety decisions, execution, or evidence collection |
| Visual | Component box, visual context, computed style, and style-source DTOs with explicit provenance | Screenshots, visual relations, anomaly detection, source guessing, or browser collection |
| Grouped style attribution | Current runtime declarations, generation-bound hints, adapter attribution, property groups, conflicts, grouped unresolved reasons, and freshness failure | CSSOM collection, hint generation, Adapter execution, cross-source assembly, or winner inference |
| Visual evidence | Bounded anomaly, visual snapshot/diff, confidence/limitations, and screenshot-change contracts | Visual collection, detectors, snapshot store, or comparison execution |
| Interaction control | One opaque acquire/release lease contract and lease-correlated Inspect/Review commands | Arbitration state, Overlay semantics, persistence, shared drafts, or multi-user collaboration |
| Adapter health | Supported-version evidence, bounded failures, counters, and health query guards | Adapter loading, detection, execution, or health state |

These families are covered by the executable contract. A name in
`RPC_METHODS` is a catalog fact, not proof that a typed contract or runtime capability
is runtime-advertised. `get_global_state` and `get_layout_relations` remain reserved
without executable operations. Runtime availability is advertised separately through
`RuntimeInfo.capabilities`.

See [Wire Contracts](docs/wire-contracts.md#method-state) for the distinction between
catalog membership, typed delivery, and runtime advertisement.

## Validation Boundary

Server-published `RuntimeSession` records carry canonical `projectId` and `id`. Consumers capture that trusted scope before review requests and invalidate pending work on session/connection changes. [The canonical scope and readiness contract](docs/review-contracts.md#trusted-session-publication) describes validation and the five method-name capability tokens.

The [explicit audit contract](docs/review-contracts.md#explicit-audit-trigger) publishes `run_component_audit` through the same Review family. Client coordinates explicit request keys; Core returns the retained run identity, preserves producer finding IDs and owns source promotion. `get_audit_run` remains lookup only. A registered trigger can return `provider-unavailable`; actual collection and installed-browser evidence remain owner responsibilities.

The additive [document-proof contract](docs/document-association.md) defines a fixed versioned challenge bridge and `prove_runtime_document` RPC. Its guards correlate a five-second challenge with trusted session scope; Client, Server and extension own actual observation, Chrome identity and lifecycle enforcement.

Untrusted messages pass through two levels:

1. `parseRpcMessage` validates bounded JSON and the generic request, response, or event
   envelope.
2. The relevant family validator checks method membership, required session scope,
   exact params, normalization, and method-specific limits. Result guards validate the
   producer's output against normalized request facts before a success is trusted.

Contract callers validate native input/output schemas and execute the same
request-specific correlation rules. Descriptor-safe admission precedes parsing
untrusted values. Schema refinements retain bounded domain constraints; tool metadata
does not grant authorization or replace the Runtime's advertised capabilities.

Expected wire failures use `RpcError`; malformed provider output must not be sent as a
successful response. Empty, unavailable, rejected, error, and truncated states remain
explicit rather than being collapsed into `null`, an empty collection, or a thrown wire
value.

The complete validation and compatibility model is in
[Wire Contracts](docs/wire-contracts.md). The operation-specific state model is in
[Operation Wire Lifecycle](docs/operation-wire-lifecycle.md).

## Dependency And Consumer Boundary

Runtime dependencies are `@dancingai/shared` for canonical environment-neutral
vocabulary, Zod for native value schemas, `@orpc/contract` for executable operations
and derived clients, and `@dancingai/service-contract` for shared metadata and tool
projection. Protocol source imports no Server, Runtime, browser, React or UI
implementation. The public declaration fixture uses Overlay and Runtime Core as
development-only contract consumers; they are not Protocol runtime dependencies.
Consumers depend on package entries rather than source files.

```text
shared + zod + @orpc/contract + service-contract
  <- protocol <- server / runtime-ws-client / Page / Workbench / browser / SDK
```

The Server owns sessions and routing. Runtime modules own domain behavior and evidence
collection. Client code composes browser capabilities. Hosts and external clients
own presentation and caller-side handling. See [Architecture](docs/architecture.md)
for the detailed responsibility and dependency model.

## Compatibility

`PROTOCOL_VERSION` identifies incompatible wire changes. Changing required fields,
discriminants, exact-key policy, bounds, null/empty meanings, error semantics, or adding
fields rejected by existing strict guards is incompatible and requires an explicit
version decision. A new method can be additive, but it is not usable until its contract,
guards, dispatcher integration, and runtime capability advertisement are delivered.

Version 6 carries strict preview coverage and adds bounded network evidence reads; [the wire contract](docs/wire-contracts.md#有界网络资料读取与-protocol-6) defines source fencing, limits, and explicit historical unknown coverage. Runtime, Server and clients must rebuild and reconnect together.

Version 5 introduced Server-to-Runtime request budgets and connection-scoped cancellation. Both peers must upgrade and reconnect; old-version registration is rejected without downgrade. See [request budgets and cancellation](docs/wire-contracts.md#request-budgets-and-cancellation) for timeout execution facts and clock assumptions.

Version 4 consolidated the review data bridge into one canonical method family, with explicit Core outcomes, exact unavailable identities, mandatory trusted result scope and scope-free explicit promotion params. The [review contract](docs/review-contracts.md) records the public changes and required consumer adoption. Version 3 adds `includeScreenshot` to the strict Issue-create request and an optional
interaction lease key to strict Inspect/Review commands. The Runtime Review methods are
otherwise additive. Version 2 added captured `route`/`url` to strict portable Issue
scopes; persistent Issue recovery remains additive, Server-handled, and read-only.

Do not add migration layers or per-method versions for speculative future needs. Route
cross-package changes to the owning package and keep Protocol limited to facts that must
survive serialization.

## Documentation Routes

| Need | Read |
| --- | --- |
| Executable router, native schemas, official clients, events and CLI projection | [Executable contract](docs/executable-contract.md) |
| Package layers, file ownership, dependencies, and extension sequence | [Architecture](docs/architecture.md) |
| Envelopes, validation, failure, method states, and versioning | [Wire Contracts](docs/wire-contracts.md) |
| Review projection, explicit audit trigger/lookup, component anomalies, explicit promotion and Version 4 adoption | [Canonical Review Contract](docs/review-contracts.md) |
| Operation discovery, policy, terminal, evidence, and trace correlation | [Operation Wire Lifecycle](docs/operation-wire-lifecycle.md) |
| Agent-specific read order, change routing, and checks | [Protocol Agent Guide](AGENTS.md) |
| Project-level ownership and runtime topology | [Project Architecture](../docs/architecture.md) |

Mutable tasks, reports, Requests, and delivery ledgers remain Controller-only and are
not part of this stable package documentation.

## Checks

Run these commands from `.tools/inspection-development`, the current pnpm workspace owner.

Run the smallest relevant check for the change, then the package gates before handoff:

```bash
corepack pnpm exec biome check ../../capabilities/inspection/protocol
corepack pnpm --filter @dancingai/protocol typecheck
corepack pnpm exec vitest run ../../capabilities/inspection/protocol/test
corepack pnpm --filter @dancingai/protocol build
```

Changes to public types or exports also require the strict declaration-consumer and
public-surface checks owned by the Protocol task that authorizes the code change.

集成者用法与恢复场景见[使用指南](docs/usage.md)；准确 API 以本页所链接的公开声明为准。

The read-only `get_component_at_point` contract maps a bounded viewport point to a nullable mounted component ID; see [point semantics](docs/wire-contracts.md#component-at-viewport-point). Client supplies the live `component-at-point` capability; catalog membership alone is insufficient.

Component exploration uses the additive `get_component_exploration` method with correlated `isComponentExplorationParams` / `isComponentExplorationResult` guards. Inventory contains at most 1000 canonical summaries and 200 supplied boxes; a single-target summary has at most four 200-character lines each for state and retained events. Runtime advertises `component-exploration` only when the Client producer is composed. Root/dive/search pagination is explicitly selected with `cursor: null`; omission preserves legacy result shapes, and `nextCursor: null` marks completion.

The separately selected `get_component_inventory_observation` operation requires the
`component-inventory-observation-v1` capability and explicit `observationId`. It returns
`InventoryGeometryObservationV1`, embedding the unchanged inventory DTO in an
`association-before-geometry/v1` envelope with finite intervals, per-target outcomes
and coverage. Candidate geometry does not establish current component ownership;
selection/highlight/state/operations/screenshots retain their original fresh paths.
Schema/catalog presence does not advertise support: the provider, Client handler,
dispatch and an explicit consumer must all be composed. See the
[temporal observation contract](docs/wire-contracts.md#inventory-candidate-observation-v1).

`{kind: "detail", componentId}` returns `ComponentDetailResult`: exact component ID,
`capturedAt` in milliseconds, and independent `props` / `dom` lanes. Each lane is
`{status: "found", value}` or `{status: "unavailable", reason}`. Props retain the
existing `SerializedValue` markers and a 32,768-character JSON limit. DOM contains
at most 16 roots with tag, optional computed role/name/description, owned text
(4,000 characters total), explicit truncation and bounded provenance gaps. It does
not carry browser AX identity or live DOM/React handles. Source and Hook state
remain independent methods. Exact bounds and guards live in
[`component/detail.ts`](src/component/detail.ts).

Exploration inventory boxes may carry `basis: "component-dom" | "descendant-dom"`.
The latter is the bounded union of measured original descendants for a wrapperless
component. It is overview coverage only, not a replacement screenshot/DOM target.

### Native mount paths

`createInspectionPaths(basePath)` is the neutral path contract for the native Inspection transport. It normalizes a segment path to a trailing slash and projects the HTTP API routes, `/health`, `/devtools`, `/runtime`, and `/client` from the same mount. `inspectionWebSocketUrl` and `inspectionWebSocketBasePath` compose and validate trusted role endpoints. A path selects a location only; it does not grant a project, actor, Document, Review, or Runtime session.

The default `/` layout preserves existing consumers. A host may select a deep mount such as `/team/tools/inspect/`; every ticket, history/asset RPC, DevTools asset, and native WebSocket must use that same projection. Encoded separators, dot segments, query aliases, and adjacent mounts are rejected.
