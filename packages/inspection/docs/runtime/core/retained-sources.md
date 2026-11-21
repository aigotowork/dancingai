---
scope: runtime-core-retained-sources
status: implemented-core
owner: runtime-core
related: ["issue-timeline.md", ../src/issue/retained-source/retained-source-contracts.ts, ../.controller/requests/REQ-20260905-001-client-retained-sources.md]
last_updated: 2026-09-05
---

# Retained Sources And Promotion

This extends the existing [Issue lifecycle](issue-timeline.md). Shared `AuditRun`, `AuditFinding`, `AnomalyEvidence` and `IssuePromotionRequest` remain the neutral values. `ComponentDebugBus` remains the sole public facade. `IssueService` owns session transitions, one private `RetainedSourceStore`, and the existing Issue mutation/Timeline authorities. Core never starts a scan or imports browser, Client, Protocol or audit-engine implementations.

## Public Producer Contract

The signatures and result unions are defined in [retained-source-contracts.ts](../src/issue/retained-source/retained-source-contracts.ts). Producer drafts use `Omit`/`Pick` of Shared values only to leave identity and scope assignment to Core.

```ts
bus.beginSourceCapture(scope: ReviewScope): SourceCaptureResult;
bus.retainAuditRun(request: RetainAuditRunRequest): AuditRunLookupResult;
bus.getAuditRun(request: AuditRunLookupRequest): AuditRunLookupResult;
bus.retainVisualAnomalies(request: RetainVisualAnomaliesRequest): RetainedAnomaliesResult;
bus.getRetainedAnomaly(scope: ReviewScope, findingId: string): RetainedAnomalyResult;
bus.promoteIssue(request: IssuePromotionRequest): Promise<IssuePromotionResult>;
```

Before explicit collection, Client obtains a capture stamp containing trusted project/session scope, the Issue session epoch, and the Registry generation. After collection, the same stamp is required to retain the neutral result. Session replacement, disposal or an index replacement during collection rejects the late result, including an A-to-B-to-A session transition. The stamp is a local consistency value, not transport authentication or a provider registry. Capturing a stamp and reading retained sources do not invoke providers.

Core allocates one run ID on successful audit retention, preserves distinct bounded producer finding IDs within that run, and binds every finding to that run and scope. Finding IDs alone never identify audit sources. Core allocates anomaly IDs on retention; a detector's repeated local IDs cannot overwrite a former anomaly. Each retain call represents one completed explicit collection, not an idempotent trigger. Client/Protocol own trigger request coordination and returning the retained IDs.

Drafts must pass the existing Shared validators after identity binding. Audit drafts start as `open` or `unreviewed`, without an injected promoted Issue reference. Inputs and outputs are defensively copied. Selector/page/unmapped targets may be inspected, but promotion requires an exact mounted component target. Client or the collector owns that mapping and records honest limitations for unresolved targets.

## Retention And Outcomes

Retention is volatile FIFO with request-time expiry: default 16 audit runs, 100 anomalies, five-minute TTL and a two-MiB serialized payload budget. Configurable ceilings are 64 runs, 100 anomalies, one-hour TTL and eight MiB. Each audit input is bounded to Shared's 100 findings; producers must bound larger collections and explicitly report truncation and limitations. Query limits are 50 by default and 100 maximum. No timer, listener or background collection is installed.

Lookup distinguishes `found`, `empty`, `truncated`, `not-found`, `expired`, and `unavailable`. Bounded tombstones distinguish recent TTL/FIFO/session invalidation from never-seen IDs; after tombstone eviction a missing ID becomes `not-found`. Wrong scope is always unavailable before lookup. The combined payload budget can evict oldest retained entries. An individual entry exceeding the configured budget is rejected without partially retaining it. Session change clears payloads and expires former identity authority; disposal is terminal.

## Explicit Promotion

`IssuePromotionRequest` must be explicit, in current trusted scope, and identify either an exact audit `{runId, findingId}` or retained anomaly `{findingId}`. `manual` has no retained source and returns unavailable; existing manual Issue creation remains its authority. A missing, expired, dismissed, failed-run or unmapped source creates no Issue. Promotion does not start collection and requests no additional evidence lanes.

The request ID is the existing `clientMutationId`. The existing Issue ledger owns claims, exact concurrent replay, conflicts, retention and tombstones. Its promotion fingerprint binds origin, run/finding, Issue type and taxonomy; `requestedAt` records intent time but does not change retry identity. Reusing a mutation ID across manual creation and promotion, or changing source/taxonomy/type, conflicts. A committed retry can return the same retained Issue even after source expiry. Recent FIFO-evicted Issue identities remain expired tombstones in the same mutation store, bounded by the configured Issue limit in addition to its active ledger, so retry does not immediately recreate an evicted Issue. Once both source and mutation history leave their bounded windows, no permanent identity guarantee is possible; Client must not recycle old command IDs. There is no source-to-Issue deduplication for different explicit request IDs.

The immutable `RuntimeIssue.promotion` captures the canonical Shared request and copied finding/anomaly. Ordinary Issue creation cannot inject that field. The existing atomic capture/commit path rechecks session, Registry generation and source lifetime before commit, then emits the normal single `issue_created` record. Source retention does not own Issue resolution or mutate the original observation into a second review workflow. Issue source provenance survives source eviction, and resolution/review context use that same Issue snapshot.

## Structure And Dependencies

| Module | Responsibility |
| --- | --- |
| `retained-source-contracts.ts` | Public retention drafts, stamps, lookup/promotion unions, scalar options and limits. |
| `retained-source-store.ts` | One bounded immutable source payload/tombstone store; no Issue mutations or collection. |
| `retained-source-value.ts` | Shared validation, identity binding, defensive copies, promotion normalization and request projection. |
| `issue-service.ts` | Trusted scope/stamp gates, source lifetime transitions and promotion through its existing commit authority. |
| `issue-contracts.ts`, `issue-clone.ts` | Immutable promoted source field on the existing Issue snapshot. |
| `component-debug-bus.ts`, `index.ts` | Facade methods and explicit exports only. |

Core implementation can proceed independently. Client adoption is a hard dependency for real producer/default installation evidence. Protocol's explicit trigger contract must return the Core retained run identity and map absence/expiry/truncation faithfully. Server continues its existing Issue retention queue and lifecycle correlation. No new Shared vocabulary is currently needed. Cross-domain work is routed through [the producer Request](../.controller/requests/REQ-20260905-001-client-retained-sources.md).

## Verification Boundary

Core tests cover public retention-to-promotion, defensive copies, limits, expiry/eviction, scope, concurrent retries, session/index invalidation, disposal, and normal Issue lifecycle facts. Client/collector mapping, live browser scans, canonical wire projection and Server persistence require their owners' integration evidence.
