---
scope: client-persisted-document-recovery
status: implemented
owner: client
related: ["lifecycle.md", "authenticated-bootstrap.md", ../.controller/requests/RESP-20260915-001-client-bfcache-recovery.md]
last_updated: 2026-09-15
---

# Persisted document connection recovery

The [incoming Request](../../extension/.controller/requests/REQ-20260915-001-client-bfcache-recovery.md) and [clean B002 chronology](../../../.controller/delivery/extension-target-registration/reports/worker-002.md#b002-read-only-diagnosis) identify a Client composition gap: the original Document returns from BFCache, its proof epoch resets, and its terminal Runtime socket has no replacement. The recorded socket-loss notification follows pageshow. Runtime WS correctly makes closure terminal and delegates replacement to Client.

## Structure and contracts

| Layer | Responsibility | Internal contract |
| --- | --- | --- |
| `install-debug-tools.ts` | Own the singleton and install/dispose one browser connection coordinator around the selected runtime. | Public facade remains unchanged. |
| `document-connection-lifecycle.ts` | Observe paired persisted hide/show; withdraw the old connection on hide and request one replacement on show; reject manual reconnect while suspended. | `ClientConnectionOwner extends DebugToolsInstance` adds private `suspendConnection(): void`; coordinator exposes current `ready`, `reconnect()` and `dispose()`. |
| `client-runtime-installation.ts` | Retain Core/identity/providers and perform existing handler/session unbind, socket disposal and replacement. | Existing `suspendConnection`, legacy `reconnect`, authenticated `replaceConnection`. |
| `authenticated-client-lifecycle.ts` | Abort pending ticket attempts before suspension, preserve the runtime for successful recovery, and acquire fresh authority through existing reconnect. | Return the private connection-owner surface; public exports remain unchanged. |
| `document-association-lifecycle.ts` | Retain sole authority for observations, receipt generations and proof consumption. | Existing lifecycle listeners and session/connection fences remain unchanged. |

Dependency direction is facade → coordinator/connection owner → existing runtime authorities → public package dependencies. The coordinator never reads a socket, proof receipt, Core registry or authentication ticket. No new public protocol, retry scheduler or shared Client/Content epoch is introduced.

The optional [local project connection owner](lifecycle.md#local-project-development-connection) uses this same coordinator. It cancels its discovery/retry while suspended and resumes its explicitly selected automatic retry policy after restoration. The legacy/authenticated behavior below remains unchanged.

## Transitions

| Event | Result |
| --- | --- |
| Persisted pagehide while active | Mark suspended before invoking owner cleanup; abort pending authentication, unbind session handlers and dispose the old socket. Installation identity and legacy collectors remain. |
| Old close before or after persisted pageshow | Old connection is already withdrawn; its terminal notification cannot act on the replacement. |
| Matching persisted pageshow | Clear suspension before invoking the existing reconnect path once. The current `ready` represents this attempt; failure stays observable there and does not trigger retries. |
| Repeated show or hide in the same phase | No extra replacement or cleanup. |
| Manual reconnect while suspended | Reject with a bounded error and create no socket/ticket. The next persisted show still performs automatic recovery. |
| Manual reconnect before hide or after show | Existing newest-replacement semantics apply; hide cancels pending work and late completions remain obsolete. |
| Disposal while suspended or recovering | Remove coordinator listeners first, then run terminal owner cleanup. No later show can recreate the installation. |
| Non-persisted hide/show, focus or visibility alone | No new connection policy; existing document proof invalidation still applies to hide/show. |

Authenticated collectors retain their existing scope policy: suspension removes them, and only validated replacement readiness activates a new set. React/definition identity and Core remain across successful recovery. Rejected ticket acquisition or readiness still follows existing authenticated failure cleanup; there is no unauthenticated fallback. The Vite authenticated generated entry currently disposes on every pagehide, including persisted hides. That terminal host policy is preserved and remains its owner's compatibility boundary; this task restores legacy generated installations and authenticated integrations whose host retains the installation.

## Rejected alternatives and verification

Waiting for a terminal event after pageshow introduces an unnecessary ordering state machine and leaves old inbound work eligible during suspension. Replacing unconditionally at a paired persisted return after explicit hide suspension gives one bounded ownership transition. Proof deadline extensions, receipt reuse, Extension-driven reconnect, away-document session substitution and general retry/backoff cannot supply the missing Client availability.

Composition regressions must use the actual public Runtime WS implementation over controllable memory sockets with browser event dispatch. They cover both close orders, repeated cycles, fresh new-session matched proof, old receipt/handler/late-result rejection, pending mutation abort, stable Core/registry/producers, reconnect ordering and disposal. Authenticated regressions exercise fresh ticket acquisition and cancellation. These fixtures do not establish real Chrome BFCache acceptance; vinu owns clean installed A06 after the coordinated artifact window.
