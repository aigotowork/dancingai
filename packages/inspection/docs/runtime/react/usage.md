---
scope: project-user-documentation
module: runtime-react
status: current-boundary
owner: DancingAI maintainers
audience: users-and-integrators
related: ["../README.md", "architecture.md", "react-19-1-1-compatibility.md", ../../../../v1/dancingai/docs/runtime-architecture/README.md]
last_updated: 2026-09-14
---

# Runtime React：React 组件与 Hook 观察

## 无插桩的浏览器只读观察

当前公共包另提供 `@dancingai/inspection/react` 的 `createBrowserReactObserver(document)`。`refresh()` 返回 observer 内有效的组件树，`read(id)` 在重新读取 committed roots 后返回脱敏 props、class 状态和结构可读的状态槽位；`dispose()` 释放桥接。它不要求构建插件或服务端，也不创建源码 use-site、持久化 locator 或操作权限。

没有 renderer 注册证据时，结果标记为 `verification: 'layout'`，不冒充完整版本验证；槽位顺序不是 Hook 变量名或源码 Hook 调用次数。已知不兼容的 renderer、无效 Fiber、循环和超限均返回 unsupported。页面工具根由同一个 InspectionRoots 排除。UI 仅在检查面板激活时轮询，并将显式选择的当前快照作为普通 JSON 材料加入想法。

消费者与真实版本验收见 [React 无插件示例](../../../../../examples/react-browser/README.md)。下面是原完整插桩 producer 的说明；精确的当前公共入口以 package exports 和源声明为准。

`@dancingai/runtime-react` 是开发环境中的 React 观察边界。它验证 `react-dom@19.1.1`，把已提交的 Fiber 信息转换为复制的组件记录，并在请求时读取 Hook 状态、发现公开操作以及建立组件到 DOM 根的关联。

通常由 [`@dancingai/client`](../../client/docs/usage.md) 创建；直接调用适合自定义组合、适配器或契约测试。

## 安装与调用

```bash
pnpm add -D @dancingai/runtime-react
```

```ts
import { installReact19ComponentIdentity } from "@dancingai/runtime-react";

const producer = installReact19ComponentIdentity({
  scope: document,
  definitions: { generation: 1, definitions },
});

const stop = producer.subscribeInvalidation(() => scheduleRefresh());
const result = producer.refresh({ generation: 1, definitionGeneration: 1, reason: "initial" });
if (result.status === "ok") commitComponentSnapshot(result.value);

stop();
producer.dispose();
```

应在 React 应用求值前安装 producer，以便观察 renderer 注入和首次 commit。Client 负责 generation 分配、刷新调度、把完整快照提交给 Runtime Core，以及替换连接时的清理顺序。不要创建第二个 producer，也不要从包内部导入 Fiber 驱动器。

## 能力范围

- 验证 React DOM `19.1.1` renderer 和私有布局探针；不满足证据时明确返回 unsupported。
- 基于定义和 committed Fiber pair 生成稳定的 mounted component ID 与完整组件快照。
- 通过单一 producer lease 解析 `Element` 到组件，并同步借用有界 DOM 根；根不会逃出回调。
- 按请求读取当前 Hook，应用精确 source-map 身份、边界和显式脱敏。
- 发现并调用受控 prop、公开 ref/class 方法和原生表单操作；Core 仍掌握策略、确认、证据与 trace。
- 提供请求范围的公开句柄上下文，生命周期或组件卸载时自动失效。

## 边界与限制

本包不拥有稳定组件注册表、缓存修订、刷新调度、RPC/传输、布局与截图、浏览器事件采集、Overlay 或 UI。Fiber、DOM、ref 和 renderer 细节只能留在本包内，跨包结果必须是有界的组件中心副本。

当前实现针对经过验证的 `react-dom@19.1.1`。真实浏览器集成、多根/portal、生产排除和 Client 全链路证据属于下游门禁，不能仅凭本包测试推断。调试注入只允许在开发环境；生产构建必须由 [`vite-plugin.md`](../../vite-plugin/docs/usage.md) 排除。

## 按需阅读

- [Runtime React 架构](architecture.md)
- [React 19.1.1 兼容性](react-19-1-1-compatibility.md)
- [Provider ports](provider-ports.md)
- [组件与运行时集成](../../docs/integration.md)
- [Runtime Core 消费边界](../../runtime-core/docs/usage.md)
