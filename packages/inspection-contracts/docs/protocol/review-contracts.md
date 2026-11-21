---
scope: review-wire-contract
status: implemented
owner: protocol
related: ["wire-contracts.md", ../src/review/context.ts, ../src/review/audit.ts, ../src/review/anomaly.ts, ../src/review/promotion.ts, ../src/review/request.ts, "../../docs/overview.md"]
last_updated: 2026-09-05
---

# Canonical Review Contract

This is the Protocol owner decision for [the Server Request](../../../../apps/inspection-server/.controller/requests/REQ-20260823-001-protocol-review-gateway-methods.md), within the [current product boundary](../../docs/overview.md). Shared owns neutral review, audit, anomaly and promotion meaning. Protocol owns one canonical request/result contract per responsibility. Server owns session authorization; runtime/Client owners own request-time projection, collection, retained run identity and explicit promotion. Publishing these contracts does not advertise handlers or make a runtime capability available.

## Compatibility And Structure

Set `PROTOCOL_VERSION = 4` before release. Strengthen the existing canonical review/audit contracts and extend their public method map. Consolidate the draft gateway types and validation into these owners; remove all draft `*WireResult` names and gateway source files. Remove redundant bridge aliases rather than exposing multiple method-result names. There is one request/result validation path; no legacy behavior branch, dual version dispatch or compatibility store exists.

Version 4 explicitly covers the incompatible addition of Core `empty`/`truncated` review outcomes, exact unavailable/missing identities, mandatory trusted scope on result guards, complete promotion echo, scope-free promotion RPC params, stricter count/status rules and removal of redundant aliases. The four catalog methods themselves are additive. Existing Version 3 runtimes must reconnect with rebuilt matching peers; old registration is rejected through the existing version handshake. Public method names already delivered outside this family remain unchanged.

The consumer-scope follow-up adds required `RuntimeSession.projectId` and rejects duplicate session IDs in a session-list result. This is an explicit amendment to the same unreleased Version 4 integration contract; no accepted/released Version 4 consumer predates it. All participating owners rebuild together. A peer using the incomplete Version 4 session shape fails the exact session guard, and Version 3 continues to fail the handshake. This is not an optional compatibility field.

The rejected alternative was retaining the bridge plus a second gateway family solely to preserve Version 3. It conflicts with the user's unified solution requirement and creates two validation authorities for one workflow. Shared DTO predicates and Protocol result predicates remain separate because they own domain shape and authorized RPC correlation respectively.

| Layer | Source | Responsibility |
| --- | --- | --- |
| Domain | `review/context.ts` | Context query/result, Core outcome correlation and exact params guard |
| Domain | `review/audit.ts` | Retained run query/result, finding identity, counts and limits |
| Domain | `review/anomaly.ts` | Component anomaly query/result and evidence correlation |
| Domain | `review/promotion.ts` | Scope-free explicit promotion params and complete result correlation |
| Shared wire support | `review/availability.ts`, `review/validation.ts` | One unavailable vocabulary and private scope, absence, bounded status and structural equality helpers |
| Inbound composition | `review/request.ts` | Five-method membership and discriminated request validation; delegates params validation to domain owners |
| Integration | `transport/catalog.ts`, `contracts.ts`, `index.ts` | Canonical names, type-only aggregate mapping and package-root exports |

## Public Methods

All requests require the canonical RPC envelope `sessionId`. Params never accept `scope`, `projectId`, `sessionId`, authorization objects, raw DOM/Fiber objects or caller-defined collection policy. Result guards take `(value, params, scope)` where `scope: EvidenceScope` comes from the Server live session, never from params or the result being checked. The normalized request validator returns effective audit/anomaly limits.

| Method | Params | Result states and identity |
| --- | --- | --- |
| `get_review_context` | Existing `GetReviewContextParams`: `{ issueId }` | `empty`, `found`, `truncated` carry Shared `context`; `not-found` and `unavailable` carry trusted project/session plus `issueId` |
| `run_component_audit` | `RunComponentAuditParams`: `{ componentId, requestId, explicit: true, maxFindings? }` | `completed`/`existing` carry the Core run summary; `conflict`, `not-found`, `expired`, `unavailable` contain no run; every outcome echoes component/request/effective maximum and trusted scope |
| `get_audit_run` | `GetAuditRunParams`: `{ runId, limit? }` | `AuditRunListResult` content for `empty`, `found`, `truncated`; `not-found` and `unavailable` carry trusted project/session, `runId`, effective `limit` |
| `detect_review_anomalies` | `DetectReviewAnomaliesParams`: `{ componentId, limit? }` | `empty`, `found`, `truncated`, `unavailable`, all with trusted project/session, `componentId`, effective `limit`; success carries Shared anomalies targeted to that component |
| `promote_issue` | `PromoteIssueParams = Omit<IssuePromotionRequest, "scope">` | `created`/`existing` carry canonical `IssueRecord` and the complete scoped promotion echo; `not-found`/`unavailable` echo every submitted promotion field with trusted scope |

Audit/anomaly limits reuse `DEFAULT_AUDIT_FINDING_LIMIT` and `MAX_AUDIT_FINDING_LIMIT`; no second numeric authority is introduced. Omitted limits mean the default. Collections and embedded DTOs remain within Shared and Protocol bounds. Params use canonical bounded IDs, explicit optional omission and `explicit: true`; audit-origin promotion requires `runId`. The promotion scope is attached only by the authorized owner. The returned promotion must equal every request field, including optional `runId`, taxonomy, origin, type, timestamp and explicit consent, after attaching that scope. Its Issue must have the same project/session and requested Issue type.

## Explicit Audit Trigger

`run_component_audit` is additive within unreleased Version 4. It shares the existing `review/audit.ts` owner, `ReviewMethod` family, `validateReviewRequest` path and `RpcMethodContractMap`; there is no second audit protocol. This section is the frozen owner contract for [the extension source Request](../../../../apps/browser/.controller/requests/REQ-20260905-002-retained-audit-source.md), based on the [Core feasibility Response](../../runtime-core/.controller/requests/RESP-20260905-003-retained-audit-trigger-feasibility.md) and [corrected Client Response](../../client/.controller/requests/RESP-20260905-004-client-runtime-source-adoption.md).

`componentId` is a canonical mounted runtime ID, never a `dus_` use-site ID. `requestId` is a fresh canonical operation ID, distinct in responsibility from the RPC envelope ID: transport retries use the same operation ID. Both IDs are bounded to 256 characters. The request requires literal `explicit: true`. `maxFindings` is an integer from 1 through `MAX_AUDIT_FINDING_LIMIT` (100); omission normalizes to `DEFAULT_AUDIT_FINDING_LIMIT` (50), while explicit `undefined` is invalid. This bounds retained findings, not collection duration or DOM work; the collector owner must enforce its own execution budget. Params cannot choose scope, Document, selector, runner, policy, source identity or credentials.

Every result carries `{ projectId, sessionId, componentId, requestId, maxFindings }`. `isRunComponentAuditResult(value, params, scope)` checks the original operation/target, normalized maximum and independently trusted Server scope on every branch. Result-only `explicit` or raw findings are rejected. Successful results additionally contain `{ run, truncated, limitations }`: Shared `AuditRun.status` must be `completed`, its scope must match, and its retained `findingCount` cannot exceed the effective maximum. Outer truncation must equal `run.truncated`; bounded unique outer limitations preserve all run limitations, and truncation requires a limitation. `completed` means collection was retained, not that the audit was exhaustive; zero findings are valid only after actual successful collection. The result includes no second finding list or source payload. Fetch findings through `get_audit_run({ runId: result.run.id })`, then promote the exact returned `{ runId, findingId }` through `promote_issue`.

| Outcome | Owner fact and mapping |
| --- | --- |
| `completed` | Client invokes the collector and atomically retains once through Core; Core returns the canonical completed run summary |
| `existing` | Equivalent retry/coalesced operation resolves the original run, still retained in the same trusted scope; Client checks Core before reporting success |
| `conflict` | Client's reserved operation ID has a different component or normalized maximum; reject before any collection and echo the incoming identity |
| `expired` | The referenced Core source is expired with exact reason `ttl`, `evicted` or `session-replaced`; no new scan or replacement run |
| `not-found` | A previously admitted operation no longer resolves a retained run and no Core expiry reason remains; never interpret this as permission to recollect |
| `unavailable` | Existing review reasons plus trigger-local `capacity`; provider absence is `provider-unavailable`, disposal is `disposed`, invalidated capture/Document/abort is `stale-generation`, scope absence/mismatch is `session-unavailable`, collector failure is `collection-failed`, invalid/unmappable projection is `projection-unavailable`, and Client ledger/Core source capacity is `capacity` |

Unexpected provider exceptions or invalid wire output remain `INTERNAL_ERROR`; malformed requests remain `INVALID_PARAMS`. Transport session/timeout/disconnect failures keep their existing RPC errors. The new `capacity` reason belongs only to this command, so no existing `ReviewUnavailableReason` or lookup guard is widened. Terminal branches cannot carry a run, finding list, truncation or success limitations. A current-scope guard must reject a response from a replaced scope even when the runtime has an internal `session-replaced` source tombstone.

### Ownership And Retry Lifetime

Client owns request-key reservation before collector invocation, equivalence on component and normalized maximum, in-flight coalescing, terminal operation references/tombstones and current Document/AbortSignal checks. Failure and expired retries are terminal for that operation. The ledger stores references and outcomes, never source payloads. No transport retry, hover, refresh, render, capability discovery or lookup initiates another collection. A new scan requires a new explicit operation ID.

Core owns trusted source scope, capture stamps, canonical `runId`, retention/expiry/eviction and source-to-Issue promotion through its existing Issue authority. Producer `findingId` values are validated and preserved within that run. Core retention is once per Client invocation, not a second trigger deduplication service. The public ports and source retention budgets remain authoritative in [retained-sources.md](../../runtime-core/docs/retained-sources.md); Protocol does not import Core or duplicate those policies.

Before collection Client obtains Core's capture stamp and checks its own current Document and abort state. Immediately before the synchronous retention call it checks those same local facts again and passes the unchanged stamp. Core gates atomic retention on project/session epoch and Registry generation; it cannot authenticate a Document. Client rechecks its response generation, Server correlates the pending caller/session/socket, and consumers discard superseded results. Pure Protocol fixtures cannot prove any of these temporal facts or authenticate that an arbitrary well-shaped `run.id` is retained.

The implemented [Client admission policy](../../client/docs/lifecycle.md#runtime-review-composition) retains at most 256 admitted operation IDs per installation, including pending, failed and unknown attempts. Its ledger keeps original run references or terminal outcomes, never source payloads. At capacity, new IDs are refused; original IDs remain recoverable without recollection. Reconnect does not erase admission; disposal terminates it. Core owns source TTL/eviction, checked on every successful recovery. Bounded tombstones cannot provide permanent deduplication for arbitrary reusable strings, so dropping an admitted ID and treating a retry as a new scan is invalid. Callers never recycle IDs or retry into a replacement scope. These temporal facts are producer guarantees, not facts proven by the wire guard.

The current Document-centered collector does not establish component ownership. Client and React/collector owners must resolve the selected mounted component, preserve real source IDs and report excluded/unmapped/page-only findings with honest limitations. A summary cannot prove that mapping; unmapped sources must not be promoted as component findings. Missing producer or component mapping must remain unavailable rather than yielding a fabricated empty run. Promotion resolves the same retained source through Core and emits the normal canonical Issue/lifecycle fact; the extension cannot import local audit findings into a parallel Issue store.

### Publication And Consumer Impact

The six new package-root exports are `RunComponentAuditParams`, `RunComponentAuditSuccess`, `RunComponentAuditResult`, `AuditTriggerUnavailableReason`, `isRunComponentAuditParams` and `isRunComponentAuditResult`. `RPC_METHODS.runComponentAudit`, `ReviewMethod`, `ReviewRequestValidation`, `isReviewMethod`, `validateReviewRequest` and the aggregate map now include `run_component_audit`; no old export is removed. Existing lookup/promotion types and guards keep their semantics. Exhaustive Review method switches and mapped handler tables in Server/Client/UI must adopt the new member under their own leases, even though the wire method itself is additive.

The capability token is exactly `RPC_METHODS.runComponentAudit` and follows the same registered-handler rule below. Adding the name to Protocol does not register or advertise it. Once a handler is installed, its token stays published while that callable handler exists; absent collector/retention providers return typed `provider-unavailable`. Actual handler disposal withdraws both. No private fallback trigger or lookup-as-collection behavior is permitted. Client composition, Server routing/result correlation and Extension user commands require separate owner adoption and real producer/browser evidence.

## Producer Mapping And Invariants

### Explicit page sources

`run_page_audit` accepts `{requestId, explicit:true, maxFindings?}` and returns the same finite trigger outcomes without a component ID; canonical declarations are `review/page-audit.ts`. Successful runs contain `AuditRun.page` with producer-owned ruleset/Document/URL/definition-generation/registry/viewport/limit facts. Registry generation describes collection freshness; definition generation is the actual definition-source generation, not a portable build ID. Lookup uses the original `get_audit_run`, and explicit promotion uses the original `promote_issue` source identity. Client retains a maximum of 256 original page requests per installation; repeats only read retained results, and failure/expiry/eviction/session replacement never causes collection under the old ID.

Page-source promotion adds `IssueRecordTarget`'s `{type:"page",anchor}` branch and optional immutable `IssueRecord.auditSource`. The latter is the original Shared finding with original run/scope/rule and producer metadata. Current readers and retained storage preserve it. `EvidenceTarget` and Review selection remain component/region: saved page evidence does not grant picker or screenshot authority. Page sources without the producer's explicit page basis retain the previous unmapped-source refusal. This is a current source addition; fixed historical products retain their original contracts.

Core review projection maps `empty`/`found`/`truncated` without flattening status: empty means zero sections and no truncation; found means nonempty sections and no truncation; truncated requires the Shared truncation flag and limitations. A truncated section requires the projection truncation flag. Unique section keys preserve section identity. The fixed Shared section bound applies; the minimal wire query does not add a caller section limit. Core unavailable reasons map to the bounded review reason, preserving `issueId` and trusted scope. The producer must bound/redact section content before wire validation.

An audit run lookup reads only an existing run; it never triggers a new scan. Unknown/expired run identity is `not-found`, never an empty fabricated run. `run.findingCount` counts retained findings; the returned count equals `min(effectiveLimit, run.findingCount)`. A producer-truncated run remains truncated even below the requested limit; query truncation means retained count exceeds returned count. Either condition requires outer limitations, and run limitations must remain visible in the outer list. Failed runs map to `unavailable: collection-failed`; successful run records and findings retain their canonical scope/run identities. The owner must map missing run storage honestly and may return provider unavailable until implemented.

Anomaly detection is one explicit component-centered request, never a background scan. Every returned anomaly targets the selected component. Raw selector/page targets remain Shared diagnostic vocabulary and are not public anomaly selectors. Runtime evidence must be mapped to component identity before this success can be emitted. Truncation can contain fewer than the requested count when the producer has a lower collection or serialization ceiling; limitations are required. Empty means no anomalies and no truncation. Found means nonempty and complete.

Promotion remains explicit. The runtime owner resolves the source finding within trusted scope, applies policy and idempotency using `requestId`, and validates the returned Issue against that finding before emitting success. Guards reject contradictory payloads but cannot prove that a valid Issue was actually created or linked; Server/runtime integration tests must prove that fact. Manual and anomaly origins retain their Shared meaning; no automatic Issue creation or audit retention system is introduced by this contract.

## Failure And Availability

Malformed envelopes/params use existing `INVALID_PARAMS`; a method outside this family uses `METHOD_NOT_FOUND`. Server returns existing `SESSION_NOT_FOUND` for unknown, expired or unauthorized envelope sessions before forwarding, without fabricating a trusted project. Missing handlers use `METHOD_NOT_FOUND`; advertised but currently unavailable providers return the method-specific unavailable result. Provider exceptions or invalid output use `INTERNAL_ERROR`; bounded timeouts and disconnects retain existing transport codes.

Review unavailable results use the exact `reason` vocabulary: `provider-unavailable`, `session-unavailable`, `disposed`, `stale-generation`, `collection-failed`, `projection-unavailable`. They always retain the trusted project/session and method identity/limit. Core project/session absence or mismatch after authorization maps to `session-unavailable`; disposal and stale generation preserve their reason; other projection failures map to `projection-unavailable`. Unavailable results contain no success payload. Existing Issue service operations keep their separate lifecycle error responsibility; there is no second review unavailable interpretation.

## Consumer Impact

### Trusted Session Publication

`RuntimeSession` is the one Server-origin live-session projection, returned by `runtime.register` and `server.list_sessions`. It requires canonical nonempty `id` and `projectId`, bounded by the existing identifier limit. `isRuntimeSession` and `isServerListSessionsResult` validate it through the package root. A session list cannot contain duplicate IDs, even if the duplicate records appear identical. The existing `RuntimeRegisterResult` and `ServerListSessionsResult` types inherit this contract; no second scope lookup or review-specific session DTO is introduced.

Server resolves project identity from its configured session authority and publishes that same value in `RuntimeSession.projectId`. Runtime registration input still cannot choose `projectId`; it is not added to `RuntimeRegistration`, review params or `RuntimeInfo`. Server must preserve the project for a session ID for its whole connection lifetime and allocate a fresh session ID on replacement. UI must not derive project from app name, URL, Issue records or the response being checked. A shape guard alone does not authenticate origin: the projection must come from the caller's trusted Server connection.

Before sending a review request, consumers validate the current Server session publication and capture `{ projectId: session.projectId, sessionId: session.id }` together with their current connection/selection generation and pending request identity. That `EvidenceScope` is the guard input for the eventual review result. Consumers discard late results after disconnect, session removal/replacement, project change for an ID, selection/request supersession or a generation change, even if the result still matches the captured scope. Server and UI own those temporal checks; Protocol does not retain sessions or infer liveness from a successful shape check. A project change under the same ID invalidates pending work and requires fresh authoritative discovery, never retargeting a pending response.

### Readiness Publication

For these five review methods, the advertised `RuntimeInfo.capabilities` token is the canonical `RPC_METHODS` value itself: `get_review_context`, `run_component_audit`, `get_audit_run`, `detect_review_anomalies`, `promote_issue`. `ReviewMethod` and `isReviewMethod` define that vocabulary. Other capability families retain their existing tokens. There is no duplicate readiness registry or new wire shape.

Client owns exact registration and withdrawal: it advertises a review token only while the corresponding handler is registered and removes the token with handler disposal. Catalog membership and a typed contract do not advertise a handler. A registered handler can still return the canonical `unavailable` result when its provider is absent, disposed, stale or failed; the token describes callable dispatch, not guaranteed evidence or authorization. If withdrawal races a request, existing `METHOD_NOT_FOUND` or connection/session failure remains valid. Consumers invalidate cached capability observations on reconnect and refresh readiness after withdrawal/provider failure; promotion is always a user command. The Client owner Response must prove this mapping and identify missing producers rather than promising unsupported behavior.

Canonical package-root names are `GetReviewContextParams/Result` and `isGetReviewContextParams/Result`, `GetAuditRunParams/Result` and `isGetAuditRunParams/Result`, `DetectReviewAnomaliesParams/Result` and matching guards, `PromoteIssueParams/Result` and matching guards, and `ReviewMethod`/`validateReviewRequest`. Every result guard takes `(value, params, scope: EvidenceScope)`. The type-only RPC aggregate maps directly to those types. DTO shape guards such as Shared `isAuditRun` remain neutral and do not authorize success.

The current source scan finds no consumer outside Protocol calling the replaced bridge guards. Protocol tests and built declaration fixtures adopt the canonical names now. Server must add dispatch and correlated response validation and prove Version 3 rejection/Version 4 acceptance. Runtime/Client must map Core projection and audit/anomaly evidence, own live finding/run identity and explicit idempotent promotion, and advertise only registered handlers. Runtime WS and DevTools already consume `PROTOCOL_VERSION`, but matching build/reconnect and unavailable behavior require their owner verification. UI and extension must adopt these methods only after producer/gateway readiness, with no private fallback protocol. No Shared source change is required by this wire model.

The public export comparison replaces 19 redundant bridge names with 10 canonical additions. Removed aliases and their owners are listed here so callers have one migration reference:

| Removed names | Canonical replacement |
| --- | --- |
| `ReviewContextQueryParams`, `ReviewContextResult`, `ReviewContextProjectionResult`, `isReviewContextResult`, `isReviewContextProjectionResult` | `GetReviewContextParams`, `GetReviewContextResult`, `isGetReviewContextResult` |
| `AuditRunQueryParams`, `AuditRunResult`, `isAuditRunResult` | `GetAuditRunParams`, `GetAuditRunResult`, `isGetAuditRunResult` |
| `AuditFindingContract`, `AuditFindingResult`, `isAuditFindingRecord`, `isAuditFindingResult`, `isAuditRunSummary` | Shared `AuditFinding`/`isAuditFinding`, `AuditRun`/`isAuditRun`; RPC correlation belongs only to `isGetAuditRunResult` |
| `AuditRunUnavailableResult`, `ReviewAnomalyResult`, `isReviewAnomalyResult` | `ReviewUnavailableResult`, canonical method result unions and `isDetectReviewAnomaliesResult` |
| `PromoteIssueResultCreated`, `isExplicitIssuePromotion`, `isIssuePromotionResult` | Narrow `PromoteIssueResult` by status; use `isPromoteIssueParams` and `isPromoteIssueResult` |

Additions are `DetectReviewAnomaliesParams`, `PromoteIssueParams`, `ReviewAnomalyListResult`, `ReviewMethod`, `ReviewRequestValidation`, `ReviewUnavailableReason`, `ReviewUnavailableResult`, `isDetectReviewAnomaliesParams`, `isReviewMethod` and `validateReviewRequest`. Existing canonical names have the Version 4 signatures and semantics above; Shared's scoped `IssuePromotionRequest` remains the neutral domain intent, while `PromoteIssueParams` removes the authorization scope for inbound RPC.

## Dependency Boundary

The accepted Shared bridge is the hard producer dependency. Review UI and extension baseline work remain parallel using existing methods. Controller acceptance of this Forward Contract can authorize Server and runtime/Client adoption under separate leases; package publication alone cannot. Final browser, privacy, production-zero and rollback gates remain downstream.


## Issue producer receipts

`create_review_issue_capture` and `promote_issue_capture` are additive producer methods in the current transport version. Their parameters reuse `CreateReviewIssueParams` and `PromoteIssueParams`. [The canonical types and guards](../src/issue/capture.ts) define success as `{result, receipt}` and absent/unavailable outcomes as `{result}`. Existing consumer results remain unchanged and reject extra receipt fields.

The receipt binds the original mutation ID to all captured timeline references and one separate `issue_created` lifecycle. Events are unique, ordered, bounded by `MAX_ISSUE_EVIDENCE_REFERENCES`, and match reference identity/type/time and trusted original scope exactly. Lifecycle identity, scope, Issue timestamp, component and `correlationId` must match; its ID cannot be a first-capture reference. Screenshot bytes are excluded. Guards require original command params and Server-owned scope; a receipt never establishes authorization.

Producers retain lifecycle and captured events with the same bounded mutation result so timeline FIFO eviction does not change retries. Expired mutation payloads fail explicitly within the existing tombstone window. Server validates then atomically retains the bundle and publishes only the normal consumer result. `METHOD_NOT_FOUND` must mean no handler executed; it alone permits the legacy capture composition. Timeout, invalid/missing receipt, provider failure and disconnect never permit automatic mutation fallback. Custom promotion providers opt in to receipt support before handler registration. Transport-version mismatch remains a registration failure.


### Explicit page Review selection

`ReviewSelectionEventPayload.target` also accepts `{type:"page",anchor:string}` for
explicit whole-page comments. Anchor is a nonempty canonical string of at most 512
characters describing the original page, not authority. `componentId` and `rect` are
rejected on this variant. The same `create_review_issue`/capture result guards correlate
the exact original anchor, annotation and session. Capture plans report `selectionKind:
"page"` with current-page history; page capture does not invent component state or
operations. Existing component/region contracts and historical page Issue records retain
their identity. All participants in this source product adopt the compatible addition
together; old peers can refuse the new target and must not silently convert it.

## Selection-time capture preview

`capture_review_preview` accepts one original `ReviewSelectionEventPayload` and explicit
`includeScreenshot`. The canonical declarations/guards are
[`capture-preview.ts`](../src/review/capture-preview.ts). Capability `review-capture-preview`
is advertised by the installed Client handler, independently of screenshot-provider readiness.
The call creates no Issue, mutation claim or `issue_created` event. It returns a scoped preview
with bounded state/visual/timeline facts and up to three inline PNG/WebP images, or explicit
unavailability. Component, direct parent (when available), and original visible page images
carry distinct roles. They do not change the selected component's canonical target/scope.

The preview lasts at most five minutes and may be evicted earlier by bounded retention.
`create_review_issue`/the producer receipt variant accept optional `previewId`, with the
original selection and screenshot option. A preview save uses retained facts and bytes;
annotation and user reference images remain separate inputs. `preview-unavailable` refuses
missing, expired, mismatched or withdrawn previews before a new mutation claim. Only explicit
new capture refreshes evidence. Existing unknown-create/receipt-only recovery is unchanged:
a committed original mutation is recovered before preview lookup, even after preview expiry.

New preview Issues carry optional `previewId` and `previewFacts`; the latter is the same
three-lane fact projection displayed before save. Each captured fact value is bounded to
65,536 UTF-8 bytes, with explicit unavailable values for larger display projections. Original
Core evidence remains frozen independently of this display budget. Historical Issue records
need neither field. Screenshot references and reads optionally carry `role` and
`sourceComponentId`; the ordinary reference `componentId` continues identifying the selected
Issue target. Context images use the canonical screenshot lane, never `referenceImages`.
