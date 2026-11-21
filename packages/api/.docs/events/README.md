---
schema: document
description: Events domain value, scenarios and design-system entry; proposals are distinct from shipped delivery mechanisms.
links: [./object-events.md, ./subscriptions.md, ./roadmap.md]
---

# Events 设计体系

Events 的价值是让一个领域已经发生、已经接受的变化，能被其他参与者按自己的关切发现、筛选、理解和处理，而生产者无需认识每个接收者。用户的 [原始思考](../.sketches/disscussions/mythoughts.md) 指出了共同基础：**事件是结构化对象，关切可以由对象字段及变化前后状态表达。** 事件名称可以是一个字段，但不能成为唯一的订阅维度。

当前阶段是理解理念、研究方案和设计体系，未选择下一轮实现。现有产品能力只有 [delivery 租约与重试](../README.md)，具有真实 Inspection 消费证据；同步对象 dispatcher 已退回 [探索原型](../.sketches/object-dispatch/README.md)。以下内容明确区分现状、建议和待讨论问题，不把目录或图里的模块当成已交付接口。

## 从实际场景看价值

| 使用者与场景 | 想表达的关切 | Events 的作用与边界 |
| --- | --- | --- |
| Agent 等待其他 Agent 的活动或消息 | 某个实例/session、命令、线程、状态或回复条件命中 | 复用对象条件订阅与消费进度模式；消息权限、路由和身份仍属于 Agents |
| 开发工具接收 Provider hook | 某个 session 的特定操作开始/完成 | 可路由已发生事实；阻止命令的同步审查属于有时限的决策协议，不能由事后通知冒充 |
| 人或 Agent 修改 Task 文件 | 状态发生转换，或当前 blocked 任务列表改变 | Context 解释文件对象与查询变化，Events 传播相应事实；“一次状态转换”与“当前列表变化”需要不同订阅语义 |
| 页面展示资源、聚合或关联视图 | 让视图及时刷新，重连后仍得到当前结果 | latest-state 订阅可合并中间失效通知；数据范围、完整性及快照衔接由查询所有者定义 |
| 文件变化触发 lint、构建或其他动作 | 特定 TS 文件确认变化后执行检查 | Events 提供匹配/触发输入；执行授权、去抖、任务合并、资源上限、输出和循环防护属于 workflow/工具 host |
| Inspection 向外部目的地发送活动 | 已提交活动送达，失败可恢复且旧尝试不能覆盖新结果 | 已有 delivery 可复用；领域事务、目的地权限、签名、保留与外部 I/O 由 Inspection 持有 |

共性收益是降低生产者与消费者耦合、复用订阅与恢复机制、让变化可解释。它不要求所有领域共用数据库、统一全部 event payload，或先部署独立事件服务。

## 体系阅读路径

| 想解决的问题 | 设计来源 |
| --- | --- |
| 与项目结构、Context、Agents、Inspection、workflow、app 如何分工；Events 内部有哪些职责 | [对象事件与模块架构](object-events.md) |
| SQL 谓词筛选与查询结果订阅有什么区别；匹配语言、日志、背压和恢复怎样选 | [订阅机制与方案研究](subscriptions.md) |
| blocked 当前结果与每次进入 blocked 动作应怎样跨域交接 | [本轮订阅交接研究](subscription-handoff/README.md) → [合同草案](subscription-handoff/contract.md) / [场景推演](subscription-handoff/scenarios.md) |
| 哪些已经存在，哪些是推荐方向，下一步研究和交付需要什么条件 | [路线图与决策清单](roadmap.md) |
| SQLite/Node 能力、xschema 影子数据与固定投影会话 | Context 所有的 [SQLite 专题](../../context/.docs/file-data-system/research/sqlite-subscriptions.md) |
| 当下执行范围、用户纠正、历史原型、实测及协作 | [当前任务](../.controller/tasks/file-data-events.md) 与 [本地控制入口](../.controller/controller.md) |

原始讨论文件保留不改。现有 package 用法以 [README](../README.md) 和 [公开导出](../src/index.ts) 为准，设计中的概念名和示意流程不构成 API 承诺。

## 当前推荐与开放性

推荐采用**分层可组合的能力**：生产者持有事实及对象解释，现有查询引擎负责条件/结果计算，Events 提供确有跨域需求的订阅、分发和投递机制，host 持有资源与执行权限。保持内嵌机制可独立使用，有真实跨进程需求后再增加适配器和服务入口。

优先用 xschema 持续查询检验边界，同时保留 Agent 事件筛选和 Inspection 持久投递两个不同参照。SQLite 适合复用，但不能把私有影子表变化等同于文件事实，也不能将每条事件的匹配等同于 JOIN/聚合结果的持续维护。下一轮究竟先做持续结果订阅、事件日志筛选还是轻量分发，留待这些模型讨论清楚后选择。
