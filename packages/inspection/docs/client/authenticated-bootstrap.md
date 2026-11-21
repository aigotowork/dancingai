---
scope: client-authenticated-bootstrap
status: implemented
owner: client
related: ["lifecycle.md", ../src/index.ts, ../../runtime-ws-client/docs/authenticated-runtime.md, ../.controller/requests/REQ-20260914-003-trusted-development-host.md]
last_updated: 2026-09-14
---

# Authenticated Client composition

The accepted [transport contract](../../runtime-ws-client/docs/authenticated-runtime.md) and [Protocol binding](../../protocol/docs/saas-contracts.md#authentication-and-bootstrap) are the upstream authorities. This design adds an explicit asynchronous bootstrap inside the existing synchronous, first-install-wins facade. Omitting authentication preserves local installation and reconnect. An authenticated failure never chooses local mode.

## Public host seam

`InstallDebugToolsOptions.authentication` accepts `ClientRuntimeAuthenticationOptions`: one independently selected `binding: ClientRuntimeBinding` and `acquireTicket(request: ClientRuntimeTicketRequest): Promise<unknown>`. The request contains the copied binding and an `AbortSignal`. All names are exported from `@dancingai/client`. Client passes each result to `prepareRuntimeWsAuthentication` before constructing Core, identity or evidence producers. Hosted use explicitly selects `durable-v1`; an authenticated local host may select `authenticated-v1`. Exact origin must match the installed development Window.

`installDebugTools` returns immediately and claims the singleton before calling the supplier. `ready` is the current bootstrap plus authenticated registration promise; `reconnect()` immediately withdraws the previous connection, requests one fresh ticket and returns the replacement promise. The newest explicit reconnect wins; superseded and disposed attempts reject promptly even if the supplier ignores cancellation. `dispose()` invalidates pending work before cleanup and releases the singleton. No automatic retry, mutation replay, token cache or project-switch option is added. A changed binding requires disposal and a new installation.

The host must keep credentials out of the browser, authenticate its broker endpoint and deliver a short-lived result only to the selected development Document. A shape guard cannot provide that trust. The asynchronous initial boundary must complete before importing application/DevTools React DOM, preserving the existing early React producer requirement. `ready` does not wait for React identity, avoiding a renderer startup deadlock. The host owns a bounded startup failure policy and development-only injection.

## Responsibility skeleton

The [persisted document lifecycle](bfcache-recovery.md) adds one bounded replacement on a paired persisted return. The facade's coordinator cancels pending acquisition before suspension, preserves the retained runtime, and routes restoration through fresh-ticket reconnect. It retains two document lifecycle listeners even after runtime bootstrap failure while the facade remains reconnectable; terminal facade disposal removes them. The generated authenticated Vite entry still terminally disposes on pagehide and therefore does not opt into this restoration behavior.

| Module | Responsibility and dependency direction |
| --- | --- |
| `install-debug-tools.ts` | Public singleton facade, selects local or authenticated installation, releases only its own singleton. |
| `client-install-options.ts` | Public option/instance types, normalized metadata and source handles; no lifecycle ownership. |
| `authenticated-client-lifecycle.ts` | Trusted binding validation, abortable ticket attempts, pending facade and replacement generation; delegates runtime construction after validation. |
| `client-runtime-installation.ts` | Concrete Core/provider composition, immutable project, connection binding/suspension, local reconnect and ordered disposal. |
| `client-authenticated-readiness.ts` | Pure comparison of transport ready session/authority to captured bootstrap and current browser origin. |
| Existing identity, document, session, evidence authorities | Retain separate generations and owner behavior; no shared Client/Content epoch. |

The authenticated facade retains one validated project and installation's React identity across successful same-binding replacement. Any rejected acquisition, construction failure or failed readiness disposes the existing runtime; the facade can request a fresh bootstrap explicitly. A terminal event after readiness suspends the current connection and preserves identity for explicit replacement. Connection suspension withdraws handlers, clears the Core/current session, resets document proof, aborts captured work and removes browser collectors; lightweight visual freshness and identity observation remain installation scoped. Fresh collectors only start after the replacement's authenticated runtime identity is confirmed. A failed authenticated connection is suspended and remains explicitly reconnectable; a readiness mismatch disposes the runtime, preventing reuse of invalid scope. Producer project IDs always come from the preconstruction binding, never appName or a later response.

## Verification and dependencies

Protocol is a satisfied hard edge; the transport Forward Contract permits this isolated implementation alongside Server SQLite work. Focused Client tests cover delayed/rejected/malformed bootstrap, mismatch, cancellation, replacement, original evidence scope, cleanup continuation and all [four proof outcomes](../../extension/.controller/requests/REQ-20260914-004-client-proof-regressions.md). Package tests, typecheck, build, Biome and a root declaration consumer are required. Trusted-host credential protection, installed-browser lifecycle and complete Server acceptance remain downstream gates.

The existing cleanup accumulator in the composition facade uses a short-circuit assignment that can skip later cleanup after the first returned error. Correct it while changing this lifecycle, and verify that a failing cleanup cannot retain collectors or handlers.

Cross-host readiness permits `authenticatedAt` up to Protocol's `AUTHENTICATION_CLOCK_SKEW_MS` (1,000 ms) ahead of the browser clock. This matches Runtime WS handshake validation. Exact scope, original authority timestamps and hard expiry remain unchanged; ticket bootstrap still passes the strict current-ticket guard.
