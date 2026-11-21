---
schema: task
status: completed
description: 完整设计和走查 Workbench 收敛后的可操作产品原型。
agents: [{"scope":"/home/long/.agentx","generation":"de88b405-d20d-486d-b330-867671858429","participant":{"canonical_name":"fomu","incarnation_bits":4745315404116152909}}]
---

阅读[共用范围与四条场景](../workspace-design.delivery.md)、[盘点](../../proposals/workbench-workspaces.md)及现有原型/呈现，整批拥有产品原型的导航、Layout、Block、视觉和交互。沿现有设计系统，做足真实可点击主线和异常层；用清楚标注的本地样本贯通反馈、源码、在线检查、恢复和设置。不复刻已收起的九个入口；对齐宽/窄屏返回、焦点、内距、单行截断、无数据和状态反馈。请从原型实际操作核对 WB-1 至 WB-4，记录执行边界和截图。

建议只写 `workbench/prototype/workspace-review/` 和本 Task，提供可直接打开、无需另启服务的原型入口。你拥有主流程与视觉，和业务 Block owner 直接对齐具名 Block、状态和能力假设；如果发现建议的层级走不通，带证据提出替代并同步。保留原型旧目录其他文件、正式源码和运行数据。无须再委派。完成时把路径、实际走过的场景和仍需判断的事项反馈给 mezu。

交付：[静态入口](../../../workbench/prototype/workspace-review/index.html) · [场景、组合与截图](../../../workbench/prototype/workspace-review/README.md)。从 `file://` 用 Chrome 147 在 1440×1000 和 390×844 实走 WB-1～WB-4：材料返回保原主体、选中、草稿和焦点；源码/组件进入草稿后可从新反馈读回同一材料；状态结果未知只在原反馈核对；缺配置、未准入、空、失败分开。浏览器未发 HTTP(S) 请求。未启动服务、未修改 6237、正式源码或旧原型。

已与 madi 对齐具名 Block、普通状态 `open / addressed / resolved` 与模拟能力。留待组合验收决定窄屏队列是否需要额外快速切换，以及正式 Native 草稿允许携带的资料和旧现场深链的精确映射；本次样本不验证正式接口。
