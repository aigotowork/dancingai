---
scope: project-user-documentation
status: draft
owner: DancingAI maintainers
related:
  - "../README.md"
  - "lifecycle.md"
  - ../../docs/architecture.md
  - ../../../../.tools/inspection-development/docs/getting-started.md
last_updated: 2026-09-14
---

# `@dancingai/client`：浏览器运行时接入

`@dancingai/client` 是应用浏览器端的组合根。它在开发环境创建 Runtime Core、React 身份采集、按需证据提供器和 Runtime WebSocket 连接，再把浏览器会话交给本地 [Server](../../../../apps/inspection-server/docs/usage.md)。导入包本身没有副作用；只有调用 `installDebugTools()` 才会安装和连接。

大多数 Vite 应用应使用 [`@dancingai/vite-plugin`](../../vite-plugin/docs/usage.md)，由插件生成一次安装调用。只有需要自定义构建入口、非 Vite 开发壳或测试夹具时，才直接调用 Client。

## 最短接入

先启动本地 Server（见 [Server 启动](../../../../apps/inspection-server/docs/usage.md#启动本地服务)），再在开发入口调用 Client：

```ts
import { installDebugTools } from "@dancingai/client";

const debugTools = installDebugTools({
  serverUrl: "ws://127.0.0.1:5177/runtime",
  appName: "checkout",
});

debugTools.ready.catch((error) => {
  console.warn("DancingAI runtime is unavailable", error);
});

// HMR 或页面终止时调用；重复调用是安全的。
if (import.meta.hot) {
  import.meta.hot.dispose(() => debugTools.dispose());
}
```

`serverUrl` 必须是绝对的 `ws:` 或 `wss:` 地址，默认值为 `ws://localhost:5177/runtime`。`appName`、`route` 和 `url` 未提供时从当前页面推导。安装返回后可用 `ready` 等待传输注册，但传输就绪与 React 组件身份就绪是两条独立生命周期。

## 身份与连接生命周期

当 Vite 插件提供 `definitionSource` 时，Client 会等待一次完整定义快照，安装 React 身份生产器并提交有界组件索引；未提供定义源时，身份状态为 `disabled`，仍可建立基础 Runtime 连接。

```ts
const installation = installDebugTools({ definitionSource, serverUrl });

const [transport, identity] = await Promise.all([
  installation.ready,
  installation.identityReady,
]);
console.log(transport, identity); // identity: committed | disabled | unsupported | failed
```

运行期间，`reconnect()` 只替换当前 WebSocket，会保留已提交的身份索引和提供器；它适合 Server 重启或网络恢复。`dispose()` 是终止操作：取消未完成身份工作、关闭连接、清理 Core 和 Overlay，并释放单例。重复安装返回第一次安装的实例，后续选项不会覆盖它；只有 `dispose()` 后才能重新安装。

```ts
await installation.ready;
await installation.reconnect();
installation.dispose();
```

连接拓扑和请求转发顺序见 [项目架构](../../docs/architecture.md#communication-flow)；完整状态、失败和清理规则见 [Client Lifecycle](lifecycle.md)。

## 可选能力

所有可选输入都应是开发环境中的显式、有限快照：

- `definitionSource` 与 `hookSourceMapLookup` 启用组件和 Hook 查询；插件会自动提供这两个来源。
- `adapterContext` 或 `adapterContextSource` 提供应用声明的公开状态 API 和版本。两者互斥，Client 不接触私有 store 或组件闭包。
- `styleHintSource` 提供 Vite 生成的静态样式来源；它只在请求时读取。
- `screenshotProviderSource` 是应用自带的截图提供器，可选 `screenshotHost` 注册；没有提供器时截图能力保持不可用，不会自动启动浏览器。

页面工具桥接使用 origin-local `localStorage` 持久化 `dancingai` 页面工具偏好。`?dancingai=true` 启用并保存，`?dancingai=false` 禁用并保存；普通查询组合会读取已有偏好，重复 true/false 时 false 优先：

```ts
const host = installation.openReviewPageHost({
  search: globalThis.location.search,
  mount(bridge) {
    return mountCompactReviewControl(bridge);
  },
});

// host?.close() 会先释放交互租约，再卸载控件；已保存的偏好不变。
// 要禁用后续自动挂载，导航/重载时附加 dancingai=false；存储被拒绝时显式参数只控制本次。
```

Client 只提供 UI 中立的 bridge，不渲染 DevTools，也不暴露 Fiber、DOM 或 Core 私有对象。完整的运行时 Review 与截图边界见 [Client README](../README.md#runtime-review-bridges)。

## 常见场景

### Server 重启后恢复

保留同一个安装实例，在 Server 恢复后调用 `reconnect()`；不要重复调用 `installDebugTools()`，否则只会得到原实例：

```ts
serverProcess.on("restart", () => {
  void installation.reconnect().catch(reportConnectionError);
});
```

### 测试或非 React 页面

省略 `definitionSource` 即可只使用 Runtime WebSocket 和浏览器证据通道。测试结束时调用 `dispose()`，避免旧连接和全局单例影响下一个用例。

### 只在 Review 页面挂载控件

把 `globalThis.location.search` 原样传给 `openReviewPageHost()`；不要在应用中复制查询解析规则。缺少启用偏好或显式 `dancingai=false` 时，方法返回 `undefined` 且不会调用 `mount`。关闭控件只结束当前挂载，不清除持久化偏好。SSR 不读取浏览器全局；存储访问失败不影响业务页面。

## 边界与生产排除

Client 只负责浏览器运行时组合、连接和生命周期。React Fiber/DOM 检查由 `runtime-react`，线协议由 `protocol`，会话路由由 `server`，人类界面由显式 Page/Console/Browser 等宿主消费共享功能后呈现。Client 不应被导入生产业务图；推荐让 Vite 插件在 build 中完全移除它。若手动接入，必须自行保证同样的 production-zero 边界，详见 [项目架构约束](../../docs/architecture.md#invariants)。

无效的 HTTP `serverUrl`、互斥选项、缺失定义源却提供 Hook/样式来源等配置会同步抛错；连接失败通过 `ready` 拒绝，身份采集失败则通过 `identityReady` 的有界结果表示。不要把连接失败转换成空组件目录，也不要持有组件 DOM/Fiber 引用。

## 深入阅读

- [快速开始](../../../../.tools/inspection-development/docs/getting-started.md)：从 Vite 应用到 Server 的完整路径。
- [集成工作流](../../docs/integration.md)：Client、Runtime、Server 和 DevTools 的消息顺序。
- [Client 包 README](../README.md)：公共导出、可选来源和 Review 桥接。
- [Client Lifecycle](lifecycle.md)：身份、重连、Overlay、证据和终止清理的权威设计。
