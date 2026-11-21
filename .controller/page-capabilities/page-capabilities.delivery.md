---
schema: delivery
status: completed
description: 页面能力统一合同、可发现客户端与实际面板/agent调用链。
stages:
  foundation:
    status: completed
    description: 原生合同、描述、类型化本地客户端、生成资产及页面生命周期绑定。
    tasks: [./tasks/page-api.task.md]
  integration:
    status: completed
    description: HTML/Runtime/CSS/Notes/资源/面板的实际调用和原结果恢复。
    tasks: [./tasks/capability-integration.task.md]
    depends_on: [{stage: foundation, condition: 同源合同与客户端可供宿主绑定。}]
  verification:
    status: completed
    description: 真实页面、跨宿主边界、包外声明与生成一致性验收。
    tasks: [./tasks/acceptance.task.md]
    depends_on: [{stage: integration, condition: 已选能力可从页面实际调用。}]
---

来源：[提案](../proposals/page-capabilities.md)。独立实施 owner 为 lili。规划、同源合同、实际宿主集成、生成资产及所声明消费路径已完成；当前支持合入[模型](../../.docs/designs/page-capabilities.md)。

验收：agent 从 describe 获得可验证参数和效果，通过相同合同调用实际能力；HTML/Runtime 材料进入唯一原笔记 owner，资源读取不重新采集，flush 明确保存结果；CSS 临时预览按所有权撤销；失效范围、重复请求、冲突和未知结果可解释且不重复派发。既有 runtime/feedback 调用保持可用。未接入 provider 明确列出原因。

结果：`window.dancingai.page` 暴露 132 个原生方法，完整[方法清单](../../packages/page/schema/page-capabilities.md)、[机器 schema](../../packages/page/schema/page-capabilities.json)和[使用说明](../../packages/page/docs/client.md)可直接消费。oRPC/Zod 是唯一接口来源，类型化 client、invoke、describe 和分发资产复用这条链。原面板与公开调用共享实际 provider、编辑器和生命周期；不要求所有内部 UI 调用经由 window。

验收证据：包外 TypeScript 消费与合同/共享会话 26 项，原 Page 回归 193 项，独立 Chrome 消费场景 1 项全部通过；Page 源码编译、browser bundle 构建和根生成一致性检查通过。Chrome 实际完成 React state、HTML/Console 材料 → Notes → 原 IndexedDB 保存/恢复，CSS 并发修改保留及原面板控制。详细命令与证据边界见[验收 Task](./tasks/acceptance.task.md)。

初次交付时，全局状态、布局关系尚无独立原生查询 procedure，未计入上述132方法；插桩 Runtime 借用宿主原连接，session/result 路径以受控 transport 验证，未启动新的远端 Runtime/认证服务。用户后续要求真实探索，已另由[探索交付](../page-agent-exploration/page-agent-exploration.delivery.md)补充3个原生查询、真实 HTTP/WS Runtime 和独立 agent 消费；当前支持见[模型](../../.docs/designs/page-capabilities.md)。其他语言 SDK 和额外网络协议不属于本次页面 client 交付。

分发产物已同步到公共 Page browser 及 API hosted browser 资产；未发布服务、提交 git 或迁移用户资料。现有 5432 实例和并行工作区保留。
