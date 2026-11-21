---
schema: proposal
status: accepted
description: 以顶层页面精确 URL 和原生 DOM ID 提供反馈状态与回看入口。
models: [../../.docs/designs/page-feedback.md]
deliveries: [../page-feedback/page-feedback.delivery.md]
---

用户接受并于 2026-11-18 授权规划、设计和实现。新反馈可保留显式选中元素的原生 DOM ID 与顶层完整页面 URL；同页唯一命中才显示反馈入口。无接入属性、query path 兜底、模糊匹配、历史回填、ID 语义漂移检测。query/hash 精确保留。

沿用 Annotation 独立状态、材料、回复与恢复合同，新增可选锚点和有界页面查询。支持 HTML 元素明确选择及确认单一原生 DOM 根的 React 组件；Runtime/Canvas 不凭组件名称、源码插桩或临时句柄推断 DOM 身份。
