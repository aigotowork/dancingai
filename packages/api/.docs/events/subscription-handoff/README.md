---
schema: document
description: Cross-domain subscription handoff research for current blocked results and per-entry actions.
links: [./contract.md, ./scenarios.md, ../subscriptions.md, ../../.controller/tasks/file-data-events.md]
---

# blocked 场景的订阅交接研究

本主题承载 2026-09-30 的有限研究：通过两个使用同一 Task 数据、但交付目标不同的场景，推导 Context、Events、host 与 workflow 的语义交接。来源为 [原始想法](../../.sketches/disscussions/mythoughts.md)、用户继续设计研究的要求，以及 [Task 中 H1–H4 的推进记录](../../.controller/tasks/file-data-events.md#当前有限研究blocked-订阅交接)。执行状态只在 Task 维护，此处不另建一套控制器。

| 场景 | 用户要得到什么 | 设计结论 |
| --- | --- | --- |
| A：blocked 任务当前结果 | 持续知道所选范围内哪些任务处于 blocked，允许跳过中间画面 | 固定查询会话输出 replacement + freshness；重连重新取得基线即可恢复当前答案 |
| B：每次进入 blocked 触发动作 | 每个符合约定的状态进入都产生一个可追踪动作意图，断线不无声漏掉 | 必须先有可承诺的来源历史，再讨论 cursor 与 action receipt；扫描/文件提示不能保证捕获每一次真实写入 |

“当前列表出现了一项”不等于“刚发生一次进入 blocked”。初始加载、分页/top N、范围变动、定义变化、重连都可能让项目出现在结果中，而没有新的领域转换。**两场景的交接必须分开，不能让动作消费者直接监听列表 added。**

- [合同草案](contract.md)：来源能力、作用域/身份、首次订阅、代次与通知、重连 gap、重复/未知、取消关闭及责任分工。
- [场景推演](scenarios.md)：用有限反例验证草案，列出未决选择与后续验证条件；是设计推演，不是测试证据。
- [当前结果订阅的实施边界](implementation-boundary.md)：新一轮并行准备结论；A 由 Context 句柄直接提供，无新增 Events 运行时；明确单槽/单等待者、自包含状态、终止锁存和未来消费者验收。
- [基础方案研究](../subscriptions.md)：保留函数/SQL/AST、日志与持续查询的总体选项，不在本主题重写。
- Context 的 [会话与消费主题](../../../context/.docs/file-data-system/topics/sessions.md) 和 [SQLite 研究](../../../context/.docs/file-data-system/research/sqlite-subscriptions.md) 是来源侧设计依据；新总体入口为 [文件数据体系研究](../../../context/.docs/file-data-system/README.md)。

当前推荐 A 用完整受限结果替换，B 先限定为“每个被完整接受并记录的状态转换”，且明确排除初始已 blocked、未知→blocked、范围/定义 reset 和扫描间不可见变化。如果用户需要“每一次实际文件状态进入”，来源必须先具备完整变更记录能力；仅增强 Events 投递无法补足来源事实。

本主题是拟议交接语义，所有操作名、字段组和消息类别均为讨论记号，不是新增 TypeScript/HTTP API，不固定数据存储实现、传输协议或独立服务。本轮无实现、集成或运行资源。

2026-09-30，双方已将 C1/C2 对齐为推荐设计基线，Context 的 [会话交接判断](../../../context/.docs/file-data-system/research/session-handoff.md) 拥有来源侧的接纳与 dirty 次序解释；本主题继续拥有 Events 交接与反例。C3–C6 仅在选择逐事件动作场景后继续收敛，当前不为结果订阅增加持久日志。该对齐不等于用户已接受全部架构或生产 API 已可调用。
