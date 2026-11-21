---
scope: project-user-documentation
status: draft
owner: DancingAI maintainers
related: ["../README.md", "architecture.md", "compatibility.md", ../../docs/architecture.md, ../../README.md]
last_updated: 2026-09-14
---

# 第三方适配器

`@dancingai/adapters` 是浏览器调试运行时的开发期扩展边界。它把第三方状态管理器、组件公开 API 和样式/令牌系统接到统一的、按请求执行的契约上；适配器不改变业务组件树，也不把库的私有对象、Fiber、闭包或任意 DOM 查询暴露给 DevTools 或 AI 客户端。项目整体的包职责和依赖方向以 [`packages/architecture.md`](../../docs/architecture.md) 为准，本页只说明什么时候接入适配器以及如何调用。

## 什么时候使用

先确认目标能力属于第三方库的公开 API，并且运行时能够在当前请求中提供受限的公开句柄或复制后的来源提示。适配器适合下列三类需求：

| 类型 | 适用问题 | 必须提供的上下文 | 当前代表实现 |
| --- | --- | --- | --- |
| `state` | 查看 Zustand、TanStack Query 等状态快照，或请求组件关联状态 | `publicApis` 中由拥有运行时注入的公开句柄；可选 `libraryVersions`、`maxEntries` | [`ecosystem.zustand`](compatibility.md)、[`ecosystem.react-query`](compatibility.md) |
| `component` | 发现并调用组件公开且已授权的操作 | Runtime React/应用提供的 `ref`、`class-instance` 或 `official-api` 句柄，组件生命周期和 revision | [`reference.web-html-media-element`](compatibility.md)、[`ecosystem.antd-form`](compatibility.md) |
| `style` | 根据当前元素或复制的 use-site 证据解析样式来源、设计令牌或来源归属 | 传统路径使用元素和有界提示；复制归属路径使用精确的 source/hint ID、版本和 freshness | [`ecosystem.tailwind`](compatibility.md)、[`ecosystem.css-modules`](compatibility.md) |

如果需求需要遍历任意 DOM、读取 React Fiber、访问私有 store/handler、合并多个视觉来源，或者决定操作是否需要确认，应交给对应的 Runtime 模块或 Runtime Core。适配器只返回请求范围内的序列化值、明确的 unsupported 诊断或归一化失败。所有调试代码仍受 [production-zero 边界](../../docs/overview.md)约束，生产构建不得加载 Client 或适配器运行时。

## 最小注册与调用

适配器只从包根导入。拥有运行时创建 `AdapterRegistry`，注册不可变 manifest 与懒加载函数；`list()` 只列出 manifest，不会加载实现。下面的注册同时展示三种代表性适配器，真实调用所需的 `publicApis`、组件记录和样式上下文由拥有运行时按请求组装。

```ts
import {
  AdapterRegistry,
  mediaElementAdapterRegistration,
  reactQueryAdapterRegistration,
  tailwindAdapterRegistration,
} from "@dancingai/adapters";

const registry = new AdapterRegistry();
registry.register(reactQueryAdapterRegistration());
registry.register(mediaElementAdapterRegistration());
registry.register(tailwindAdapterRegistration());

// 不加载适配器代码即可查看已注册的能力。
const manifests = registry.list();

// 状态：publicApis 由运行时注入，适配器只读取公开的 QueryClient API。
const state = await registry.getGlobalState("ecosystem.react-query", {
  publicApis: [{
    id: "query-client-1",
    kind: "react-query-client",
    handle: queryClient,
  }],
  libraryVersions: { "@tanstack/react-query": "5.0.0" },
  maxEntries: 100,
});

// 组件：先发现操作，再把完整的、Core 已授权的 descriptor 原样传回执行。
const discovered = await registry.discoverComponentOperations(
  "reference.web-html-media-element",
  componentContext, // Runtime React 提供 component、lifecycle 和 publicApis
);
if (discovered.ok && discovered.value.status === "supported") {
  const play = discovered.value.operations.find((operation) => operation.name === "play");
  if (play) {
    await registry.invokeComponentOperation(
      "reference.web-html-media-element",
      {
        componentId: discovered.value.componentId,
        operation: play,
        expectedRevision: discovered.value.revision,
      },
      componentContext,
    );
  }
}

// 样式传统路径：仅在请求时把目标 Element 和有界提示交给适配器。
const styleSources = await registry.resolveStyleSources(
  "ecosystem.tailwind",
  element,
  { sourceHints: [{ kind: "tailwind", className: "text-sm" }] },
);
```

状态、样式和令牌的结果是 `AdapterResult<T>`；调用方应检查 `ok`，再读取 `value` 或 `error`。组件的 unsupported（例如没有公开句柄、组件已卸载或 revision 过期）是成功返回的能力诊断，不应当被当作异常重试。适配器的完整类型和字段约束见 [`packages/adapters/docs/architecture.md`](architecture.md) 的 Public Contracts。

复制样式归属使用 `resolveStyleAttributions()`，输入是复制后的 `CopiedStyleAttributionContext`，不是 `Element`。它适合 Tailwind、CSS Modules 等需要把声明归因到精确 use-site 的场景；每个样式适配器都会得到独立 outcome，调用方不能把类名巧合或 computed value 巧合当作来源证明。输入字段、freshness 和 claim 限制见 [Copied Style Attribution](architecture.md#copied-style-attribution)。

## 生命周期、隔离与失败边界

注册和执行遵循同一条生命周期：

1. `register()` 校验 manifest，拒绝重复 ID，并保存 `load()`；注册不会执行第三方代码。
2. 第一次 `discover()` 或 typed execution 才懒加载实现。同一个适配器的并发请求共享一次加载结果；加载失败会被缓存为有界失败。
3. 每次请求都有独立的 load、detect、execute 时间预算和可选 `AbortSignal`。一个适配器抛错、超时、返回非法值或版本不兼容时，只记录该适配器的失败，其他适配器继续返回结果。
4. 组件调用在执行前再次检查挂载状态、revision、公开句柄和完整 operation descriptor。descriptor 改变返回 `OPERATION_CHANGED`，操作不再存在返回 `OPERATION_UNAVAILABLE`，不会调用旧句柄。
5. `dispose()` 递增 registry 生命周期 epoch、标记已有适配器为 disposed，并阻止新的加载和调用。Registry 不保留 live public handle 或组件操作缓存；已加载实现只作为同一 registry 内的共享 load 结果参与有界调用。

失败按阶段归一化为 `AdapterFailure`：`lookup`（未注册或 kind 错误）、`load`、`detect`、`execute`。常见代码包括 `ADAPTER_VERSION_UNSUPPORTED`、`ADAPTER_TIMED_OUT`、`ADAPTER_ABORTED`、`ADAPTER_INVALID_RESULT` 和 `ADAPTER_DISPOSED`。已知不兼容的 required 版本在加载前返回 `not-matched` 或版本失败；缺少版本证据只产生 `unknown`，不会被推断为兼容。健康状态可通过 `registry.health()` 查看，便于宿主显示受限诊断。

适配器边界不拥有操作安全策略、确认、证据、trace、缓存失效或跨来源合并。Runtime Core 负责组件操作授权与生命周期政策，Runtime Visual 负责样式来源合并；适配器的结果只是这些上游模块按请求消费的输入。完整的职责矩阵、失败语义和公共句柄规则见 [`packages/adapters/docs/architecture.md`](architecture.md)。

## 按需深入

- 需要接入或修改适配器契约：先读 [`packages/adapters/README.md`](../README.md)，再读 [`packages/adapters/AGENTS.md`](../AGENTS.md) 和 [`packages/adapters/docs/architecture.md`](architecture.md)。
- 需要确认库版本、公开上下文和已知限制：读 [`packages/adapters/docs/compatibility.md`](compatibility.md)。
- 需要查看可运行的参考实现：从 [`packages/adapters/src/index.ts`](../src/index.ts) 进入代表性 registration，再按需查看 [`packages/adapters/test/ecosystem-adapters.test.ts`](../test/ecosystem-adapters.test.ts)。
- 需要理解浏览器组合根如何提供上下文：回到 [模块入口](../../README.md) 的“整体关系”，再进入 [集成工作流](../../docs/integration.md) 与对应 Runtime 页面。
