---
schema: task
status: completed
description: 以真实业务能力为依据，整批规划 Workbench 的 Block、操作、状态及后台接线。
agents: [{"scope":"/home/long/.agentx","generation":"de88b405-d20d-486d-b330-867671858429","participant":{"canonical_name":"madi","incarnation_bits":4745315404120621441}}]
---

阅读[共用范围与四条场景](../workspace-design.delivery.md)、[盘点](../../proposals/workbench-workspaces.md)及领域模型、正式源码。按完整路径盘点布局/Block/关键组件：页面位置、可见行为、视觉/密度及宽窄层级、输入/状态/事件、按权限的退路、现有复用与需要新增的产品或后台能力。每个重要动作沿实际客户端/合同对照，区分已可用、已有接口缺 Workbench 接线、确实缺 provider/合同及不该建。特别留意普通状态和人工复核、附件和现场、Source 和历史、独立 Native 准入、未知回执不重发、导航发现不预读各目录。

建议只写 `workbench/.docs/workspace-blocks.design.md` 和本 Task，交付一份能直接供原型和后续实现使用的方案，不修改生产 schema、UI 或启动服务。和原型 owner 直接对齐具名 Block、状态、样本能力假设，保留现有 canonical UI 和 API，形成少数整批接线建议。无须再委派。完成时向 mezu 说明关键差异、证据、文件链接和必要后端前置条件。

交付：[业务 Block 与能力设计](../../../workbench/.docs/workspace-blocks.design.md)。已与 fomu 对齐 Block ID、宽窄返回、原型数据及可模拟动作，纠正普通状态值为 open/addressed/resolved；远程组件材料入草稿是待接线，固定远程 Context 仍缺完整 provider/准入链。源码快照已有原生路径；菜单发现要移出文件路由，保持缺配置、未准入和探测失败可区分。已对照实源与既有盘点，下一证据为 mezu 与 fomu 的同场景组合走查；本 Task 不改生产源码、不新启或写入服务。
