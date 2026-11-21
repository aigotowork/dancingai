---
scope: runtime-core-issue-timeline
module: runtime-core
status: current-phase-7
owner: runtime-core-maintainers
related: ["architecture.md", ../src/timeline-store.ts, ../src/issue/issue-service.ts]
last_updated: 2026-08-09
---

# Timeline and Issue Lifecycle

Runtime Core retains a bounded, environment-neutral timeline and assembles review
Issues from already captured Core facts. Browser collectors push Shared
`TimelineRecord` values into the timeline; Core never installs listeners or keeps DOM,
Fiber or provider-owned evidence objects.

## Layers

```mermaid
flowchart LR
  P[Browser/runtime producers] -->|Shared TimelineRecord| T[TimelineStore]
  R[ComponentRegistry] --> A[IssueService]
  S[StateService] --> A
  O[OperationService] --> A
  V[VisualService] --> A
  T --> A
  A --> I[Bounded immutable Issue store]
```

`TimelineStore` validates and deep-clones every append, keeps insertion order for
equal timestamps, and returns newest-first bounded queries. `IssueService` captures a
component record and requested evidence concurrently under one registry/session
token. A token change before commit rejects the whole creation, so an Issue is never a
mixture of two mounted trees or sessions. `issue-history.ts` converts Timeline's query
order into immutable ascending causal chronology; it owns neither retention nor Issue
commit state.

## Mutation authority

Every Issue creation request carries a canonical `clientMutationId`. Core binds that
identity to the authoritative `{ projectId, sessionId }` scope and to a deterministic
fingerprint of the normalized effective request. The fingerprint covers Issue type,
target/component, annotation, route/URL/viewport facts, requested evidence bounds and
the explicit `includeScreenshot` opt-in; generated Issue IDs and captured evidence are
deliberately excluded.

The Issue store owns a bounded mutation ledger together with Issue retention. A first
request claims the identity before evidence collection starts. An exact concurrent or
later replay shares or reads that one result and returns `existing`; it does not query
State, Visual, Operation or Timeline evidence again and does not append another
`issue_created` record. The created/existing result includes the retained `lifecycle` record alongside the Issue; the same bounded mutation entry owns both. Timeline FIFO eviction cannot remove these replay facts, and Issue eviction/session change/disposal releases them together. Reusing the identity with a different request or scope returns
an explicit conflict.

The optional second argument to `createIssue`/`createReviewIssue`, `IssueScopeSource`,
provides environment defaults for a new capture. Core checks its original normalized
request fingerprint and bounded ledger first. Only a new mutation samples the source;
its route/URL defaults replace static installation defaults, with explicit request
fields still taking precedence. These sampled facts become captured evidence, not new
caller input for replay comparison. An exact retry shares/reads the original result even
when the environment has moved. Missing source fields stay missing. The source's neutral
`isCurrent()` guard is held only for the pending collection and rechecked before commit;
false/throwing guards or a failed initial sample return `collection-invalidated`. No
source callback or environment handle enters retained Issue/history records, and retained
source promotion keeps its own existing capture authority.

Core captures `captureStartedAt` once before evidence collection. Unless a caller supplies
an explicit bounded Timeline range, component Issues select only exact-component records in
the inclusive two-minute causal interval ending at that instant. Region Issues select the
current session/page interval and retain an explicit page-scope limitation. Results preserve
existing limits, eviction partial facts and chronology; the post-commit `issue_created`
record is never part of first-capture evidence.

Session change removes all active Issues and Timeline records while retaining bounded
mutation tombstones. A retry whose former result was cleared fails explicitly instead
of recreating evidence, and cross-session reuse fails as a scope conflict. New claims
evict the oldest non-pending ledger entry at the configured Issue limit; pending claims
are never evicted, and saturation by pending claims fails closed. Disposal clears the
ledger terminally. Registry/session changes and disposal still invalidate late
collection before commit.

## Evidence contract

Recent FIFO-evicted mutation identities remain payload-free expired tombstones inside `IssueMutationStore`, capped at one additional configured Issue limit. A retry within that window returns `mutation-result-expired` instead of re-creating an evicted Issue. Active/pending capacity and Issue FIFO eviction retain their existing rules. After bounded identity history is forgotten, callers must not recycle old command IDs.

Every requested evidence lane is represented as `captured`, `unavailable`, or `error`;
an unrequested lane is `not-requested`. Bounded history loss and query limits set
explicit `partial`, `truncated`, and `limitations` facts. Captured values are copied at Issue commit,
including complete visual contexts and operation traces, so later provider mutation,
snapshot eviction, registry replacement, or timeline eviction cannot rewrite an Issue.
The component/source reference is copied in the same commit. Missing optional evidence
does not block an annotation or Issue creation.

Screenshot is an optional lane, requested only by `includeScreenshot: true`. One
lease-scoped `IssueScreenshotCapturePort` receives copied Issue facts, a deadline and an
`AbortSignal`; it never receives DOM, Fiber, selector, Server state or mutable provider
objects. `issue-screenshot.ts` validates one PNG/WebP draft (dimensions, pixels and encoded
size), stages copied bytes, and atomically binds one immutable reference to the retained Issue.
The 32-artifact/8-MiB session-local store returns bytes only through
`getIssueScreenshot({ issueId, referenceId })`; create/list/trace expose references only.
Provider absence, malformed drafts, capacity and stale work become optional-lane outcomes.
Exact replay does not recapture. Issue eviction, session change, port release and disposal abort
in-flight capture and leave no visible orphan; no Server blob persistence is implied.

## Resolution and scope

Issues are volatile and bounded in Core. Resolution is an explicit versioned lifecycle:
`open -> resolved -> open` (reopen is idempotent). A caller may provide an
`expectedVersion`; a mismatch returns `stale-resolution` without changing state.
Changing the runtime session or disposing the Bus clears the active volatile stores and
invalidates in-flight assembly. Existing Issue objects already returned to callers are
immutable snapshots and remain self-consistent even when their store entry is evicted.

## Retained Observation Promotion

[Retained sources](retained-sources.md) defines the public audit/anomaly capture, retention, lookup and explicit promotion contract. `IssueService` owns its source store as a lifetime child and routes promotion through the same mutation claim, commit and `issue_created` path above. `RuntimeIssue.promotion` copies the Shared request and exact retained observation; Issue cloning, resolution and review context preserve that provenance after source expiry. Lookup and promotion never start collection.


### Explicit page Review lifetime

A newly requested `{type:"page",anchor}` Review with no `componentId` captures no
component identity. Its commit is fenced by the original session epoch/ID and service
lifetime, plus the screenshot provider's own currentness/viewport checks. Unrelated
component-index generation changes do not invalidate this page comment. Component and
region captures, and retained-source promotions, retain the original generation fence.
This exception neither authorizes replay nor reuses an old session/Document.

## Frozen selection previews

`ComponentDebugBus.captureReviewPreview` captures the original selection without creating an
Issue. `IssuePreviewStore` retains at most four previews, 2 MiB per value and 4 MiB aggregate
(UTF-16 storage accounting), with a five-minute maximum lifetime. At most two acquisitions
are admitted concurrently; each has a ten-second overall deadline. Screenshot calls are
serial, at most component/direct-parent/page, and keep the existing five-second per-call
limit. Missing parent/provider images have explicit availability results.

The acquisition fences registry generation, original host scope and session. Retained save
fences the original Document/navigation and session only; later ordinary state/layout changes
must not replace or invalidate already frozen evidence. `createReviewIssue` with `previewId`
requires the original `selectionId`, `selectedAt`, target and screenshot option. It uses the
existing mutation ledger, preserves original evidence acquisition timestamps, stages all
original screenshots before Issue commit, and never invokes evidence providers. Annotation
and reference image authoring remain mutable until the create request is admitted. Replay
checks precede preview lookup; session changes/disposal clear previews and abort pending work.

Focused scenarios: [`capture-preview.test.ts`](../test/issue/capture-preview.test.ts).

## Append-order retained reads

`ComponentDebugBus.readTimeline` / `TimelineStore.read` use the public
[`TimelineReadRequest`](../src/timeline-read.ts) contract. The original store owns
source identity and append sequence. A fixed `throughSequence` bounds each prefix;
`nextCursor` resumes it without admitting later appends. Remove the upper watermark
only for an explicit later incremental read. Queries clone existing records and never
invoke a collector. Timestamp-based `recent` semantics remain unchanged.

Clear, session replacement and disposal withdraw the old source. FIFO eviction reports
store-wide loss plus the oldest retained sequence; it cannot quantify missing matching
records. Empty pages may be partial after eviction. Wire budgets, Document admission and
NetworkRecord projection belong to Protocol/Client, not Core.

## Common Annotation authority

Runtime now retains `InspectionAnnotation<RuntimeInspectionContext>` rather than a writable `RuntimeIssue`. The native envelope/schema and `InspectionAnnotationAggregate` live in `@dancingai/inspection-contracts/values`; retained Context adds the protocol's executable `InspectionAnnotationSchema`. The envelope carries the existing Feedback Annotation, Resource and Response records. `metadata.status` alone owns handling state. The aggregate delegates status/revision guards and report/confirm/reopen legality to Feedback's `FeedbackAnnotationState`; its immutable Context retains original capture scope, coverage, sampled facts and limitations. Each handling Response retains the reviewed Annotation/revision; context and material references remain fixed.

`ComponentDebugBus.getAnnotation(id)` reads this common record. `handleAnnotation(id, {action, expectedRevision, processingBasis?, note?, author?})` applies the common workflow; confirm needs the current revision and explicit processing basis. Existing `getIssue`, list/trace and resolve/reopen remain compatible DTO/command surfaces. Issue ID/version and Annotation address/revision are identical. The old binary Issue resolution exposes unfinished native states (including addressed and external vocabulary) as open; consumers needing exact handling status must read the common Annotation. Custom statuses remain unchanged unless an explicit compatible command changes them; native workflow actions reject unsupported states.

Target Resources describe the inspected object, Context Resources locate the immutable typed capture, and screenshot/user-reference Resources name the same original artifact IDs used by existing byte readers. `inspection-target:` and `inspection-context:` are descriptive local references, not network fetch requests. Resolve these through the owning Runtime/retained scope. Runtime session is provenance/retention scope and never a Feedback Conversation identity. Session expiry removes the same canonical capture and material authority.

Retained stores expose `issues.readAnnotation(scope, id)` and `issues.handleAnnotation(scope, id, request)` on the owning storage/transaction capability. Generic Feedback consumers may use the returned business records and shared domain behavior, but the ordinary file/database Feedback facade does not own Runtime retention or resolve a Runtime address automatically. Hosts must use this scoped capability; copying a record into an independent writable facade would create competing status authority.

### Existing persisted records

Legacy version-1 storage files and old Issue payloads in foundation files/SQLite remain readable. Opening/reading does not rewrite bytes or receipts. Successful subsequent file commits serialize canonical envelopes (standalone storage version 2); foundation snapshot version 5 and SQLite schema version 4 use discriminated canonical Issue payloads in their existing evidence family. Historical rows are converted non-destructively on read; SQLite writes only changed rows, so mixed old/new payloads are supported. No schema migration or data deletion is required. Deploy readers supporting the new envelope before writers; older binaries cannot read the new representation.

Foundation transactions and memory mutation queues retain canonical envelopes throughout, including Responses across later mutations; compatibility snapshots are derived. Original request receipts remain historical DTO facts and are never re-signed, reinterpreted or rewritten. All ownership columns, Runtime bindings, cleanup boundaries and evidence IDs remain unchanged. File/SQLite verification uses temporary owned data and does not access a running instance.

### Native callers and replies

The executable `inspectionContract` now registers `get_inspection_annotation`, `handle_inspection_annotation` and `reply_inspection_annotation`. `createInspectionClient` / `createInspectionCaller` derive these methods from that contract; the API SDK's `inspection` branch includes them. Runtime installation registers all three handlers; the server intercepts the same operations and applies the authenticated project/Runtime storage capability. Read permission is `history:read`; handling and replies require `issue:write`. `service.live.readAnnotation/handleAnnotation/replyAnnotation` are the corresponding authorized in-process retained entry points, including stored bindings without a connected Runtime. The project-bound retained reader exposes `readAnnotation` without gaining write authority.

A reply supplies a stable `id`, `expectedRevision`, optional `replyTo`, body, existing material `outputs`, and optional new Resource descriptors. It points at the Annotation or a Response in the same thread. The aggregate checks material identity and requires text or actual material, retains the Response and Resource records, increments the aggregate revision, and leaves status unchanged. Reusing the same reply ID/content returns the existing Response even after later revisions; different content conflicts. New material descriptors need a URI (including bounded data URIs for retained inline bytes); existing original blob references may be reused, but a descriptor cannot invent a new unretained byte key or grant file access. Transport interruption never automatically redispatches a reply: read the Annotation and find its original response ID before any new explicit operation.

Native Runtime revision is the existing Core `version`; the old wire Issue DTO retains its established `version + 1` revision mapping. Retained native revision is its existing stored Issue revision. Always use the revision read from the same owning native instance; do not combine Runtime and retained bases. Capture receipts may include the canonical Annotation, Responses and Resource descriptors with the same retained revision and typed projected Context. Old receipts remain accepted. This optional field prevents a pre-retention discussion or addressed state from being discarded during storage.

When a capture RPC hands its receipt to server retention, the Runtime freezes the original common record as historical capture before returning. It remains replayable and its evidence/material bytes remain available. Its local current-Annotation getter and handling/reply commands no longer claim authority; server native operations use retained authority. Freeze proves only dispatch/handoff, not successful persistence. A rejected or unknown retention keeps the frozen capture and original mutation identity for reconciliation; it cannot create a second local writer. Legacy direct Runtime resolution reports an explicit unavailable/refused result after handoff.
