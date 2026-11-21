---
scope: project-user-documentation
module: runtime-ws-client
status: current
owner: DancingAI maintainers
audience: users-and-integrators
related: ["../README.md", "transport-lifecycle.md", ../../../../v1/dancingai/docs/runtime-architecture/README.md]
last_updated: 2026-09-14
---

# Runtime WS Client：浏览器 WebSocket 连接

`@dancingai/runtime-ws-client` 是开发环境中的浏览器传输适配器。它打开一个 WebSocket，向本地 Server 注册 runtime，分发入站 RPC、发布事件，并在连接终止时清理连接所有工作。

大多数应用应使用 [`client.md`](../../client/docs/usage.md)，由 Client 组合 Runtime Core、React producer 和本包。直接使用适合自定义组合和传输集成测试。

## 安装与调用

```bash
pnpm add -D @dancingai/runtime-ws-client @dancingai/runtime-core
```

```ts
import { ComponentDebugBus } from "@dancingai/runtime-core";
import { connectRuntimeToServer } from "@dancingai/runtime-ws-client";

const bus = new ComponentDebugBus({ appName: "example-app" });
const connection = connectRuntimeToServer({
  url: "ws://localhost:5177/runtime",
  bus,
});

const session = await connection.ready;
const stop = connection.subscribeLifecycle((state) => {
  if (state.state === "closed") invalidateConnectionState();
});
const unregister = connection.registerHandler("example.echo", (params) => params);
connection.sendEvent("example.ready", { sessionId: session.id });

unregister();
stop();
connection.dispose();
```

构造函数会立即打开 socket。每个 connection 代表一个不可复用的 epoch：进入 `closed` 或 `disposed` 后不会自动重新 ready，也不会自动重连；替换连接由 Client 创建新的实例。`sendEvent` 在 ready 前不会排队。

## 能力范围

- runtime.register 握手、session ready/closed/disposed 生命周期观察和幂等 `dispose()`。
- 将保留的组件查询映射到 Runtime Core，将自定义请求映射到注册 handler。
- 出站请求计时器、入站 handler 独立超时、AbortSignal 协作取消和安全失败序列化。
- 事件发布、结构化远端注册错误，以及测试/高级组合使用的 WebSocket 注入端口。

## 边界与限制

Protocol 拥有方法、envelope、校验和错误词汇；Server 拥有 session 签发及请求路由；Runtime Core 拥有组件查询语义；Client 拥有浏览器身份、调度和替换重连。本包不定义 wire DTO，不导入 Server/Client 实现，也不保存跨连接状态。

连接和 handler 只应在开发环境中存在。入站 handler 默认超时为 10 秒，超时会触发 AbortSignal 并返回固定安全失败；handler 应主动响应 `context.signal`。组件查询方法是保留路由，不能被 `registerHandler` 覆盖。生产构建必须遵循 [`vite-plugin.md`](../../vite-plugin/docs/usage.md) 的 production-zero 约束。

## 按需阅读

- [Transport 生命周期与 handler 规则](transport-lifecycle.md)
- [Protocol wire 合约](../../protocol/docs/usage.md)
- [Server 会话与路由](../../../../apps/inspection-server/docs/usage.md)
- [Client 浏览器组合](../../client/docs/usage.md)
- [独立 DevTools 工作流](../../../../apps/inspection-console/docs/standalone-workflow.md)

### Prefix-aware endpoint selection

Pass the full role URL to `connectRuntimeToServer`, for example `wss://service.example/team/tools/inspect/runtime`. Authenticated setup validates that the endpoint is canonical for the selected mount before using the short lived ticket; no root path rewrite or credential fallback occurs.
