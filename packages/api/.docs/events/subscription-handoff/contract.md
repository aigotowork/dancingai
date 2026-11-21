---
schema: document
description: Proposed ownership and lifecycle contract for result subscriptions and recorded transition subscriptions.
links: [./README.md, ./scenarios.md, ../object-events.md, ../subscriptions.md]
---

# 事件与结果订阅交接合同草案

本草案以 [两个 blocked 场景](README.md) 检验跨域边界，按“来源提供什么保证→订阅接受什么→通知证明什么”展开。它不声明当前 package 已有以下能力；确切签名、格式、数值表示和存储选型后定。

事实依据是现有 [ResourceItem/Coverage/QueryResult 声明](../../../context/src/query/contracts.ts)、Context 的 [会话模型](../../../context/.docs/file-data-system/topics/sessions.md) 与 [主体/字段模型](../../../context/.docs/file-data-system/topics/model.md)。现有查询声明没有提供持续订阅或可恢复日志；本页提出这些交接需要的语义，不能由查询类型已经存在推定它们已可调用。Agent 已有的原子起点与原事件 SQL 匹配、Inspection 的 intent/attempt 机制，沿用 [已核对模式](../object-events.md#5-现有实现中可以复用什么) 作参照。

## 1. 接受订阅前明确来源能力

Context/原领域公开来源描述，host 验证授权，Events 只在该来源实际提供的保证内工作。匹配条件不是访问权限；客户端自报 workspace/path 或持有旧 cursor 不能扩大当前可读范围。

| 来源保证 | 可以支撑的场景 | 不能宣称 |
| --- | --- | --- |
| 当前范围完整可比的接受投影，可重读 | A：恢复当前 blocked 结果 | 捕获两次扫描间每个状态或重放所有变化 |
| 前后可比观察，但无持久变化日志 | B 的明确降级模式：仅在线、已观察变化的尽力通知 | 离线不漏、重启续读或每次真实进入均触发 |
| 已接受转换与原日志有明确持久接纳边界，保留与 cursor 可验证 | B：对日志承诺范围内的每次转换建立动作意图 | 日志存在之前、producer 未观察到的写入；外部动作严格 exactly-once |
| 每个业务写入由受控事务记录事件或由完整可信变更源提供 | 可进一步讨论每次已提交业务转换 | 普通文件 watcher/后续扫描天然具备这一保证 |

只有当前查询能力时，要求“可恢复的逐事件动作”应在订阅入场前返回 unsupported/保证不满足，并说明可选能力；不能暗中降成 latest-state。使用者另行显式选择观察型尽力模式，也不能把它命名成不漏任何转换。

SQLite 当前投影仍是源文件的派生数据。若后来新增了事件日志、消费进度或动作意图，它们是各自承诺的历史/回执权威，不随缓存清理删除；清除影子库能重建当前状态，不能重建丢失历史。

## 2. 身份与版本：分开五类位置

以下字段组是概念清单，不是通用 envelope 或 JSON schema。

| 组 | 必须区分的身份/位置 | 谁生成与解释 |
| --- | --- | --- |
| 来源上下文 | source identity、workspace authority、effective scope、模型/提取/查询定义版本 | Context/producer；host 绑定实际授权，物理库文件路径不作公共 token |
| 数据会话 | session identity、epoch、accepted generation | Context；generation 只在同一 session/epoch 下可比，重启能否保留需来源证明 |
| 订阅 | definition identity/revision、subscription instance identity、本实例通知 revision | 订阅所有者；A 的查询参数/投影与 B 的条件/起点都属于定义，改变不得悄悄复用旧进度 |
| 事件/日志 | event identity、source stream、opaque cursor、before/after 来源版本 | producer/log；cursor 是来源位置，不能用时间或结果 generation 代替 |
| 动作/尝试 | workflow/rule revision、action intent identity、attempt token、效果回执 | workflow 与所选 delivery；重试保留 intent，尝试 token 每次新建 |

通知 revision 与数据 generation 分开：同一个已接受 generation 可以先为 current，后因新提示成为 stale，再因重读失败成为 degraded。若只按 generation 丢弃同代次消息，会漏掉这些质量变化。物理连接重建也不等于订阅定义或来源历史改变。

消费者只在匹配的 scope/definition/session/epoch 下比较位置；opaque cursor 通过来源操作验证，不自行数值排序或加一。动作消费者以原事件身份去重，不以“任务 ID + blocked”去重，否则第二次合法进入 blocked 会被误删。

A 的查询定义、查询订阅实例、数据代次及质量通知顺序由 Context 持有；Events 可另有分发注册/连接身份，但不能重编号来源代次或替来源宣布 current。B 的事件与 stream/cursor 由 producer/log 持有，事件订阅定义和消费协调由 Events 的所选实例持有，持久资源由 host 显式提供。一次跨域交接应保存对应关系，不把查询会话 ID、传输连接 ID 和逻辑动作规则 ID 强行合并。

## 3. 场景 A：blocked 当前结果

### 3.1 需求与入场

请求包含已授权来源、固定查询/参数、投影字段、结果预算，以及 `latest-state` 意图。示例问题是“这个固定范围内目前 blocked 的任务有哪些”，首次研究使用明确排序和完整受限 replacement。若接受 top N，必须把语义写为 top N；离开该结果不表示源任务消失。

入场是**建立订阅与取得基线的一次协调操作**，不能让客户端自行拼接普通 SELECT 后 subscribe。建议来源在同一协调 lane 中：

1. 校验来源、定义和保证；固定本次 session/epoch 与查询身份。
2. 取得一个完整、可比的已接受投影 `g0`，对其执行查询，并建立后续失效的接收边界。实现可选串行、冻结读快照或有界缓冲，只要覆盖下一条不变量。
3. 返回 admitted 身份与 `replacement(g0)`；任何基线之后的接受更新，要么已包含在更晚基线，要么使该订阅 dirty 并最终产生更新/失效。初始化期间不得无声漏过更新。

基线里的 blocked 项目是当前事实，不产生“刚进入 blocked”动作。不能给出完整可比初始结果时，返回明确的无基线/degraded 或入场失败；不得返回空列表并声称没有 blocked。已经建立但客户端没收到入场回复的远程注册，需要 host 设计稳定请求关联/查询原注册/有限租约，否则重复 subscribe 可能泄漏注册；本草案不规定远程协议。

### 3.2 结果通知

| 通知类别 | 所含事实 | 客户端行为 |
| --- | --- | --- |
| `replacement` | 身份、epoch/generation、通知 revision、结果、coverage/diagnostics、freshness | 对同定义/epoch、未过时消息整体替换；内容相同但质量改变仍可更新 |
| `invalidated` | 已显示结果可能过期、失效原因；若已知可带新接受水位 | 保留可读旧结果并标 stale，等待刷新/新 replacement；提示不是已确定的对象变更 |
| `degraded` | 失败/partial/预算问题、仍有效的旧基线及当前未知范围 | 不用失败结果清空旧事实；允许显示明确标注的旧结果，不把遗漏解释成删除 |
| `reset` | session/epoch/定义不再可比及原因 | 旧状态不与新基线做业务转换差分；新基线单独接受 |
| `closed` | 此订阅已终止与原因（取消、来源结束或权限撤回等） | 停止使用其后消息更新状态，按 host 权限规则释放可读内容 |

消息可以共用一个 typed result 结构或分为操作返回，具体形式待定；必须保留上述含义差别。值相等不要求重复传整个结果，但质量状态与新鲜度需要有表达途径。snapshot 只保证所接受投影上的一致查询，不声称文件系统跨文件原子性。

来源在接纳计算结果时重新判断它覆盖了哪个失效水位：g9 计算期间出现的新 dirty 提示不能被 g9 的完成清掉。若仍发布 g9，只能保留 stale；已有 g10 结果时不得退回 g9。没有通知只表示没有收到更新，不能单独作为“来源仍最新”的证明；是否以显式刷新/状态读取取得新的确认属于 Context 合同。

partial 处理的本草案建议是保留旧基线并发布 degraded，第一次 partial 则没有完整基线。将来允许局部 partial 更新，需要先定义区域有效性和删除证明，不能混入本轮“完整 replacement”的语义。

这里的完整仍受现有 Coverage 的 scope、支持格式、模型和字段可用性约束，不扩大成“整个工作区所有可能的 Task”。结果要保留这些边界；“查询完整但某字段本来缺失/模型无效”也不应被解释成具有已知有效状态的主体。

### 3.3 重连与合并

最新状态模式允许跳过中间 generation；`g10 → g15` 本身不是日志 gap，也无需补四个画面。消费者慢时可以合并为一个 dirty 标志和最新待发 replacement，但基于旧 baseline 的 delta 不能随意合并；本轮避免要求这种 delta。

重连重新校验授权/定义，取得新完整 replacement。来源仍连续时可复用经验证的 session/epoch；否则显式 reset 并建立新 epoch。客户端不得把重连后新出现的 blocked 项目转成历史进入事件。不能完成重读时，明确 degraded/无当前保证，不能因为 transport 已连通就显示 current。

## 4. 场景 B：每次进入 blocked 触发动作

### 4.1 先定义“进入”

对同一主体、同一可比解释上下文，推荐本轮的匹配含义是：

`known-valid(before.status) AND known-valid(after.status) AND before.status != blocked AND after.status == blocked`

known-valid 由 Task 模型解释，不是 JS 的 `undefined !== 'blocked'` 或把 SQL NULL 当作有效未阻塞状态。`blocked → blocked` 的正文修改不命中；`active → blocked → active → blocked` 若每次都已被接受记录，则有两个不同的进入事件。

默认不把以下情况计为进入：初始已 blocked、初次发现就 blocked、明确创建时 blocked、字段缺失/无效/未观测后出现 blocked、范围/定义重置后显示 blocked。这些可另定义“创建为 blocked”或“发现 blocked”等触发规则，但需要用户明确选择，不能都伪装成有已知 before 的转换。

producer 提供同一主体的前后状态、字段可用性与版本证据。仅有 blocked 查询结果无法知道一个新结果项之前是 active、被预算排除、未读取还是 scope 外，因此 B 不能消费 A 的 added 推导转换。路径身份下 rename 也不是状态进入；没有稳定身份关联就报告移除/发现，而非猜测转换。

### 4.2 第一次订阅与日志承诺

可恢复模式入场需检查来源已有日志及其连续性。请求明确选择 `from-now` 或 `resume(after-cursor)`，不得同时隐含“补现有 blocked 的动作”。

- `from-now`：在来源接纳/日志协调边界确定开始水位 `c0` 并保存定义与起点。读取严格在 `c0` 之后的已接受事件；初始化前已有 blocked 不补动作。producer 没有 before 基线时，只能开始建基线，不制造转换事件。
- `resume`：来源验证 token 与定义、scope、stream/epoch 绑定、日志保留及权限；有效则从已确认位置之后继续。条件变化要明确新订阅/新起点，不能沿用原 cursor 改写历史含义。
- 来源仅在线内存事件时，可供显式选择“尽力观察”而不是这个 durable 分支；断线即没有恢复承诺。

producer 在投影接受后才临时 publish、但未可靠保存变化，存在接受成功/发布前崩溃的缺口。承诺“不漏已接受转换”至少需要投影接受与日志保存的可恢复一致边界，或先有独立权威日志再重建投影。具体实现属于 Context/producer 设计；这里明确指出原始可丢弃 cache 不能承担全部承诺。

初次订阅或恢复应明确返回 admitted 起点/连续性，或拒绝、gap、未知入场结果，不能仅返回一个带回调的对象就视为成功。若入场写入可能已提交但回复丢失，必须以原请求身份核对原订阅；不能用新订阅身份重复注册。未知入场和后续消费 gap 是不同问题。

### 4.3 匹配、交给 workflow 与进度

对 admitted 事件，Events/匹配层可使用事件对象条件或 producer 的只读 SQL evaluator；before/after 及定义版本固定在事件上下文。不要在 replay 时用当前文件内容替换历史 before/after；若条件含外部关联，须提前确定是事件时关联还是处理时关联，不能默认为可重复匹配。

匹配后发送给 workflow 的事实至少关联：订阅定义与版本、原事件身份与 cursor、主体与前后版本、观察/提交来源保证、rule revision。workflow 自己授权动作，并按稳定键持久接受 action intent。建议去重键绑定 `(source event identity, workflow/rule identity + revision, action slot)`；同一逻辑规则的重连不能靠重新生成 subscription instance 绕过去重。修改规则后的历史补跑是否允许需要显式重放策略。

```mermaid
sequenceDiagram
  participant P as 来源日志
  participant E as Events 消费协调
  participant W as Workflow 意图存储
  participant X as 动作执行端
  P-->>E: 原事件与连续位置
  E->>E: 固定定义匹配
  E->>W: 接受稳定身份的动作意图
  W-->>E: 已持久接受 / 已存在的原意图
  E->>E: 推进连续已处理位置
  W->>X: 独立尝试执行动作
  X-->>W: 成功 / 失败 / 未知
```

这里的消费 ack 只代表 workflow **已持久接管动作意图**，不代表动作已经执行成功。如果只有 callback 同步返回，就只能报告本次调用结束，不能据此跳过 durable handoff。两库之间允许重交同一事实，通过原意图稳定身份抵抗重复，而非声称跨库原子事务。

维护至少三个不同位置：已扫描日志水位、连续完成匹配/交接的消费水位、每个 action intent 的执行状态。只推进已经连续解决的位置；不匹配的事件可以计为已处理，匹配异常则保留诊断并阻止跨越或按明确隔离策略处置。不能因较晚事件成功而跨过较早未决事件，再从高 cursor 恢复而漏掉它。

### 4.4 重复、未知、断线与 gap

- 同一事件被重送时，身份与 payload 应保持一致。相同身份却不同内容/来源上下文是冲突，应拒绝并诊断，不任选一份；不同 event ID 即使 before/after 内容相同也不能自动视为重复。
- workflow 已接管意图但回复丢失：查找或重交相同稳定意图身份以恢复原 receipt，前提是该接纳合同支持持久幂等；不能生成新意图或重新执行不可幂等动作。
- 外部动作可能已经生效但执行回复丢失：状态为 unknown，保留原事件/意图/尝试。后续以原回执查询或明确的目的端幂等合同恢复；超时、取消、进程退出不证明动作未发生，不能盲目重试。
- 日志仍覆盖上次连续消费位置：恢复后允许重复通知，但要求同一意图不重复接纳。来源排序不自动保证不同动作的完成顺序；若 workflow 要求按任务串行，需它另行声明。
- cursor 早于保留边界、原 stream/epoch 无法续接、日志损坏或连续性未知：返回显式 gap，含已请求位置、可用边界（若知道）、原因及可选恢复途径，不伪造精确丢失数量。默认停止严格动作流的自动推进，保留已有意图回执。
- gap 后，重新读取当前 blocked 列表只能恢复当前状态，不能补齐每次进入动作。调用方可以明确选择修复原历史、建立新起点并接受缺口，或另发一次“对现有 blocked 做 reconciliation”的命令；第三种是新的业务动作，不能冒充历史重放。

还要区分 **来源未观察到** 与 **日志保留缺口**：文件两次扫描之间发生 `active→blocked→active`，可能没有任何事件且无法枚举漏了多少；这是来源能力限制，日志 cursor 连续也不能证明没有漏过文件转换。gap 信号只报告系统有依据知道的连续性中断，不承诺检测所有不可见变化。

## 5. 取消、关闭与授权变化

区分临时断开、取消订阅和关闭 host：断开影响连接，持久订阅/意图是否继续由入场策略决定；取消是终止该逻辑订阅；host 关闭是资源生命周期。不能因为 socket 断开就静默删除持久 cursor。

| 操作阶段 | A：当前结果 | B：逐条已记录转换 |
| --- | --- | --- |
| 入场前取消 | 不注册、不返回伪基线 | 不创建订阅或动作意图 |
| 已入场取消 | 停止新计算/通知接纳；已经发出的旧实例消息由消费者 fenced 丢弃 | 停止接纳新事件/意图；保存取消前已接管意图及未决尝试，不撤回已发生动作 |
| 正在交接/执行 | 可释放自有计算，旧结果不覆盖新实例；不取消借用来源本身 | 跟踪取消前已入场交接；最终返回其已接受/明确拒绝/未知状态，不把中断等同未执行 |
| close/drain | 确认本地不会再启动通知，释放本实例资源 | 先停 admission；排空已入场交接，若有限等待结束仍有未知，要在 close 结果及恢复记录中保留；不承诺外部动作自动停止 |
| 撤销权限/来源重绑 | 停止提供新数据，清理该授权下的可读状态；重开需重新授权 | 停止新读取/新动作授权；原审计/意图保留由其合法 owner 管理，不向已撤权消费者继续泄露 |

订阅关闭不会关闭借用的 Context session、数据库、watcher 或 workflow。host 按实际所有权关闭资源。取消/关闭的接纳边界必须序列化：已跨过边界的调用是 in-flight，尚未跨过的不再启动。远程迟到数据不受一个本地方法返回就物理消失，需借助 subscription instance/epoch 识别并拒绝旧回复。

## 6. 各方提供的语义能力

下表是协作能力清单，没有要求每项成为独立接口或包。

| 提供者 | 提供的输入/结果 | 关键拒绝/失败 |
| --- | --- | --- |
| Context 查询来源 | 受权上下文、固定投影描述、原子协调的初始结果及失效、接受代次/质量、重读/reset | 无完整基线、partial、定义/范围不匹配、权限撤回；不制造历史转换 |
| Context/其他事件来源 | 原事件对象与版本、可验证日志位置/边界、来源保证和恢复读取（若具备） | 无 durable 能力、gap、原事件不可读/冲突；不把当前状态替代历史 |
| Events/订阅协调 | 注册定义与实例、匹配/分发诊断、消费进度与生命周期，按约定交接身份 | 语义不支持、条件错误、积压/关闭、原交接未知；不决定任务是否业务完成 |
| Workflow | 动作授权、稳定意图接纳/查询、独立执行状态和恢复策略 | 拒绝动作、持久接纳未知、外部效果未知；不把投递成功当动作成功 |
| App host | 资源装配、来源与接收者权限、watcher/调度/连接、有限关闭策略 | 未授权、来源丢失、生命周期终止；不从文件提示推断业务事实 |

实现前需由 Context 确认“初始基线与后续更新的协调边界”和“若选 B，日志持久接纳能力由谁提供”；由 workflow 明确“意图已接管”的 durable receipt。Events 不要求 Context 必须新增日志来满足 A，也不要求把查询引擎迁入 Events。

来源侧评估已在 [Context 会话交接研究](../../../context/.docs/file-data-system/research/session-handoff.md) 中将 A 的 C1/C2 采纳为推荐基线，具体 lane/投影隔离仍属设计选择，未实现。其私有失效序号用来判断刷新是否覆盖后来的提示，不要求 Events 将它提升为通用 wire 字段；current 表示“没有已知待处理失效且最近确认符合观察合同”，不是实时世界不再变化的承诺。B 的持久来源和 workflow 接纳合同仍待场景选择后研究。

本草案的推荐选择与反例见 [场景推演](scenarios.md)；名称可修改，但来源保证、身份区分和失败含义应保留。
