---
scope: runtime-ws-authentication
status: implemented
owner: runtime-ws-client
related: ["transport-lifecycle.md", ../src/contracts.ts, "../../protocol/docs/saas-contracts.md", ../.controller/requests/RESP-20260914-002-saas-runtime-bootstrap.md]
last_updated: 2026-09-14
---

# Authenticated runtime epoch

The [Protocol owner contract](../../protocol/docs/saas-contracts.md#authentication-and-bootstrap) is the wire authority. This package adds an explicit authenticated mode to the existing single connection epoch. Omitted `authentication` preserves legacy local registration. A provided value must validate; unknown profiles and invalid input never fall back. Hosted composition selects `durable-v1`; explicitly authenticated local composition may select `authenticated-v1`.

## Structure and contracts

| Layer | Owner | Responsibility |
| --- | --- | --- |
| Root facade | `index.ts`, `contracts.ts` | Add authentication input, frozen ready authority, bootstrap helper; preserve `ready: Promise<RuntimeSession>` and existing observations. |
| Authentication policy | `connection/runtime-authentication.ts` | Validate/snapshot trusted bootstrap against expected binding; validate authentication timing/capability and registration against captured authority using Protocol guards. No socket, timers, Core construction or persistent credential state. |
| Connection epoch | `connection/runtime-ws-connection.ts` | Own connecting/authenticating/registering/ready/terminal state, first frame, pending correlation/deadlines, connection expiry and terminal cleanup. |
| Runtime execution | Existing executor, registry and component adapter | Execute only after authenticated readiness; abort/drain/release on terminal transition. |
| Composition outside this package | Client and trusted development host | Obtain fresh in-memory tickets, construct producers with verified project, bind original runtime identity after readiness, replace/dispose epochs. |

Exact public signatures are in [contracts](../src/contracts.ts) and the root-exported [bootstrap helper](../src/connection/runtime-authentication.ts). `prepareRuntimeWsAuthentication(ticket: unknown, expectedBinding: RuntimeWsAuthenticatedBinding): RuntimeWsAuthentication` returns a copied, frozen input after shape, expected role/profile/project/review/origin and ticket-time checks. It must receive data from a trusted broker; the helper cannot establish trust in the delivery channel. `RuntimeWsClientOptions.authentication` carries that input. `connection.authenticated` and authenticated `ready` observations expose frozen `{binding, authenticatedAt, expiresAt}` only after registration succeeds; they contain no ticket. `connection.ready` retains the existing session result.

## Handshake and lifecycle

```mermaid
stateDiagram-v2
  [*] --> connecting: validate and snapshot bootstrap
  connecting --> authenticating: first frame server.authenticate
  authenticating --> registering: correlated valid auth result
  registering --> ready: correlated matching register_authenticated result
  connecting --> closed: ticket expiry / open deadline
  authenticating --> closed: deadline / invalid response
  registering --> closed: deadline / binding mismatch
  ready --> closed: expiry / close / revoke / send failure
  closed --> disposed: owner disposal
```

Socket construction happens only after authenticated bootstrap and registration metadata validation. Waiting for open is bounded by the earlier of ticket expiry and the Protocol authentication deadline. Opening rechecks the ticket and sends authentication synchronously as the first frame. Authentication response is bounded by the smaller of request timeout and Protocol authentication deadline; registration has its own request deadline. Correlated Protocol response validation precedes any state change. Authentication time must fall in the original ticket redemption window and may lead the local clock by at most Protocol’s `AUTHENTICATION_CLOCK_SKEW_MS` (1,000 ms); connection expiry remains a hard current-time cutoff. Original timestamps are retained, not rewritten. Strict current-ticket bootstrap and exact scope checks are unchanged. Registration must preserve captured binding and appName/route/url metadata; projectId comes from the binding and may differ from appName.

Before authenticated readiness, inbound requests/events or malformed/uncorrelated responses terminate the epoch without handler execution or response publication. Local handlers may be installed during startup, but are inactive. Local events before readiness are dropped. Neither requests nor mutations are buffered for replacement. After readiness, existing handler cancellation, document proof and reserved component behavior remain intact. Expiry is checked on ingress/egress as well as by a timer so delayed browser timers cannot authorize stale publication.

All terminal paths clear the auth/open/expiry and pending timers, captured bootstrap, current session/authority, custom registry, component readiness and inbound executor before lifecycle notification. Async parsing and handlers recheck the epoch after suspension. Late results cannot restore readiness or write to the socket. Disposal stays idempotent. Server owns atomic ticket redemption/replay prevention, revocation and project/review authorization; a Server close ends the local epoch. There is no local reconnect manager or ticket cache.

Ready authority getters and lifecycle subscription also check wall-clock expiry before returning/replaying authority. Connection lifetimes longer than the browser timer maximum are re-armed in bounded chunks. Expiry does not make the already-settled `ready` promise reject; consumers must observe lifecycle to invalidate earlier results. Validation assumes a trustworthy local clock consistent within the documented authentication skew bound; future ticket issuance still fails closed and future authentication beyond that bound is rejected.

## Client adoption and forward edge

1. Through a trusted development host, obtain one HTTP ticket result for an independently selected runtime binding; keep long-lived bearer credentials at the host. Call the helper before constructing Core or evidence producers.
2. Construct scope-dependent producers with `authentication.binding.projectId`, regardless of appName. Pass the same immutable authentication input to transport; do not infer expected authority from a WS response.
3. Await `ready` and validate `session.projectId` against the captured project. Use `connection.authenticated` for confirmed review/profile authority. Bind the returned ephemeral runtime ID to the existing Client evidence/document lifecycle before enabling capture. This transport cannot inspect already-constructed Core project state or rewrite its evidence.
4. On failure, mismatch, expiry, close or disposal, release scope-dependent producers, captures and handlers through Client lifecycle ownership. Reconnect obtains a fresh ticket and facade, resets proof/capture state and preserves only an explicitly authorized durable review association. Never replay a pending mutation or reuse a failed/lost redemption.

The satisfied hard edge is accepted Protocol P01/P03. Server SQLite work is independent. Client construction/disposal and trusted host brokerage remain downstream work through the [owner Response](../.controller/requests/RESP-20260914-002-saas-runtime-bootstrap.md). Transport fixtures cannot prove credential security, installed-browser isolation, persistent review behavior or production-zero composition.

## Verification

`test/runtime-authentication.test.ts` uses the public facade and shared memory socket to cover trusted bootstrap, both profiles, different project/app names, metadata correlation, pre-ready traffic rejection, deadlines, expiry, cleanup, late parsing and replacement. `test/declaration-consumer.ts` is compiled against built package-root declarations with strict NodeNext and both exact-optional modes by `node packages/runtime-ws-client/scripts/check-declarations.mjs`. The existing package suites preserve legacy dispatch/readiness/document and handler behavior. See the [task report](../.controller/reports/server-saas.runtime-auth-001.md) for exact executed checks and limitations.
