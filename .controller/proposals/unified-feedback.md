---
schema: proposal
status: accepted
description: 将页面、文件、Inspection 与 Agent 反馈统一到 Annotation、Response、Resource 和会话模型。
models: [../../.docs/designs/unified-feedback.md]
deliveries: [../unified-feedback/unified-feedback.delivery.md]
---

用户于 2026-11-16 接受统一方向并授权整体规划、迁移和实现。目标是同一主题下可先编写多条评论再统一提交，每条需独立处理的评论拥有资源、回复和审查状态；一次请求可提交多个会话。

统一反馈领域的身份、内容、讨论、状态和资源。以现有 Annotation/Response/Resource 为内核，演进 Review 的有序成员能力承载会话。Inspection 提供保留类型、采集范围、时间、版本和覆盖缺口的证据；Issue 接口可作为兼容投影，不能继续持有第二份可独立写入的反馈状态。

保留既有文件/SQLite、原记录身份、历史和固定资料读取、请求核对与 unknown/partial 结果。用户运行数据不自动改写；提供可验证、幂等的显式迁移路径。普通回复不隐式关闭意见，Agent 报告处理与用户核对分别记录。
