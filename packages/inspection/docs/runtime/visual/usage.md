---
scope: project-user-documentation
module: runtime-visual
status: current-boundary
owner: DancingAI maintainers
audience: users-and-integrators
related: ["../README.md", "architecture.md", ../../../../v1/dancingai/docs/runtime-architecture/README.md]
last_updated: 2026-09-14
---

# Runtime Visual：按需视觉证据

`@dancingai/runtime-visual` 将调用方明确选中的组件或区域转换为有界视觉证据：视口、盒模型、关键 DOM、计算样式、样式来源、关系/异常分析，以及可选的截图结果。组件身份由外部关联能力提供，DOM/CSSOM 对象不会跨出本包。

## 安装与调用

```bash
pnpm add -D @dancingai/runtime-visual
```

```ts
import { createVisualContextCollector } from "@dancingai/runtime-visual";

const visual = createVisualContextCollector({
  rootBorrower: {
    withComponentDomRoots: (componentId, visit) =>
      association.withComponentDomRoots(componentId, visit),
  },
});

const context = await visual.captureComponent(componentId, {
  includeComputedStyle: true,
  includeStyleSources: true,
});
```

`withComponentDomRoots` 必须同步借用根并在回调内完成 DOM/CSSOM 读取；异步截图只能接收复制后的锚点和证据。也可使用 `captureRegion`（若调用方持有区域矩形）或包导出的 focused collectors。公共导出以 [`src/index.ts`](../src/index.ts) 为准。

## 能力范围

- 组件根联合盒、直接子项、关键 DOM 盒与区域盒，以及视口和可见性摘要。
- 有界计算样式和 CSSOM 样式来源提示；无法证明来源时返回 unresolved 理由。
- 可选 Screenshot Provider 的单区域范围证明、相关性校验、超时/取消/过期处理和完整 PNG/WebP 校验。
- 复制的 Runtime、generated hint、Adapter 样式归因，含冲突、佐证、限制和未解析分组。
- 基于复制证据的布局关系、溢出/裁剪/重叠等异常，以及快照和确定性 diff 扩展。

## 边界与限制

采集完全按请求执行；构造不会扫描文档、安装 observer、保留快照或启动后台任务。Runtime Visual 不识别 React/Fiber、不拥有组件索引、Core 缓存/失效、截图光栅化或存储、RPC、Client、Server、Adapter 执行和 UI。计算样式、样式来源和截图都受 `VISUAL_LIMITS`、`SCREENSHOT_LIMITS` 等硬上限约束，超限会返回显式失败或 limitation，绝不把截断数据伪装成成功。

截图 Provider 是调用方注入的可选能力；本包不保存 DOM/Fiber/CDP 句柄，也不把截图相关性字段写入 Core 或 Protocol。所有调试采集仅在开发环境启用，生产接入请遵守 [`vite-plugin.md`](../../vite-plugin/docs/usage.md) 的排除规则。

## 按需阅读

- [Runtime Visual 架构](architecture.md)
- [组件视觉上下文设计](../README.md#public-capability-map)
- [Runtime React 关联能力](../../runtime-react/docs/usage.md)
- [Runtime Core 视觉 provider](../../runtime-core/docs/usage.md)
- [集成工作流](../../docs/integration.md)
