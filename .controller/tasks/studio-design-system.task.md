---
schema: task
status: completed
agent: vomino
description: 将 Inspector、反馈与 CSS 检查器收敛到共享设计系统，并修复选中长状态后的响应式越界。
links: [../../.docs/designs/inspection-studio.md, ../../uiux/systems/product/layout.design.md, ../../uiux/systems/product/theme.design.md]
---

# Studio 设计系统统一

用户由“选择组件后右侧按钮被裁切”进一步要求整体保持设计系统一致性。现有 Studio 是从确认原型提取的 Page 局部样式，Inspector、独立 Composer、Ideas 和 CSS 检查器重复定义颜色/紧凑尺寸；只修一处 CSS 不能解决这种维护边界。

本轮模型：`packages/ui` 拥有视觉角色、Studio Surface 变体、工具面板/内容/操作区/值摘要的布局约束；Page/Inspection 继续拥有对象、原 provider、选取、编辑器、草稿与所有效果。已确认原型的密度和分区保留。只使用现有 workspace 和构建产物，不重启/清理运行实例或用户数据。

实施：canonical tokens 增加 `--hui-studio-*`；React/DOM Surface 支持相同 `studio` 变体。孤立 ShadowRoot 的 host 通过同一生成器导出的 `studioTokens` 投影读取几何，不手写第二份值。新增公开 `ToolPanelLayout`、`ValueSummaryList` 以及公共布局 classes，实际 HTML/Runtime/Canvas/对象/反馈和 CSS 消费同一规则。独立嵌入 Surface 的主题通过有生命周期的 `bindSurfaceTheme` 跟随外层，保留自身变体/密度。

| 场景 | 不变量与检查 |
| --- | --- |
| 空选择→选择长状态组件，320/380/446px容器 | 挂载层、状态行和右侧按钮始终在面板内，reader 无横向撑宽；真实 Chrome actual Page 组件夹具 |
| 概览→属性状态→详情→关闭 | 同一完整 JSON 可读，摘要只改变显示；值详情键盘开启/关闭，返回原行 |
| 浅色→深色→浅色，嵌套 ShadowRoot | 共享语义颜色，编辑器节点和正文保留；独立 composer 主题跟随 |
| CSS/HTML/Runtime/Canvas/对象面板 | 原 provider、原选择与材料链保留；类型/定向场景/正式入口只读选取复核 |
| 公共目录 | 同一公共实现有 UIUX 可操作场景、原生声明与用法，资源验证通过 |

当前：共享实现和消费者迁移完成；第一轮 Page/Inspection 类型检查通过，portable 127项通过（已有act/flushSync警告仍在）。真实 Chrome fixture 的320/380/446px、长值详情、主题与草稿连续性通过，报告 `.local/studio-responsive/report.json`。主题跨 ShadowRoot 实测 inner/outer 均为dark。UIUX11资源校验通过。

已完成正式入口只读复核：用户原反馈页面选中实际 `UI.FeedbackEvidence`，320/380/446px 的 Runtime reader 分别318/378/444px，scrollWidth与clientWidth相等，所有操作按钮无越界，页面错误为空；证据 `.local/studio-responsive/live-report.json` 与 `live-selected-*.png`。实际组件夹具进一步覆盖完整 Ideas→Composer 嵌套，所有 Surface 深色同步、同一正文节点和草稿保持，详情可用 Escape 关闭，页面错误为空。

最终 UI/Page/Inspection TypeScript emit、browser独立产物生成通过，API browser资产同步；共享目录、用法和场景文档已更新。早先 Composer/Ideas 87项与 portable127项通过；前者虽退出成功但存在 JSDOM/Radix Event 诊断，后者存在 act/flushSync警告，不描述为无控制台问题。改动范围 diff whitespace 检查通过；全仓检查发现其他并行修改 `.agent-guides/refs/xschema/schema-contract.md` 尾空行，未触碰。UIUX临时6195服务已停止（其watcher曾报EMFILE）；用户原6237服务未重启。可操作预览6248保留：`node packages/page/test/experience/studio-responsive.browser.mjs --preview`，实际组件、明确样本、无服务写入。新增 UIUX scene 为 `product/layout#toolPanel`。本轮统一范围为 Studio/Inspector/反馈/CSS/Canvas 相关消费者，不宣称全仓历史样式已迁移。
