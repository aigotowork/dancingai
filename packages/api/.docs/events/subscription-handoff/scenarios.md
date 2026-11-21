---
schema: document
description: Design traces and open decisions for blocked query results versus recorded transition actions.
links: [./contract.md, ./README.md, ../../.controller/tasks/file-data-events.md]
---

# 场景推演与待决问题

本页是 [合同草案](contract.md) 的静态推演：用输入、预期输出和不能推出的结论检查设计。没有执行程序、数据库实验或端到端验证，不把这些轨迹计为测试通过。

记号：`g` 为同一会话/epoch 的接受投影代次；`c` 为同一日志的示意位置；`e` 为事件身份；`i` 为动作意图。数字仅方便叙述，实际 cursor 是来源解释的 opaque token。`A/B` 对应当前结果/逐条已记录转换，两个消费者不共享一种“已完成”含义。

## 1. 正常与边界轨迹

| 场景输入 | A：当前结果应当怎样 | B：动作链应当怎样 | 检验的不变量 |
| --- | --- | --- | --- |
| 首次加载时 T1 已 blocked，T2 active | baseline g1 包含 T1 | from-now 确定 c0，不因 T1 已 blocked 触发；如需扫描现有阻塞另发 reconciliation 命令 | 初始当前事实不是新进入事件 |
| 初始化读取 g1 时，来源接受 g2：T2 active→blocked | g2 要么包含于所返回基线，要么在注册边界之后使订阅 dirty；不可漏掉 | c0 之前不回放，之后进入日志的事件可消费；边界由来源协调，不由 wall clock 猜测 | 首次读取和订阅注册是一次可恢复协调 |
| g1 active；g2 blocked；g3 active；g4 blocked；每代次均接受记录 | 慢界面可以仅显示 g1→g4 | 产生两个不同 e/i；同主体重复进入不能用 task+blocked 去重 | latest-state 可合并，逐事实不可静默合并 |
| 两次扫描之间文件 active→blocked→active，前后观察都 active | 当前结果正确地没有该任务 | 普通观察来源不能产生或保证那次进入；日志 cursor 连续也不能证明捕获了它 | 来源捕获保证与交付保证分开 |
| T1 blocked→blocked，只改正文或不在投影内的字段 | 选定结果/来源质量未变时可不发送相同内容；需要的显示字段变化则 replacement | 不满足已知 nonblocked→blocked，不触发 | 资源变化、结果变化和状态转换不同 |
| g1 status 缺失/无效；后续显示 blocked | 新完整基线可显示该任务，来源诊断按原合同呈现 | 不满足已知有效 before，不触发默认进入规则；可另订“发现 blocked” | unknown 不是 not-blocked |
| 首次发现或新建文件已经 blocked | 完整结果加入该行 | 默认规则不触发；是否把已知创建为 blocked 算新动作留作显式政策 | 创建/发现/转换语义不得暗合 |
| 查询范围 A→B，A 中 T1 不再可见 | reset，新基线；不宣布源 T1 被删除 | 旧定义结束，新定义明确起点；不得据新范围显隐推导状态转换 | 作用域改变不是业务变化 |
| 模型升级把原值解释为 blocked；源文件未改 | 新定义/epoch baseline | 不把规则重解释命名为业务进入；需要专门 migration/reconciliation 决策 | 定义版本是可比性的条件 |
| top 10 排序变化，T1 离开结果 | replacement 表达 top 10，不能说 T1 已解阻或被删除 | 没有 before/after 证据就不触发动作 | 结果成员变化不是主体生命周期 |
| 完整 g8 后，刷新有 unreadable 文件/超预算 | 保留 g8 标 degraded；不从遗漏清空列表或推断删除 | 不能把不完整投影推进为完整转换事实；来源日志中已承诺的原记录可继续按原边界处理 | 未知覆盖不能产生确定否定 |
| g9 的查询晚于 g10 返回；或 g9 计算时出现新 dirty 提示 | 不让旧结果覆盖已接受 g10；若只显示 g9，也必须保留 stale，不能清除更新的 dirty | 以日志/事件身份处理，不借查询完成顺序改变源事件顺序 | 结果通知顺序与数据代次分别 fencing |
| 同 g8 的 current→stale→degraded | 即使 items/generation 一样，仍按通知 revision 接受新质量状态 | 不产生新的状态进入事件 | 数据 generation 不能替代通知 revision |

## 2. 恢复、重复与关闭轨迹

| 故障或中断 | A：恢复当前答案 | B：恢复原动作链 | 不能省略的结果 |
| --- | --- | --- | --- |
| 界面断线，g4 后服务已到 g9 | 重新授权并取得 g9 replacement；无需补 g5-g8 画面 | 若从 c4 续读且日志保留，读原事件；不能仅查询当前 blocked 来补历史动作 | latest-state 重建和 replay 是两种恢复 |
| 来源重启丢失旧 session/epoch，当前文件仍可读 | 明确 reset，重建当前基线 | 若原日志和身份仍持久存在可按其合同恢复；否则 gap/不支持，不把新 g1 当原历史接续 | session 与 log stream 寿命不同 |
| cursor 已早于日志保留起点 | 当前结果重读仍可能恢复 | 报 gap；停止严格自动推进，保留已接管意图；明确选择修历史/新起点/当前 reconciliation | gap 不等于空结果或已处理 |
| e17 已匹配且 workflow 已持久接受 i17，返回 receipt 丢失 | 与 A 无关 | 查找或幂等重交原意图；得到既有 receipt 后才确认该消费进度；不生成 i18 | 意图接纳 unknown 不等于未接纳 |
| 外部动作可能已生效，attempt 回复丢失 | 与 A 无关 | i17 保持 unknown；按目的端原回执/幂等能力恢复，不因 lease 到期就保证可安全重放 | delivery 尝试可重试不证明业务效果无重复 |
| e18 的意图接管完成，e17 还未决 | 与 A 无关 | 可以记录 e18 的单独事实，但连续消费 cursor 不越过 e17；或串行处理避免该分支 | 高水位不能掩盖低位置未决 |
| 原 e17 被重复发出，身份相同内容相同 | A 相同实例通知按 revision 防止旧状态覆盖 | 返回既有 i17/receipt；多次投递不新增动作意图 | subscription instance 重建不得绕过去重 |
| 原 e17 身份相同但 before/after 内容不同 | A 对同一状态标记出现矛盾也应诊断，不能任意覆盖 | 原事件身份冲突，隔离/拒绝并保留诊断，不能覆盖原 i17 的依据 | 身份既用于去重也约束内容一致性 |
| 取消到达时 callback/intent handoff 已开始 | 不再接纳新通知；迟到旧实例结果被忽略 | 停新 admission，保留已开始交接的最终/未知结果；已存在意图由原 workflow 继续管理 | 取消不能回滚已入场效果 |
| close 等待结束仍有外部请求不明 | 返回终止状态，不能再把该实例结果当 live | close 报未决身份/恢复位置；host 释放自有资源，原 workflow 不丢 receipt | 资源已关不等于动作未执行 |
| 权限撤回后收到迟到 snapshot/event | 不继续交给已撤权消费者；按 host 政策清理可读状态 | 拒绝新读取/动作授权；原意图审计由其合法 owner 管理 | cursor/缓存/旧连接不延长授权 |

## 3. 反例导出的修正

1. **只用 generation 去重会丢质量变化。** 合同区分数据代次与通知 revision；同代次失效/失败必须可表达。
2. **先查后订阅会漏窗口内更新。** 草案要求来源提供基线与后续失效的同一协调边界，不通过客户端两个调用拼出保证。
3. **列表 added 会误触发。** 初始、范围/规则重置、top N 和 unknown→known 的反例均要求 B 直接消费有 before/after 证据的来源事件。
4. **“可靠 Events”无法补原文件没被观察到的变化。** B 必须明确记录型/观察型保证；严格每个写入转换需要先改变来源能力。
5. **动作触发成功与业务成功不是同一确认点。** 消费确认推荐停在 workflow 已持久接管原意图，外部动作结果由 workflow 独立追踪。
6. **新的订阅实例不能让旧事件变成新动作。** 去重键锚定来源事件及逻辑 rule/action 身份，而非仅临时连接或新 subscription ID。

## 4. 交接给 Context / workflow 的开放决策

| 决策 | 草案推荐 | 对后续模块的影响 |
| --- | --- | --- |
| C1 首个结果合同 | A：完整受限 replacement + freshness/diagnostics；partial 保留旧基线并 degraded | Context 固定会话需给出接受/失效与基线注册边界；Events 不重做查询 |
| C2 generation 与通知位置 | 保留 session/epoch/generation；为同代次质量变化另有通知 revision 或等价可排序机制 | 不预设 cursor 编码或强制建持久日志；需能拒绝迟到旧状态 |
| C3 B 的承诺范围 | 首先讨论“每个已完整接受并记录的转换”，不称捕获每次实际文件写入 | 若要离线续读，先设计原日志/接纳边界；当前只读 query/可丢弃缓存不支持即明确不支持 |
| C4 什么算进入 | 默认已知有效 nonblocked→blocked；创建即 blocked、未知变已知、reset 都排除 | 产品可单独选择其他规则，避免 SQL NULL/缺失隐式扩大动作范围 |
| C5 gap 后策略 | 严格动作链停止自动前进；由明确新决定选恢复历史、新起点或当前 reconciliation | 不能静默跳最新，不能把当前补偿说成原历史 replay |
| C6 动作确认点 | workflow 持久接纳稳定意图即确认消费，执行成功另记 | 需对应幂等接纳/查询 receipt 能力；没有则不能声称 durable handoff |

2026-09-30，C1/C2 已由双方对齐为推荐基线，来源侧权威说明见 [Context 会话交接](../../../context/.docs/file-data-system/research/session-handoff.md)：完整受限 replacement、partial 保留基线/degraded，epoch/generation/notification revision 分离，并用私有 invalidation sequence 隔离旧刷新与较新 dirty。current 仅表示没有已知未处理失效、最近确认符合原观察合同，不证明源世界静止。C3–C6 只在选定动作场景时进入下一层合同，不要求为了交付 A 一并建设日志、执行器或消息队列。

未来若用户选择实施，验收应由实际 Context/Events/host/workflow 场景覆盖上述关键轨迹，尤其初始化更新竞态、源观察空窗、质量消息、日志 gap 和未知效果。当前文档推演只能说明哪些合同必须存在，不能替代实现证据。
