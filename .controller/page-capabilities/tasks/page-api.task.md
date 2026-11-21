---
schema: task
status: completed
agent: lili
description: 原生页面能力合同与同源描述、客户端、生成资产。
---

交付贡献：为[整体交付](../page-capabilities.delivery.md)提供唯一合同链，供宿主绑定及 agent 使用。维护 service-contract 投影、Page 公共能力合同、package exports、根生成脚本及[模型](../../../.docs/designs/page-capabilities.md)。保留无关工作区内容、运行实例和持久资料。

已调查：现有 describeContract 可投影 Zod/oRPC；原生 Inspection 与 Feedback 合同可复用；HTML provider/Runtime scope/CSS preview/Composer 均有真实实现。CBM 索引绑定旧 xpm 根，当前使用限定源码证据，不依赖旧图结论。

已完成：`service-contract` 使用原生 oRPC `implement` / `createProcedureClient` 绑定输入输出校验、类型化调用与动态 invoke；Page 合同组合原 Inspection/Feedback 和原 Composer Notes 合同，元信息与 schema 同源派生。新增 `@dancingai/inspection-page/client` 公共类型/入口与 schema export，根生成流程输出 132 个原生方法的 JSON 和完整 Markdown 方法表。

实际消费者：Page Workspace 安装原宿主 client，页面脚本和 Playwright 使用 `window.dancingai.page`；同包外部 TypeScript 消费检查已通过。接口及当前支持已合入[模型](../../../.docs/designs/page-capabilities.md)，运行示例见[使用说明](../../../packages/page/docs/client.md)。原生声明拥有精确签名；未维护第二份可编辑方法注册表。
