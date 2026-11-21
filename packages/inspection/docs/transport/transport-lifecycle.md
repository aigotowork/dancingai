---
scope: "runtime-ws-client-transport-lifecycle"
status: "current"
owner: "runtime-ws-client-maintainers"
audience: "maintainers"
related:
  - "../README.md"
  - "../../docs/architecture.md"
  - "../../protocol/src/index.ts"
  - "../../runtime-core/src/index.ts"
last_updated: "2026-09-14"
---

# Transport Lifecycle

This document is the stable authority for Runtime WS Client connection, dispatch,
failure, cleanup, and extension behavior. Protocol remains authoritative for wire
methods, envelopes, error codes, and validation. Runtime Core remains authoritative for
component query semantics. Mutable delivery state and review findings remain in the
[local Controller](../.controller/README.md).

## Responsibility Model

```mermaid
flowchart LR
  API[Public connection facade] --> CONN[Connection state machine]
  CONN --> WS[Browser WebSocket]
  CONN --> OBS[Lifecycle observers]
  CONN --> EXEC[Inbound request executor]
  EXEC --> DISP[Request dispatcher]
  DISP --> CQ[Component query adapter]
  DISP --> CUSTOM[Custom handler registry]
  CQ --> CORE[ComponentDebugBus]
  P[Protocol] -->|envelopes, methods, guards| CONN
  P --> CQ
```

| Responsibility | Local owner | Boundary |
| --- | --- | --- |
| Socket and registration state | `connection/runtime-ws-connection.ts` | Does not allocate sessions or route other clients. |
| Lifecycle observation | `connection/lifecycle-observers.ts` | Owns listener retention, replay, and ordered delivery; cannot change connection state or access the socket. |
| Pending outbound requests | `connection/runtime-ws-connection.ts` | Timers cover this connection's outbound requests only. |
| Inbound execution | `request/inbound-request-executor.ts` | Serializes start order, owns one active timer and abort signal, and never writes to a socket. |
| Reserved and custom dispatch | `request/runtime-handlers.ts` | Does not define Protocol methods. |
| Component query adaptation | `request/component-query-adapter.ts` | Does not own Runtime Core storage or Client identity. |
| Public types and facade | `contracts.ts`, `index.ts` | Does not expose Server implementation types. |
| Authenticated bootstrap and result policy | `connection/runtime-authentication.ts` | Protocol guards validate captured authority; Client and host own trusted delivery and producer construction. |

## Connection And Registration

Construction validates timeouts, captures registration metadata and any explicit authentication input before creating the socket, installs listeners, and returns immediately. Without `authentication`, opening sends legacy Protocol-versioned `runtime.register`. With `authentication`, the first frame is `server.authenticate`; its correlated result must succeed before `runtime.register_authenticated`. Only validated registration moves the connection to `ready` and exposes `sessionId`. The [authenticated epoch model](authenticated-runtime.md) owns the additional bootstrap, profile, deadline/expiry and Client adoption rules.

```mermaid
stateDiagram-v2
  [*] --> connecting
  connecting --> registering: socket opens
  registering --> ready: valid registration response
  connecting --> closed: close or error
  registering --> closed: close, error, timeout, or invalid response
  ready --> closed: close, error, or send failure
  connecting --> disposed: dispose
  registering --> disposed: dispose
  ready --> disposed: dispose
```

Optional `expectedProjectId` asserts the Server-returned project before publishing readiness or session ID. A mismatch closes the connection and rejects readiness; the option does not alter registration bytes or grant authority.

`ready` settles once. It resolves with the accepted session or rejects with the first
terminal registration/connection failure. A structured remote registration failure is
reported as `RpcRemoteError`. The public session is cleared on close or disposal.

Each outbound request owns one pending-map entry and one timer. A matching response,
timeout, failed send, close, error, or disposal removes the entry before settlement.
`requestTimeoutMs` currently applies to these outbound requests, including
registration. `inboundRequestTimeoutMs` independently bounds total inbound request
execution and defaults to 10,000 ms.

There is no automatic retry, backoff, heartbeat, or event queue. Client's
[`reconnect()`](../../client/docs/lifecycle.md#reconnect) disposes one
connection and creates another; it is composition-owned replacement, not a transition
inside this state machine.

### Lifecycle Observations

Each `RuntimeWsConnection` facade is one stable connection epoch. Its internal state may
move through `connecting`, `authenticating` and `registering`, but the public lifecycle subscription emits
only copied, frozen observations that a composition consumer can act on:

| Observation | Meaning | Public data |
| --- | --- | --- |
| `ready` | A valid server-issued session is installed for this epoch. | Current `sessionId`; authenticated mode additionally exposes frozen `authenticated` binding/time metadata. |
| `closed` | Registration or transport failed, the server closed the socket, or a send failed. This epoch cannot become ready again. | No error or socket internals. |
| `disposed` | The owner explicitly ended the facade, either directly or after `closed`. | No session or socket internals. |

The connection delegates observation to one private `ConnectionLifecycleObservers` instance. Its `publish` and `subscribe` methods share the notification queue, delivery version, and subscriber set; the connection remains the sole transition and cleanup authority.

`subscribeLifecycle(listener)` behaves as follows:

- subscribing while connecting or registering retains the listener without emitting a
  speculative state; the first observation is `ready`, `closed`, or `disposed`;
- subscribing after a stable observation synchronously replays its current copied value,
  so a consumer cannot miss readiness or a terminal transition between construction and
  subscription;
- each transition is delivered at most once to each active subscription, in transition
  order; a connection emits `ready` at most once, `closed` at most once, and `disposed` at
  most once;
- unsubscribe is synchronous and idempotent; a removed listener receives no later
  transition;
- listener exceptions are isolated, and subscription/unsubscription/disposal performed
  from a listener cannot corrupt or reorder the transition queue;
- `disposed` is delivered after connection-owned cleanup and then all retained lifecycle
  listeners are released. A later subscription receives one synchronous `disposed` replay
  but is not retained.

The state machine installs or clears `sessionId`, settles connection-owned pending work,
and releases component-query readiness before publishing the corresponding observation.
When a failure path owns socket closure, it also attempts that close before publication.
Thus a `closed` or `disposed` listener never observes a stale session binding.

Replacement reconnect remains composition-owned: dispose or unsubscribe from the old
facade and subscribe to the newly constructed facade. No observation from an old epoch is
replayed as readiness for its replacement, and this package does not create, back off, or
heartbeat replacement sockets.

## Inbound Message And Dispatch Order

The connection owns an arrival-ordered parse queue with one async drain. It records monotonic and Unix arrival timestamps before conversion. At most `maxInboundQueuedRequests + 1` raw payloads may wait; overflow closes the connection, and terminal cleanup discards queued payloads even if the active Blob conversion is still pending:

1. Convert the message payload to text and parse it with Protocol validation.
2. Match responses by request ID and settle the corresponding outbound pending entry
   immediately.
3. Validate and apply `runtime.cancel_request` control immediately, outside handler execution.
4. Reject requests without the v5 budget; otherwise enqueue without awaiting handler completion.

Authenticated mode rejects pre-ready inbound requests/events and malformed or uncorrelated handshake responses terminally. No runtime handler executes or publishes before both handshake stages succeed. Legacy local dispatch rules remain supported. Each async conversion and handler publication rechecks the connection epoch and authenticated expiry.

One connection-created `InboundRequestExecutor` starts handlers serially. `maxInboundQueuedRequests` defaults to 64 waiting requests, excluding one actual running handler. Overflow returns `RESOURCE_LIMIT` with `data.execution: "not-started"`. A request's timer begins at socket receipt: parsing, queue waiting and handler execution all consume the smaller of the local timeout, Server duration and remaining absolute budget. Admission, dispatch and completion recheck the deadline; an expired undispatched handler is never called. `{ signal }` remains the cooperative cancellation context.

Expiry or cancellation settles the request once with `REQUEST_TIMEOUT`, `data.reason: "expired" | "cancelled"` and `data.execution: "not-started" | "unknown"`. `not-started` proves this executor never dispatched; `unknown` means execution began and its result is unavailable. Cancellation cannot roll back effects. An abort-ignoring handler retains the execution slot until its promise actually settles; subsequent queued requests expire or are rejected by capacity, so repeated batches cannot start unbounded concurrent work. Late success/error cannot send another response. Close/disposal aborts the active signal, drops queued work, clears timers and suppresses every late result.

Protocol owns [budget validation, cancellation shape, clocks and v5 compatibility](../../protocol/docs/wire-contracts.md#request-budgets-and-cancellation). Absolute expiry assumes sufficiently synchronized Unix clocks; local monotonic elapsed time prevents wall-clock rollback from extending an admitted request. Network delay, skew and a blocked event loop cannot provide simultaneous remote cancellation. Missing v5 budgets return `INVALID_MESSAGE` with `execution: "not-started"`; there is no silent old-peer fallback or automatic replay.

### Component Query Boundary

The optional `get_component_inventory_observation` method uses a separately composed
Client custom handler. Its native Protocol request validator runs before that handler;
its complete v1 envelope and original observationId are validated before success.
Bad params return INVALID_PARAMS without calling the producer, while malformed,
legacy or uncorrelated results return bounded INTERNAL_ERROR. No default handler or
capability is installed by this transport. Explicit handler failures and the original
executor's budget/abort/epoch/late-result rules remain unchanged. See the
[candidate observation contract](../../protocol/docs/wire-contracts.md#inventory-candidate-observation-v1).
This route does not enter the Core component-query adapter or change old inventory,
Hook, operation or screenshot semantics.

The component-query set and request/result guards are owned by
[`@dancingai/protocol`](../../protocol/src/component/query.ts). Those methods are
reserved: `registerHandler` cannot override them.

The adapter order is fixed:

1. Validate method-specific params.
2. Read the live readiness port once.
3. If ready, call the matching synchronous `ComponentDebugBus` query.
4. Project the Core result into the Protocol DTO and validate it before success.

An absent readiness port means ready for compatibility. A present port must return one
of `starting`, `ready`, `unsupported`, or `failed`; a throw or another value becomes a
bounded internal failure and Core is not called. Invalid params are rejected before
readiness is observed. Close and disposal release only the connection's reference to
the port; Client retains identity ownership.

Protocol owns readiness and component-not-found error codes and data. Do not repeat or
extend that vocabulary in this package; route a Protocol Request instead.

### Custom Handler Boundary

`registerHandler(method, handler)` installs one handler in the custom registry. A later
registration for the same method replaces it. The returned cleanup function removes
the handler only if that same handler is still current. `get_runtime_info` is installed
through this registry; component-query methods bypass it through reserved dispatch.

A handler receives untrusted `unknown` params and a `RuntimeRpcHandlerContext` containing
an `AbortSignal`. It must validate its method contract and should pass the signal to a
cancellable API it owns. It may return `undefined` for an empty success or a JSON-safe
value. A non-JSON-safe result becomes `INTERNAL_ERROR`.

The executor gives a promise-returning handler a bounded deadline, cooperative
cancellation, and no late-write authority. Unexpected throws/rejections become the fixed `INTERNAL_ERROR` response with `"Runtime handler failed"`;
arbitrary thrown text never crosses the socket.

An intentional domain failure must be thrown as `RuntimeRpcHandlerFailure` constructed
from a Protocol-valid `RpcError`. Runtime WS validates and snapshots that error at
construction, authenticates the instance through private package state, and validates it
again immediately before response construction. Only then are its code, bounded message,
and optional JSON-safe data preserved. Forged instances and invalid errors use the fixed
safe fallback. Cancellation cannot roll back an ignored handler side effect, so mutating
handlers must define their own idempotency and cancellation semantics.

## Events

Optional local-only `presence()` supplies the [RuntimePresence](../../protocol/src/transport/runtime-presence.ts) projection. After registration acknowledgment this connection observes it once per second and emits `runtime.presence` only when the bounded JSON projection changes. It never collects components/state/screenshots, queues stale metadata, or infers online state from metadata. Terminal cleanup clears the observation timer. Authentication rejects this option rather than changing its original wire policy; Client's local project owner supplies it only for explicit local project integration.

`sendEvent(event, payload)` publishes only in `ready`. Calls made while connecting,
registering, closed, or disposed are dropped and are not queued. A supplied payload
must be Protocol `JsonValue`; invalid payloads throw `TypeError`. The current session ID
is attached while available. A synchronous socket send failure terminally closes the
connection.

Event names and payloads are wire contracts. Add or change them in Protocol first, then
consume the accepted contract here.

## Failure And Cleanup

| Trigger | Observable result | Cleanup |
| --- | --- | --- |
| Invalid timeout or socket construction | `connectRuntimeToServer` throws synchronously. | No live connection facade is returned. |
| Registration timeout or remote failure | `ready` rejects; remote Protocol failures use `RpcRemoteError`; lifecycle reports `closed` once. | Pending registration is removed and the connection closes before lifecycle publication. |
| Invalid session response | `ready` rejects; lifecycle reports `closed` once. | Session stays absent and the socket closes before lifecycle publication. |
| Socket close or error | Unsettled `ready` and all pending requests reject; lifecycle reports `closed` once. | Session clears and component readiness is released before lifecycle publication. |
| Invalid inbound message | A Protocol failure is sent when the socket remains writable. | The connection otherwise remains active. |
| Explicit validated handler failure | The declared Protocol code/message/data are serialized once. | The connection remains active if sending succeeds. |
| Unexpected handler failure | One fixed `INTERNAL_ERROR` response is sent while still active. | The actual handler has settled and its execution slot is released. |
| Inbound expiry/cancellation | One `REQUEST_TIMEOUT` response distinguishes not-started from unknown execution. | Queued entries are removed; dispatched work is aborted but retains its slot until actual settlement. |
| Send failure | The active operation fails or is dropped according to its API; lifecycle reports `closed` once. | Connection closes; pending work rejects and session clears before lifecycle publication. |
| `dispose()` | Unsettled `ready` and pending work reject with a disposal error; lifecycle reports `disposed` once. | Idempotently clears session, releases readiness, closes once with a normal code when still active, publishes, and releases lifecycle listeners. |

Terminal cleanup settles connection-owned pending requests, disposes the inbound executor,
clears the custom handler registry and queued payloads, releases the adapter's Core/readiness references and authentication timers/authority, and prevents later envelope writes. It cooperatively aborts active custom handler work but
cannot roll back a handler that ignores its signal. `dispose()` after an already closed
connection remains safe, does not close the socket again, and publishes the distinct
`disposed` transition after the earlier once-only `closed` transition.

## Extension Rules

| Extension | Required route |
| --- | --- |
| New wire method, event, payload, validation, or error | Protocol owns the contract; obtain an accepted owner change before transport code. |
| New component query | Add Protocol guards and a Runtime Core capability, then extend the reserved adapter without exposing Client identity internals. |
| New custom runtime capability | Prefer a typed local adapter that validates params/results; register it through the facade only after execution and safety policy is defined. |
| Server routing or session behavior | Change Server, not this package. |
| Browser composition or replacement reconnect | Change Client, not this package. |
| Automatic reconnect or heartbeat | Treat as an explicit transport feature with state, timer, cleanup, and integration tests; do not add it incidentally. |
| Test socket | Use `WebSocketFactory`/`WebSocketLike`; do not make test adapters part of the wire domain. |

Keep dependencies directed from this package to public `protocol`, `runtime-core`, and
`shared` facades. Cross-module needs go through the module
[Controller request route](../.controller/requests/README.md).

## Verification Evidence

The focused suites cover registration, session validation, outbound timeout,
structured failures, component readiness/projection, events, lifecycle replay,
unsubscribe, listener isolation/reentrancy, close/send failure, and idempotent disposal.
Use the package scripts as the current verification entry points:

```bash
pnpm --filter @dancingai/runtime-ws-client test
pnpm --filter @dancingai/runtime-ws-client typecheck
pnpm --filter @dancingai/runtime-ws-client build
pnpm exec biome check packages/runtime-ws-client
```
