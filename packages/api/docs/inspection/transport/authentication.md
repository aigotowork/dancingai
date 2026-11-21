---
scope: devtools-authenticated-transport
status: implemented
owner: inspection-client-transport
related: ["../../protocol/docs/saas-contracts.md", "../src/contracts.ts", "../src/authentication/contracts.ts"]
last_updated: 2026-09-15
---

# Authenticated DevTools transport

The browser transport optionally consumes a trusted, in-memory client ticket supplier. The existing application discovers canonical RuntimeSession records only after the transport publishes authenticated readiness. Protocol owns serialized bindings, handshake and complete discovery; the embedding owns principal verification, approved project/origin/target enrollment and ticket delivery. A shape check cannot establish that trust.

## Structure and public contract

| Module | Responsibility |
| --- | --- |
| `src/authentication/contracts.ts` | Client-only trusted input, cancellable supplier and immutable secret-free ready authority |
| `src/authentication/validation.ts` | Capture trusted input; cancel local acquisition wait and validate broker, handshake, endpoint and time against Protocol |
| `src/message-reader.ts` | Bounded ordered message decoding; cancellation and decode deadline |
| `src/websocket.ts` | Sole connection generation, authentication phase, pending RPC, timers, subscriptions and cleanup owner |
| `src/contracts.ts` | Compatible connection/failure port; optional authentication authority |
| `application/parsers/session.ts` | Validate entire authenticated wrapper against captured authority, then project canonical sessions |
| `application/features/session.ts` | Select discovery method and retain existing freshness/association sequencing |
| `index.ts` | Public exports |

Dependencies run from Protocol into authentication contracts/validation and transport, then application. No new state store, UI, broker HTTP client, evidence model or session identity is introduced. The package root exports `DevtoolsClientBinding`, `DevtoolsTicketRequest`, `DevtoolsAuthenticationOptions`, and `DevtoolsAuthenticatedAuthority`; exact signatures live in the linked source contracts.

`BrowserDevtoolsTransportOptions.authentication` contains independently trusted `binding` and `acquireTicket({binding, signal})`. Capture/freeze binding at construction; each new connection attempt calls the captured supplier once. Repeated `connect()` while connecting joins the same attempt; while connected it is idempotent. Replacement requires explicit disconnect then connect. The supplier must honor cancellation and deliver a fresh one-use `ConnectionTicketResult` for that exact binding. It must not return a long-lived bearer credential. The transport never automatically retries redemption or replays RPC/mutations.

`DevtoolsConnectionSnapshot.authentication` is omitted for legacy local mode, null when explicit authentication has no current authority, and an immutable authority only while connected. Authority contains connection generation, binding, authentication/expiry times and advertised methods; never a ticket. Consumers inspect the current snapshot before use; a previously resolved connect promise or retained authority object is not current permission. Existing status and failure fields remain compatible, with additive authentication failure reasons/stages.

## Lifecycle

1. Create attempt and cancellation/deadline resources before notifying connecting observers.
2. Acquire and validate a fresh ticket before opening a socket. Invalid/expired/wrong-role/profile/project/origin/target results fail closed.
3. Socket open sends `server.authenticate` as the first frame. Keep status connecting; block requests and events. Validate the correlated response against captured input and current time; require the discovery capability.
4. Publish immutable authority and connected status only after success. Clear ticket-bearing state. Use a bounded expiry timer and check wall-clock expiry again before requests, snapshots and delayed message publication.
5. Disconnect, disposal, failure or expiry withdraw authority, abort acquisition/decoding, detach supported listeners, reject pending work, clear timers and reset the ordered queue. Late acquisition, parsing, response and old-generation callbacks cannot publish.

Acquisition/socket-open uses a finite connection deadline; handshake uses Protocol's five-second deadline. Message decoding has a five-second deadline, with at most 128 queued messages, Protocol-sized frames (1,048,576 characters or bytes before decoding), and 128 pending requests. Expiry timers are rearmed in safe JavaScript timer-sized chunks. Socket errors, broker rejection and malformed frames publish fixed safe messages; remote authentication failures retain the validated Protocol code and fixed local rejection reason/message.

Explicit browser authentication requires a non-null exact origin, the canonical projected `/client` role path, no URL credentials/query/fragment, and WSS except explicit HTTP-origin loopback development over WS. The original endpoint string is validated before URL normalization can erase dot segments or alternate separators, and before ticket acquisition or socket creation. The embedding must independently approve the endpoint and ensure the binding origin is the actual browser Document origin; when browser location is available the transport checks it. Legacy URL behavior remains unchanged.

## Discovery and stale work

Authenticated discovery calls `server.list_authenticated_sessions` with `{}`. Validate the complete bounded unique list using the current authority's project/binding before projecting unchanged canonical sessions. Empty is an honest empty list; overflow, foreign scope, malformed entries or missing durable association are errors, never filtered/partial success or local fallback. Existing document-proof consumers retain complete-unique discovery. Selection must still belong to the current ready list before and after asynchronous association; replacement invalidates previous results and queued selection.

## Integration and evidence boundary

The original coordinated window is historical (its former consumer-coordination document is unavailable). Current source ownership and migration authority belong to the [page-host Task](../../../../.controller/tasks/v1-migration/inspection-page-host.md). This document preserves the accepted transport semantics; standalone discovery/application behavior remains a consumer responsibility in V1 DevTools. No authentication behavior changed during extraction.

Source peer tests cover transport/application behavior. The coordinated combined package build, artifact audit and strict built-root declaration checks passed; the task report and durable provenance record the exact source/artifact baseline and authorized audit correction. Trusted operational supplier/setup, real Server enforcement, actual browser lifecycle and Extension adoption remain separate integration gates. This task does not provide credential setup UI or prove those external facts.

## Host adoption

```ts
const transport = createBrowserDevtoolsTransport({
  url: approvedServerClientUrl,
  authentication: {
    binding: approvedBrowserClientBinding,
    acquireTicket: ({ binding, signal }) => trustedEmbedding.issueClientTicket(binding, signal),
  },
});
const application = createDevtoolsApplication(transport);
await application.connect();
const current = transport.getConnectionSnapshot();
if (current.status === "connected" && current.authentication) {
  // Current authority is secret-free; application.getState().sessions carries canonical discovery.
}
// On host teardown, dispose the application before the separately owned transport.
application.dispose();
transport.dispose();
```

The embedding supplies an approved endpoint and actual Document binding, implements principal/session verification and enrollment, and obtains tickets through trusted authorized transport. It must not derive approved project/origin/target from an untrusted ticket response. `application.connect()` follows existing application failure-to-state behavior; callers check the current connection and sessions resource instead of treating promise fulfillment as success. Subscribe through the transport to observe authority withdrawal and safe `failure.authenticationReason`; `DevtoolsTransportError.failure` exposes the same copied failure detail while existing code/provenance/stage properties remain available.

The [gateway Response](../../../../apps/inspection-console/.controller/requests/RESP-20260914-003-saas-client-gateways.md) and [task report](../../../../apps/inspection-console/.controller/reports/server-saas.devtools-auth-001.md) own completed source/package checks, final provenance and outstanding external integration gates.

Cross-host handshake results may lead the local clock by at most Protocol's `AUTHENTICATION_CLOCK_SKEW_MS` (1,000 ms). They must still authenticate within the original ticket redemption window, match the exact independent Client binding, and have an unexpired `expiresAt`; no timestamp or expiry is rewritten. Future/expired ticket bootstrap remains strictly rejected. The Node remote helper waits out small future ticket issuance before delivery, separately from this response check.

### Prefix-aware endpoint selection

The authenticated Client transport accepts a complete canonical role URL, including a deep mount such as `wss://service.example/team/tools/inspect/client`. It validates the role path before requesting a ticket and leaves the existing binding, Origin, one use, generation, Document, and cleanup checks unchanged.

## Inventory withdrawal on a borrowed connection

The [scoped inventory port](../README.md#scoped-inventory-cancellation) retains the
same ticket-derived authority and connection generation. A per-call signal is
limited to strict inventory with the originally admitted session. It does not
replace disconnect/dispose, cancel other owners or supply a Runtime forward ID.
Server rechecks current credentials/target before matching the exact owned pending
read. Signal opt-in uses explicit additive Server methods; a mixed-version refusal
is returned without fallback. The local support marker is not Server negotiation.

Local abort ends only this pending Promise and removes its listener/timer. The
transport attempts one scoped cancel on the captured live socket; no delivery or
handler-settlement proof is inferred from that attempt or its acknowledgement.
Disconnect, replacement, timeout, success/refusal and dispose remove old listeners,
so later abort cannot send onto a replacement connection. Late responses do not
republish withdrawn results. Existing unknown/effect recovery and no-replay rules
are unchanged; cancelling a read does not roll back any already executed work.

## Explicit private-network host admission

Explicit development LAN hosting selects `HostedApiOptions.developmentLan: true` with one existing public portable project and exact private-network origins. Its live Runtime/Client connections use the existing local registration and business RPCs directly. No credential, broker, ticket issuance, authentication handshake or ticket clock validation is involved. The Node host fixes project identity, `/runtime` and `/client` fix roles, and upgrade enforces exact Host/Origin before accepting sockets. Closed sockets immediately lose sessions and presentations. Reconnection creates a fresh session without replaying commands. Ordinary hosted/remote deployments keep the authenticated binding with no automatic LAN fallback.

LAN discovery advertises `inspection.mode: 'local'`; Workbench connects directly. Existing SQLite/foundation and Feedback/Context storage retain the original project, records and request identities. LAN live relay state is scoped to the running process and sockets. Native administrative HTTP still requires its original credentials; it provides no anonymous ticket fallback.
