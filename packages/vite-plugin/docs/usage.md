---
scope: project-user-documentation
status: draft
owner: DancingAI maintainers
related:
  - "../README.md"
  - "architecture.md"
  - "../../client/README.md"
  - ../../docs/architecture.md
  - ../../../../.tools/inspection-development/docs/getting-started.md
last_updated: 2026-09-14
---

# `@dancingai/vite-plugin`：开发注入与生产排除

`@dancingai/vite-plugin` 把 DancingAI 接入 Vite 的开发流水线：生成一次 Client 入口、为 JSX 使用点生成稳定的组件来源身份和定义快照，并可生成 Hook map、样式提示、Adapter context 或截图提供器入口。生产构建时它移除保留调试标记，不注入 Client，也不解析任何调试虚拟模块。

插件不启动 Server、不检查 React Fiber、不定义 RPC，也不会通过 wrapper 或额外 DOM 节点改变应用组件树。服务使用[统一产品本地入口](../../../../products/inspection-central/docs/local.md)，项目和 Runtime/Page 准入按[可信开发宿主](trusted-development-host.md)配置。

## 在应用中配置

以下是显式通用嵌入的选项示例，连接目标和独立认证由上述可信宿主提供。先安装 `vite`、`@vitejs/plugin-react` 和插件，然后把插件放在应用框架插件之后：

```ts
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { debugToolsPlugin } from "@dancingai/vite-plugin";

export default defineConfig({
  plugins: [
    react(),
    debugToolsPlugin({
      serverUrl: "wss://inspection.example/runtime",
    }),
  ],
});
```

启动 `vite` 后，生成入口会调用一次 `installDebugTools()`，把定义、Hook 和样式来源交给 Client。本地应用声明页面宿主依赖并配置 `reviewPageHostEntry` 后，打开 `?dancingai=true` 会记住本 origin 的启用选择；之后无参数重载仍动态加载所选页面工具，`?dancingai=false` 关闭并记住关闭选择；未选宿主不会加载页面 UI。页面宿主选择公共轻入口 `@dancingai/inspection-page/host`，点击「完整检查」后才加载完整 Page；完整条件见 [Vite README](../README.md#runtime-review-development-entry)。认证入口需要独立 `authentication.pageClient` 才挂载页面工具；不复用 Runtime ticket。完整私有配置与本机批准流程见 [remote development](remote-development.md)。

## 选项与使用边界

| 选项 | 作用 |
| --- | --- |
| `enabled` | 默认开启；设为 `false` 时开发注入和分析均停用。 |
| `serverUrl` | 传给 Client 和所选 Review 控件的 `ws:`/`wss:` Runtime 地址。 |
| `reviewPageHostEntry` | 应用显式声明的包入口或 Vite-root-relative 模块；默认不选 UI，认证入口须另供独立 `authentication.pageClient`。 |
| `inject.debugId` | 生成使用点 ID 和定义；默认开启。 |
| `inject.debugMeta` | 读取静态 `debugName`/`debugMeta`；必须同时启用 `debugId`。 |
| `inject.hookSourceMap` | 生成组件值到 Hook 顺序的开发映射；默认开启。 |
| `inject.styleHints` | 生成有界 Tailwind/CSS Module 来源提示；默认开启。 |
| `inject.runtimeEntry` | 默认注入 Client 入口；设为 `false` 时需手动消费定义虚拟模块。 |
| `include` / `exclude` | 过滤开发期 JSX/TSX 模块；生产清理仍扫描项目源码。 |
| `components.include` / `components.exclude` | 过滤组件名。第三方组件注入不受支持。 |
| `adapterContextEntry` | 应用自有、同步、开发期 Adapter context 模块。 |
| `screenshotProviderEntry` | 应用自有截图提供器模块，可附带 `screenshotHost`。 |

生产选项 `production.removeDebugProps` 和 `production.removeDebugMeta` 不能设为 `false`；生产清理是强制边界，不是可选优化。`wrapper` 目前只接受 `false`，插件永远不包装 React 树。

## 静态标记与生成内容

只使用静态调试标记：

```tsx
<RefundForm
  debugName="Refund form"
  debugMeta={{ role: "form", domain: "refund" }}
  className="rounded-lg border p-4"
/>
```

开发构建会在该使用点添加稳定的 `data-dancingai-use-site-id` 和私有定义注册。ID 由项目根相对文件、源码位置和组件名计算，是“源码使用点”身份，不是挂载实例 ID。动态标记、未知 metadata 字段、手写保留 prop 或第三方源码注入会产生带源码位置的错误；不支持的 Hook 写法则生成有界的不完整诊断，不阻断有效应用编译。

需要手动组合时，可关闭自动入口并读取高级定义虚拟模块，再自行调用 Client：

```ts
import { definitionSource } from "virtual:dancingai-definitions";
import { installDebugTools } from "@dancingai/client";

installDebugTools({ definitionSource, serverUrl: "wss://inspection.example/runtime" });
```

`virtual:dancingai-definitions` 是受支持的高级 specifier；带 NUL 的解析 ID、生成 URL 和其他虚拟模块名称属于插件内部实现，不应成为应用契约。

## HMR 与可选应用入口

模块 HMR 会原子替换定义、Hook map 和样式快照，保持同一个 Client 安装、Server session 和稳定 source 对象。Vite prune 会移除被删除模块的 payload；不会叠加旧定义，也不会重新安装 Client。

应用可以声明公开的 Adapter context：

```ts
// /src/dancingai-adapters.ts
import type { ClientAdapterContext } from "@dancingai/client";

export default function getContext(): ClientAdapterContext {
  return {
    publicApis: [{ id: "app-store", kind: "zustand-store", handle: appStore }],
    libraryVersions: { zustand: "5.0.0" },
  };
}
```

```ts
debugToolsPlugin({ adapterContextEntry: "/src/dancingai-adapters.ts" });
```

该 provider 必须同步返回有限的公开句柄；无效或抛错的 HMR 值保留上一份有效快照。`screenshotProviderEntry` 同样只接受可调用的默认导出，Client 负责 host readiness、捕获取消和能力声明；插件不推断浏览器或光栅化实现。

## Serve、Build 与生产排除

在 `serve` 模式，插件先于其他预转换运行，最多注入一个带标记的 Client 入口，并转换符合过滤条件的 JSX/TSX。在 `build` 模式，它不解析虚拟调试模块、不注入 HTML 入口、不添加 props/注册代码，并从项目源码和 source map 中清理调试字段、内嵌源码内容与绝对路径。

```mermaid
flowchart LR
  S[Vite serve] --> I[Client entry + JSX evidence]
  I --> C["@dancingai/client"]
  B[Vite build] --> Z[remove debug props/meta and virtual imports]
  Z --> P[production application]
```

因此 `enabled: false`、`inject.runtimeEntry: false` 或生产构建都不会把 Client、DevTools、Server URL、Adapter handles、截图提供器或 Review 生命周期带入业务产物。生产安全约束的完整清单见 [Vite architecture](architecture.md#production-zero-invariants)。

## 常见场景与排障

- 页面能打开但没有会话：确认 Server 已启动，且 `serverUrl` 指向 `/runtime` 的 WebSocket 地址，而不是 HTTP 地址。
- 生产包仍出现 `debugName`：检查是否误把自定义插件替换成 build-only 配置；生产移除选项不能关闭，运行构建产物扫描。
- HMR 后组件重复：不要在应用代码再次调用 `installDebugTools()`；保持自动入口唯一，让插件复用稳定 source。
- 需要排除某目录：用 `exclude` 过滤开发转换；生产清理仍会扫描项目拥有的 JSX/TSX，以免遗漏保留标记。
- 需要审查动态 className：样式提示只承诺静态、可界定的字符串/数组/模板和已知 class composer；动态表达式会被省略并附诊断。

## 深入阅读

- [快速开始](../../../../.tools/inspection-development/docs/getting-started.md)：从插件配置到本地 Server、DevTools 的完整流程。
- [Vite Plugin README](../README.md)：完整选项、Runtime Review、Adapter 和截图入口。
- [Vite Plugin Architecture](architecture.md)：转换、虚拟模块、HMR 与 production-zero 的权威设计。
- [Client 指南](../../client/docs/usage.md)：理解生成入口最终如何安装浏览器运行时。
- [项目架构](../../docs/architecture.md)：插件、Client、Runtime 和 Server 的依赖方向。
