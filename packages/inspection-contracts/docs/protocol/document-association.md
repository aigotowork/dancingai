---
scope: document-association-wire-contract
status: implemented
owner: protocol
related: ["review-contracts.md", ../src/transport/document-association.ts, ../.controller/requests/REQ-20260905-004-client-runtime-source-adoption.md]
last_updated: 2026-09-14
---

# Document Association

This is the canonical public proof boundary derived from the [Client](../../client/.controller/requests/RESP-20260905-002-document-proof-feasibility.md) and [extension](../../../../v1/dancingai/packages/extension/.controller/requests/RESP-20260905-001-document-proof-feasibility.md) feasibility Responses and the [responsibility model](../.controller/proposals/PROP-20260905-001-runtime-source-contracts.md). Protocol owns pure messages and correlated guards. Client owns its Document/connection observations, Server owns exact session/socket/caller correlation, and extension owns Chrome sender identity and selected registered-document generations. `server.set_event_association` remains event subscription only.

## Public Shapes

`DocumentAssociationChallenge` contains exactly `{ challengeId, issuedAt }`. `challengeId` is 32 lowercase hexadecimal characters generated from 16 cryptographically random bytes by extension background for one explicit operation. `issuedAt` is a nonnegative safe-integer browser epoch millisecond timestamp. `DOCUMENT_ASSOCIATION_CHALLENGE_TTL_MS` is 5000. An issued timestamp must leave enough safe-integer range for the fixed deadline. Randomness is an owner generation requirement, not something a string guard proves.

`DOCUMENT_ASSOCIATION_BRIDGE_VERSION` is 1. The challenge bridge contains exactly `{ type, version: 1, challengeId, issuedAt }`; the observed bridge additionally permits an optional `receipt: DocumentProofObservedReceipt`, as defined by the [public source](../src/transport/document-association.ts). The receipt contains bounded observation token/generation/origin/expiry and optional observed document ID; these are untrusted observation facts, never Chrome sender authentication or trusted runtime scope. The original challenge deadline still governs the proof. The message names are fixed: `DOCUMENT_ASSOCIATION_MESSAGES.challenge` is `dancingai.document_challenge` and `.observed` is `dancingai.document_observed`. No trusted Chrome identity, project/session authority, credential, executable input or general command is added to the page bridge. `isDocumentProofObservedReceipt` and `isDocumentProofObservedReceiptCurrent` validate the optional receipt shape and owner-supplied time/generation/origin fence; neither establishes session authority. `isDocumentAssociationBridgeMessage` validates either shape, while `isDocumentAssociationChallenge` validates the bare challenge.

`RPC_METHODS.proveRuntimeDocument` is `prove_runtime_document`. `ProveRuntimeDocumentParams` is the bare challenge. `ProveRuntimeDocumentResult` echoes both fields and trusted `EvidenceScope`, with `status: matched | not-found | unavailable`; unavailable uses the existing bounded `ReviewUnavailableReason`. Missing, expired or consumed observations are `not-found`; missing bridge/provider or invalid current lifecycle returns the appropriate unavailable reason. Invalid params, unknown session, missing handler, timeout and closed connection retain the existing RPC errors.

`validateProveRuntimeDocumentRequest` requires a canonical envelope session and exact params. `isProveRuntimeDocumentResult(value, params, scope)` requires the original challenge and independently trusted Server scope, never scope taken from the result. `isDocumentAssociationChallengeCurrent(challenge, now)` is a pure deadline predicate: `issuedAt <= now < issuedAt + 5000`; it never reads a clock itself. Shape/result guards do not imply freshness. Owners must call the deadline predicate with the browser clock at every relevant boundary.

## Proof Lifecycle

1. Extension captures one explicitly selected registered top-frame tab/document with active Chrome Document lifecycle, including a selected tab/window in the background, and private record/selection/worker/content/transport/request generations. A pending operation precedes every content receipt. Chrome-authenticated `MessageSender` facts bind the distinct content UUID/epoch to Chrome's document ID; response payloads and URLs cannot establish that fact. Subsequent delivery targets that exact Chrome document ID.
2. Content validates the fixed challenge and current lifecycle, then posts it with the current exact origin as `targetOrigin`. Client accepts only the documented challenge type/version from `event.source === window` and matching origin in its installed development Document. Client validates the fixed deadline before recording it.
3. Client records the challenge, original deadline, Document generation, current trusted scope and connection/session epoch. It supports bounded live observations and consumed markers, rejects excess capacity and never evicts a live marker to accept another challenge. A duplicate never extends a deadline or rearms a consumed challenge. Expired markers can be removed because the original timestamp remains expired. Clock regression invalidates active observations rather than extending validity.
4. Client posts the exact `observed` message only after recording the observation. It echoes the original timestamp. The acknowledgement is sequencing only: extension cannot infer session identity or scope from it. A forged acknowledgement can cause bounded failure, never a matched Server result.
5. Extension probes the whole bounded eligible set of independently validated live sessions through `prove_runtime_document`. Client's inbound handler can consume only a prior matching document observation in its same current epoch. RPC receipt never creates or refreshes that observation. It consumes atomically before returning `matched` through the exact registered runtime socket.
6. Extension accepts exactly one matched Server result only after all potentially matching candidates are resolved within the original five-second deadline. Truncated candidate discovery, ambiguity, unresolved potential matches and any stale target/generation fail closed. It rechecks that same registered tab/document, active Document lifecycle, content epoch, trusted session publication and record/selection/worker/transport/request generations immediately before effects and after responses. Each later explicit operation obtains a fresh challenge and proof.

Both owners clear pending observations and advance Document generations on pagehide, including BFCache suspension, replacement, bridge close and disposal. Pageshow starts a fresh epoch. Runtime disconnect/reconnect or session replacement clears Client observations. Worker restart, wrong/stale document, explicit selection replacement, Document lifecycle replacement and extension connection replacement clear extension proof and cached evidence. Foreground activation and unrelated tab/window events alone do not invalidate the selected binding. A user-enabled follow-tab transition may run bounded identity-only reconciliation using a fresh challenge; it never creates lasting authority or executes/replays a pending business operation. Every business transaction still requires fresh proof. No challenge is a persistent grant. A proof does not change existing RPC command authorization or retarget a pending request.

## Trust And Commit Limits

This proves that the trusted registered development runtime observed the challenge through its bound Document. Trusted Chrome sender routing authenticates extension delivery; a page token echo alone does not authenticate a session. It does not provide cryptographic Chrome-document attestation against a compromised main-world runtime or cooperating hostile documents relaying the visible challenge. The accepted development-runtime trust assumption is explicit; stronger hostile-page protection requires a separate browser-mediated association and permission decision.

The fixed bridge needs no new extension permission, global probe or arbitrary script execution. Client checks its own Document/session epoch at handler entry and immediately before effects or asynchronous commits, aborting stale work. A selected-document precheck and a remote mutation are not atomic. If a mutation already committed when the selected binding or Document lifecycle is replaced, extension discards the stale result and cannot claim to undo the Issue. This contract makes no stronger no-mutation-after-binding-replacement guarantee.

## Publication And Verification

| Added public symbols | Names |
| --- | --- |
| Constants | `DOCUMENT_ASSOCIATION_BRIDGE_VERSION`, `DOCUMENT_ASSOCIATION_CHALLENGE_TTL_MS`, `DOCUMENT_ASSOCIATION_MESSAGES` |
| Types | `DocumentAssociationChallenge`, `DocumentAssociationBridgeMessage`, `ProveRuntimeDocumentParams`, `ProveRuntimeDocumentResult`, `ProveRuntimeDocumentRequestValidation` |
| Predicates and request validation | `isDocumentAssociationChallenge`, `isDocumentAssociationBridgeMessage`, `isDocumentAssociationChallengeCurrent`, `isProveRuntimeDocumentParams`, `isProveRuntimeDocumentResult`, `validateProveRuntimeDocumentRequest` |

This is additive to Version 4: existing envelopes, sessions, review DTOs and guards are unchanged. The bridge has its own exact version because it is a separate message envelope, not a second review protocol. The method token equals `RPC_METHODS.proveRuntimeDocument` and describes a registered callable handler; provider absence is a typed unavailable result. Actual bridge/handler installation and withdrawal remain Client-owned.

Protocol tests prove shape, original challenge/scope correlation, deadlines and hostile-input rejection. Client/Server/extension integration must prove observations, consumption, duplicate same-URL tabs, wrong documents, replay, BFCache/reconnect/worker restart and late completion. No Protocol fixture establishes installed-Chrome behavior.
