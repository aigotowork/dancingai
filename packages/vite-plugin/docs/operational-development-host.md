---
scope: operational-development-host
status: implemented
owner: vite-plugin
related: ["trusted-development-host.md", "../../../../.tools/inspection-development/examples/saas-host/README.md", "../../client-transport/docs/authentication.md"]
last_updated: 2026-09-15
---

# Operational development host

## Structure and dependencies

Protocol and the accepted built Node/SQLite Server are hard dependencies. Client readiness and DevTools authentication are accepted consumer contracts. Server hosted-operation work proceeds independently. Dependency installation and Vite artifact publication require luze's coordinated window; installed browser acceptance remains independent.

| Layer | Public boundary | Owner implementation |
| --- | --- | --- |
| Vite Node issuer | `createServerTicketIssuer({serverOrigin, credential, allowLoopbackHttp?, deadlineMs?})` returns `({binding, signal}) => Promise<ConnectionTicketResult>` | Exact Protocol HTTP route, captured Node bearer, bounded correlated response, no redirects/retries/cache; existing runtime/client bindings. |
| Vite client broker | `createTrustedClientBroker({binding, authorizeDocument, issueTicket, deadlineMs?, maxConcurrent?})` returns Connect `middleware` and terminal `dispose` | Same-origin `/__dancingai/client-ticket`; shares runtime enforcement with a distinct client binding and approval. |
| Reference authority | Separate terminal session and Document approval | `examples/saas-host/host/authority.mjs`; private cookie, pending candidates, exact immutable bindings, expiry/revocation and finite capacity. |
| Reference composition | SQLite Server + Vite + terminal commands | `examples/saas-host/host/main.mjs`; public Server provisioning, real HTTP ticket issuance, separate runtime/viewer credentials. |
| Browser consumer | Approved endpoint/binding and cancellable supplier | Trusted same-origin host module; consumer owns transport, UI, target permission and disposal. |

## Principal, session and Document lifecycle

This is local OS-operator pairing, not an account service. The reference listens only on fixed `127.0.0.1` ports (host 43921, Server 5818). The trusted principal is the OS user running the process. At `/__host`, the browser requests a pending session, receives a random HttpOnly/SameSite=Strict cookie and displays a separate non-secret challenge. Only `approve-session <challenge>` in the trusted terminal authenticates that session as the operator. Compare the browser challenge before approval. Pending cookies and browser-submitted selectors confer no authority.

After session approval, open `/` for the runtime or the host client entry. Each entry creates a fresh in-memory Document selector. Its broker request creates only a bounded pending approval; the terminal shows principal, role, exact Document ID and configured project/review/origin/target. `approve-document <document-id>` approves that exact pending tuple after comparison with the browser request header. Runtime/client approvals remain separate. Pending requests fit the existing maximum 15-second acquisition deadline; timeout requires reload and approval of the new generation. New documents and entry replacements never inherit grants.

Each acquisition verifies protected session, principal, exact tuple, expiry and revocation before issuance and before delivery. Sessions and pending/approved documents have finite lifetimes/capacity. Logout/revoke invalidates host approvals immediately and revokes the reference's Server credentials, withdrawing active sockets as well as future tickets. This small reference permits one active operator session; revocation conservatively invalidates all of its sockets. Restart/re-enrollment requires new credentials and approvals. Hostile same-origin JavaScript, compromised plugins/extensions, trusted-process/OS compromise and proxy identity substitution are outside this boundary.

## Consumer supplier contract

The trusted embedding supplies `{url, authentication: {binding, acquireTicket}}`, structurally using the existing `DevtoolsAuthenticationOptions`. The immutable binding is independently configured `role: "client"`, `profile: "durable-v1"`, exact actual HTTP(S) Document origin and project, optionally a separately approved `targetSessionId`. It never contains a review. The default endpoint is `ws://127.0.0.1:5818/client`; a remote embedding must independently approve WSS `/client`. URLs contain no credentials/query/fragment. Runtime grants confer no client authority.

Each `acquireTicket({binding, signal})` performs one POST to `/__dancingai/client-ticket` with body `{}`, `Content-Type: application/json`, `X-DancingAI-Document: <generation selector>`, and fetch options `mode: "same-origin", credentials: "same-origin", redirect: "error", cache: "no-store"`. Authority comes from configured binding and approved session state. The unwrapped Protocol `ConnectionTicketResult` is capped at 8 KiB and validated for captured binding/current 30-second redemption window. Tickets remain in the current in-memory attempt; no retry, replay, durable browser credential or fallback.

The host owns session/CSRF handling and exact Host/Origin/Fetch Metadata validation, no-store output, cancellation and final authorization checks. It grants no CORS. Consumers abort acquisition and dispose application before transport on pagehide/replacement/logout; Server credential revocation withdraws current sockets. Late results cannot restore authority. Vite generated authenticated pagehide disposal is terminal, including bfcache; reload/reapproval is required. The separate Client facade restoration does not override this entry policy.

## Grants and operation

Hosted `durable-v1` uses SQLite and a Server-allocated project ID different from `appName`. Runtime receives Server's `runtime` preset. Read-only Console receives `viewer` (`history:read` and `runtime:inspect`, owned by Server), with no review/target restriction by default. Existing no-live Protocol list/get/issues/trace/timeline methods preserve original runtime identity. Live mutation needs separately approved stronger credentials. Node operator/project secrets are never printed, placed in Vite-exposed env, URLs, source, or browser storage.

The [example](../../../../.tools/inspection-development/examples/saas-host/README.md) provides executable provisioning/start/stop/restart and disposable retained-history setup; the [final report](../.controller/reports/server-saas.operational-host-001.md) records the real Node HTTP/WS/SQLite flow. Production emits only the business app entry with no host authority or debug runtime. External deployment, TLS termination and remote identity are outside this loopback reference.

## Extension owner edge

The [measured installed Origin](../../extension/.controller/requests/RESP-20260915-001-extension-origin-supplier.md) and [accepted separate Extension supplier](../.controller/requests/RESP-20260915-002-extension-client-broker.md) establish the exact endpoint, independent instance approval, credentials and revocation. The [Protocol contract](../../protocol/.controller/requests/RESP-20260915-002-extension-origin.md) represents canonical client-only Chrome origins; the accepted Server checks its explicit allowlist and exact received Origin at redemption. Neither page-origin substitution nor native-null fallback is permitted. The combined host integration passes with a Node peer on these coherent artifacts; actual installed consumer permission/Document proof remains with the Extension owner and verifier.

For reusable private-file setup and per-role local Document approval without application-authored callbacks, use the [remote development helper](remote-development.md). Page tools select a distinct `editor` credential instead of the read-only Console's `viewer` credential. The helper reuses this issuer/broker and does not change Server permission meanings.
