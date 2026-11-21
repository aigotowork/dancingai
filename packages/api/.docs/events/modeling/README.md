---
schema: document
description: Events 独立支撑领域模型；区分当前投递状态转换、Inspection 实际接线与对象订阅研究
---

# Events：让已提交事实的投递尝试可恢复、可结算

一个项目已经产生活动，例如 Inspection 保存了一次 Review 相关事实，用户希望将它通知外部系统。网络可能失败、进程可能中断、旧请求可能很晚才返回；Events 当前提供的价值，是让调用者用一致规则判断何时尝试、如何认领以及哪次结果仍可结算。

Events 更广的愿景是让消费者按结构化对象表达关切。这个方向已有独立[设计体系](../README.md)，本页不重新定义它。本次解释当前最小已落地能力与未来订阅的边界，供 DancingAI 引用。[结构化索引](system-index.json)是人工阅读投影，精确 API 由[公开入口](../../src/index.ts)与[声明/实现](../../src/delivery.ts)拥有。

## 1. 当前真正有什么

| 材料 | 当前含义 | 证据范围 |
| --- | --- | --- |
| `@dancingai/events` 正式包 | 三个纯函数 `isDeliveryDue`、`claimDelivery`、`settleDelivery`，四个状态相关类型 | 本次核读[manifest](../../package.json)和源码；没有 listener、存储、进程全局量或运行依赖 |
| Inspection dispatcher | 已实际 import 该包，在自己的事务前后计算 claim/settlement | 本次核读[实际消费者](../../../inspection/server/src/application/event-delivery.ts)；持久化与 I/O 由 Inspection 提供 |
| 既有迁移执行 | 公共导出、租约竞争、真实 repository、签名 publication、restart/retention 等有历史证据 | [迁移 Task](../../../../.controller/tasks/v1-migration/event-capabilities.md)拥有其当时环境与范围，本次未重跑 |
| 对象 dispatcher | 2026-09-29 的同步对象分发探索，随后隔离 | [原型说明](../../.sketches/object-dispatch/README.md)；不在正式导出/default build，不接受新消费者 |
| 对象/SQL 订阅、blocked 交接 | 设计、推演和未来条件 | [订阅交接](../subscription-handoff/README.md)；不是已交付通用 bus 或业务执行链 |
| 本次新检查 | 文档/JSON/源码引用与接线静态核对 | [检查记录](checks.json)；没有安装、生产修改、业务执行或性能证明 |

## 2. 概念、身份与数据归属

前六项是当前 delivery 所需概念，后两项说明设计方向；领域事实和投递意图由生产者拥有，不强加一个通用事件 envelope。

| 概念 | 意义与身份 | 生命周期与权威 |
| --- | --- | --- |
| Source fact（来源事实） | 已发生并被原领域接受的活动；例如 Inspection `ActivityRecord.id` | 原领域定义内容、版本、权限、事务与保留，不由 Events 生成或验证 |
| Delivery intent（投递意图） | 向一个目的地交付一个事实的持久意图 | 生产者的稳定 delivery ID 与 event/destination 关联；与单次 attempt token 不同 |
| DeliveryState | pending/sending/delivered/failed、attempts、nextAttemptAt 和可选租约/完成时间 | 在调用者的原行内保存；函数只生成下一行候选，不提交、不变更输入 |
| DeliveryClaim（认领的尝试） | 一次 due 认领后的 sending 状态，含新 token 与期限 | 先原子保存，再进行外部 I/O；attempts 在认领时加一 |
| DeliveryPolicy | lease、maxAttempts、retryBase、retryMax 的界限 | 调用者验证并提供；纯函数不替宿主授权或验证所有输入 |
| Settlement（结算） | 对最新行和原 token 检查后的下一状态提案 | 匹配成功才可保存；undefined 表示本次不产生写入，不能覆盖新认领或已删除记录 |
| Object event（设计） | 带业务字段及可选 before/after 的来源对象事实 | 类型名可作为字段，非唯一匹配维度；没有正式通用对象事件 API |
| Subscription / action intent（设计） | 消费者关切与进度，以及 workflow 对某次变化接受的动作 | 来源日志/代次、通知、消费位置、业务执行回执各有 owner；不能合并为 delivered |

时间统一为有限 epoch 毫秒，attempts 为非负安全整数，policy 各界限为正安全整数且 `retryMaxMs >= retryBaseMs`。每次 claim 必须使用新鲜非空 token，实际 I/O timeout 应小于 lease。这些是**调用者的前置义务**，并非函数已做运行时校验。Events 不读墙钟；`now` 全由调用方传入。

## 3. 当前状态转换

```mermaid
stateDiagram-v2
  [*] --> pending: 生产者提交 intent
  pending --> sending: 到期且未耗尽 / claim 新 token
  sending --> sending: lease 到期且未耗尽 / 重新认领
  sending --> delivered: 最新行 token 匹配且 publish 成功
  sending --> pending: token 匹配且失败，仍有次数 / 延迟重试
  sending --> failed: token 匹配且失败，次数耗尽
  failed --> pending: Inspection 管理员显式 retry
```

图中的创建和最后一条 retry 由 Inspection 等调用者实现，不是 Events 的第四个操作；前置授权/保留/目的地拒绝也由调用者决定是否记 failed。

| 判定 | 准确语义 | 容易误解的边界 |
| --- | --- | --- |
| pending 到期 | `nextAttemptAt <= now` | due 只表示进入领域接纳检查，不等于获准发送 |
| sending 到期 | 存在 `leaseUntil` 且 `leaseUntil <= now` | 没有 leaseUntil 的历史 sending 行不可认领，保留兼容语义 |
| claim | due 且 attempts < maxAttempts，返回 sending 和新 lease | 耗尽返回 undefined，不自动把原行改成 failed；调用者负责分类/存储 |
| settle fence | 最新行仍 sending，且 token 等于原 claim token | 只到期但尚未被重新认领时，原 token 仍能结算；期限本身不废除结果 |
| 成功 | delivered + deliveredAt，清除租约字段 | 仅表示 publisher adapter 接受，不等于接收方已完成业务 |
| 失败 | 次数耗尽则 failed，否则 pending；清除租约，计算 nextAttemptAt | `nextAttemptAt = now + min(retryMaxMs, retryBaseMs × 2^min(30, attempts−1))`；失败分类仍由领域提供 |
| 行缺失／旧 token | 返回 undefined | 不重建被删除行，也不回退新尝试状态 |

转换保留 opaque 领域字段及其引用；不解析 payload、不分配 event ID、不改变协议版本、不提供全局顺序。原子 read/compare/write 必须由调用者放进同一事务，仅把纯函数放在两次独立读写之间不能获得并发保证。

## 4. Inspection 怎样使用它

```mermaid
sequenceDiagram
  participant Domain as Inspection 业务用例
  participant Repo as Inspection repository
  participant Worker as Inspection dispatcher
  participant Events as Events 纯转换
  participant Target as Publisher / 外部目的地
  Domain->>Repo: 同事务保存业务事实、activity、delivery intents
  Worker->>Repo: 开启事务，检查 operator/project/retention/destination
  Worker->>Events: isDeliveryDue + claimDelivery
  Events-->>Worker: sending 提案 / undefined
  Worker->>Repo: 保存 claim 并提交
  Worker->>Repo: 重核目的地 revision、项目与保留条件
  Worker->>Target: 事务外的一次 publish
  Target-->>Worker: 接受或失败/超时
  Worker->>Repo: 新事务读取最新 delivery
  Worker->>Events: settleDelivery(latest, originalToken, result)
  Events-->>Worker: 下一状态 / undefined
  Worker->>Repo: 有提案才保存
```

[`activity`](../../../inspection/server/src/application/service-operations.ts)在调用者事务内保存活动并调用 [`enqueueActivity`](../../../inspection/server/src/application/event-delivery.ts)，为当时 enabled 的目的地创建原 intent。dispatcher 在同一 repository 上领取，有限批次并行尝试，事务外调用 publisher，然后按原 token 对最新行结算。没有第二套 Events 数据库。

Inspection 保留 operator 与 project 权限、`project:admin` 的 configure/list/retry、destination revision、Review retention 撤回、配额、timeout/shutdown 和 failure 分类。发布前再检查是已核读的防护，不把它扩张成“跨进程撤回与远端接收原子发生”的保证。外部已接收字节也无法由本地撤回抹除。

Events 本身没有持久性或调度保证。选定 Inspection repository/worker 后才形成其可恢复投递行为；租约过期、崩溃和丢失回复允许重复尝试，有限次数也允许终态 failed。因此不能承诺最终必达、exactly-once、源流全序或外部业务只执行一次，接收者若需要去重须使用原领域稳定身份。

## 5. 当前接口与调用者所需供给

正式包只有三项运行操作。为使接口表完整，第四行列出实际公开的输入合同；不是补造一个新服务。

| 公开操作／合同 | 输入 | 输出与责任 |
| --- | --- | --- |
| `isDeliveryDue(state, now)` | 原状态与 epoch 毫秒 | boolean；不授权、不读存储、不修改原行 |
| `claimDelivery(state, now, leaseToken, policy)` | 经领域接纳的 due 行、新 token、已验证 policy | `DeliveryClaim` 或 undefined；必须在原事务保存后才发送 |
| `settleDelivery(current, leaseToken, now, succeeded, policy)` | 最新可缺失行、原 token、尝试结果 | `DeliveryTransition` 或 undefined；只匹配当前 sending token，不查远端效果 |
| `DeliveryPolicy`／`DeliveryState` | 由宿主提供并验证的时间、次数、界限及原领域扩展字段 | 编译期结构与转换前置条件；没有构造、存储、关闭或订阅方法 |

## 6. 五个具体场景

以下前三个为当前行为推演，后两个为现有设计讨论；它们都不是本次业务执行证据。

### A. 项目活动成功通知外部系统

前提：原 Project/operator 有权，目的地 enabled，publisher 配置有效。Inspection 在业务事务中产生活动 E 和投递 D；worker 检查 D 到期，认领 token T1 并提交，发布成功后重新读取 D，以 T1 结算 delivered。

结果是 E/D 的稳定关联与发布接受时间。若目的地关闭、revision 改变或 Review 已撤回，Inspection 按自己的规则停止/分类；函数自身不会恢复授权。delivered 不能证明外部系统已经处理了 Review。

### B. 第一次发布超时，第二次已完成，旧失败才返回

前提：D sending(T1)，进程中断或请求迟迟不返回。lease 到期后仍有次数，另一次事务认领 T2；第二次发布与结算完成。T1 后来返回失败，使用最新 D 结算得到 undefined，不能把 delivered 改回 pending。

这解决旧结果覆盖问题，却不证明 T1 没到达目的地；接收方可能见到两次同一 D。若只到期、尚未领取 T2，T1 仍可结算。对应历史真实竞争证据见[迁移 Task](../../../../.controller/tasks/v1-migration/event-capabilities.md)。

### C. 自动尝试用完，由管理员明确重试

前提：每次失败都按 capped delay 重排，最后进入 failed。管理员检查原因，以原 delivery ID 调用 Inspection `retry`；通过 `project:admin`、failed 状态和保留检查后，原 intent 回到 pending，attempts=0。

新的尝试仍关联原 event/destination，不能新建 ID 隐藏历史。非 failed 行冲突，被 retention 隐藏或已不存在的记录 not-found。这个操作属于 Inspection，不是 Events 的自动无限重试能力。

### D. 持续看到当前 blocked 任务列表（设计边界）

目标是“现在有哪些任务被阻塞”，允许跳过中间画面。已有[实施边界研究](../subscription-handoff/implementation-boundary.md)推荐 Context 固定查询会话直接给出原子 initial + pull next、完整受限结果和 freshness；首轮不新增 Events runtime，不恢复 dispatcher 原型。

重连重新建立当前基线；同 generation 的 stale/degraded 仍需独立通知 revision。新列表里多一项可能来自初次读取、范围变化或恢复，不能据此执行“刚进入 blocked”的业务动作。本页只解释该研究，没有核验 Context 当前实现。

### E. 每次进入 blocked 都触发一个动作（提案）

目标是“每个已完整接受并记录的有效 nonblocked→blocked 转换都有一个可追踪动作意图”。这要求 producer 提供可比 before/after 与历史连续性，Events 的拟议匹配/消费层保留原事件、定义和 cursor，workflow 以稳定规则/事件键接受意图，并另行授权动作。

初始即 blocked、未知→blocked、定义/范围 reset 不自动算进入；扫描间未观察到的变化不能由 delivery 补造。日志 gap 要显式暴露；动作回复丢失时是未知执行结果，不能因为通知重发而再次执行。具体来源日志、去重、恢复政策仍待被选定的实施任务兑现，见[合同草案](../subscription-handoff/contract.md)。

## 7. 与其他领域的关系

```mermaid
flowchart LR
  Inspection[Inspection 活动与 repository] -->|当前实际调用| Delivery[Events due / claim / settle]
  Agents[Agents 消息 / SQL 过滤 / reactions] -. 未来另行适配 .-> Proposal[对象事件订阅提案]
  Context[Context 固定查询会话] -. 设计推荐直接提供 .-> View[当前结果 consumer]
  Context -. 有权威日志才可讨论 .-> Proposal
  Feedback[Feedback / Capture 已接受事实] -. 未建立新接入合同 .-> Proposal
  Proposal -. 通知输入，不授权执行 .-> Workflow[获准的 workflow / host]
```

其中实线 Inspection→Delivery 是生产源码接线；Context→View 虚线表示**设计推荐**，图中不判断 Context 当前实现进度。Context/xschema 的当前 QuerySession 实现以其独立模型和声明为准；本页其余虚线为 Events 未来适配候选。

| 邻域 | 当前状态 | 不能合并的语义 |
| --- | --- | --- |
| Inspection | implemented：唯一核读的生产 delivery 消费者 | 活动事实、访问权限、存储和外部 publisher 仍归 Inspection |
| Agents | proposed：将来复用需独立适配；当前已有自己的 SQL 事件过滤和 postcommit reactions | bigint ID、raw JSON、消息 sender/线程/消费 cursor 不能替换为通用 envelope；Agent ack 不是 Events settlement |
| Context / xschema | manual/proposed 的设计分工；当前结果 A 推荐无新增 Events 依赖 | 查询最新状态、每次接受转换和文件世界全部写入是三种不同保证 |
| Feedback / Capture | proposed：尚无本次可确认的生产接入合同 | 自己的事实、版本、提交、证据和人类接受规则；不能从数据库字段猜出可发布事件 |
| Harness / workflow / app | manual 治理与未来显式装配 | 规则和工具授权不由订阅命中授予；host 负责资源/调度，workflow 负责业务意图及恢复 |

不需为“通用”而把全部领域放进一个数据库或 broker。未来扩展先需要真实消费者、来源事实权威、身份/保留/恢复合同和重复/未知场景证据。现有 [Events 设计体系](../README.md)与[路线图](../roadmap.md)继续拥有这些讨论；本模型不把未定方向转成待执行实现。
