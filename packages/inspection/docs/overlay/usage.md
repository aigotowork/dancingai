---
scope: package-user-guide
module: overlay-agent
status: draft
owner: DancingAI maintainers
related: ["../README.md", "architecture.md", ../../../../apps/inspection-console/docs/usage.md, "../../client/README.md", "../../runtime-visual/README.md"]
last_updated: 2026-09-14
---

# Overlay Agent

`@dancingai/overlay-agent` 是目标页面内的 Inspect/Review 交互层。它接收 Client 提供的组件查询和可选视觉上下文，把有限的组件框、区域和状态绘制到一个隔离的浏览器 surface；它不注册 React 组件、不收集布局、不路由 RPC，也不保存 Issue。

## 使用路径

通常由 [Client](../../client/README.md) 创建浏览器 facade，并把 runtime 的 component query port 注入：

```ts
import { createBrowserOverlayAgent } from "@dancingai/overlay-agent";

const overlay = createBrowserOverlayAgent({
  query: componentQueryPort,
  visualContextQuery,
  onSelection(selection) {
    // 交给 Page Control、DevTools 或 Review 工作流
  },
  onReviewTransition(transition) {
    // 记录 enter/active/complete/cancel/error
  },
});

overlay.enableInspectMode();       // 观察点击和悬停，不阻止业务输入
overlay.enableReviewMode();        // 开始一次显式 Review，会阻止页面指针激活
overlay.startRegionSelect();       // 在 Review 中拖选区域
// 选择完成后由工作流调用 overlay.completeReview()
overlay.dispose();
```

必须提供 `OverlayComponentQueryPort`；`visualContextQuery` 只用于滚动或 resize 后刷新已有目标的证据。选择回调得到的是复制且有界的 DTO，包含组件关联结果、viewport/page 坐标、矩形和时间戳，不会暴露 DOM 节点、Event、Fiber 或私有句柄。

## 模式与页面行为

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> inspect: enableInspectMode
  idle --> review: enableReviewMode
  review --> region: startRegionSelect
  region --> review: selection complete
  inspect --> idle: disable / Escape
  review --> idle: complete / cancel / error / reset
  idle --> disposed: dispose
```

| 模式 | 页面指针策略 | 典型用途 |
| --- | --- | --- |
| `idle` | pass-through | 保留程序化高亮，但不监听组件手势 |
| `inspect` | block | 点选组件时拦截业务事件，退出恢复正常交互；概览使用 idle |
| `review` | block | 采集 Review 目标，捕获阶段阻止点击、双击、右键等激活 |
| `region-select` | block | 拖选 viewport 区域并返回 page 坐标，完成后回到 Review |
| `disposed` | none | 不再接受工作 |

Review 是有明确终点的会话：`completeReview`、`failReview`、取消/Escape 或 `reset` 都会先移除阻塞监听器，再报告终态。切换模式、断开 session 或销毁页面时应调用 `reset`/`dispose`，避免旧监听器继续拦截输入。

## 证据边界

Overlay 只展示调用方已经收集并验证的事实。组件高亮要求关联的 component ID 和有限矩形；视觉上下文可包含组件/子组件/关键 DOM 框及关系，但必须与当前 viewport 和请求目标匹配。空、无效、缺失、刷新不支持、目标不匹配或采集失败会显示显式 unavailable 状态，不会猜测几何、样式或来源。`showAnomalies` 当前只记录异常数量元数据，不绘制异常详情。

Overlay surface 使用一个固定、pointer-transparent、`aria-hidden` 的 Shadow DOM（浏览器支持时）根节点，放在业务内容旁边；不会包装、重排或修改业务 DOM。滚动和 resize 只在存在 visual-context port 且目标仍有效时触发按需刷新；旧请求、旧 viewport 或已 dispose 的结果会被丢弃。

## 与 DevTools/Extension 的关系

Page Control 负责把一次页面选择转成 Inspect 结果或 Review 草稿，然后释放对应的交互租约并打开 [DevTools workspace](../../../../apps/inspection-console/docs/usage.md)。Chrome Extension 的 Review 高亮是独立的 content-script surface；它可以共用相同的页面隔离原则，但不导入这个 React/Client overlay 包。运行时 React/Fiber 关联归 `runtime-react`，布局和视觉证据归 `runtime-visual`，协议与 Server 归各自 owner。

## 常见恢复路径

- **Overlay 没有响应：** 确认 component query port 仍绑定当前页面和 session；session 替换后调用 `reset`，重新进入 Inspect/Review。
- **Review 结束后页面仍不能点击：** 先调用 `cancel`/`completeReview`，再检查 host 是否已 `dispose`；正常终态会移除 capture-phase listeners。
- **高亮位置错误或残留：** 先 `clear`，确认 visual context 的 viewport、target 和 revision 与当前请求一致，再重新请求；不要在 surface 层修补坐标。
- **区域选择没有组件 ID：** 这是允许的 `association: missing` 结果，仍可提交 viewport/page 矩形；组件关联失败不应伪造身份。
- **页面卸载或连接断开：** 调用 `reset` 后 `dispose`，释放监听器、surface、订阅和所有未完成工作。

## 进一步阅读

- [Overlay package README](../README.md)：稳定的 facade、contracts、非目标和验证命令。
- [Overlay 架构](architecture.md)：状态机、刷新、隔离和 disposal 顺序。
- [Client](../../client/README.md)：浏览器组合根如何提供 query port 并管理 host lease。
- [Runtime Visual](../../runtime-visual/README.md)：视觉测量、样式和 provenance 的事实来源。
- [DevTools Web](../../../../apps/inspection-console/docs/usage.md)：选择完成后如何进入工作台和 Issue 流程。
