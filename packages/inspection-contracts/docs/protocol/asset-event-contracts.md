---
scope: persisted-assets-external-events
status: implemented
owner: protocol
related: ["saas-contracts.md", ../src/service/asset-model.ts, ../src/service/assets.ts, ../src/service/external-activity.ts, "../../../../apps/inspection-server/.controller/requests/REQ-20260915-001-assets-and-events-protocol.md"]
last_updated: 2026-09-15
---

# Persisted screenshots and external activity

This is the Protocol-owned P04 contract. Existing Version 4 Issue manifests, live screenshot guards, evidence scope and SaaS profiles remain unchanged. New methods are additive; external delivery has its own explicit payload version because receivers are independent of RPC peers. Server owns authorization, canonical-record membership, storage, cryptographic verification and retry execution. Passing a guard proves serialization and correlation, never those external facts.

## Structure and signatures

| Owner | Responsibility |
| --- | --- |
| `service/asset-model.ts` | Original screenshot locator, ready descriptor, result unions and four method signatures |
| `service/assets.ts` | Exact bounded descriptor, producer handoff, params and correlated result guards |
| `service/external-activity.ts` | Minimized versioned event, signature header grammar and deterministic signing input |
| `service/model.ts`, `service/request.ts`, `transport/catalog.ts`, `index.ts` | Type aggregation, existing HTTP/client validation composition, names and public exports |

Dependencies flow from existing screenshot/primitives into asset guards, then SaaS request composition. No domain imports `contracts.ts`; no Node, Server or browser implementation enters Protocol. The exact source types are the signature authority. Public entries are `isIssueAssetParams`, `isIssueAssetResult`, `isPersistedIssueAsset`, `isIssueAssetProducerResult`, `isExternalActivityEvent`, `serializeExternalActivityEvent`, `createExternalActivitySigningInput` and `isExternalActivityHeaders`, all at the package root. Existing `validateSaasRequest`, `validateSaasHttpRequest`, `isSaasResult` and `isSaasResponse` compose the new family.

## Asset methods and authority

Every method uses POST with an exact RPC JSON body and correlated RPC response at the listed HTTP path, or the same method on an authenticated client socket. No envelope `sessionId` is accepted. `IssueAssetLocator` contains exact `projectId`, `reviewSessionId`, original `runtimeSessionId`, `issueId`, `referenceId`. These are selectors checked against independently verified authority and the persisted original Issue; they cannot prove evidence membership. Review identity is an association, never a replacement for original evidence scope.

| Method / HTTP path | Params | Successful application result | Required authority |
| --- | --- | --- | --- |
| `server.persist_issue_screenshot` / `/api/v1/issue-assets/persist` | locator + `mutationId` | locator + mutation ID + `status: stored`, `asset`; or `status: unavailable`, reason | Server `issue:write`, open bound review, exact original canonical screenshot |
| `server.get_issue_asset` / `/api/v1/issue-assets/get` | locator | locator + `status: found`, `asset`; or `status: not-found` | `history:read` |
| `server.read_issue_asset` / `/api/v1/issue-assets/read` | locator + `assetId` | selector + `status: found`, `asset`, `base64`; or `status: not-found`; or `status: unavailable`, reason | `history:read` |
| `server.remove_issue_asset` / `/api/v1/issue-assets/remove` | locator + `assetId`, `mutationId` | selector + mutation ID + `status: removed` | Server `issue:write` |

The get-by-original-reference method discovers an opaque asset ID after restart without patching canonical Issue JSON. Absent/foreign original Issue or review uses existing uniform scoped-not-found error. For an authorized original reference, absent/foreign/staging/deleting assets share `not-found` without metadata; remove uses scoped-not-found unless replaying its own committed mutation. Only `availability: ready` descriptors are published. Metadata readiness does not imply readable storage; read may report `object-unavailable` or `storage-unavailable`. Persistence may report `session-unavailable`, `artifact-unavailable` or `storage-unavailable`. No absent producer triggers capture from a replacement runtime. Storage or commit uncertainty uses existing SaaS errors where no typed result is safe; mutation retries keep the same ID. Remove becomes successful after inaccessible metadata and durable cleanup intent commit; physical deletion may complete asynchronously. Removal may clean assets for terminal reviews, while persistence cannot attach to a terminal review.

An explicit persist request first checks retained canonical Issue/reference and trusted runtime/review binding. Server calls existing `get_issue_screenshot` on that exact original runtime and validates via `isIssueAssetProducerResult(value, locator)`, which strengthens the unchanged live guard with exact project correlation. This reads an already captured screenshot; it never requests a new capture. Server also verifies canonical screenshot evidence status/reference, digest, decoded media/size/dimensions and capture time before storage/finalization. Arbitrary client image uploads and client-provided descriptors are not accepted. An already stored identical reference can return its original asset without a live runtime. Conflicting content is a conflict, not replacement evidence.

Descriptors expose only opaque identity, the full original locator, PNG/WebP MIME, lowercase hexadecimal `sha256`, `byteLength`, dimensions and `capturedAt`. Bounds derive from the existing screenshot ceilings: 262144 base64 characters, 196608 decoded bytes, side 4096 and 4194304 pixels. No key/path/URL, actor, provider metadata or evidence body is public. New byte guards require canonical base64 including zero padding bits and exact decoded length. SHA-256 and actual image decoding remain producer/storage-owner checks; Protocol has no cryptographic or image decoder dependency.

Successful reads require a previously verified metadata descriptor in `SaasResultContext.asset`; the guard compares every descriptor field to it. Consumers get metadata, capture it with the pending read, then validate read against that snapshot and trusted project. No-live reads and removals do not resolve a runtime. Recheck current authorization and ready state before byte publication; the Protocol guard does not check revocation. Generic RPC's existing 1 MiB ceiling accommodates a maximal base64 response with bounded identifiers. HTTP/WS adapters must accept that existing bound and reject oversize input, never truncate bytes.

## External activity serialization and signing

`ExternalActivityEvent` has exact fields in canonical JSON order: `version: 1`, `deliveryId`, `eventId`, `projectId`, `type`, `committedAt`, then optional `reviewSessionId`. IDs use existing SaaS identifier bounds. `type` is a bounded lowercase token (`[a-z][a-z0-9._-]*`, at most 64 characters); Server owns its activity vocabulary and receivers must handle unknown valid types without treating them as schema errors. Timestamp is a nonnegative safe integer of Unix milliseconds. There are no actor/request IDs, secrets, destination URLs, evidence or bytes. `eventId` is the committed activity ID; `deliveryId` identifies that event's destination-bound delivery and survives retries. An event body is immutable across retries.

Send `Content-Type: application/json` and exactly one value for each signature header: `x-dancingai-timestamp` (canonical decimal Unix milliseconds for this attempt), `x-dancingai-key-id` (1–64 ASCII letters/digits/underscore/hyphen), `x-dancingai-signature` (`v1=` followed by 64 lowercase hex digits). The header guard operates on a normalized signature-header projection; HTTP adapters reject duplicate signed headers before projecting them. `serializeExternalActivityEvent` emits compact JSON in the stated order; body UTF-8 length is at most `EXTERNAL_ACTIVITY_LIMITS.bodyBytes`. Sign HMAC-SHA256 over UTF-8 bytes of `<timestamp>.<exact body>`; `createExternalActivitySigningInput(event, timestamp)` returns that exact string and rejects attempt times before commit. Key ID selects a trusted receiver key, never request-provided key material.

Receivers enforce body bounds, header grammar, supported version, exact raw-body HMAC with timing-safe comparison and an absolute five-minute timestamp window around their trusted clock. Verify the raw body before parsing; never reserialize received JSON before checking its signature. Deduplicate authenticated `deliveryId` durably. Signing proves the trusted sender; it does not confer project access in other APIs. Retry signatures/timestamps may change; body, delivery and event IDs do not. Server owns destination HTTPS/network/redirect policy, secret injection, bounded attempt/backoff/claim lifecycle and at-least-once delivery. Existing in-process admin/query APIs suffice; no additional webhook RPCs are introduced.

## Adoption and remaining gates

Server consumes all four method contracts, its existing signed publisher port and canonical producer result; storage/repository work can proceed in parallel. Existing Client/Core screenshot collection and live RPC need no new wire shape or collector. Their actual capability/capture ownership still needs installed-browser evidence. DevTools/Extension or API clients must explicitly invoke persistence, retain the locator, get metadata and supply the captured descriptor for reads after disconnect/restart. Controller routes those consumer gates; this package does not implement them. The [final report](../.controller/reports/server-saas.asset-contracts-001.md) records completed coordinated build publication and strict declaration/parity evidence.

The measured Extension-origin follow-up is resolved by the [owner disposition](../.controller/requests/RESP-20260915-002-extension-origin.md) and [SaaS origin contract](saas-contracts.md#client-extension-origins). Client-only canonical Chrome extension origins are now explicitly representable; installed authenticated redemption and approved supplier custody remain separate gates.
