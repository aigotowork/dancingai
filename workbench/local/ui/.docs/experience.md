---
schema: document
description: 项目审阅工作台的导航、页面职责、可见状态、用户操作协议及验收旅程。
links: [../../../../v1/icomment/modules/product/.controller/tasks/workbench-experience.md, "../../../../capabilities/feedback/application/.docs/.archive/composition.md", ../../../../v1/icomment/.docs/designs/project-review-workbench.md, ./architecture.md, "../src/app/.archive/contracts.ts"]
---

# 项目审阅工作台体验规格

此文保留原 Project/Review 工作台的历史规格。当前入口、有限预览与真实业务证据见 [当前架构](architecture.md)；旧 Pages/controlled/stories 已退出当前开发、类型检查和 manifest 选择。

本规格把[原始工作台提案](../../../../v1/icomment/.docs/designs/project-review-workbench.md)细化成可以实现和验收的体验，面向一个已明确配置的本机项目。它不是用户调研结果，也不是已交付界面的证明。实际数据能力以[当前应用装配](../../../../capabilities/feedback/application/.docs/.archive/composition.md)、[ProjectClient](../../../../capabilities/feedback/clients/src/index.ts)和 Core 为准；可编译前端形状以[Page 组合合同](../src/.archive/pages/contracts.ts)与[路由](../src/app/.archive/routes.ts)为准。本文件拥有用户语义、页面流程和验收条件，不另建领域 DTO 或业务状态机。

## 1. 用户任务与完成定义

设计假设是本机小规模项目的日常审阅者：已经通过现有采集入口保存意见，现在要读清楚依据、讨论、处理、人工核验并交出固定范围。默认进入实际工作列表，不放空泛统计卡片。采集、环境配置与外部执行属于已有入口；这里不扩展搜索、保存视图、团队、远程同步、Notebook、源码映射或额外导入格式。

| 用户决定 | 必须同时看懂的事实 | 完成时看见什么 |
| --- | --- | --- |
| 我要看哪一轮、哪条意见 | 当前已绑定项目、所选轮次、范围来源、意见摘要 | 选中项及其历史依据；返回不丢范围和位置 |
| 这条意见到底针对什么 | 正文、原始目标、捕获版本、证据完整性 | 已保存内容与缺口；不会把当前网页/文件当原始证据 |
| 如何讨论或处理 | 当前线程、当前工作流、已观察的版本 | 权威确认的回复或状态；未知结果有原操作核对入口 |
| 是否可以验收 | 原始问题、当前处理结果、人工核验说明 | 明确的解决/重开结果；处理成功和定位成功都不冒充验收 |
| 本轮究竟提交什么 | 精确成员、观察版本、不可提交原因、证据缺口 | 服务端返回的提交 snapshot；后续内容不进入原范围 |
| 外部看到的是什么 | Packet 固定成员、条目版本、建包时讨论和缺口 | 可重新打开的固定包及已有导出的明确交接说明 |

导航用语采用“轮次审阅、按资源、待验收、审阅包”。“轮次审阅”替代无条件的“本轮审阅”：目前没有领域级 currentReview 指针，最后一次浏览选择不是服务端的当前轮次。默认选择只能来自启动时已知 Review 或本标签页明确选择；均须重新核对存在性。没有可靠选择时显示轮次入口，不猜最新一轮。

## 2. 站点与可寻址选择

~~~mermaid
flowchart TD
  Entry[已配置项目入口] --> Reviews[轮次审阅]
  Reviews <--> Resources[按资源]
  Reviews <--> Verification[待验收]
  Reviews --> Members[编辑草稿成员]
  Members --> Reviews
  Reviews --> Preview[提交范围预览]
  Preview --> Submitted[已提交轮次]
  Submitted --> Packets[审阅包列表]
  Packets --> Packet[固定审阅包详情]
  Resources --> Detail[意见详情与当前操作]
  Verification --> Detail
  Reviews --> Detail
  Detail --> Return[返回原列表与位置]
  Packet --> Current[明确进入当前讨论]
~~~

图描述期望的用户任务；发现查询和访问接线的实现状态见第 10 节。提交预览、成员编辑和详情是 Page 内有进入/退出关系的 Screen，不强制增加独立 URL。

| Page / 地址 | URL 中的选择 | 列表权威与默认 | 直接进入 / 返回语义 |
| --- | --- | --- | --- |
| 项目入口：/ | 无目录路径或用户凭据 | launcher 提供的单一明确配置 | 正在连接→项目确认→替换到已知 Review；失败停留入口并保留配置说明 |
| 轮次审阅：/projects/:projectId/review | review、annotation；可选 workflow 只筛选成员显示 | draft 使用 Review.annotationIds 有序成员；submitted 使用 submittedSnapshot | 所选 annotation 必须在该轮次；缺项保留槽位。不在成员内则显示范围不符，不偷换为第一条 |
| 按资源：/projects/:projectId/resources | resource、annotation、可选 workflow | Project.resourceIds → getResource；资源选择后 listAnnotations 的固定查询快照 | 不把路径作 identity。未选资源先呈现资源入口；选中意见必须核对 resourceId |
| 待验收：/projects/:projectId/verification | annotation、可选 resource | 项目范围 listAnnotations，workflow 固定 awaiting-verification | 不暗中继承顶部 Review 的成员范围。来自某轮次的过滤需留在轮次 Page 内，不伪装成全项目待验收 |
| 审阅包列表：/projects/:projectId/packets | 可选 review | listPackets 发现查询；已知 Packet 直达是首片降级，不能称完整列表 | 列出固定包身份/创建时间/轮次/期限；过期仍有身份，打开按权威结果处理 |
| 固定包：/projects/:projectId/packets/:packetId | item；不以 annotation 代替 item identity | readPacket + 有序 Packet slots | 指定 item 按包内身份定位；缺失槽位仍可选。返回保留包列表的 Review 范围和位置 |

这里只定义业务相关 query；解析器拒绝重复、畸形或不可组合的选择。verification 的其他 workflow 值不得改变“待验收”的含义；缺省归一化可 replace，真实用户导航用 push。Packet detail 的 item 和 discovery 的 review 由架构合同承接。项目 ID 与 verified session 不符时，在发出任何业务读取前显示“此链接不属于已打开的项目”，提供返回入口。

### 历史、选择与返回

1. 从查询列表选中意见时使用那一行的完整 FrozenAnnotation 依据；Review 提交历史从 submittedSnapshot 取，Packet 从包内 item/sourceSnapshot 取。后来的异步当前读取不能改写已经选定的历史依据。
2. 普通 resource/verification URL 只标注对象；刷新或复制链接后从当前合法查询/当前意见重新建立依据，标题明确“当前已保存版本”。它不承诺重现分享者打开时的旧版。需要固定历史时从已提交 Review 或 Packet 进入；不提供凭版本号递减探测的历史菜单。
3. 浏览器历史项保留列表滚动锚点、触发元素和已加载查询身份；在同一会话返回尽量恢复原 snapshot。snapshot 过期时保留范围与目标，提示“列表快照已过期，重新加载后内容可能变化”，由用户重新加载。完整证据和输入不放 URL/history。
4. 直接链接到尚未加载页中的意见时可按 ID 读取并核对范围；不能因当前首屏找不到就宣称不存在。Review/Packet 可从权威成员 ID 确认；查询范围不符则展示选中对象的范围提示及“返回列表 / 清除筛选”，不将它计入当前结果。
5. 改变轮次、资源或筛选会清除不兼容的选中 URL，并新建查询；旧页面的草稿按对象保留。前进/后退恢复同一对象的输入。没有有效选中时桌面详情给出“选择一条意见”，不自动打开未经用户选择的另一条。
6. 验收后即使意见不再属于待验收列表，也保持当前详情和确认结果，提示“已解决，已移出待验收”。提供“下一条”和“返回待验收”；没有下一条时回空结果。焦点不因列表刷新突然跳走。

## 3. Page、Screen 和区域职责

~~~mermaid
flowchart TD
  App[Application: verified session / routes / pending references] --> WorkPage[ReviewWorkspacePage]
  App --> PacketPage[PacketPage]
  WorkPage --> Scope[ScopeHeader: 项目 / 轮次 / 当前范围]
  WorkPage --> Queue[AnnotationQueue: 明确来源的列表]
  WorkPage --> Detail[AnnotationDetailScreen]
  WorkPage --> Submission[ReviewPreparationScreen]
  Detail --> Context[HistoricalContext: 历史依据与缺口]
  Detail --> Discussion[DiscussionAndDecision: 当前线程 / 操作]
  PacketPage --> Frozen[PacketItems: 固定成员与建包讨论]
  WorkPage --> Frame[ReviewWorkspaceFrame: 区域 / 滚动 / 窄屏]
  PacketPage --> Frame
~~~

这是职责模型，命名由 canonical 源码收敛；不要求为每个框创建目录或额外 React 层。现阶段复用架构合同和设计系统 Frame，所列业务 Blocks 是实现交接面，未声明它们已经存在。

| 屏幕 | 从上到下的可见信息 | 主要操作 | 次要操作 / 退出 |
| --- | --- | --- | --- |
| 轮次列表/工作区 | 项目与轮次标题/状态；成员范围与筛选；摘要、资源、保存版本、处理状态、证据提示；已加载/加载更多 | 选择意见；draft 顶部“预览提交”；submitted 顶部“打开/创建审阅包” | 新建轮次、编辑成员、刷新；无关闭/归档/重命名 Review 操作 |
| 资源工作区 | 资源类型/显示路径与可展开 ID；资源选择；该资源意见队列 | 选择资源/意见 | 清除状态筛选；无伪造批注总数、资源合并或任意排序 |
| 待验收工作区 | “整个项目 · 待验收”；资源过滤；当前工作流结果 | 选择意见并核验 | 刷新；不要把列表上的快捷勾选设计成批量解决 |
| 意见详情 | 正文→原始目标/完整历史依据→主要证据→辅助证据/缺口→当前讨论→当前处理与人工决定 | 当前状态唯一的下一步；正文没有隐藏在元数据下方 | 返回、定位到讨论、复制可寻址链接；版本/ID等长技术值可展开 |
| Review 成员编辑 | 当前成员及观察版本；未加入候选/不可选原因；明确已选数量 | “保存成员”只更新 Review membership | 取消恢复服务器成员；移出成员不删除意见；未保存选择在返回时保留 |
| 提交预览 | 标题/预计成员总数；完整有序成员/观察版本；阻止原因和非阻止性证据缺口 | “提交这 N 条意见” | 返回继续编辑；不提供忽略版本冲突并覆盖的按钮 |
| Packet 列表/详情 | 固定包标题/ID/创建时间/轮次/期限；有序固定槽位；冻结正文/目标/证据/建包时讨论 | 阅读原条目；可用时导出交接 | 明确“查看当前讨论”；缺项不折叠、不补当前正文 |

处理状态和定位状态始终分开。列表主状态用工作流文字；只有存在证据/定位风险时增加次级提示。详情完整展示两者，避免一条“部分完成”把 partial location、未加载分页和未知命令混为一谈。

| canonical 工作流 | 界面标签 / 主操作 | 约束 |
| --- | --- | --- |
| draft | 草稿 / 随轮次预览提交 | 不从状态下拉菜单绕过 Review 的明确范围提交 |
| submitted、reopened | 待处理、已重开 / 开始处理 | 使用当前观察版本，非自动任务执行 |
| in-progress | 处理中 / 标记处理完成；次要“本次未完成” | 成功→awaiting-verification；失败→submitted。状态命令不虚构已保存的处理说明 |
| awaiting-verification | 待验收 / 核验解决；次要“要求重新处理” | 人工说明+明确可选 evidenceIds；两者分别 recordResolution verified/reopened |
| resolved | 已解决 / 重新打开（次要） | 必须说明原因；普通回复不会自动重开 |
| archived | 已归档 / 阅读 | 首版不提供归档操作；显示已有状态，不猜恢复 API |

工作流许可以[Core lifecycle](../../../../capabilities/feedback/core/src/lifecycle.ts)和返回结果为准；UI只提前表达可用动作。操作区应写“当前状态 · vN”，历史正文区写“提交时意见 · vM / 捕获版本 …”。M≠N 时解释不同依据；当前操作不会改写上方的固定历史。

轮次列表若展示或筛选“当前处理状态”，需要对权威成员分别读取当前 Annotation，作为独立的窄投影；正文/历史依据仍由该轮次 snapshot 决定。有限分批读取期间写“已核对 N/M 条当前状态”，未读/失败项保留“当前状态未取得”，不能按它的旧状态推断筛选结果。全部核对前不宣称此轮待验收为零。固定 Packet 默认始终显示包内状态，不暗中批量加入当前状态。普通资源/待验收队列使用其自身查询快照，无需借用 Review membership。

## 4. 六条完整用户流程

| 流程与前提 | 所见内容与用户事件 | 权威结果 / 下一步 | 失败与返回 |
| --- | --- | --- | --- |
| F1 打开已配置项目：launcher 已绑定原 config/session | 入口显示“正在连接本机项目”；getProject 成功后显示真实项目和已知 Review | verified session 通过才进入对应 Page；无 Review 选择时选轮次/新建空轮次 | 无配置、配置不匹配、provider 不可用、项目不存在分别提示；不显示为空项目。页面不接收任意磁盘路径或 actor |
| F2 找意见并阅读：有合法范围和已选 identity | 点击摘要→完整正文/历史 basis→类型适合的证据→明确的当前讨论 | context/evidence 按原 basis/ref 返回；一个证据失败不隐藏正文或其他证据 | 快速 A→B 后 A 的响应不能覆盖 B；局部重试保持 B、滚动与草稿；返回原列表 |
| F3 回复/编辑：读取当前 thread/version；编辑仅自由文本且实际可用 | 输入→“发送回复”或“保存正文”→显示持久化中，保留文本；新文本版本和已提交请求版本分开 | committed 才加入已确认线程/显示新版本；仅清除与该请求匹配的草稿版本；允许继续下一条 | rejected 保留输入；冲突先取最新线程供比较，再由用户确认新操作；unknown 只核对原引用。structured template 只读，不能以纯文本覆盖它 |
| F4 处理/核验：当前 annotation/version 可用且无同对象待核对写入 | 开始处理→标记完成→人工核验面板；说明问题如何核对，可选当前可确认的证据引用 | workflow transitions 不执行外部工作；verified 返回 annotation+record 才显示已解决；reopened 返回已重开 | 需要说明的验收命令保留说明和原版本；冲突显示“基于 vN，当前 vN+1”，重新观察后再确认。当前定位 exact 不自动解决 |
| F5 组织/提交：Review draft；成员数据已完整观察 | 新建空轮次→选择候选并保存成员→读取完整成员/预览→明确提交 | setReviewMembers 确认后再允许基于新版本提交；submitReview 返回的 snapshot 替换预览依据；引导创建/打开 Packet | 不克隆上一轮、不把别轮已绑定意见搬来；缺成员或冲突阻止提交，缺截图等证据只是显式警示；unknown 保留原范围并核对 |
| F6 固定包交接：Review 已提交或已知 Packet | 创建时显示确切 Review/范围与由配置解释的 evidence read policy→创建→固定槽位阅读→导出/外部接入说明 | createPacket receipt 返回真实 ID；Packet 的 discussion 是建包时复制，可能晚于 Review 提交；导出须由真实适配成功确认 | 缺发现只能“已知审阅包”；过期/拒绝/缺 item/缺 evidence 分开；CLI导出指引明确不是图形下载完成；新包也不修复原包 |

### 成员与提交的精确语义

- 编辑器起点是 Review.annotationIds；成员列表不是 listAnnotations(reviewId)。候选从普通队列取，按 canonical 规则将 archived、明确属于另一 Review 等不合法候选禁用并说明；未加载候选不是零。已有成员若不再合法，保留原位置和原因，由用户明确移出。
- 多选只承诺“选择已加载的 N 条”，不提供不知范围的全项目全选。修改在本地草稿中集中保存；取消不会逐项向后端撤销。保存/提交各有独立原意图和 expected Review version。
- 空成员、无法取得某个成员 Annotation 的完整观察 triple、不合法归属/工作流、版本冲突或未决的同范围命令阻止提交；证据内容缺失、截断、外部链接、辅助截图缺口单独警示。不能把所有证据读取失败扩成 Core 未要求的提交禁令。
- 预览保留原观察 triple 和 Review version。提交失败不得自动刷新 triple 然后重发；先给出变化与可读范围，再让用户重新预览。成功后 draft Annotation 可能递增版本，必须消费响应的 submittedSnapshot。
- 新 Review 的 title 是真实输入；新建结果未知不生成另一个 Review ID。新建成功进入空成员视图，并解释“尚未加入意见”，与首次无采集数据区分。

### 当前操作与固定内容

Packet 默认只读固定讨论；“查看当前讨论”通过 Page 导航进入同项目意见，携带可返回原 Packet/item 的历史位置，明确显示“当前讨论不属于此固定包”。外部回复的 Packet/item/version/receipt provenance 按现有模式保留，普通人工核验不强制产生一条外部回复。当前没有公开的完整 resolutionRecords 查询，因此刷新后不伪造“完整验收时间线”：展示权威当前状态、可读讨论及明确标记的本机已知操作回执。

## 5. 历史证据的可见表达

权威来源是[Sources context handoff](../../../../packages/capture/README.md)。以下表是消费端表达，不为普通网页授予 VSCode/扩展宿主能力。

| 实际内容 | 阅读方式 | 必须保留的限制 |
| --- | --- | --- |
| 本地文件 / dirty / untitled | 原始文本与行号/选区；已记录时标“未保存缓冲区”“未命名文档”；正文和代码使用不同排版 | 不换成磁盘文件；不存在的 clean/dirty 信息显示“未记录”。显示被选区域不声称拥有完整文件 |
| Git | 明确主目标是 base 或 head；先给所选片段，有唯一可验证完整双侧时才显示两侧比较 | 删除行不跳到当前同号行；对侧 evidence 用自己的 revision/ref，不能算第二条批注；配对不足显示原片段与原因 |
| Web 文本 / structured payload | 引用、页面标题和记录的 URL/route；已知结构字段按原值呈现，未知结构用可读 JSON | 不执行捕获 HTML；可选 SDK 身份是观察提示，不是源码映射或认证；无私有页面状态补全 |
| 历史 PNG | 适应详情宽度，可原尺寸查看；以已有记录说明裁切、遮罩、部分画面及 atomic=false | 没有坐标合同就不画目标框；DPR 不能单独推导 overlay；截图完整不等于 revision 完整 |
| external URI | “外部引用，内容未归档”及实际期限；显式用户打开受支持链接 | 不自动抓取或预览，链接目标可能已改变；不可作为已保存图像 |
| 其他 bytes | 媒体类型、大小和可读的附件身份；支持的安全文本/PNG才内联 | blobRef不是URL/本机路径；完整性失败不展示为可信历史内容；超预算明确失败 |

时间分别标“意见创建”“轮次提交”“审阅包创建”，使用实际字段；展开可看完整带时区时间。EvidenceSummary 没有 capturedAt/redactions 时不编造“证据捕获于”或“未脱敏”。资源名称可能是读取时标签，目标 revision/路径事实以相应历史记录为准。已展开的长内容可折叠，并标明“当前显示前…，展开查看”；视觉折叠不改变 completeness。

原始历史阅读是主流程。没有工作台可调用的 host-valid capability 时，用次级说明“如需定位当前内容，请在原采集端打开”，不显示可点击却无效的“打开源码”。将来已具备宿主能力的消费仍须把“打开当前资源”和“定位当前候选”与“查看历史”分开；歧义候选不自动选第一条。

## 6. 查询、命令与输入保留

状态是独立维度：读取生命周期、内容完整性、工作流、命令结果各有自己的文字；partial 不能代替 unknown，unavailable 不能代替 empty。

| 状态 / 发生位置 | 可见反馈与可做的事 | 保留与禁止 |
| --- | --- | --- |
| 初次连接 / 初次列表加载 | 真实区域骨架与“正在读取…”；已知项目导航可显示 | 未完成前不宣称 0 条 |
| 同范围刷新 | 保留内容，区域标“正在更新”；失败后“更新失败，仍显示上次读取内容”+重试 | 不清空表单；不同请求 identity 不能复用旧对象 |
| 真空项目 | “还没有保存意见”，简短指向实际配置支持的 VSCode/Browser/CLI 采集用法 | 不提供网页采集或初始化假按钮 |
| 空轮次 / 筛选零结果 | “此轮次尚未加入意见”→编辑成员；或“没有符合当前筛选的意见”→清除筛选 | 不与项目为空混为一谈 |
| 分页尚未完成 | “已加载 N 条”+加载更多；nextCursor=null 才结束 | 不把 N 当总数；Review/Packet 已知成员数可显示总槽位与已读数 |
| 查询 snapshot 过期 | 保留旧内容并说明过期→重新加载当前范围 | 不接续旧 cursor；不把重新查询结果拼入旧 snapshot |
| metadata gap / capture missing / bounded | 在原证据槽位说明“信息不可读”“捕获时未取得”“仅保存部分内容” | 继续读其他内容；不把缺口从队列删除 |
| payload unavailable / forbidden | “保存的证据暂不可读”或“无权读取此证据”，按结果提供重试/说明 | 不重新打开来源填补历史；不给受限内容泄漏预览 |
| annotation / Review / Packet 读失败 | 对象身份和错误类型可见；重试或返回 | 不把未读对象变成不存在/空包；若失去访问不得继续保留可显示的已禁用内容 |
| 发送中 | 当前提交按钮“正在发送/提交…”；保留预览、原版本和内容 | 禁止重复提交；其他对象仍可阅读；停止等待不是撤销 |
| committed | 明确“已发送”“本轮已提交”“已解决”；消费实际回执 | 本地 journal 记录失败只显示附加恢复提示，不能把已提交命令标为失败或再发 |
| rejected / validation | 对应字段原因与可编辑输入；通用错误留在操作区 | 明确未提交后才能修订为下一次独立用户操作 |
| version-conflict | “内容已变化：你基于 v3，当前 v4”；并排/连续显示用户输入和更新事实，重看后确认 | 不自动合并/覆盖/换 expectedVersion 重发；原输入不丢 |
| unknown / unresolved | “结果待核对，可能已保存”+“核对原操作”；显示原对象/动作/时间和可展开引用 | lookup not-found/expired/unavailable 都不是失败证明；不能换键重发 |
| 页面重载 / 重连 | 服务端读取本会话待核对原引用，操作区/工作区入口呈现恢复项 | 不根据浏览器内存缺失判断从未发送；不是新操作 |

~~~mermaid
stateDiagram-v2
  [*] --> Editing
  Editing --> Preparing: 用户提交有效输入
  Preparing --> Pending: 完整原意图已持久保存
  Preparing --> Reconcile: 准备响应丢失
  Pending --> Confirmed: committed
  Pending --> Editing: 明确 rejected
  Pending --> Conflict: version-conflict
  Pending --> Reconcile: unknown / 停止等待
  Reconcile --> Confirmed: 原回执确认
  Reconcile --> Editing: 原命令明确拒绝
  Reconcile --> Reconcile: 仍不可判定
  Conflict --> Editing: 用户重新观察并确认修订
  Confirmed --> Editing: 下一独立操作
~~~

这是前端效果协议，不新增服务端状态。准备前分配稳定引用的责任属于公共 Feedback access；准备响应丢失也按同一引用核对。unknown 操作可以离开详情；全局只展示确有待处理项的“待核对操作”入口，回到原对象处理。同一对象存在未决写入时暂停依赖它的写操作，防止旧版本上的并发决定；其他对象不冻结。

### 草稿与中断

| 内容 | 拥有者 / 生命周期 | 清除条件 |
| --- | --- | --- |
| 回复、自由文本编辑、人工决定说明 | 业务 Block 拥有表单规则；页面以上的窄 draft owner 按 verified session scope + projectId + annotationId + action 保留输入版本 | 用户明确放弃，或已确认请求所发送的那一版；晚到确认不删除后来输入 |
| Review 成员选择/创建标题 | 相应 Screen 草稿，按同会话 project/Review/action 绑定 | 保存确认或明确放弃；取消预览仅返回编辑 |
| selection、scroll、focus | URL + 本浏览器历史项 | 明确更换不相容范围；恢复时对象失效有可理解的 fallback |
| 已发送完整原意图与回执 | Feedback journal，浏览器仅持 stable reference | 由既有恢复机制决定，UI不删除历史文件 |

最小实现选择：同一标签页的未发送输入用 sessionStorage 保存文本/表单草稿并即时在内存反映，作用域使用访问层提供的非路径 session identity；不同 session/actor 的草稿隔离。刷新恢复后显示“未发送草稿”，必须重新读取当前版本才能提交。它不是跨设备或永久草稿承诺。若浏览器存储不可用/超限，保留内存输入并明确“此草稿仅保留到页面关闭”；只有确实会丢失输入的导航才用离开确认。不得将完整证据、provider路径或所有请求结果塞入草稿存储。

## 7. Page 边界协议与实施输入

下表给出父子相互作用的可观察保证；类型细节链接[Page 合同](../src/.archive/pages/contracts.ts)及其引用的 feature 导航合同。Page 只组合以下值与请求，不把 Node Client/provider 传进基本控件。待访问合同加入时引用其原始结果，不能重新定义 boolean success。

| 边界 | 父输入 | 子事件 / 请求意义 | 父确认与状态责任 |
| --- | --- | --- | --- |
| Application → Page | verified session、解析 route、只含所需查询/命令的 access、待核对引用、返回上下文 | navigate / 选择对象 / 返回；真实用户行为才触发 mutation | 核对项目范围；路由、draft owner、请求身份隔离；不把导航当业务成功 |
| Page → Scope/Queue | 明确 AnnotationQueueScope、QueryState、顺序槽位、选中身份、分页状态 | select identity；change filter；load more；refresh | Review membership / query / Packet分别装配；变更筛选建立新请求；无可用总数则不传造出的值 |
| Page → HistoricalContext | AnnotationSelection 的完整 basis，context/evidence QueryState、exact ref读取能力 | 选证据、重试该 ref、展开原内容 | 每个 ref 保持自己的 resource/revision；旧响应不能覆盖新选择；局部错误局部呈现 |
| Page → Discussion/Decision | 当前 annotation/version、当前 thread/version、可验证 evidence refs、原意图结果；与历史 basis 分开 | append/edit/transition/recordResolution 请求；核对原 reference | 等待持久结果，不乐观解决；原输入与 expected version 不被刷新覆盖；业务 Block 管字段验证 |
| Page → ReviewPreparation | 权威 Review、完整有序观察成员、成员草稿、不可提交原因 | 保存成员；进入预览；submit observed scope；退出 | 保存与提交各自确认；提交成功取返回 snapshot；取消只离开 Screen |
| Page → PacketReader | Packet metadata、固定 slots、item identity、分页/证据状态 | select item；load more；查看当前讨论；请求真实导出 | 固定内容不可改；当前讨论是另一个上下文；返回原 item |
| Page → Frame | header/navigation/queue/detail/notice slots、activePane、detailFocusRef、returnFocusRef及区域名称 | backToQueue | Page 决定选择和回退；Frame管理响应布局/焦点，不能变更业务或清除草稿 |

Query key 至少包括 verified session、操作、范围和完整 basis/ref；command关联原 reference 和目标对象。跨项目、跨 annotation、同 annotation 不同冻结版本必须是不同读取身份。未决命令显示其原对象，即使用户已经选择另一条，不能把确认反馈贴到当前项。

父合同必须能表达以下差异，不能靠组件内部猜测：尚未配置/连接失败/空项目；当前与固定正文；列表来源；首次加载与同范围刷新；条目缺口与证据缺口；未发送草稿与已发送未知命令；原操作已提交但本地回执记录失败。若原合同缺字段，向拥有者给出此场景修订，页面不得通过访问私有实现绕过。

## 8. 键盘、窄屏与长内容

复用[Frame](../../../../capabilities/feedback/ui/src/design-system/review-workspace-frame.tsx)和共享语义 token；这里规定用户任务，具体视觉值由设计系统拥有。

- 页面有跳到主内容/意见列表/详情的可见键盘入口、单一主标题与命名导航。列表是有序可读的链接集合，选中链接用 aria-current 表达，不冒充文本编辑器；默认 Tab/Shift+Tab、Enter可完成，不要求用户学习自制 J/K 快捷键。
- 桌面：队列和详情分别滚动，项目/范围标题保持可辨认。点击意见不把焦点强制拉走；有明确“阅读详情”跳转。窄屏：选中项后只显示详情，焦点进入标题；返回列表恢复触发项并保留滚动。触发项已被移出时聚焦列表标题，并以礼貌播报告知结果变化。
- 断点仅改变 Frame，不重置选择/输入，不仅因为旋转屏幕移动焦点。不可见面板退出键盘和辅助技术树。320 CSS px 宽与200%文字缩放时回复、人工核验、预览提交均可完成；代码/表格本身可水平滚动，页面主体不横向溢出。
- 回复与决定都有可见标签、字段错误关联和发送按钮；输入法组合中 Enter 不提交。首版不设置 Ctrl/Cmd+Enter 隐藏捷径；动作可通过正常键盘流程到达。未知状态用可读区域说明和恢复按钮，不只是一闪而过的 toast。
- 提交预览/人工核验是有完整任务上下文的 Screen；窄屏占满详情区域，保留返回标题。若用对话框承载短编辑操作，必须命名、Esc返回、关闭后恢复触发焦点；发送后的Esc只结束等待/关闭视图，不撤销。
- 长路径首尾可读并允许换行/展开，不仅依赖 hover tooltip；完整身份在复制动作/详情可取。状态用文字与图形同时表达。动效只帮助转换，reduced-motion下不影响完成行为；focus可见、目标间距和对比遵循共享 WCAG 2.2 AA 目标，需实际组合验证。

## 9. 代表场景与验收旅程

所有以下内容是新编写的模拟设计数据，不读取、复制或重放保留的 Browser/P8/Git/Packet 数据。示例项目“松果笔记”，轮次“导出体验核对”，长资源路径“packages/export/src/history/buildArchive.ts”；意见正文“导出完成后只显示成功提示，未给出文件位置；请保留可返回的结果入口，避免用户重复导出。”示例讨论包括“已添加结果入口；窄屏返回仍需核对。”和“请确认返回列表后原筛选还在。”。示例历史提交 v3、当前 v5 的区别是有意设计，不能标成真实生产结果。

第一可操作切片：打开明确的模拟项目/已知 Review → 选择有历史文本的意见 → 读正文/证据/当前讨论 → 回复并看到模拟确认 → 返回同一列表位置。它必须共用真实 Page/Blocks/Frame 和访问 seam，显著写“演示数据，操作不会保存到项目”。这是代表性构图验证；真实产品首旅程用新隔离数据替换 access，并覆盖耐久回复。包列表、提交和人工核验不是首片完成的附带承诺。

| 验收 ID / 用户目标 | 可重复输入与操作 | 通过条件 / 后续接线 |
| --- | --- | --- |
| E01 进入项目 | 无配置、连接失败、合法项目无意见、空 Review 分别进入 | 四种消息/下一步不同；失败不显示零结果；真实启动接线必验 |
| E02 读完并返回（首片） | 长列表滚到中段→选择→读文本→回复→返回；重复320px和键盘 | 原筛选/选择/滚动恢复；中文正文可读；确认后可见回复；Page故事与实际服务分别记录 |
| E03 竞态与刷新 | A请求延迟，马上选B；B完成后A返回；B刷新失败 | 只显示B；保留B已有内容并标旧；输入不变 |
| E04 历史与当前 | Review snapshot v3、当前正文/工作流v5、当前线程新增消息 | 固定正文仍v3；操作区明确v5，当前线程独立标记；Packet固定线程不变 |
| E05 多来源缺口 | dirty文本；Git删除侧+缺对侧；PNG无几何；辅助证据另一revision；external URI | 不替换历史、不造双侧/overlay、不合并计数；每个ref身份和缺口保留；未知字段不编造 |
| E06 分页与范围 | 队列第一页非空且有cursor；目标在后页；snapshot过期；两个同名资源 | 只说已加载；能定位合法对象；过期显式重载；资源按ID分开 |
| E07 回复冲突 | 输入较长回复后thread version变化并明确reject；重新读取 | 原输入保留，看到新消息后用户再确认；不静默重发 |
| E08 未知结果/重启 | prepare响应丢失或dispatch后断连；离开并重载；receipt not-found/expired | 同原reference恢复；仍未知时不标失败；不新建mutation；新输入不被旧确认擦除 |
| E09 处理与人工核验 | submitted→处理中→待验收→verified；另一条核验reopened | 每步消费confirmed结果；处理完成不是已解决；普通核验不要求假Packet回复；列表移出后有下一步 |
| E10 Review 成员与提交 | 一个未设Annotation.reviewId的真实成员、一个缺成员、另一轮已绑定候选 | 成员来自Review；缺成员保留并阻止提交；移出不删除；另轮候选不可提交；成功使用新snapshot |
| E11 固定包 | 从提交结果创建Packet→选含缺口item→加载下一页→查看当前讨论→返回 | item位置/总槽位不被缺口压缩；返回同Packet/item；冻结依据、建包讨论与当前分开 |
| E12 Packet失败与交接 | 过期、无权、缺evidence分别打开；真实导出或既有CLI指引 | 不显示空包/虚假下载；导出实际结果和剩余手动步骤清楚；readPolicy不冒充完整性保证 |
| E13 草稿与无障碍 | 有输入时切对象/视图/断点并刷新；禁用sessionStorage；焦点项被移出 | 作用域隔离且恢复；存储失败显式提示；键盘无陷阱，焦点有fallback，状态文字可读 |

E02是首个维护的组合故事，其后用同一组件组合增加 empty、partial、conflict、unknown、narrow故事，不另建一套原型。E01/E04/E06/E08/E09/E10/E11/E12需实际本机 access/provider证据才满足生产验收；纯故事只证明其可见行为。首次实现先覆盖待做的场景，不重跑已关闭来源套件。

## 10. 当前能力边界与原设计交接

| 能力或限制 | 体验决定 / 当前行为 | 当前归属 |
| --- | --- | --- |
| 没有currentReview或全局项目目录 | 单已配置项目；已知/明确选择轮次；改名“轮次审阅” | Application维持选择；不创建新领域指针 |
| Review/Packet 发现已提供 | 消费 listReviews/listPackets 固定查询与完整分页；空、过期和失败不能混同 | [Clients](../../../../capabilities/feedback/clients/README.md#新轮次与精确历史)与公共 WorkbenchQueries；共享 Review/Packet feature 负责呈现 |
| 普通人工决定已提供 | previewDecision 核对依据、说明/证据与版本，再用原 recordResolution 意图执行或恢复；拒绝伪造 Packet 回复 | 公共 Feedback access/journal 与[共享 verification/Discussion](../../../../capabilities/feedback/ui/.docs/.archive/verification.md) |
| 普通网页消费已有同源绑定 | UI 只消费 browser-safe access；不读取任意路径或宿主私有实现 | [应用装配](../../../../capabilities/feedback/application/.docs/.archive/composition.md)和实际 API/Feedback Workbench host；原意图 prepare/inspect/execute/recover |
| 不存在完整验收记录读取或历史版本目录 | 当前状态、当前讨论与本机操作结果独立；精确历史按完整 FrozenAnnotation 读取，Review/Packet 提供固定范围 | 本规格不新增永久验收时间线/历史枚举需求 |
| 图形导出不是现有浏览器 API | Packet 旁提供与实际环境匹配的 CLI 导出 交接；不放假下载 | 当前 [CLI](../../../../hosts/feedback-cli/docs/local-cli.md)；未来 GUI 下载需要单独真实接线与授权 |
| 来源当前打开受宿主约束 | 原历史阅读可独立完成；源端指引放次级帮助 | 不要求新增Sources能力，不因未支持当前打开阻塞历史阅读 |

对原工作台方向的具体细化是：补Packet列表地址与item选择；项目范围“待验收”不假装继承所选轮次；Review membership与普通查询分开；按依据分离历史正文/当前工作流/建包讨论；提交中证据缺口为告知而非一概阻止；待核对操作与草稿各有恢复寿命。这些属于可实施细节，保留既定范围。

[原体验 Task](../../../../v1/icomment/modules/product/.controller/tasks/workbench-experience.md)记录当时仅交付规格的范围；不把它改写成后续实现验收。当前 Page/资产消费见[前端迁移](../../../../.controller/tasks/v1-migration/feedback-frontend-host.md)，Review/Packet、资源和人工验收分别由[共享 UI](../../../../capabilities/feedback/ui/README.md)链接各自证据。本文是体验合同，实际交互、provider、恢复与无障碍的验收仍以这些任务记录的真实场景和限制为准。
