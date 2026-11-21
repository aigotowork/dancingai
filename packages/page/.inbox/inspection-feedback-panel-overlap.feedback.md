---
schema: feedback
description: Runtime panel initially covers Feedback actions in the Page-first coexistence flow.
status: open
---

# 同开面板的初始位置遮挡 Feedback 操作

来源：[Inspection 场景验收](../../../.controller/tasks/inspection-context-scenarios.md)，真实 MV3 `extension-rokove-20261031-recovery`，本机 self-feedback live/files host，1800×1200 viewport。

Page 先打开 Feedback，再从扩展同时打开 HTML/Runtime Inspection，Runtime 的默认位置遮住 Feedback 复制区。普通点击被真实面板拦截。使用现有 header 从 x=452 拖到 x=1364、y=440 不变后，复制与 bundle 下载正常；没有 force click 或 DOM 布局写入。

原证据：[拖前](../../../.tools/inspection-development/examples/self-feedback/.local/evidence/extension-rokove-attempt-7/extension/checkpoints/page-first-before-drag/page.png)、[拖后](../../../.tools/inspection-development/examples/self-feedback/.local/evidence/extension-rokove-attempt-7/extension/checkpoints/page-first-both-panels/page.png)、[完整结果](../../../.tools/inspection-development/examples/self-feedback/.local/evidence/extension-rokove-attempt-7/extension/result.json)。Controller 已打开这些原图。流程60/60通过包含实际拖动，不代表初始布局无问题。

需在 Page/扩展同开布局中改善新增浮窗的初始放置，保留各面板独立开关与用户拖动。验收应使用普通鼠标，检查两种打开顺序下反馈编辑、复制/提交与 Inspection 操作区可达；不以拖动后可达替代初始放置的判断。本记录尚无布局修复或发布声明。
