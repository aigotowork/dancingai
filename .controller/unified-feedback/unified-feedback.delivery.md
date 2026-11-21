---
schema: delivery
status: completed
description: 全场景统一反馈模型、会话批量提交与 Inspection/页面/工作台迁移。
stages:
  domain:
    tasks: [./tasks/domain.task.md]
  consumers:
    tasks: [./tasks/api.task.md, ./tasks/inspection.task.md, ./tasks/product.task.md, ./tasks/page-service.task.md, ./tasks/local-files.task.md, ./tasks/workbench.task.md]
  integration:
    tasks: [./tasks/integration.task.md]
---

来源：[已接受提案](../proposals/unified-feedback.md)、[领域模型](../../.docs/designs/unified-feedback.md)。用户授权规划和实施，kanoza 负责整体模型收敛、消费者集成和验收。核心、API 和 Inspection 的专业贡献可在不重叠写范围内并行推进；合同接通后完成真实消费者验证。

完成条件：同主题多评论、每评论独立资源/回复/处理状态、一次提交多个会话；Inspection 与普通反馈使用共同业务事实；旧记录/固定资料可读；页面、Workbench、SDK、CLI 经原生合同可用；files/SQLite 与原请求 partial/unknown 语义保留。当前状态见各 Task，不以源码或通过局部测试替代完整集成。

验证由各实现者完成有意义的定向用例，kanoza 执行整合后的根构建、合同生成检查及实际产品链路；不重复无变化的已验范围。只用自有临时数据和端口，保留现有实例。设计决策归领域模型，精确签名归可执行原生合同。

已交付统一 Annotation/Response/Resource/Review 体系及全部声明消费者。当前模型见[统一反馈模型](../../.docs/designs/unified-feedback.md)；最终构建、202 项根检查、真实 Chrome/HTTP/SQLite 和兼容迁移证据及限制见[integration](./tasks/integration.task.md)。旧接口继续作为同一领域的兼容入口；没有更新运行服务或改写用户数据。partial/unknown 保留原回执并核对，不提供自动续写。
