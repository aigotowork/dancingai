---
schema: proposal
status: accepted
description: 用原生 oRPC/Zod 合同统一页面能力、发现信息和客户端投影。
models: [../../.docs/designs/page-capabilities.md]
deliveries: [../page-capabilities/page-capabilities.delivery.md, ../page-agent-exploration/page-agent-exploration.delivery.md, ../page-objects/page-objects.delivery.md]
---

用户已批准整体规划和推进。目标消费者为现有面板、页面内脚本与 Playwright agent。原生领域合同拥有输入、结果、错误和元信息；共享投影负责描述与调用，宿主绑定实际能力和生命周期。

接受：统一 `window.dancingai` 发现入口；保留已有 runtime/feedback 入口；优先复用现有合同、provider、Composer 和 Session，完成发现→采集→添加笔记→读取资源→确认保存的真实链路。完整方法范围及分期归属见模型。能力未接入时明确不可用，不能以空成功结果冒充支持。

不包含生产发布、服务凭据管理或用户数据迁移。额外网络协议仅在实际消费者需要时添加。现有 TypeScript 客户端直接派生类型，发布资产由根生成入口派生，不维护第二份方法注册表。
