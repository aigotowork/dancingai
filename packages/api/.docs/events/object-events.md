---
schema: document
description: Events domain model, project/module relationships and reusable capability boundaries.
links: [./README.md, ./subscriptions.md, ./roadmap.md]
---

# 对象事件与模块架构

本页是 [Events 设计体系](README.md) 的架构模型，依据 [用户原文](../.sketches/disscussions/mythoughts.md)、[项目可组装架构](../../../.docs/designs/composable-system.md) 与实际 Agent/Inspection 源码推导。现有 delivery 与探索性设计明确分开；具体实现任务暂停，图中的候选职责不预先对应新目录、package 或进程。

## 1. 在整个项目中的位置

Events 是 `capabilities/` 下可组合的横向领域能力，负责“订阅者怎样表达关切、怎样得到已发生事实以及怎样理解投递结果”的公共机制。不同领域仍解释各自事件的业务含义。它不接管 Context 的资源解析、Agent 的消息权限、Inspection 的活动事务，也不拥有所有项目的统一消息库。

| 项目层 | Events 的关系 | 实际/候选复用方式 |
| --- | --- | --- |
| `capabilities/xschema` | 文件对象、模型、查询、观测与投影的所有者 | 候选：Context 产生已接受对象变化或查询结果变化，组合方交给 Events 分发；Context 自己使用的内部失效机制无需绕行公共总线 |
| `capabilities/agents` | Agent 身份、消息、历史、订阅业务与宿主协议的所有者 | 已有 SQL 事件筛选和 reactions；将来通过领域公共适配接入通用机制，不复制私有 KV、SQL view、sender 或 session 合同 |
| `capabilities/inspection` | Runtime/活动事实、事务、访问权限、保留规则的所有者 | 已使用 Events delivery 的 due/claim/settle；未来对象通知是另一个明确场景，不能用它取代原投递事务 |
| `capabilities/feedback` / `capture` | 各自记录、版本、提交与证据的所有者 | 候选：使用公开、已提交的事实通知消费者；目前没有新的接入约定，不从数据库内容推断可发布事件 |
| `workflows/` | 跨领域动作的业务意图与恢复 | 候选：将文件变化接到 lint、将反馈接到 Agent 工作；匹配只提供输入，不自动授予执行/修改权限 |
| `apps/` | CLI/HTTP/浏览器/Agent host 的入口与生命周期 | 组合 capability 实例、原有数据库和 watcher，授权订阅及目的地，启动/停止/排空资源；独立 Events app 需真实服务化需求 |
| `products/` | 明确版本和配置的发行组合 | 选择已有能力和 app；不会把设计中的平台愿景直接写进现有固定 release |
| `harness/` 与独立工具 | 指导消费方式或承担具体检查动作 | 指导描述可用合同，工具接收 workflow 的显式调用；不是 Events 的领域实现目录 |

下面实线表示现有消费，虚线表示候选合作方向；箭头表示提供事实/调用能力，不表示所有模块都应直接 import 同一 package。

```mermaid
flowchart LR
  Inspection[Inspection 活动与投递协调] --> Delivery[Events delivery]
  Context[Context 文件模型与查询会话] -. 已接受对象或结果变化 .-> Events[Events 订阅与分发候选]
  Agents[Agents 消息与操作事实] -. 领域授权适配 .-> Events
  Feedback[Feedback 已提交事实] -. 独立未来场景 .-> Events
  Events -. 通知输入 .-> Workflow[跨域 workflow]
  Workflow -. 显式调用 .-> Tools[Agent / 检查工具 / 领域命令]
  Host[App host] -. 配置作用域与资源 .-> Context
  Host -. 注册消费者与目的地 .-> Events
  Host -. 运行与关闭 .-> Workflow
```

复用的单位是行为合同及相应实现，不是整段业务代码。共享 package 不意味着共享库文件；两个实例的存储、工作区、权限和生命周期仍应由组合者分别绑定。

## 2. 领域词汇与数据权威

| 概念 | 含义 | 权威/约束 |
| --- | --- | --- |
| Source fact | 在来源中发生或被观察到的事实 | 原领域决定何时可接受；文件提示不是内容事实，hook 报告也不自动证明命令成功 |
| Object event | 对一次已接受事实或观察变化的结构化描述 | 生产者拥有字段、类型、版本与来源；完整对象可参与筛选，事件类型只是一个可选筛选维度 |
| Event log | 有保留边界、读取位置和顺序的事件记录集合 | 可选设施；事件对象存在不等于它已被记录或可回放，历史记录与当前对象状态不同 |
| Subscription definition | 来源范围、选择条件和所需交付方式 | 订阅者表达关切，host 授权；“想读什么”与“有权读什么”分开 |
| Subscription instance | 一次活跃订阅的注册、基线、进度及关闭状态 | 可为内存生命周期或持久记录；定义不等于活跃连接、游标或消费凭据 |
| Matcher | 判断某个对象是否符合事件条件的机制 | 使用明确的字段及缺失值语义；可以借用 SQL 引擎，不必共享一种新语言 |
| Query subscription | 在稳定范围上持续观察一个查询的结果 | 查询所有者解释范围、关系、聚合、排序、完整性及可比性；与逐事件匹配不同 |
| Dispatch | 为已接受事实选择订阅，并安排接收处理 | 负责这次选择/调用的结果，不制造业务事实，也不证明 downstream 成功 |
| Delivery intent / attempt | 对某目的地的交付意图及一次实际尝试 | 意图身份、尝试 token、源事件身份不同；外部效果未知时不自动保证无重复 |
| Host / transport | 实例装配、资源、进程、通信与外部效果 | listener/watcher/socket/凭据/计时器归 host；transport 成功与业务处理成功分开 |

对象事件并不要求固定成 `{name, body}`。它可以直接包含 subject、session、path、before/after、原因等领域字段，也可以由对外协议映射成 envelope。是否有公共上下文字段，要由实际跨域/跨进程需求决定；CloudEvents 等格式属于可选的传输标准，详见 [方案研究](subscriptions.md#5-技术方案研究与取舍)。

### 事实、命令和决策

“文件内容被观察为 X”“检查已经完成”“消息已经提交”是事实；“请运行检查”“请求写文件”是命令；“是否允许当前操作继续”是决策请求。Events 可以传送不同消息形态，但本轮事件模型不合并它们的语义。

尤其用户提到的 hook 审查：如果工具在执行之前等待允许/拒绝，需要有截止时间、当前 session/operation 绑定、拒绝策略与单次回复合同。发布一个事后事件不能倒推阻止操作；这个同步控制协议应由 hook/Agent host 持有。匹配后的自动 lint 则是 workflow 的显式动作，需处理自己的结果、重入和循环，而不是在 matcher 中偷偷执行。

## 3. 身份、变化前后值与可比性

以下是必须做出的语义决定，不是已发布的统一字段列表。

| 维度 | 建议原则 | 容易混淆的情况 |
| --- | --- | --- |
| 来源身份 | 绑定 producer 及其授权的数据作用域 | 同一 path 在不同 workspace 不是同一对象 |
| 主体身份 | 由领域给稳定键；没有稳定键就明确使用路径身份 | 路径身份下 rename 可表现为 removed+added，不能凭猜测关联 |
| 事件身份 | 若要重放/去重，用来源内稳定的 occurrence identity | 同一主体更新多次是多事件；相同对象引用不是 event ID |
| 对象版本 | 描述业务/观测对象的版本 | 不能把订阅游标、重试次数或 delivery token 当对象版本 |
| 观测代次 | 说明哪个范围内的观测/投影已接受 | 不是全系统总序或文件系统事务版本；时间戳也不形成可靠总序 |
| before/after | 说明前后各自是否存在、是否完整及来源 | null 表示已知不存在时，未知/未读取不能再复用 null |
| 重复与顺序 | 按来源明确去重键、可保证的顺序和缺口行为 | 到达顺序、开始调用顺序、外部效果完成顺序不同 |
| 大字段 | 可用有版本的不可变引用及明确字段覆盖控制体积 | 只给当前文件路径，事后重读未必是原事件内容 |

对于 Context，完整观测之间的差异可以描述“观察到 added/updated/removed”。没有完整前后观察，就只能表达未知、失效或需重建，不能宣称确定删除。两个扫描之间文件变了又改回，可能没有差异；这种观察机制不证明捕获每一次写入。Events 不替 producer 填补它没有观测到的历史。

候选变化形式可以是完整快照、字段 patch 或不可变版本引用。首次可读性与 before/after 需求倾向于完整的受限对象快照；大对象场景再比较 patch/ref。patch 要有基准版本、字段删除与缺失语义，不能只为减少字节而省略恢复合同。

## 4. 内部体系与可选实现

建议先把下面职责边界讲清，再按选定场景决定物理模块。当前只存在 `src/delivery.ts` 和公共 `src/index.ts`；不预建未使用的子包。

| 内部职责 | 提供什么 | 需要什么；不拥有什么 |
| --- | --- | --- |
| 订阅定义与生命周期 | 注册/取消、起始方式、错误与关闭结果 | 借用已授权来源/目的地；不解析资源或选择 Actor |
| 匹配 | 对明确对象执行条件，隔离/报告匹配失败 | 可用同进程 predicate 或来源提供的 SQL evaluator；不持有 Context 私有库 |
| 分发协调 | 将已匹配事件交给所选接收策略 | 借用当前注册与接收者；不把回调完成当持久交付 |
| 日志访问与消费进度（可选） | 已授权范围的读取、cursor、retention gap 和重建信号 | 复用原领域 log 或明确的外部日志；不默认复制第二套事实库 |
| 投递转移（已有） | due、claim、fenced settlement、有限重试计算 | 调用方原子持久化、目的地校验、I/O 与故障分类 |
| 有界异步交付（候选） | 明确 pending/in-flight、容量、取消、排空与慢消费者策略 | 实现前先选 latest-state 或每条事件语义；不默认开无限队列 |
| 协议/适配（候选） | 将上述公共能力绑定 Node/HTTP/其他运行环境 | host 持有连接/凭据；只有实际跨边界需求才引入 SDK/序列化 |

这些职责可以保持同一个 npm 包。同步 matcher/dispatcher 不需要存储，durable log adapter 可以有独立 Node 子入口，远程客户端可以在协议确定后另行导出；当前不承诺这些 package 路径。设计上避免让浏览器或纯计算调用方被迫带入 SQLite/native 依赖。

推荐的依赖方向是“订阅/分发规则使用必要的来源与接收能力，具体绑定在 host 组合”，而非生产者 import 某个全局事件单例。订阅方也不通过生产者私有实现获得数据库句柄。

内部协作可以按以下候选模型理解；虚线部分是按场景选择的持久化路线，图不要求全部实例化。

```mermaid
flowchart TB
  Host[Host：授权来源与目的地] --> Registration[订阅定义与活跃生命周期]
  Input[生产者已接受对象 / 日志读取结果] --> Dispatch[分发协调]
  Registration --> Dispatch
  Dispatch --> Matcher[条件匹配]
  Matcher --> Evaluation[函数或来源提供的 SQL 求值]
  Matcher --> Selected[本次命中及诊断]
  Selected --> Receiver[同步或有界异步接收]
  Selected -. 需要耐久交付 .-> Intent[领域事务中的 delivery intent]
  Intent -. claim / settle .-> Transition[已有 delivery 转移]
  Transition -. 已持久 claim 后 .-> Transport[Host 外部发送]
  Transport -. 原始尝试结果 .-> Transition
  Log[原领域日志与游标适配] -. 恢复读取 .-> Input
```

对象还需要明确借用或拥有关系：同进程通知可以借用 producer 的只读快照，但消费者不得修改嵌套值；写入日志或跨进程时需要有明确版本的序列化/快照，而不能长期保存一个随后会变动的对象引用。Readonly 类型本身不证明深度不可变，冻结/复制/引用策略应由实际对象成本和合同决定。

### 两条协作链

```mermaid
sequenceDiagram
  participant P as 领域 producer
  participant S as 原领域存储
  participant E as Events / 订阅协调
  participant C as 接收者
  P->>S: 接受事实并提交（如该领域需要存储）
  S-->>P: 原始提交结果
  P->>E: 显式提交后通知 / 原日志提示
  E->>S: 按授权来源匹配或读取（可选）
  E->>C: 分发已匹配对象
  C-->>E: 本次接收结果
  Note over P,E: 丢失提交后提示是否可恢复，由原日志/游标合同决定
```

对于 xschema 持续查询，Context 查询会话先产生具有可比性、代次和覆盖信息的结果变化，再交给通知层。Event dispatcher 不应自行取出 Context 私有表重做查询。若多个领域都需要通用的查询失效/重算协调，后续可研究提取机制，但查询含义和一致性边界仍由来源提供。

## 5. 现有实现中可以复用什么

### Agent：SQL 事件订阅模式

实际入口为 [`event-publication.ts`](../../agents/src/coordination/event-publication.ts) 的 append 后 reactions。[`reactions.ts`](../../agents/src/coordination/reactions.ts) 扫描订阅、判断 last_id、请求匹配、发送通知并处理 once/cursor；[`subscriptions.ts`](../../agents/src/sqlite/coordination/subscriptions.ts) 执行 `SELECT 1 FROM events_v WHERE id=? AND (sql)`。[`subscription-creation.ts`](../../agents/src/sqlite/coordination/subscription-creation.ts) 在写事务里去重、读取 max ID 并保存订阅定义，默认不回放注册前历史。

可借鉴的模式：把条件保存为数据；复用 SQL/JSON 查询能力；定义与进度分离；注册起点原子确定；显式提交后处理；将实际事件 ID 带进查询而非另造匿名事件。

不能直接迁移的部分：signed-i64 bigint 和 raw JSON 合同、Agent 身份与路由、内部 sender、KV 键、events_v 视图、命令过滤语法、request-watch grace、递归通知和 once/cursor 更新时序。当前 effects 在普通 cursor 更新之前，不能把它宣称为严格 exactly-once；当前触发方式也不自动证明每个外部数据库 writer 都会走相同 reactions。需要抽取时由 Agents owner 以真实公共边界参与，而非 Events 深 import 私有文件。

### Inspection：持久交付模式

[`event-delivery.ts`](../../inspection/server/src/application/event-delivery.ts) 在业务事务中写 activity 和目的地绑定的 delivery intent，dispatch 在事务内 claim、事务外调用 publisher，再对最新记录 fenced settlement。它已经真实复用 Events 的 [delivery 合同](../src/delivery.ts)；接受证据在 [迁移任务](../../../.controller/tasks/v1-migration/event-capabilities.md)。

可直接继续复用：已有纯 due/claim/settle、fresh attempt token、过期回收、旧尝试隔离与有限退避。可借鉴：事实与投递意图同事务；先持久 claim 再做外部 I/O；未知效果保留身份而不假定未送达。

不能转移的部分：原仓库、活动 payload、project 授权、目的地配置 revision、签名、保留删除、失败分类、worker 批量/关闭和 operator retry。纯函数不是可独立启动的 durable queue；其 lease 重试可能重复外部效果，也不能复用来伪造 Agent 消息已被读到。

## SQLite 查询订阅复核

用户提出优先复用影子库 SQL，改变了先前“先做同步 dispatcher”的切片选择。Agent 证明 SQL 适合已知事件的匹配；它没有证明任意 SELECT 结果自动持续更新。Context 当前 [`syncTable`](../../context/src/resources/query-database.ts) 会删除本次 request 未见的投影行，所以 scope 切换不能发布为源文件删除。

SQLite/Node 机制及固定投影会话研究由 [Context 专题](../../context/.docs/file-data-system/research/sqlite-subscriptions.md) 持有；Events 对应的 [订阅语义与技术取舍](subscriptions.md) 解释如何消费这些结果和何时需要日志/背压。保留此锚点供已有协作引用，不复制第二份 Context 实现方案。

## 6. 待定项如何收敛

下一步要用具体场景回答：用户要的是每一次被接受的事件，还是持续最新的查询结果；是否需要断线历史；是否有跨进程/独立订阅配置；结果是否需要细粒度 diff。这些选择直接改变日志、cursor、队列和语言需求，不能只通过选一个库解决。

已形成的推荐是保留来源领域的事实权威、复用 SQL 查询能力、由 host 组合资源、让现有 delivery 独立成立。哪些新机制进入 Events、提供什么公开接口，见 [路线图中的开放决策](roadmap.md#开放决策)。同步原型的具体 API 和行为仅保留在 [历史候选设计](../.sketches/object-dispatch/design.md)，不作为这个体系的起点约束。
