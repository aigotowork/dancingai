---
scope: protocol-wire-contracts
status: delivered-phase-1-through-8-contracts
owner: protocol
related:
  - ../README.md
  - "architecture.md"
  - "operation-wire-lifecycle.md"
last_updated: 2026-08-09
---

# Wire Contracts

## Contract Layers

Local `runtime.presence` is an additive event defined by [RuntimePresence](../src/transport/runtime-presence.ts): optional current route/URL/title, at most 128 unique bounded capability names and independent component readiness. It carries the acknowledged session ID; Server validates it against the actual local socket and retains it only while that session exists. It supplies no project/path authority and changes neither the strict `runtime.register` / `RuntimeSession` shapes nor authenticated registration. `RuntimePage` deliberately pairs this current observation with the original session rather than rewriting historical session metadata.

Protocol validation is intentionally layered. Passing the generic parser never proves
that a known method's params or result are valid.

| Layer | Authority | Guarantees |
| --- | --- | --- |
| JSON | `transport/json.ts` | Bounded finite JSON values, depth/value/text budgets, plain records, dense data-property arrays, no active cycles or enumerable accessors |
| Envelope | `transport/envelope.ts` | Bounded request/response IDs, method/event names, optional session scope, response/error shape, and request-ID-safe builders |
| Catalog | `transport/catalog.ts` | Known version, roles, method/event names, and error codes |
| Method family | Component, Overlay, Evidence, Issue, Visual, Operation, or Adapter Health owner module | Method membership, required scope, exact params, named limits, normalization, and result correlation |
| Consumer | Server, runtime adapter, DevTools, or external client | Session authorization, dispatch, domain mapping, pending-call correlation, and local handling |

`parseRpcMessage` is envelope-only. It deliberately does not dispatch methods, require
runtime scope for every request, or validate method-specific payloads. Use the matching
`validate*Request` function after parsing and the matching result guard before trusting
or emitting a successful result.

## Authenticated Server Profiles

The additive [SaaS contract](saas-contracts.md) owns explicit authenticated/durable profiles, ticket and first-frame auth, trusted session wrappers, bounded management and browser-independent history. Use its strict surface and correlated response validators in addition to generic envelopes; all connections use the current protocol version.

## Request Budgets And Cancellation

The canonical [envelope declarations](../src/transport/envelope.ts) define `RpcRequestBudget`, its bounds and `RuntimeCancelRequestEvent`. Generic requests may omit `budget` (including registration and client ingress); every v5 Server-to-Runtime forwarded request requires it. Runtime rejects a missing budget before dispatch. A present budget is exact-key, JSON-safe and bounded: `timeoutMs` is a positive duration within the portable timer maximum, and `expiresAt` is a positive safe-integer Unix millisecond timestamp. Server creates/clamps both values; caller input may shorten but never extend its configured allowance.

Runtime captures socket arrival before parsing, then measures elapsed local monotonic time. Its effective remaining duration is the minimum of local allowance, wire duration and `expiresAt - arrivalUnixTime`, minus elapsed time. Queue and parsing waits consume that allowance. Absolute expiry covers network delay only to the accuracy of synchronized clocks; relative duration limits retention after receipt even under skew. Clock skew, partitions and event-loop blocking preclude instantaneous cross-machine termination.

`runtime.cancel_request` is a Server-to-Runtime event with exactly `{ requestId }` payload and no session override. It addresses only that connection's original forward ID, bypasses the handler queue, ignores unknown/completed IDs and creates no tombstones. Client-origin control is not forwarded and Runtime-origin control is not broadcast. Connection replacement discards all old work; transport never replays requests automatically.

`REQUEST_TIMEOUT` may carry `data.execution: "not-started"` only when the owner proves no dispatch, otherwise `"unknown"`; Runtime also supplies `data.reason: "expired" | "cancelled"`. Queue admission failure uses `RESOURCE_LIMIT` with not-started proof. Server timeout after forwarding is unknown even if the request was probably queued. Cooperative abort and cancellation are not rollback. A Runtime handler that ignores abort retains its execution slot while later waiting requests remain bounded and expire independently.

## Validation Invariants

- Untrusted objects must contain bounded JSON-safe data. Non-finite numbers, functions,
  symbols, `undefined`, `bigint`, class instances, sparse arrays, cycles, and enumerable
  accessor properties are rejected.
- Shared aliases that do not form an active cycle are valid; the JSON traversal guards
  the current path rather than rejecting every repeated reference.
- Domain params and results are plain exact-key objects. Optional properties are omitted;
  explicit `undefined` is not a wire value.
- Request-facing identifiers may accept surrounding whitespace only where the family
  validator explicitly normalizes it. Result-facing identifiers and display facts are
  canonical and are rejected rather than repaired.
- Bounds are public contract facts. Requests may reduce a supported collection limit;
  they cannot expand it. Results must respect the normalized request limit.
- Result guards correlate identities, limits, statuses, truncation flags, policy,
  terminal outcomes, timing, and evidence where the method requires it.
- Builders emit `RpcError` for expected wire failure. A producer exception or invalid
  domain-to-wire mapping becomes an internal failure; malformed success data must not
  cross the boundary.

The exact constants and accepted keys remain authoritative in the relevant source
module. Do not copy numeric ledgers into consumers.

## Request And Result Flow

The Server-origin `RuntimeSession` includes required canonical `id` and `projectId`; session lists reject duplicate IDs. The [trusted publication model](review-contracts.md#trusted-session-publication) defines consumer scope capture and invalidation. `RuntimeRegistration` and review params cannot supply project scope, and runtime info is not project authority.

The [document association contract](document-association.md) adds one fixed page bridge and scoped proof method. Exact original challenge/scope guards and a pure explicit-clock deadline predicate do not authenticate Chrome identity or prove current document/connection liveness; those owner checks remain required.

1. Parse JSON and the generic envelope with `parseRpcMessage`.
2. Verify the connection role and, for runtime-scoped families, require a bounded
   `sessionId` on the envelope. `sessionId` is not repeated inside method params.
3. Resolve and authorize the session in Server. Protocol checks shape, not existence or
   permission.
4. Run the family validator. It validates exact params and returns normalized params.
5. The runtime adapter invokes the owning domain behavior and maps a fresh exact wire
   DTO. It must not cast a runtime record into a response.
6. Validate the result against the normalized params before `rpcSuccess`.
7. Preserve the original request ID through routing. The caller validates the result
   for the pending method before exposing it to application code.

## Component Query Semantics

The five delivered component queries expose a bounded component-centered projection:
`get_page_snapshot`, `dive_into_component`, `search_components`,
`get_component_summary`, and `get_component_source`.

`ComponentSummary.id` is runtime-instance identity. Its required `useSiteId` is the
compile-time definition link; repeated instances have different runtime IDs but may
share one use-site ID and definition-derived display/source/meta facts. The wire does
not expose definition collections or their lifecycle.

Result meaning is explicit:

| Condition | Outcome |
| --- | --- |
| No page roots or search matches | Successful empty collection |
| Existing component with no children | Successful empty children collection |
| Existing component with no mapped source | Successful `source: null` |
| Unknown component for dive, summary, or source | `COMPONENT_NOT_FOUND` |
| Index has not committed its first generation | Retryable `COMPONENT_INDEX_NOT_READY` |
| Index is unsupported or initial startup failed | Terminal `COMPONENT_INDEX_UNAVAILABLE` for the current installation |
| Method is not registered as a capability | `METHOD_NOT_FOUND`, not a fabricated empty/unavailable result |

Starting/unavailable are runtime readiness outcomes mapped into Protocol-owned bounded
errors; Protocol does not own the readiness state. A valid committed empty index is
ready. `truncated` makes bounded omission explicit and is correlated with the effective
request limit.

### Component at viewport point

The additive `get_component_at_point` read is declared in [`component/point.ts`](../src/component/point.ts), separate from the index-only query family. It accepts only a bounded finite viewport `{x,y}` and echoes that point with `componentId: string | null`. Null means no currently mapped mounted component at that point; it is not a DOM selector or use-site identity. Client advertises `component-at-point` after acquiring the public React association path. An unregistered handler remains `METHOD_NOT_FOUND`. The method neither enables an Overlay nor acquires interaction control. Consumers retain independent exact Document/session admission and re-read summary before publishing a selection. Browser's finite picker is the concrete consumer.

## Inventory Candidate Observation V1

`RPC_METHODS.getComponentInventoryObservation` names the explicit
`get_component_inventory_observation` read. `ComponentInventoryObservationParams`
is exactly `{observationId: string, technical?: boolean}`: a canonical nonempty ID
of at most 256 characters, no NUL/padding, and omission-only optional boolean.
The caller chooses a new ID for this observation; the correlated result must echo
it. The original request/response ID and admitted session remain authoritative for
routing. Neither ID grants access. There are no target arrays, callbacks, freshness
switches, operation rights or configurable coverage limits in this input.

This additive entry retains Protocol 6 and uses its own versioned capability
`COMPONENT_INVENTORY_OBSERVATION_CAPABILITY = component-inventory-observation-v1`
and result semantics `association-before-geometry/v1`. A peer must explicitly select
it after observing that capability. The old `get_component_exploration` method,
`ComponentExplorationResult` and strict guards remain unchanged. New and old results
are not interchangeable; an envelope cannot be stripped and presented as a current
highlight or other effect target.

`InventoryGeometryObservationV1Schema` is the native author schema;
`isInventoryGeometryObservationV1(value, originalParams)` first rejects unsafe data,
then validates the schema and request correlation. It embeds the original inventory
schema variant, retaining its 1000 canonical summaries and 200-box bounds. Every
new-envelope box supplies an explicit basis. Here `component-dom` means copied
direct candidate association; `descendant-dom` means the final graph's union of
surviving candidates, including its own candidate if present. Neither states that
the DOM still belonged to that ID when measured. Only original IDs with the same
use-site in the final graph can contribute. Union uses minimum left/top and maximum
right/bottom edges of direct candidate rects; width/height are computed once after
edge aggregation. If these bounds equal a direct candidate's own edges, preserve
its original rect values and component-dom basis, avoiding floating-point
reconstruction of an unchanged direct width/height. Published boxes must equal that union and declare the matching
basis; a cycle, stale candidate, fabricated union or re-bound use-site rejects.

The remaining required fields are:

| Field | Meaning and bound |
| --- | --- |
| `observation.startedAt` | Nonnegative safe Unix millisecond reading from this page at the observation start; not a Server clock or frame presentation time |
| `observation.durationMs` | Nonnegative finite monotonic elapsed milliseconds from that start; at most 2,147,483,647 and still subject to the original, usually much shorter request budget |
| `observation.groups` | At most 200 sealed sampling units in actual sequential read order. Each has `unitIndex` equal to its array index, `rootGroups` counting actual interpreted root groups (0 through the number of targets assigned to this unit), `association:{startMs,endMs}`, and `geometry:{startMs,endMs} | null`. One unit can contain several roots: its association interval covers copying/sealing them all, before its geometry interval. These are unit intervals, not invented precise per-root instants. Offsets share the observation's monotonic start, lie within duration, and satisfy association end ≤ geometry start. Null geometry means it never began; successive units do not overlap. No common snapshot instant is claimed |
| `geometry.outcomes` | Exactly min(initialComponentCount, 200) unique original target IDs/use-sites, in original target order. Each has `groupIndex` into groups or null, finite status/reason, `roots:{sampled,measured,truncated}`, and `rect` or null. Each listed group must serve a target. Initial 32-target units are an implementation choice, not a new caller option or fresh batch guarantee |
| `roots` | `sampled` counts actual candidate sampling attempts, `measured` counts valid positive rectangles; 0 ≤ measured ≤ sampled ≤ 16. `truncated` retains direct-root truncation. A measured subset remains visible in these counts; a success must not hide failed/empty samples. Counts describe observations, not authorization proofs |
| `rect` | The target's direct valid candidate rectangle union, finite coordinates in ±10,000,000 and positive dimensions ≤10,000,000, present only for mounted-candidate. Other outcomes keep null even when provisional reads were discarded |
| `coverage.initialComponentCount` | Original finite graph size, 0–1000; determines the exact bounded target count |
| `coverage.graphTruncated` | At least one graph read was incomplete; true requires inventory.truncated |
| `coverage.targetLimitReached` | Exactly initialComponentCount > 200; true requires inventory.truncated |
| `coverage.unobservedComponents` | Final graph count minus original targets still matching ID/use-site, including new/replaced identities; must match the arrays. Positive requires inventory.truncated. A matching target can separately have an unsupported/stale/unmeasurable outcome |
| `coverage.incompleteGroups` | Exact count of groups whose geometry is null. Per-target gaps and root truncation remain explicit even when geometry began |

The full result's UTF-8 JSON representation is at most 1,044,480 bytes, leaving
space within the ordinary envelope budget. Existing JSON depth/value/string limits
also apply. All new objects have strict keys; symbols, hidden fields, accessors,
decorated/sparse arrays, DOM/Fiber, raw errors, non-finite numbers and undefined
members reject before public guard schema-copying. No result is a retained history
record, resumable lease or operation authorization.

| Outcome status | Exact reason / constraints |
| --- | --- |
| `mounted-candidate` | reason null, matching final ID/use-site, a group with geometry, measured ≥1 and nonnull rect |
| `not-found` | `component-not-found` or `unmounted`; no sampled roots or rect |
| `unsupported` | `association-unsupported`, `invalid-layout`, `membership-mismatch`, `traversal-limit` or `provider-unavailable`; no sampled roots or rect, never recast as no DOM |
| `stale` | `association-invalidated`, `index-changed` or `index-not-ready`; provisional roots may have been read, but rect is discarded |
| `unmeasurable` | `no-eligible-root` or `no-valid-rect`; geometry began, measured=0, rect=null |
| `not-observed` | `index-not-ready` or `index-unavailable`; no sampled roots or rect; group can be null, or identify an attempted unit whose geometry never began. Explicit later-unit gap rather than invented success |
| `discarded` | `not-in-final-graph` when the old ID is absent, or `use-site-changed` when it exists with another use-site; no rect may be published for this target |

Ordinary commit/definition changes may produce stale units and explicit partial
coverage without refreshing or retrying them. Cancellation, permission withdrawal,
release/dispose and Document/session replacement fail the entire unpublished read
through the original request lifecycle. They do not return a successful partial
observation. Shape guards validate reported facts; they cannot prove the times,
actual DOM reads, current membership, permissions or a no-reentrancy boundary.
Single-target detail/highlight/Hook/operations/screenshots keep the original fresh
path; consumers re-query before current interaction.

Capability advertisement requires the real provider, Client composition, wire
dispatch, schema and explicit consumer together. The Runtime WS layer installs no
default observation producer and advertises no capability. An absent handler keeps
METHOD_NOT_FOUND; invalid params reject before an installed handler with
INVALID_PARAMS, and malformed/uncorrelated results become bounded INTERNAL_ERROR.
Explicit producer unavailability/busy and executor cancellation retain their
original error channel. Capability absence can select the old mode before a new
request, but a parse/permission/unknown failure never silently falls back or replays.

## Visual Semantics

The delivered visual methods are component-only:
`get_component_box`, `capture_visual_context`, `get_computed_style`, and
`get_style_sources`.

Their results contain finite geometry, bounded curated CSS, correlated component IDs,
capture timestamps, and, for visual context, an immutable-reference `snapshotId`.
Style origins are either `provenance: "evidenced"` or
`provenance: "unresolved"` with an explicit reason. Unknown origin is not guessed into
a file or line.

Protocol does not collect browser data. Screenshots, region selection, visual relations,
anomaly detection, snapshot comparison, and UI presentation remain separate capability
work even when their contract names are delivered here.

`get_style_sources` remains the strict legacy CSSOM surface. `get_style_attribution` is
additive and does not widen its union: it groups current runtime declarations,
generation-bound authored hints, and Adapter attribution by stable source identity.
Properties retain `single-source`, `corroborated`, or `conflict`; unresolved properties
are grouped by canonical reason. Freshness failure rejects the whole multi-source result
as `unavailable/evidence-stale`, and every truncation remains explicit.

## Review, Issue, And Timeline Semantics

Ordinary Phase 7 methods are session-scoped by the canonical envelope `sessionId`; their params
do not accept `projectId`. Server derives the authoritative project from its live
session mapping. Portable results, Issue records, timeline events, and evidence
references preserve project/session identity so result guards can reject cross-session
or cross-project data. `IssueRecord.scope` and `IssueSummary.scope` additionally carry
optional canonical runtime-captured `route` and `url`. Those facts never come from Issue
request params.

The delivered methods are `overlay.set_review_mode`, `create_review_issue`, `get_issues`,
`get_issue_trace`, `resolve_issue`, and `get_recent_timeline`, with the `review_selection`
event. Create is idempotent through `clientMutationId`; resolution uses
`clientMutationId` and `expectedRevision`. Resolve distinguishes `updated`,
`unchanged` (`already-resolved` or `already-open`), `not-found`, `conflict` with
`reason: "stale-resolution"`, and issue-correlated `unavailable` outcomes. Trace and
timeline preserve disposed/unavailable outcomes rather than fabricating empty success.

Every optional Issue evidence slot is explicit. `captured` carries immutable scoped
references, capture time, `partial`, `truncated`, and bounded `limitations`; the other
states are `unavailable` with a bounded reason, `error` with bounded code/message, or
`not-requested`. A trace and recent timeline additionally carry partial/truncation
limitations and bounded event references. Missing evidence never blocks annotation.

Persistent mode adds a separate, read-only Server contract family:
`get_persistent_issue_scopes`, `get_persistent_issues`, and
`get_persistent_issue_trace`. The envelope `sessionId` remains a currently live
authorization session. Params contain no project and use only a discovered
`{ retainedSessionId }` selector, which is never an online credential. Results separate
`authorization` from `retainedScope`, require the same Server-derived project, preserve
the original Issue scope, and reject current-session, selector, project, Issue, or trace
substitution. Volatile mode returns explicit `persistent-storage-disabled`; absent or
unauthorized retained scopes share a bounded not-found result. There is intentionally
no persistent resolve/reopen method.

## Runtime Review Capture And Control

The canonical context/audit/anomaly/promotion family is defined in [Canonical Review Contract](review-contracts.md). It replaces the incomplete review bridge with one typed method model and validation path. Result guards require trusted Server `EvidenceScope`; a result's own scope is never an authorization input. These methods preserve Core empty/truncated distinctions and explicit promotion intent.

`run_component_audit` is the explicit bounded collection command in that same family; `get_audit_run` only reads the Core-retained identity returned by the command. [Trigger outcomes and consumer adoption](review-contracts.md#explicit-audit-trigger) define Client operation coordination, Core source authority, terminal expiry/conflict and registered-handler availability. Guard success does not establish actual collection, retry deduplication or Document freshness.

`get_review_issue_capture_plan` is a runtime-advertised, envelope-session-scoped query.
It accepts one Review selection and optional `includeScreenshot: boolean` (omission means false),
and returns either an exact eight-lane plan or an
explicit planner-level unavailable outcome. Lane intent and readiness are distinct:
readiness never claims that evidence was captured. The result fixes the current policy
revision, capture-start anchor, causal lookback, component/page scope, and bounded limit;
result guards correlate those facts to the requested selection and Screenshot intent. An associated
region retains its `componentId` and `selected-component` history scope; an unassociated region
uses `current-page`. Both keep the original region rectangle. Preview is read-only; creation uses
the same selection and explicit Screenshot intent with current provider readiness.

`CreateReviewIssueParams.includeScreenshot` is optional and defaults to false. Omission
or false requires the existing Screenshot evidence slot to remain `not-requested`;
true permits `captured`, `unavailable`, or `error`. No fifth Issue evidence state is
added. `get_issue_screenshot` returns at most one issue/reference-correlated PNG or WebP
artifact within the source-owned bounds. Create/list/trace continue carrying immutable
references only, never bitmap bytes. Offline or evicted bytes remain explicit typed
unavailable outcomes rather than empty success.

`overlay.set_interaction_control` acquires or releases one opaque lease. Acquire returns
either `acquired` or `controlled-elsewhere`; release returns `released` or `lease-lost`
and must echo the requested lease. The lease is valid only for the current session and
connection epoch, is never restored or persisted, and may be carried by strict
Inspect/Review command/result DTOs for stale-response correlation. Protocol owns no
arbitration registry or Overlay reset behavior.

## Phase 8 Evidence Semantics

`detect_visual_anomalies` preserves measured `elementIds`, target/related targets,
confidence (`high | medium | low`), measurements, immutable snapshot references, and
limitations. `create_visual_snapshot` returns an immutable scoped descriptor.
`compare_visual_snapshot` distinguishes `compared`, `not-found`, and `incompatible`;
its metrics include `screenshotChanged`, and truncated change detail may contain fewer
items than the total metrics while remaining explicitly limited.

`get_adapter_health` accepts only optional kind/adapter-id filters and a bounded limit;
the caller's project is never supplied in params. Results carry scoped health records,
supported/unknown/incompatible version evidence, bounded limitations, counters, and
normalized last failures. Handles, closures, runtime objects, and private APIs never
cross the wire.

## Component State Semantics

`get_component_state` is a delivered, session-scoped Phase 4 contract. The request
contains one canonical mounted-instance `componentId`; `sessionId` remains on the RPC
envelope and is not duplicated inside params. Protocol validates shape and canonical
scope only. Server still owns session existence, authorization, and wrong-session
routing.

The result mirrors Runtime Core's four outcomes without fabricating empty success:

| Core outcome | Wire result |
| --- | --- |
| Snapshot collected or cache hit | `status: "found"` with the correlated bounded Shared snapshot, cache status, and bounded adapter failures |
| Mounted instance absent | `status: "not-found"` |
| Primary collector not installed | `status: "unavailable"`, `reason: "collector-not-registered"` |
| Validation, collector, or invalidation failure | `status: "error"` with an explicit bounded Core failure code and message |

Snapshots keep only Shared `ComponentStateSnapshot`, `NamedHookState`,
`StateAdapterSnapshot`, source-location, capture-time, and `SerializedValue` vocabulary.
Hook/adapter counts, depth, arrays, object keys, strings, total nodes, and source paths
mirror Core's hard ceilings. Shared redaction/truncation/circular markers cross the wire
as immutable serialized preview values; Protocol validates them as bounded data and does
not re-run serialization or infer whether an arbitrary user record is a marker.

Raw state, functions, DOM/Fiber handles, accessors, cycles, non-finite values, unknown
fields, duplicate Hook indices/adapter IDs, and over-limit payloads cannot validate.
`get_global_state` remains catalog-reserved and is not delivered by this contract.

Operation-specific bounds and correlations are described in
[Operation Wire Lifecycle](operation-wire-lifecycle.md).

## Failure Model

`RpcResponse` separates successful `result` from `RpcError`; a failed response cannot
also contain a result. Callers branch on stable error codes rather than parsing human
messages.

The catalog includes generic transport/routing failures and domain-specific component
failures. Specialized guards further validate fixed messages and bounded error data
where the contract requires them. Expected absence remains a typed success only when
the method defines it as such; not-found, unavailable, rejected, and execution error
must not collapse into one another.

Protocol preserves failure facts but does not own transport retries, timeouts, session
cleanup, provider exceptions, or UI error presentation.

## Method State

Three independent states answer different questions:

| State | Source | Meaning |
| --- | --- | --- |
| Cataloged | `RPC_METHODS` | The name is known or reserved by this protocol version |
| Delivered typed contract | Owner DTOs/guards and, for feature methods, `RpcMethodContractMap` | Params/result semantics exist in Protocol |
| Runtime-advertised | `RuntimeInfo.capabilities` from a live session | That runtime claims the capability is available |

Catalog membership alone is not permission to invoke a method. The aggregate contract
map currently covers the delivered Component Query, Overlay, Runtime Review capture,
Screenshot, grouped style attribution, Evidence, Issue, Persistent Issue Recovery,
State, Visual, Operation, and Adapter Health families. The
four delivered foundation RPCs
(`server.ping`, `server.list_sessions`,
`runtime.register`, and `get_runtime_info`) predate that aggregate map and retain
standalone foundation DTO/behavior. Folding them into one typed/guarded authority is a
separate accepted code finding, not part of this documentation task.

Runtime/UI/browser composition remains downstream. `get_global_state` and other
catalog-reserved names likewise require an authorized contract task before use.

## Versioning

`PROTOCOL_VERSION` changes when peers cannot safely interpret one another's wire data. Version 6 adds strict preview coverage; Version 5 introduced forwarded request budgets and connection-scoped cancellation control. Both endpoints must upgrade and reconnect; current registration/authentication reject Version 5 and earlier, without silent downgrade. Same-version custom methods still require their normal capability/result validation.

Version 4 introduced canonical review result unions, unavailable identities, promotion params and strict correlation; [the owner decision](review-contracts.md#compatibility-and-structure) records that prior adoption boundary.

The Version 4 contract also introduced required `RuntimeSession.projectId` and unique session-list IDs so clients can validate results against Server-published scope. These requirements remain in Version 6 without a compatibility fallback.

Version 3 was required because strict Version 2 guards reject the added
`CreateReviewIssueParams.includeScreenshot` and Overlay interaction-lease keys. The new
capture-plan, Screenshot getter, grouped style-attribution, and interaction-control
methods themselves are additive. Version 2 introduced portable Issue route/URL keys;
persistent recovery methods remain additive.
After a contract is established, these changes are incompatible:

- changing or removing a required field or discriminant;
- changing exact-key policy, a bound, normalization, or request/result correlation;
- changing empty, null, not-found, unavailable, rejected, or truncation meaning;
- adding a field that an existing strict guard rejects; or
- changing a handshake or envelope in a way an existing peer cannot accept.

A new method can be additive, but delivery still requires one owner, DTOs, bounds,
guards, errors, dispatch adoption, runtime advertisement where applicable, tests, and
documentation. A new extensible reason token may be compatible only when callers are
already required to treat the vocabulary as open.

Before release, do not invent optional compatibility forms, migrations, or per-method
versions without a concrete peer-compatibility requirement. Preserve current public
names and route incompatible changes through an explicit Protocol version decision.

## Extension Checklist

- Put the name in the catalog once; do not scatter wire string literals.
- Establish one DTO and validation authority in the owning domain module.
- Keep the generic envelope method-agnostic.
- Use exact keys, named bounds, pure guards, and normalized request output.
- Define empty/error/truncation semantics and correlate results to requests.
- Add the type-only contract-map entry without introducing a reverse dependency.
- Route Server, runtime, Client, and UI adoption to their owners.
- Verify malformed inputs, boundary values, JSON round trips, declarations, and public
  exports under the authorizing task.

## Finite interaction ownership

`overlay.set_interaction_control` acquire accepts optional `ttlMs`, a positive integer up to 60000. Omission retains the existing caller contract. Runtime advertises `bounded-interaction-control` only when it implements the duration; clients requiring expiry must check that capability and must not fall back to an unbounded acquisition on older Runtime rejection. Runtime starts the duration locally when the original acquisition succeeds, independently of client clocks. A repeated original mutation returns its still-current lease without resetting expiry; changing or removing its duration does not renew that lease. Once expired/released, that finite mutation cannot acquire again in the same retained session epoch. Runtime bounds retained finite mutation identities to 256 per epoch and refuses new finite acquisitions at capacity rather than evicting original identities. Explicit release, session withdrawal, disposal and expiry are scoped to the original lease; an old release/timer never affects a successor.

## 有界网络资料读取与 Protocol 6

`read_network_evidence` 是独立只读方法；公开声明在
[`network-evidence.ts`](../src/timeline/network-evidence.ts)，精确参数/结果校验在
[`network-evidence-guards.ts`](../src/timeline/network-evidence-guards.ts)。Runtime声明
`network-evidence` 能力后，已准入原Document和项目/session的宿主可显式选择页面或组件。
组件范围只含原记录明确归因的componentId，不能暗中把页面网络归因给组件；组件状态另用
`get_component_state`。`get_recent_timeline` 保留原摘要/引用形态。

```ts
import { RPC_METHODS, isReadNetworkEvidenceResult } from '@dancingai/protocol';
const params = { scope: { type: 'page' as const }, limit: 50 };
const result = await admittedTransport.request(RPC_METHODS.readNetworkEvidence, params);
if (!isReadNetworkEvidenceResult(result, params, trustedProjectAndSession)) throw Error('Invalid evidence');
// nextCursor：固定首次throughSequence继续读；null结束该前缀。
// resumeCursor：显式开启后续增量；不混称为原固定前缀。
```

这是调用形态示例，`admittedTransport`由Browser/宿主提供，Protocol不创建连接。
结果event同时保留源event id、追加sequence和原occurredAt。网络请求完成后才追加，故按开始时间分页会漏掉晚完成请求；sequence只表示同一内存store追加顺序，不证明因果。
每次默认50/最大200项，每项payload 64KiB、events数组256KiB UTF-8预算；过大或非NetworkRecord的payload保留事件身份并返回不可用原因，不输出任意raw值。总页仍受原RPC JSON上限。

首次读取固定throughSequence，后续nextCursor绑定source、scope与水位。FIFO淘汰不会被补造，coverage暴露store-wide evicted、oldestRetainedSequence和本页partial/truncated。非network记录也占sequence及留存空间；evicted不能当成丢失网络条数。clear/session变化、原Document/导航lease失效或重连拒绝旧cursor。sourceId只关联来源，不授予权限。页面是原Document的保留窗口，不能据新route读取把此前请求改标成新route。

coverage 根据本页实际 payload 标明 `fetch-xhr-metadata-only` 或 `fetch-xhr-configured-bodies`；各条原有效策略/正文状态保留在 bodyCapture。producer 的摘要已脱敏/有界，显式本地正文保留业务内容。空数组或partial=false不证明页面未发请求、producer一直启用或全网完整；进行中请求、其他realm/Worker、资源导航、WebSocket、headers/HAR不在范围。读取不采集、重发或补历史。Server按`runtime:inspect`准入并校验原scope结果；外部Browser仍须原Document证据与当前授权。

Protocol 6使preview事实可携带严格`coverage {partial,truncated,limitations}`，包括payload预算拒绝；旧strict guard会拒绝新字段，因此Runtime/Server/客户端须一起重建重连，不降级。历史事实可缺coverage，其含义是未知；这不改写历史文件。v5请求预算/取消语义继续成立，operation效果语义未变。


Configured body records use payload schema `dancingai.network-record.v2` (`NETWORK_BODY_EVIDENCE_SCHEMA`),
while unchanged old metadata records retain `dancingai.network-record.v1`. The current guard accepts both
and requires v2 exactly when `bodyCapture` is present. Older strict v1-only peers reject configured body
payloads; rebuild Runtime, Server and readers together before enabling capture. This payload version does
not widen the RPC envelope or page budget. `bodyCapture.requestId` groups the original request; event id
identifies the individual immutable summary/completion emission. Consumers must not count raw events as
HTTP attempts. Completion may arrive after a fixed throughSequence and needs an explicit resume read.
The [producer usage](../../runtime-browser/docs/usage.md#显式采集请求与响应正文) owns configuration,
format/byte/time limits, local content handling and sampling coverage. `partial=false` describes the
retained page, not body completeness; inspect each direction's state/reason independently.

## Caller-scoped inventory cancellation

Two additive Server-owned methods opt a read into `scoped-v1` cancellation. They
use the existing Protocol envelope/version, required canonical `sessionId` and
`runtime:inspect` permission. They introduce no Runtime capability, producer or
generic caller control event. Schema/catalog membership does not upgrade a host.

| Method | Exact params | Success |
| --- | --- | --- |
| `get_cancellable_component_inventory` | `{requestKey, technical?}` | Unchanged strict `get_component_exploration` inventory result |
| `cancel_component_inventory` | `{requestId, requestKey}` | `{requestId, requestKey, status: "requested" | "not-pending"}` |

`requestKey` is 1–128 ASCII letters/digits/`._:-`, starting with a letter or digit.
The caller creates a fresh key per read and never reuses it; it is correlation,
not authority. `requestId` is the original caller ID, canonical and 1–256 characters
without NUL. `technical`, when present, is boolean. Params/results reject extra
keys, explicit undefined, accessors and non-data values. Required session input
retains the native 1–256 canonical-character contract. Original inventory bounds,
box/component correlation and result guards remain authoritative.

Server authorizes the original target, translates only this read to the existing
`get_component_exploration {kind: "inventory", technical?}`, and preserves the
caller's response ID. The key stays in Server's pending mapping and never reaches
the Runtime. Cancellation must match that same caller socket, session, original ID
and key. It cannot address another caller, another session, a legacy unsignalled
request or a mutation. Reused caller IDs with a different key get distinct forward
IDs; a late old key/result cannot affect the replacement. Duplicate live IDs/keys
on that caller are refused. Reusing the entire ID/key/session tuple deliberately
identifies the same scope and is prohibited by the public transport contract.

`requested` means Server matched pending work and requested cancellation through
its existing `runtime.cancel_request {requestId: forwardId}` path. It does not
prove delivery, handler settlement, an empty queue or rollback. `not-pending` means
no matching owned pending work and reveals no other caller's work; it is not proof
that an earlier operation had no effect. Settled/unknown IDs create no tombstones.
Existing credential, project, target and connection checks run on both methods.

Client-origin Runtime control remains forbidden. Runtime's existing executor
aborts cooperatively, drops queued cancelled work, suppresses late success, and
retains its single active slot until the actual handler Promise settles. An abort
ignoring handler and synchronous traversal cannot be preempted. Local Promise
rejection, cancellation intent and remote handler settlement are distinct.

Older Servers may refuse the new read as an unknown/unauthorized method. They must
not be treated as cancellable by falling back to the old method. A caller can
continue making its original unsignalled reads explicitly, without claiming
cancellation support. No host is upgraded automatically; select a compatible
Server/Protocol/transport closure before opting in. The browser port's exact
[signal contract](../../client-transport/README.md#scoped-inventory-cancellation)
expresses support by that port, not by the remote Server.
