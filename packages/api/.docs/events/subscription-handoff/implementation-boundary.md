---
schema: document
status: proposed
description: Concrete scenario-A runtime ownership, bounded state delivery and adapter acceptance for parallel preparation.
links: [./contract.md, ./scenarios.md, ../../../context/.docs/file-data-system/research/session-handoff.md]
---

# 当前结果订阅的实施边界

本页响应 [本轮准备任务](../../../context/.docs/file-data-system/.controller/preparation/events-boundary.md)，为后续并行实施选择可分工边界，仍不启动编码。沿用已对齐的 [C1/C2](scenarios.md#4-交接给-context--workflow-的开放决策) 与 [Context 会话判断](../../../context/.docs/file-data-system/research/session-handoff.md)；本页收敛通知交付和消费侧约束，不建立另一套公共类型。下文 A 指“固定范围 blocked 当前结果”，不是 [实施候选文档](../../../context/.docs/file-data-system/implementation-options.md) 中字母同名的模块视图切片。

## 1. 决定：A 不需要新的 Events 运行时

**推荐 A 由 Context 的固定查询会话直接提供订阅句柄。首轮不新增 `@dancingai/events` 依赖、不恢复 dispatcher 原型、不建立 Events 服务或公共 broker。** Context 已经必须持有投影接纳、查询、数据/质量状态和关闭边界；把这层通知移入 Events 会增加注册、状态和取消之间的交接，而当前没有独立的第二种运行时使用场景来证明收益。

Events 的本轮贡献是已明确的交付语义和验收边界。未来实际 app 需要把 Context 公共通知接入已有跨领域分发器、远程协议或多个宿主时，再提供**借用 Context 订阅句柄的适配器**。适配器不读取私有 SQLite、不重做查询、不更改来源代次，也不接管会话生命周期。没有这个真实消费者，就不安排一个为了“Events 有代码工作”而存在的任务。

2026-09-30，halo 在 #22256 提供的公共设计选择与本结论一致：显式内存 SQLite 会话、同会话共享投影而跨会话首轮不共享；原子 subscribe 返回 `initial + pull next()`；固定 scope/definitions，改变时 `close(context_changed)` 再建立新会话。以下细化其通知/消费含义，不另选存储策略或重写 Context 声明。

| 所有者 | 首轮应实现/维护的职责 | 不应复制的职责 |
| --- | --- | --- |
| Context 公共声明 owner（halo 选择） | 与现有 QueryResult/Coverage 相连的会话/订阅值和错误合同；操作签名、预算与生命周期 | 不为同一个结果再建 Events DTO 类型 |
| Context 会话 provider | 固定投影、初始接纳、g/r/dirty 协调、自包含状态、有限挂起通知、关闭 | 不产生持久事件日志、业务动作或 exactly-once 承诺 |
| 实际本机 consumer / host | 使用公开句柄呈现 baseline/stale/degraded/closed；显式刷新与资源所有权 | 不拼 SELECT + 监听窗口、不读私有表、不监听 added 触发业务动作 |
| 未来 Events/transport adapter | 只在获选时转交原始身份/状态与终止，保持同等或更严格的容量界限 | 不生成来源事实、业务成功回执、历史 cursor 或第二个 current 判定 |
| Events 现有 delivery | 保持 Inspection 已使用的租约/settlement 行为 | 不为 latest-state 状态通知套用 durable retry |

```mermaid
flowchart LR
  Source[受权文件观测] --> Session[Context 固定查询会话]
  Session --> Handle[Context 公共订阅句柄]
  Handle --> Consumer[实际本机 consumer / host]
  Handle -. 未来有真实需求 .-> Adapter[Events 或 transport 适配器]
  Adapter -. 保持原语义 .-> External[外部消费者]
```

## 2. 消息身份与自包含状态

精确声明由 halo 放在 Context 的唯一权威来源。本页只规定语义约束，复用已有数据/覆盖类型，不指定新的 package 子路径、复制的 TS interface 或通用 envelope。

每个被交付的状态必须能独立说明：它属于哪个订阅实例和固定查询定义、哪个 session/epoch；它的通知 revision；最后接受的查询结果及其 generation（若存在）；该结果目前的质量/可用性及诊断。没有基线与结果为空是两个不同状态。source authority 与权限仍由 host/Context 持有，任何身份字段都是关联信息，不能作为授权凭据。

| 值/身份 | 首轮约束 |
| --- | --- |
| 查询/订阅定义 | 固定 scope、定义版本、参数、投影和结果政策；本轮不就地修改成另一查询 |
| subscription instance | 一次句柄寿命内稳定；每次重开生成不同实例，隔离迟到回复 |
| epoch | 绑定可比解释上下文；首轮旧上下文失效就终止旧句柄，重开取得新身份/基线，不要求消费者给 opaque epoch 排序 |
| generation `g` | 来源完整接纳投影的次序；结果附带它实际计算使用的 g，不伪装成文件写入计数；同 epoch 内不向消费者回退结果 |
| notification revision `r` | 同一订阅实例内严格前进的状态顺序；同 g 的 stale/degraded 也推进 r；可跳号，无历史补发含义 |
| 私有失效序号 `h` | Context 用来防止旧刷新清除较新 dirty；无需进入通用消息或消费者算法 |
| 通知标识 | 逻辑上可由 `(subscription instance, r)` 唯一关联；无需再生成一个声称持久的 event ID |

“独立可理解”的状态可以复用不可变结果引用，不要求内存深拷贝每一份数据。例如同 g 的 stale/degraded 仍携带最后完整 QueryResult 的只读值/引用与质量信息。provider 不得在交付后原地修改旧值；消费者不得修改借用值。跨进程时必须序列化为独立完整值，或使用显式可取的版本资源；不能把 JS 引用当作远程已拥有的 baseline。

之前草案中的 `replacement`、`invalidated`、`degraded` 是语义类别，不要求三个依赖彼此的增量包。**首轮句柄交付完整当前订阅状态**：结果变了是 full replacement；只有质量变了也包含足够恢复完整状态的信息。这样合并掉一个尚未交付的 baseline 后，下一条 stale 不会只剩一个无法解释的“你已有的结果已过期”。

终止状态例外：只保留终止原因和原订阅关联，不继续把结果作为可读当前状态。尤其权限撤回必须丢弃 provider/adapter 待交付数据；已被授权消费者拿到的字节无法靠关闭远程抹除，host 负责自身缓存/界面清理，不能承诺物理收回。

## 3. 基线接纳与状态读取

推荐用**拉取最新状态的订阅句柄**，而非在 SQLite/投影事务中调用用户 callback。公共方法名称由 halo 选择，但必须能表达“注册”“读取/等待比上次已见 revision 更新的当前状态”和“关闭”。一个句柄同时至多有一个等待中的读取操作，第二个并发等待明确拒绝，不累积无界 Promise/回调。

对齐 halo 的 `initial + next()` 选择：subscribe 在注册边界捕获 initial 的 revision `r0`，把它作为本句柄已交出的起点；`next()` 返回严格晚于本句柄最近交出状态的最新完整状态，或等待更新/终止。provider 可内部保存该水位，不要求客户端提供 ack/cursor。initial 本身不再次塞入 mailbox；在 subscribe 回复到达调用方之前出现的 `r>r0` 留在唯一 mailbox，之后 next 可立即读取。丢失/未消费 initial 不需要持久 replay，因为下一个完整状态本身可解释；调用方仍须对原实例关闭与迟到回复做隔离。

注册成功表示获得受权、有界的订阅实例，不等于已经有完整结果。无完整投影时可先交付 `collecting`/无基线状态；完整查询结果到达才成为首次可用 baseline。使用者想等 baseline，可在同一既有句柄上等待，不再另外 SELECT 后注册。

入场在 Context 同一协调边界完成：

1. 校验固定来源/查询、权限、订阅数量与结果预算，建立本实例和后续失效接纳点。
2. 捕获所用接受投影/epoch 与已知失效水位，开始或复用查询。期间变化必须被包含于新基线，或保留 dirty；注册未成功时不遗留活跃句柄。
3. 接纳计算结果时核对实例、epoch、任务身份、g 和更新的 dirty。结果可能可用但 stale；不因查询完成就标 current。
4. 把完整当前状态置入该句柄，唤醒等待者；后续状态遵循同一规则。读状态与检查是否需要等待要在一个协调边界，避免“检查完无新状态→注册等待前发生更新”的漏唤醒。

在首条被消费之前，如果 g1 baseline 已被 g2 完整状态替代，可直接交付 g2；A 不承诺每条中间状态可见，但必须提供一个可用基线或明确无基线/终止。若任一注册/读取已经取消，后续成功计算不再激活原句柄或满足旧实例的消费请求。

同一内容在更新的质量状态中可以复用；current 仅表示没有已知未处理失效，最近确认符合原观测合同。provider 不负责证明外部文件世界停止变化；没有消息也不能证明没有变化，host 仍需显式刷新或另定周期确认。

## 4. 有界通知与慢读取者

首轮选 **latest-state、每订阅一个待交付槽**；生产者接纳不等待消费者处理业务，消费者慢不会阻塞投影提交。队列里是完整状态，不是任意事件列表。

| 情况 | 规定 |
| --- | --- |
| 还没有待交付状态 | 发布当前状态，若有等待者则满足它 |
| 一个状态尚未被读取，新状态到达 | 用更高 r 的完整状态替换该槽；允许跨多个 g，不做逐条 replay |
| 已把状态交给消费者，它仍在处理 | 该交付不再占 provider 待交付槽；后续最多保留一个最新状态，不等待消费 ack |
| 等待操作未返回 | 只持有一个等待者；状态发布或终止时明确完成；不能对慢 callback 无限 fan-out |
| 质量变更而数据未变 | 仍推进 r；完整状态携带最后接受结果和新质量，不能按 g 去重 |
| close / 权限撤回 / context reset | 终止标记单独锁存，优先于待交付数据；清空旧数据槽，之后不会被普通 replacement 覆盖 |
| result/diagnostics 超预算 | 不截断后冒称完整；按公共合同报 degraded/无基线或拒绝入场，保留最后合法状态 |
| 活跃订阅数达上限 | 新注册在 admission 明确拒绝；不通过挤掉其他订阅假装成功 |

一个槽仅约束 provider/adapter 控制的通知积压，不等于总进程内存无限制地固定。至少还需限制每份结果/诊断体积、活跃订阅数量与在途计算；已交给消费者而被它长期保留的结果由消费者负责。共享不可变结果可以减少复制，但不能把不同授权范围合并成一个未裁剪结果。预算具体字段/数值归公共声明与 host 配置 owner，这里不另造默认数字。

终止信息必须能由未等待/慢消费者在下次访问时看到；不是发一个可能被合并掉的普通 closed 事件。通知消费者失败、renderer 抛错或 transport 断开，不回滚 Context 投影，不重跑文件解析来“重试 callback”。本机消费异常由 caller 处理或关闭其句柄；未来适配器按自己的已定义断线政策释放注册，重新打开只保证新当前基线。

如果未来协议为了省带宽选择“数据 replacement + 引用上一版的质量包”，适配器必须额外证明 baseline 可读/已传及引用寿命，或在丢包/合并后恢复完整状态。本轮默认不采用这种依赖链。

## 5. 取消、关闭与重新打开

明确区分取消一次等待、关闭订阅、关闭会话；三者不能共享一个含糊的 stop。

| 操作 | 不变量与返回含义 |
| --- | --- |
| 取消尚未完成的一次读取/等待 | 完成该操作的 cancelled 结果，释放等待者；句柄仍然存在，可以继续等待。若调用方希望终止订阅，应调用 close |
| 关闭订阅句柄 | 幂等；首先停止新读取/通知接纳，清空 pending 数据，锁存 terminal 并完成已挂起读取；不会关闭借用 session/watch/数据库 |
| close 与交付竞争 | 以本地串行接纳边界区分：已解析给调用方的结果可能仍在微任务/传输途中，caller/adapter 必须按句柄寿命隔离；关闭后不再接纳新的普通结果 |
| 关闭 Context 会话 | 终止其所有子订阅并停止新工作接纳；处理会话自己拥有的在途读取/计算后释放数据库。等待者不应被挂起计算拖住看不到终止 |
| 无法立即打断的同步 SQLite 工作 | JS 取消不被描述成物理抢占；工作返回控制后进行 fencing/清理。独立计算资源若存在，由 Context/host 原 owner 终止 |
| epoch/定义/权限不再可比 | 首轮以原因明确的 terminal/reset 结束旧句柄；新建句柄重新授权/取基线，不原地改成另一个来源 |
| 重新打开/重连 | 新订阅实例、重新校验来源，拿当前完整状态或无基线诊断；跳过中间 r/g 是 A 的正常行为，不伪造 durable cursor/gap 恢复 |

关闭订阅只解除该观察者，即使复用的查询计算还供另一个订阅使用，也不会把它一并取消。对纯本机 handle，“close 已完成”表示它的通知/等待资源已终止；对未来 transport，仍需自己的排空/连接关闭合同。关闭不撤销已交付数据造成的动作，也不提供外部效果 receipt。

若一次 next 在交付接纳之前被取消，不应悄悄推进最近已交出水位或丢弃 mailbox；再次 next 仍可取得最新状态。若交付已完成，后来取消不撤回原结果；这与初始接纳一样需要一个确定的本地顺序。terminal 需要可查询/可返回的终止原因，后续读取立即表现为已结束而不重新挂起或不断重播一个 closed 消息；具体 Result/iterator 形状由唯一公共声明确定。

## 6. provider/consumer 轨迹

假设一个查询已存在 session `s1/epoch e1`。通知的数字只是示意；实际值形式由 Context 声明决定。

| 次序 | Provider / adapter | Consumer 可见含义 |
| --- | --- | --- |
| 1 | admission 建立 q1，注册失效；尚无完整投影 | 初始状态 q1/r1 无基线，不能显示“0 个 blocked” |
| 2 | 完整 g8，发布 q1/r2 的完整结果 [T1] | 读取 r2 后显示 [T1]、g8/current |
| 3 | 提示 h12，r3 stale(g8)；开始刷新 | 若消费者暂时忙，r3 在一个待交付槽中 |
| 4 | 刷新中 h13 到达；g9 接受但未覆盖 h13，发布 r4 stale(g9,[T1,T2]) | r4 可覆盖未读 r3；消费者不需先见 r3，也能理解新结果仍 stale |
| 5 | 下一刷新 partial，r5 degraded(g9,[T1,T2]) | r5 可覆盖未读 r4，仍含 g9 结果，不丢 baseline，也不按遗漏删除 T2 |
| 6 | 再次完整确认且覆盖已知 dirty，g10/r6 current([T1]) | 显示最新完整结果；不能从 T2 不见推定文件删除/动作完成 |
| 7 | consumer 发出一次等待后 close q1 | 等待结束为终止，槽被清空；迟到旧状态不能重新打开 q1 |
| 8 | consumer 显式新开 q2 | q2 自己的基线/revision；不拿 q1/r6 当 replay cursor，不补中间状态进入动作 |

同 epoch 的较旧查询晚到不能通过“它完成得更晚”获取更高 r 并覆盖新数据；先由来源决定结果是否可接受，再给已接受状态排通知次序。适配器不得修正/绕过 provider 的这个决定。

## 7. 为什么 B 独立

A 的每槽覆盖、跳 revision、重连重读都刻意放弃中间画面；把它接到“每次进入 blocked 触发动作”会丢事实，还会在基线/reset 时误造事实。结果变化和业务状态转换不是同一种消息。

B 只有在选择后才需要来源事件身份、持久接纳/保留、cursor/gap、稳定 action intent 和未知效果恢复。[原合同 B 分支](contract.md#4-场景-b每次进入-blocked-触发动作) 持有这些要求。不要为 A 新建 B 的日志；也不要声称 future Events adapter 能从 A 的 replacement 重建 B。现有 delivery 仅为明确的外部意图提供尝试转移，不能补足 producer 没观察到的状态历史。

## 8. 并行实施边界与验收交接

halo 选择唯一的 Context 公共声明，provider 和 consumer 必须从它导入，不能用各自复制的类型开工。下列是可分配的**职责边界**，不是本页创建实施任务或授权 Agent。

| 工作包 | 可独立准备的范围 | 最终接合条件 |
| --- | --- | --- |
| 公共声明/集成 owner | 固定上下文与预算、状态值、handle admission/read/cancel/close、终止原因；与现有 query API 兼容 | 足够完整的类型及语义供真实调用；未定字段不靠 any/私有 import 弥补 |
| Context provider | 投影生命周期、初始无窗口接纳、g/r/h、结果与质量、单槽/单等待者、清理 | 用实际文件查询/投影兑现来源保证，不能仅以 mock 状态序列验收 |
| 真实 consumer / host | 公开 handle 的 baseline/quality/close 流程、明确刷新、来源权限/资源寿命 | 消费真实 provider，包含慢读取、取消和失败；不以编造对象证明 provider 能力 |
| 可选适配器 owner | 仅有真实跨域/远程调用者时安排；读公共 handle，保持 identity/quality/bounds/terminal | 真实两端证据满足以下 A01–A12；没有该场景就不设包 |

### 消费验收清单

| 编号 | 必须证明的结果 | Provider / consumer / future adapter 的责任 |
| --- | --- | --- |
| A01 | 初始化期间更新不漏出基线/dirty 边界；初始失败不是空列表 | provider 造受控竞态；consumer 显示无基线/质量；适配器不丢首次完整结果依据 |
| A02 | 相同 g 的 current→stale→degraded 通过更高 r 被识别 | provider 生成真实质量状态；consumer 不按 g 去重；适配器保持 r |
| A03 | 较旧计算不能覆盖新 g，也不能清掉较新 h | provider 核对任务/epoch/g/h；consumer/adapter 拒绝旧实例/旧通知 |
| A04 | 未消费 baseline 被更晚质量状态替换时，下一状态仍可独立显示结果或明确无基线 | provider/adapter 单槽保存完整状态，不能只剩引用未收到数据的 delta |
| A05 | 持续更新、消费者暂停时，pending≤1、waiter≤1；超过结果/订阅预算可解释拒绝或降级 | provider/adapter 观察所拥有的积压及清理；不以总 JS heap 完全恒定代替有界证明 |
| A06 | 一次读取取消不关句柄；close 幂等且完成等待，close 后无新普通通知 | provider 定义接纳时序；consumer 显式关闭；adapter 断线不遗留注册/等待者 |
| A07 | epoch/定义/权限改变结束旧句柄，旧结果不泄入新上下文 | provider 终止与清空待发值；consumer/adapter fencing 与自身缓存清理 |
| A08 | partial/预算失败保留旧基线+degraded；已接受结果/coverage 不被改写或静默截断 | provider 尊重 QueryResult/Coverage；consumer 保留质量解释；adapter 完整转交 |
| A09 | consumer 处理失败/断开不回滚来源、不重试业务副作用；其他订阅能独立继续 | 各层仅清理自身订阅/连接，返回接收结果不充当 durable ack |
| A10 | 重开得到新当前基线，跳过中间 g/r 不被当作 B replay/gap 或触发“进入 blocked” | consumer/adapter 不制造事件/动作身份，provider 不宣称未观察历史 |
| A11 | 原同进程快照不被后续 provider 更新原地改写；跨进程身份和数据不丢精度/覆盖含义 | 声明 owner 决定值表示；provider/adapter 兑现只读/编码合同；consumer 不篡改借用值 |
| A12 | 从实际 source→公开 provider→真实 consumer 完成一次成功、一次失败/partial和一次关闭 | mock 可用于开发，但不能替代这个组合验收；无 adapter 时直接消费应独立成立 |

这些是未来实际验收要求，不是本轮已通过测试。具体 SQL 计算隔离、预算数值与支持查询范围由 Context 公共设计选择；不影响“不新增 Events 运行时”的结论。若选出的声明与本页“单等待者、单槽、自包含状态、终止锁存”不同，需要记录它如何提供同样的边界，再分发实现，不能让 provider 和 consumer 自行选择互不兼容的默认。

针对 `initial + next()` 的 A01/A06 还应验证：initial 不重复进入待发槽，initial 回复前的更新可由 next 读取；取消未交付的 next 不消耗最新状态；终止后 next 不留下永远未结算的等待。它们是公共操作与生命周期直接相关的验收，不新增 delivery ack 或持久进度。
