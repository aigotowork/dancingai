---
scope: extension-authenticated-connections
status: owner-implemented-and-built
owner: extension
related: [../AGENTS.md, ../.controller/requests/RESP-20260915-001-extension-origin-supplier.md, "../../../capabilities/inspection/protocol/docs/saas-contracts.md", ../../../capabilities/inspection/vite-plugin/docs/operational-development-host.md]
last_updated: 2026-09-15
---

# Authenticated Extension connections

The Extension owns an explicit connection profile above its existing registered-target runtime. A profile chooses local compatibility or an independently approved authenticated client endpoint/project. Transport authentication authorizes access to that Server scope; every selected-target operation still proves the exact registered Chrome document. There is no foreground-tab fallback or mutation replay.

## Structure and contracts

| Layer / owner | Module | Contract |
| --- | --- | --- |
| Private configuration and status | `common/connection-contracts.ts` | Secret-free local/authenticated profile, connection request/result/status and bounded exact validation. Authenticated profiles capture Server URL, broker URL, profile, project and optional target; actual Extension origin is derived in Worker. |
| Canonical authentication | `background/gateway-auth.ts` | Client binding, cancellable one-use ticket supplier, canonical ticket/auth/discovery guards and endpoint/time policy. No Chrome UI or durable credential ownership. |
| Server transport | `background/gateway.ts` | Existing lazy Gateway extended with explicit authentication. One attempt owns acquisition, socket handshake, authority, deadlines and pending RPCs; connected means authenticated success in this mode. |
| Trusted supplier adapter | `background/ticket-supplier.ts` | Accepted host contract: direct Worker POST with fresh profile-instance UUID, captured binding, cancellation and bounded safe results. No Content or page bridge. |
| Profile lifetime | `background/connection-controller.ts` | Capture explicit configuration; own profile generation and supplier instance; replace/dispose the complete target-runtime graph when profile changes. Distinguish user disconnect from lazy idle. |
| Chrome composition | `background/service-worker.ts` | Authenticate Panel senders before setup actions; route current Content/target work to the current runtime; keep Chrome listeners stable over profile replacement. |
| Panel setup | `sidepanel/connection-controls.ts` | Native DOM form and safe status, explicit connect/disconnect/retry and approval details. Existing target/evidence application remains independently composed. |

Dependency direction is Protocol → private connection contracts/authentication → Gateway/supplier/controller → Chrome and Panel composition. Private messages never carry tickets or bearers. The existing registry/Worker/Review/Content layers do not own authentication DTOs or a second Runtime store.

```ts
type ClientBinding = Extract<SaasBinding, { role: "client" }>;
interface GatewayAuthentication {
  binding: ClientBinding;
  acquireTicket(input: { binding: ClientBinding; signal: AbortSignal }): Promise<ConnectionTicketResult>;
}
// Additive to GatewayOptions; an explicit authenticated failure never selects local mode.
interface AuthenticatedGatewayOptions { authentication: GatewayAuthentication; }
// Secret-free snapshots only; elapsed time and generation are rechecked before use.
interface GatewayAuthority { binding: ClientBinding; authenticatedAt: number; expiresAt: number; }
```

## Profile and target lifecycle

Local compatibility remains the startup default with its accepted loopback `/client` endpoint. Authenticated setup is explicit: the user enters the approved Server and broker URLs, project/profile and optional Runtime target. Worker derives `chrome-extension://<runtime.id>` and creates a fresh in-memory profile-instance UUID. Panel displays that identity for independent host approval. Persisting profiles or grants is outside this first slice; Worker restart requires setup and approval again.

Changing profile, project, endpoint or explicit disconnect disposes Gateway, coordinator and Worker, then creates a fresh empty registry identity. This immediately fences old Panel refs/results, pending ticket acquisition and business operations. Retaining registrations under a different approved Server scope would require an explicit migration policy; the first slice intentionally asks the user to register again. Reconnecting the same still-approved profile uses a fresh ticket/socket and invalidates prior transport authority while retaining same-profile registration/recovery behavior. Idle close remains distinct from unexpected disconnect.

Each connection acquires and validates a ticket before opening the socket, sends `server.authenticate` first, and stays unavailable until correlated authentication succeeds. Authentication must advertise scoped discovery. The Gateway deliberately translates its internal canonical-session discovery port to `server.list_authenticated_sessions`, validates the complete unique bounded wrapper against captured client authority, and only then projects canonical RuntimeSession records for the existing document-proof consumer. It never sends legacy discovery on an authenticated socket or drops foreign/malformed entries to produce partial success.

Acquisition has a finite deadline and cancellation; first-frame authentication uses Protocol's five seconds. Expiry, revoke/server close, malformed or wrong-scope replies and profile replacement withdraw authority before notification and reject pending work. All socket events, decoded results and supplier callbacks are generation fenced. Authentication state never retains ticket-bearing input after the handshake and never logs remote payloads. Reconnect makes one new acquisition attempt and never retries an uncertain mutation.

## Endpoint and supplier policy

Authenticated Server URLs use WSS `/client`, or explicit loopback WS for development, without credentials/query/fragment. Broker URLs use HTTPS or explicit loopback HTTP and the accepted fixed supplier route. Legacy endpoint policy stays loopback-only. Requested optional host permissions must be limited to the exact user-configured Server/broker origins; existing Content injection remains loopback-only. Remote observed-page support is not implied by permitting a hosted Server.

Actual installed Chrome Origin is recorded in the [owned Response](../.controller/requests/RESP-20260915-001-extension-origin-supplier.md). Luze accepted the exact [Protocol origin contract](../../../capabilities/inspection/protocol/.controller/requests/RESP-20260915-002-extension-origin.md) and [host supplier contract](../../../capabilities/inspection/vite-plugin/.controller/requests/RESP-20260915-002-extension-client-broker.md); implementation consumes those contracts. Their emitted artifacts remain integration dependencies. Native null-origin tickets, page-origin substitution, bearer storage, arbitrary page messages and runtime-ticket reuse were rejected because they violate observed source identity or credential custody. Host implementation and remote deployment identity remain owned by their respective modules.

Chrome optional host permission is scheme/hostname scoped and covers ports for that host. The runtime configuration independently enforces the exact approved URL and port. The manifest declares optional HTTPS hosts for explicit user grants, while Content injection stays loopback-only; it adds no blanket active permission or credential storage.

## Verification boundary

Owner tests cover first-frame ordering, complete scoped discovery, wrong binding/role/origin, timeout/expiry/revoke/disconnect, sender validation, endpoint policy and profile/late-result fences. Existing target tests retain document proof and local recovery semantics. Real authenticated Server connection and selected-target operation, the coordinated MV3 build and built Chromium smoke pass; the [Task report](../.controller/reports/server-saas.extension-auth-001.md) owns exact artifacts and evidence limits. Installed authentication is independently assigned and follows Controller consumer release. Native capture authorization remains a separate deferred gate.
