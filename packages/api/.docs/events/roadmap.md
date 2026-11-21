---
schema: document
description: Events capability horizons, research dependencies and open architecture decisions.
links: [./README.md, ./object-events.md, ./subscriptions.md]
---

# Events 路线图与决策

方向依据为 [用户原文](../.sketches/disscussions/mythoughts.md) 和当前要求：先设计 Events 在项目中的关系与内部体系，不急于实现。以下按用户价值和前置条件排列，没有工期承诺；“推荐”仍是设计建议，不等于已经授权新的编码切片。当前执行与原型处置见 [Task](../.controller/tasks/file-data-events.md)。

## 已有能力与当前成果

- 已有正式能力：delivery 的 due/claim/settle、租约 fencing 和有限重试，Inspection 有真实消费；[原验收](../../../.controller/tasks/v1-migration/event-capabilities.md) 保持原范围。
- 当前设计成果：[价值与场景入口](README.md)、[项目/内部模块模型](object-events.md)、[订阅方案研究](subscriptions.md)。这构成讨论基础，不宣称事件平台已交付。
- 历史原型：同步 dispatcher 已移入 [sketch](../.sketches/object-dispatch/README.md)，正式入口恢复原 delivery。它不决定下一轮路线。
- 本轮有限研究：[blocked 订阅交接](subscription-handoff/README.md)；草案针对 R1 与 R2/R3 的分界，给出来源保证、首次订阅、恢复及动作回执语义。推进与未决接口问题由 [Task](../.controller/tasks/file-data-events.md#当前有限研究blocked-订阅交接) 维护。

## 按价值分阶段的候选方向

| 方向 | 用户得到的结果 | 先解决的条件 | 未来验收依据 |
| --- | --- | --- | --- |
| R1 固定范围的持续查询 | 文件变化后，已有任务/资源视图保持最新 | Context 投影会话、范围/定义代次、baseline、coverage 和 replacement/invalidation 含义；决定是否需要 Events 公共协调 | 初始结果→修改→刷新→新结果；JOIN/聚合/排序；无变化；partial/reset；断线重建；不能把 scope 切换报成文件删除 |
| R2 可声明的事件条件订阅 | Agent/工具能按完整对象字段订阅已发生事实，条件可保存或由 CLI 配置 | 明确来源对象与 SQL/参数/类型映射，复用既有执行器，选定起点与取消策略；真实独立消费者 | before/after、缺失/null、拒绝/错误、重复与顺序、订阅创建/取消；与现有 Agent 身份/精度合同兼容 |
| R3 可恢复的事实交付 | 离线/重启后按约定续读，外部投递可恢复 | 来源日志或同事务 intent、稳定身份、cursor/retention、重复处理和有限容量；先判断原业务是否真的需要每条事实 | commit/rollback、丢提示、重启、lease 过期、旧尝试、效果未知、保留缺口与终止排空 |
| R4 显式跨域自动化 | 文件变化触发检查、反馈事实触发 Agent 工作，结果可追踪 | Workflow 拥有命令权限、去抖/合并、并发与循环控制；事件消费不等于任务授权 | 一个真实业务闭环及失败/重复输入；业务处理与消息投递状态分别可见 |
| R5 服务与协议组合 | 多进程/远程参与者使用统一能力入口，无需共享私有源码 | 有明确产品与部署需求；来源权限、配置、SDK 协议、恢复和运行成本已知 | 独立公开客户端、重连/授权撤回、协议版本、运行资源生命周期与实际运维证据 |

R1 和 R2 是不同的候选起点，不强制先后全部实施。R3 不是做完 R1 的必选项；只有 latest-state 场景可以通过重新读取恢复。R4 由实际 workflow 场景牵引，R5 不应因目录名 Events 自动获得独立进程。

## 专题研究与证据出口

| 专题 | 当前认识 | 下一步若需要，应得到什么证据 | 责任 |
| --- | --- | --- | --- |
| SQLite 订阅基础 | 原生机制不等于任意 SELECT live subscription；Context 私有表随请求范围变动 | 固定会话/代次设计、事务发布点、结果语义与隔离方案 | Context 主控；[专题](../../context/.docs/file-data-system/research/sqlite-subscriptions.md) |
| 公共对象匹配 | 函数、SQL、条件 AST 各有不同消费方式；无需立刻创造 DSL | 同一个真实对象和条件在选定输入/运行端的类型、缺失值、错误与预算合同 | Events，与原 producer 协作 |
| 日志与投递恢复 | Agent 与 Inspection 的现有模式各自成立，不能直接合并私有状态机 | 明确需求究竟是当前结果还是每条事实；如需恢复，提供跨崩溃点的记录/重放/重复证明 | 原领域 + Events |
| 慢消费者与资源 | latest-state 可合并；逐条事实需要有界积压与恢复策略 | 实际更新量、对象/结果大小、消费者时延、容量达到上限时的可解释行为 | Events + host |
| 远程标准与工具 | CloudEvents 可统一外层上下文；broker 不提供业务授权或结果语义 | 真正跨进程的契约/SDK/部署比较，不只做 import/接口示例 | app/product owner + Events |
| 跨域动作及审查 | 通知、命令和阻断式决策不同 | Hook 截止时间与授权协议、workflow 去抖/防循环、动作结果回执 | Agent/hook 或 workflow owner |

不要求现在启动所有研究。先用 R1/R2 的实际场景回答开放决策，只有设计结论依赖的技术不确定性才做有限探针；大型性能测试、服务部署或新框架引入都需要真实问题依据。

## 开放决策

| 决策 | 当前建议 | 何种需求会改变建议 |
| --- | --- | --- |
| D1 首要语义 | 先讨论 xschema 当前查询结果持续更新，同时保留事件筛选独立概念 | 明确要求每次状态转换都执行动作时，先设计可靠来源/日志与重复处理 |
| D2 查询订阅的归属 | Context 持有结果解释、投影与计算；Events 提取真正可复用的生命周期/通知机制 | 其他领域出现相同调度/结果协议时再提取更通用的机制，仍不转移查询权威 |
| D3 对外条件 | 数据库场景优先现有 SQL；纯内嵌场景允许函数谓词 | 非代码客户端要求受限、可移植条件时，研究条件 AST 的成本与语义 |
| D4 结果通知 | 任意查询先选 replacement 或 invalidation；有稳定键再选 delta | 大结果/高频更新证明全量成本不可接受，且能给出正确 diff 合同 |
| D5 持久性 | 不默认新建全局事件库；复用原日志或明确会话当前状态 | 离线不漏、审计或历史回放成为真实要求时，定义独立保留与恢复合同 |
| D6 公共 envelope | 不强制所有领域重写事件；跨边界时可映射标准上下文 | 多种真实 producer/client 的互操作需要一致传输格式时选择标准 binding |
| D7 运行形态 | 内嵌能力 + host 装配，保留 package 现有身份 | 独立进程、共享订阅管理或跨设备需求成立时设计应用/产品 |

这些是可讨论的问题，不是一次必须全部回答的问卷。用户确认方向后，选一条有明确参与者与成功结果的 Delivery/Task；设计文档不自行转成实施授权，也不把未决问题伪装成 API 已定稿。
