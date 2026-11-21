---
scope: project-user-documentation
module: runtime-core
status: current
owner: DancingAI maintainers
audience: users-and-integrators
related: ["../README.md", "architecture.md", ../../../../v1/dancingai/docs/runtime-architecture/README.md]
last_updated: 2026-09-14
---

# Runtime Core：组件调试总线

`@dancingai/runtime-core` 是浏览器调试运行时的环境中立核心。它维护轻量的已挂载组件索引，并在收到请求时协调状态、公开操作、视觉证据、Timeline 和 Issue 结果。React/Fiber、DOM、WebSocket 和 DevTools 都由其他包负责。

大多数应用不需要直接安装它；请先看 [`client.md`](../../client/docs/usage.md) 了解浏览器组合方式。只有在编写自定义运行时组合或测试时，才直接使用本包。

## 安装与调用

```bash
pnpm add -D @dancingai/runtime-core
```

```ts
import { ComponentDebugBus } from "@dancingai/runtime-core";

const bus = new ComponentDebugBus({ appName: "example-app" });

// Client 或运行时生产者提交完整、已复制的组件快照。
bus.replaceComponentIndex({ generation: 1, components: [] });
const page = bus.getPageSnapshot({ limit: 100 });
```

`ComponentDebugBus` 是唯一推荐的公共门面。生产者通过公开的 provider 注册接口接入状态、操作和视觉能力；每次查询才触发昂贵采集。精确的参数、结果判别值和错误类型以 [`packages/runtime-core/src/index.ts`](../src/index.ts) 为准。

## 能力范围

- 组件索引：按页、搜索、摘要、父子关系和源码信息读取已提交的快照。
- 状态：注册中立 collector/adapter，按组件请求状态，并以有界缓存和失效令牌隔离失败。
- 操作：发现并调用已分类的公开操作；策略、确认、证据和终态 trace 在 Core 内统一处理。
- 视觉：接收视觉 provider 的盒模型、样式和截图结果，并按请求返回有界证据。
- Timeline 与 Issues：保留有界、易失的时间线，组装不可变 Issue，支持解析、trace 和证据引用。
- Runtime capability：维护稳定的能力列表与可释放的动态租约。

所有返回值都有明确的 `found`、`not-found`、`unavailable`、`error` 或成功/拒绝判别；缺失证据不会被伪造。索引按 generation 原子替换，失败候选不会部分提交。

## 边界与限制

Runtime Core 只依赖 `@dancingai/shared`。它不遍历 React/Fiber，不读取 DOM/CSSOM，不定义 RPC DTO，不拥有 WebSocket session，不渲染界面，也不持久化 Timeline/Issue。组件 ID 必须使用索引返回的精确 mounted ID；Core 不替调用方做空白或别名归一化。

所有调试能力只应出现在开发构建中。生产包不得导入或连接本运行时；请按 [`vite-plugin.md`](../../vite-plugin/docs/usage.md) 的 production-zero 规则接入。状态、操作和视觉采集均为按需行为，启动和注册不会扫描整页。

## 按需阅读

- [Core 架构与生命周期](architecture.md)
- [组件索引设计](component-index.md)
- [状态采集](state-collection.md)
- [操作生命周期](operation-lifecycle.md)
- [视觉证据](visual-evidence.md)
- [Timeline 与 Issues](issue-timeline.md)
- [整体集成路由](../../docs/integration.md)
