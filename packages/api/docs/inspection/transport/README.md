# Inspection browser client transport

`@dancingai/inspection-client-transport` provides the official Inspection contract callers and the shared Protocol WebSocket transport for Inspection Page, Workbench and SDK consumers. `createInspectionClient` binds the existing WS request port; `createInspectionCaller` binds an admitted same-process provider. Both return Protocol's derived `InspectionClient`. The low-level public names remain `createBrowserDevtoolsTransport`, `DevtoolsTransport` and `DevtoolsTransportError`; the host supplies connection and resource lifetime.

```ts
import { createBrowserDevtoolsTransport } from "@dancingai/inspection-client-transport";
const transport = createBrowserDevtoolsTransport({ url: "ws://localhost:5177/client" });
await transport.connect();
// Requests are Protocol-method typed and return unknown; consumers validate DTOs and correlation.
transport.dispose();
```

The host supplies the endpoint, optional socket factory, timeout and independently trusted authentication supplier. Transport owns connection generations, bounded ordered decoding, pending RPC/timers and subscriptions; it never automatically retries commands. Disconnect rejects pending work and withdraws current authority. Terminal disposal is idempotent. Retained records, URL hints and a resolved connect promise do not establish current page identity.

[Contracts](src/contracts.ts), [socket options](src/websocket.ts) and the [authentication/lifecycle contract](docs/authentication.md) own exact semantics. Authenticated Page and other consumers borrow the actual connection authority established by ticket authentication. Contract callers capture that trusted binding before dispatch; transport generations, target checks and authority withdrawal fence response publication. Local project callers supply their admitted scope through `resultContext`. Endpoint discovery, ticket acquisition and host admission stay with the host.

The implementation consumes Inspection Protocol, official oRPC client/server bindings, Zod and shared service-contract metadata as declared in [the manifest](package.json). It opens no listener and supplies no automatic mutation replay.

From `.tools/inspection-development`, use `corepack pnpm --filter @dancingai/inspection-client-transport typecheck` / `build`. Public transport/authentication and contract-caller regressions remain the focused checks; current execution policy and acceptance evidence belong to the authorizing Task.

## 契约调用

`createInspectionClient(transport, options?)` 返回 `@dancingai/protocol` 派生的 `InspectionClient`，复用此 transport 的 WS、票据/会话授权、request IDs 和关闭语义。`createInspectionCaller(provider, options?)` 以同一契约绑定同进程的已授权请求端口。二者借用底层生命周期；宿主自行 connect/disconnect/stop/drain。

`InspectionCallerOptions.resultContext(request)` 在派发前提供可信 project/binding/已授权资产描述。Authenticated wrapper 优先使用实际 connection authority；绝不从 response 获得授权。所有操作都检查 schema 与 request correlation；有副作用的未知结果保留原请求为 `OUTCOME_UNKNOWN`，不自动重放。`subscribeInspectionEvents(transport, listener)` 只交付 native event schema 接受的四种事件。完整操作与输入形态见 [Protocol executable contract](../protocol/docs/executable-contract.md)。

### Mounted endpoint

Authenticated transport accepts a complete WSS endpoint, including a deep native mount such as `wss://service.example/team/tools/inspect/client`. It validates the supplied URL's canonical role path before URL normalization, ticket acquisition or socket creation. Dot segments, encoded dot segments and alternate separators are rejected. It preserves the existing binding, one use ticket, generation, Document, and close semantics. Hosts obtain this endpoint from their trusted service layout; the transport does not discover or rewrite paths.

## Scoped inventory cancellation

`DevtoolsRequestOptions` adds an optional `signal` to `transport.request(request,
options?)`. Only the original strict `get_component_exploration` request with
`params: {kind: "inventory", technical?}` and a canonical nonempty session accepts
it. Other reads, detail, effects and mutations reject signal before sending.
Pre-aborted inventory sends nothing. Unsignalled calls retain their old wire path.

```ts
import { DevtoolsTransportError } from "@dancingai/inspection-client-transport";
import { isComponentExplorationResult, RPC_METHODS } from "@dancingai/protocol";

// Check the actual borrowed port; old structural hosts may ignore a second argument.
if (transport.inventoryCancellation === "scoped-v1") {
  const controller = new AbortController();
  // The owning surface may call controller.abort() when this inventory is obsolete.
  try {
    const value = await transport.request({
      method: RPC_METHODS.getComponentExploration,
      sessionId,
      params: { kind: "inventory" },
    }, { signal: controller.signal });
    if (!isComponentExplorationResult(value, { kind: "inventory" })) {
      throw new Error("Invalid inventory result");
    }
    // Publish only while the original surface/session is still current.
  } catch (error) {
    if (!(error instanceof DevtoolsTransportError) || error.stage !== "cancel") throw error;
    // Local read withdrawn; remote work may still be completing. Do not report drained.
  }
}
```

`inventoryCancellation: "scoped-v1"` promises this port implements the option and
explicit wire extension. It does not negotiate or prove remote Server support.
Wrappers may copy it only when forwarding the original options and scope fences.
A MessagePort/iframe adapter cannot clone `AbortSignal`; an adapter lacking this
path omits the marker and explicitly rejects supplied signals. With no marker,
retain the original unsignalled wait; do not assume a second argument worked.

With signal, this transport sends the explicit Server-owned
`get_cancellable_component_inventory` and a fresh cryptographic request key. Abort
rejects locally with `DevtoolsTransportError` (`REQUEST_TIMEOUT`, provenance
`transport`, stage `cancel`) and attempts one `cancel_component_inventory` carrying
only that connection generation's session, original ID and key. Its acknowledgement
is not exposed as handler completion. Late replies are ignored; settled,
disconnected and disposed calls remove abort listeners. Other calls/socket owners
are unaffected. Abort does not close/reset the shared connection or grant operation
cancellation. No automatic retry or fallback occurs.

Select the matching Server/Protocol extension in the host's public dependency
closure. An old Server's unknown-method or permission refusal is returned as an
ordinary remote rejection; the transport never silently sends an uncancellable
read instead. A local marker alone must not be presented as Server support, and
local rejection must not be presented as proof the Runtime stopped. Server's
`requested` status is cancellation intent only; its original Runtime executor keeps
the active slot until the actual handler settles, including when it ignores abort.
The existing inventory checks stop cooperatively at their next checkpoint and
cannot preempt synchronous work or undo earlier work. This may shorten remaining
obsolete inventory occupancy; it does not reduce fresh proof requirements or
promise a latency budget. See the [canonical wire contract](../protocol/docs/wire-contracts.md#caller-scoped-inventory-cancellation).
