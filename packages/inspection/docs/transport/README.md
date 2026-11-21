---
scope: "module-overview"
module: "runtime-ws-client"
status: "current-phase-1-3"
owner: "runtime-ws-client-maintainers"
audience: "users-and-maintainers"
related:
  - "../docs/architecture.md"
  - "docs/transport-lifecycle.md"
  - "AGENTS.md"
last_updated: "2026-08-09"
---

# `@dancingai/runtime-ws-client`

`@dancingai/runtime-ws-client` is the development-only browser transport adapter for a
DancingAI runtime. It opens one WebSocket, registers the runtime with the local server,
dispatches inbound RPC requests to Runtime Core or registered handlers, publishes
runtime events, and terminates connection-owned work deterministically.

Explicit authenticated mode supports local `authenticated-v1` and hosted `durable-v1` profiles. Read [Authenticated runtime epoch](docs/authenticated-runtime.md) before composing it: obtain a trusted short-lived ticket, validate the expected binding before constructing evidence producers, then pass `authentication` to the connection. Omitting it retains legacy local registration.

Most applications should use [`@dancingai/client`](../client/README.md), which composes
this package with Runtime Core and component identity. Direct use is intended for
composition code, focused integration tests, and advanced runtime adapters. It must
remain behind the project's [development-only boundary](../docs/architecture.md#invariants).

## Boundary

This package owns the browser-side connection, registration, dispatch, response/event
serialization, outbound request timers, and terminal cleanup. It does not own:

- wire methods, envelopes, validation, or error vocabulary, which belong to
  [`@dancingai/protocol`](../protocol/src/index.ts);
- component query behavior, which belongs to
  [`ComponentDebugBus`](../runtime-core/src/index.ts);
- session issuance and request routing, which belong to
  [`@dancingai/server`](../../../apps/inspection-server/README.md);
- browser composition, identity scheduling, or replacement reconnect, which belong to
  [`@dancingai/client`](../client/README.md).

The project-wide topology and dependency direction are authoritative in the
[architecture](../docs/architecture.md). The exact local state, ordering,
failure, cleanup, and extension rules are maintained in
[Transport Lifecycle](docs/transport-lifecycle.md).

```mermaid
flowchart LR
  C[Client composition] -->|bus, registration, readiness| W[Runtime WS client]
  W -->|component queries| R[Runtime Core]
  P[Protocol] -->|wire contracts| W
  W <-->|registration, RPC, events| S[Local server]
```

## Direct Use

```ts
import { ComponentDebugBus } from "@dancingai/runtime-core";
import { connectRuntimeToServer } from "@dancingai/runtime-ws-client";

const bus = new ComponentDebugBus({ appName: "example-app" });
const connection = connectRuntimeToServer({
  url: "ws://localhost:5177/runtime",
  bus,
});

const session = await connection.ready;

const unsubscribeLifecycle = connection.subscribeLifecycle((observation) => {
  if (observation.state === "closed") {
    // Invalidate state that was trusted for this connection epoch.
  }
});

const unregister = connection.registerHandler("example.echo", (params) => params);
connection.sendEvent("example.ready", { sessionId: session.id });

unregister();
unsubscribeLifecycle();
connection.dispose();
```

Construction opens the socket immediately. Consumers must observe `ready` and call
`dispose()` during teardown. `sendEvent` does not queue work before readiness, and the
package does not reconnect automatically. Each returned connection is one stable epoch:
once it reports `closed` or `disposed`, it never becomes ready again. Composition-owned
replacement creates and subscribes to a new connection.

## Public Contract

The export inventory in [`src/index.ts`](src/index.ts) is the declaration source of
truth.

| Export | Responsibility |
| --- | --- |
| `connectRuntimeToServer(options)` | Open one socket and return its connection facade. |
| `RuntimeWsClientOptions` | Supply the endpoint, `ComponentDebugBus`, optional live component readiness, registration metadata, socket factory, outbound timeout, total inbound budget and waiting queue capacity. |
| `RuntimeWsConnection` | Expose `ready`, `sessionId`, lifecycle subscription, handler registration, event publication, and idempotent `dispose`. |
| `prepareRuntimeWsAuthentication(ticket, expectedBinding)` | Validate and freeze trusted broker input before scope-dependent producer construction; it does not authenticate the broker channel. |
| `RuntimeWsAuthentication`, `RuntimeWsAuthenticatedBinding`, `RuntimeWsAuthenticatedState` | Explicit authentication input and ready-only confirmed project/review/profile/expiry authority through `connection.authenticated`. |
| `RuntimeWsLifecycleObservation`, `RuntimeWsLifecycleListener` | Observe copied `ready`, `closed`, and `disposed` connection-epoch transitions without socket internals. |
| `RuntimeRpcHandler` | Handle one custom request with an `AbortSignal` context and return a JSON-safe value, `undefined`, or a promise of either. |
| `RuntimeRpcHandlerContext` | Provide the active inbound request's cooperative cancellation signal. |
| `RuntimeRpcHandlerFailure` | Explicitly mark one Protocol-valid RPC error for intentional handler failure serialization. |
| `ComponentQueryReadinessPort` | Report the live `starting`, `ready`, `unsupported`, or `failed` component-index state. |
| `RpcRemoteError` | Preserve a structured remote registration failure code and optional data. |
| `WebSocketLike`, `WebSocketFactory`, `WebSocketEventLike` | Advanced browser/test injection ports; they are not wire-domain contracts. |

Component-query methods are reserved and cannot be replaced by `registerHandler`.
Custom handlers start in request-arrival order through one bounded executor.
`inboundRequestTimeoutMs` defaults to 10,000 ms, includes parsing and queue waiting, and is independent from outbound `requestTimeoutMs`. `maxInboundQueuedRequests` defaults to 64 waiting requests plus one running handler. Server v5 budgets may shorten the allowance. Timeout/cancellation returns `REQUEST_TIMEOUT` with not-started or unknown execution, aborts the handler context, and retains the running slot until the handler settles; unexpected throws use the fixed internal-error fallback. A handler may throw
`RuntimeRpcHandlerFailure` only for an intentional Protocol-valid failure; its error is
validated at construction and again before serialization. Handlers should observe
`context.signal` when their owned APIs support cancellation. See the [handler
rules](docs/transport-lifecycle.md#custom-handler-boundary) before adding an asynchronous
or mutating handler.

`subscribeLifecycle(listener)` synchronously replays the current stable observation when
one exists. A subscription made while connecting or registering is notified on readiness
or terminal failure. Listener failures are isolated, unsubscribe is idempotent, and
disposal releases all retained lifecycle listeners after publishing `disposed` once. See
the [lifecycle observation contract](docs/transport-lifecycle.md#lifecycle-observations)
for ordering and replacement semantics.

## Verification

Run the smallest check that covers the change, then the package checks before delivery:

```bash
pnpm exec biome check ../../capabilities/inspection/runtime-ws-client
pnpm --filter @dancingai/runtime-ws-client typecheck
pnpm --filter @dancingai/runtime-ws-client test
pnpm --filter @dancingai/runtime-ws-client build
node ../../capabilities/inspection/runtime-ws-client/scripts/check-declarations.mjs
```

Agents changing this module should start with [`AGENTS.md`](AGENTS.md). Mutable task
state and delivery evidence remain in the [local Controller](.controller/README.md).

集成者用法与恢复场景见[使用指南](docs/usage.md)；准确 API 以本页所链接的公开声明为准。

### Mounted Runtime endpoint

Authenticated Runtime connections accept the complete role endpoint, for example `wss://service.example/team/tools/inspect/runtime`. The endpoint path is checked against the canonical native mount before a ticket is used. Runtime identity, registration, Document association, generation, request budgets, cancellation, and terminal close retain their existing contracts.
