---
schema: document
description: Workbench 收敛设计的业务 Block、原生能力、场景样本和正式接线边界。
---

# Workbench：工作区 Block 与能力设计

依据[共同场景 WB-1～WB-4](../../.controller/workbench-redesign/workspace-design.delivery.md)、[九入口盘点](../../.controller/proposals/workbench-workspaces.md)、[领域模型](domain-model.md)与[现有布局及组件](../../uiux/systems/product/workbench-composition.design.md)。本文维护目标设计及当前接线；“已接”表示源码有实际调用路径。正式实现与已执行验证归[工作区演进](../../.controller/workbench-redesign/workspace-evolution.delivery.md)，独立样本、受控浏览器、临时真实 provider 与 6237 运行证据分别记录。

## 布局、数据与操作

应用打开后直接到反馈。壳的范围选择与设置全程可达，桌面用导航、队列／树、主体、按需打开的材料读者；长正文在主体滚动，回复固定于主体底部。窄屏同一数据与动作按队列→主体→材料分层披露，关闭回原触发点，返回队列保留滚动与筛选。复用 ProductFrame、FeedbackLayout、FilesLayout、InspectionLayout、canonical Dialog、Select、IconButton、Toast；沿现有 token 使用紧凑等高目录行，行内标题单行截断，完整名称由标题详情或可触达提示提供。重要错误和待核对在原处留存，Toast 只给一次瞬时反馈。下表 PascalCase 是与原型 owner 对齐的观察 ID，沿现有 owner 映射，不是重命名现有组件的要求。

| Block / 位置 | 输入、关键组件与事件 | 状态与现有归属 |
| --- | --- | --- |
| **WorkspaceNav** · 壳导航及快捷导航 | 当前 profile、已准入 Space、提供者事实、当前路由；主项反馈、按供给出现的项目源码。两种导航共用可见规则。 | [ProductFrame](../src/product/presentation/frame.tsx)、[App](../src/product/application/App.tsx)。旧地址不受菜单隐藏影响；没有已准入范围时先恢复连接或明确选择范围。 |
| **ConnectionSettings** · 壳顶按钮／窄屏对话框 | 服务地址、访问方式、当前 actor/Space、范围权限、Native / Source / 历史提供事实；连接、断开、重试、切范围；保留旧连接草稿的显式恢复。 | [连接表单及状态](../src/product/application/secondary.tsx)、[admission](../src/product/application/admission-controller.ts)。显示真实服务身份；HTTP 认证和 Native 凭据分开，密码不放进链接、草稿或 Toast。 |
| **FeedbackQueue** · 反馈左列／窄屏首层 | 会话与独立评论、单行摘要、筛选和限定范围计数；选择会话再列有序成员，选择评论才打开原文。 | [ProductFeedback](../src/product/application/feedback.tsx)。沿当前读取上限（每集合最多 200）注明覆盖；区分无匹配、完整空、部分覆盖、失败；会话进度用其原生成员统计，普通状态筛选不推断人工进度。 |
| **FeedbackDetail** · 主体及对象头 | 原会话/原评论地址、正文、回复、发布者、状态、显式材料；两枚可达图标“复制链接”“复制 Agent 上下文”；就地状态选择；人工处理在局部披露，保留读取和比较依据。 | [主体与控制项](../src/product/application/feedback.tsx)、[状态与复制](../src/product/application/feedback-controls.tsx)、[交接](../src/product/application/feedback-handoff.ts)、[处理披露](../src/product/application/mutations.tsx)。普通状态 open/addressed/resolved 显示待处理／已处理／已解决；“已人工确认”只来自原有核对事实。会话进度已按普通状态显示“已处理”。只读时仍可浏览、复制与读取依据。 |
| **MaterialReader** · 主体旁按需右列／窄屏 Dialog | 来源分为 Attachment 与显式关联的已保存 Context；响应材料归原回复。打开面板、选中类别／材料／侧面即读，无重复确认按钮。 | [ProductEvidence](../src/product/application/feedback-evidence.tsx)、[ContextReader](../src/product/application/contexts.tsx)。有元数据未拉字节、有引用但不可读、未保存现场、无附件及读取错误分开。失败仅局部重试；关闭不改变原主体或回复草稿。 |
| **ReplyComposer** · 原评论底部 | 回复正文、附件加号、上传准备与移除、提交；按原评论保留草稿。 | [反馈控制器](../src/product/application/feedback-controller.ts)。有 reply grant 与有效原记录才可提交；准备附件或等待回执期间防重复。附件先进入本地草稿，保存后才出现在原回复。 |
| **FeedbackDraft** · 新建、会话追加、源码或组件跳入的局部表单 | 原追加会话（可无）、草稿条目、目标和材料、编辑、移除、提交及回读入口；关闭返回发起处。 | [ProductSubmission](../src/product/application/mutations.tsx)、[提交控制器](../src/product/application/submission-controller.ts)。新建要 create；追加及按钮同时要求 create + reply；保存后用返回的原地址打开反馈，partial 逐条说明。输入不因切页被清空。 |
| **ActionRecovery** · 原提交／回复／状态／人工处理处 | 冻结的原输入、操作种类、请求 ID 和结果；“核对结果”在原处，设置仅提供本窗口原请求索引。 | [原动作控制器](../src/product/application/feedback-controller.ts)、[索引](../src/product/application/recovery-controller.ts)。未知、查不到、对不上号不重发；有匹配回执才应用结果。无需全局审计或跨窗口操作记录。 |
| **SourceTree / SourceReader** · 项目源码 | 项目实例、Source ID、目录／路径；目录选择才列项，文件选择才读取。精确版本、摘要和采集时刻随已读内容；一个“反馈此文件”按钮。 | [ProductServiceFiles](../src/product/application/files.tsx)。服务 Source 只读；有 create 且已读版本有效才带附件进草稿；移除重复入口与“评审讨论”。本机有实际 provider 的文件评审、保存、固定交接继续独立。 |
| **NativeObjectInspector** · 文档内树与只读详情 | Document 会话代次、组件 ID、实时能力、原结构和按许可读到的状态／源码；从当前组件创建有来源的材料草稿。 | [NativeObjectInspector](../src/product/application/native-inspector.tsx) 与 [NativeSession](../src/product/application/native-session.ts)复用公共组件 reader 的树、状态、源码位置及失效边界。[材料适配](../src/product/application/native-feedback.ts)只在 local 的显式 feedbackExport 项目/空间/字段策略与当前 create grant 下，把用户所选已读字段冻结为普通 JSON 附件接原 ProductSubmission。认证或缺策略时只读；不捕获 Context、截图或组件操作。 |
| **HistoryReader** · 仅按供给的次级入口 | 认证项目原 Review/Issue 与时间线，或明确配置的本机只读副本；分页、原版本与依据。 | [认证 reader](../src/product/application/history.tsx)、[本机 focused host](../local/src/focused/index.ts)。认证模式只是候选，真读取仍需历史 reader/独立权限，不要求在线 Runtime。与反馈讨论及回执分别显示。 |
| **LegacyDestination** · 旧 hash 承接 | 继续用 [serviceLocation/serviceHref](../src/service-feedback/navigation.ts) 解析原范围、原地址和合法返回。 | 旧 overview 进同范围反馈；contexts 仍可读精确原件并返回原反馈；files、history 保留参数，缺能力给设置或反馈；旧 service-inspection 保留范围并转反馈，显式历史模式转历史；recovery 保留原请求索引；connections 打开设置；resources 去现有说明文档，项目无说明入口时提供反馈／设置。明确的失效地址或未准入 Space 不静默换主体。 |

页面状态分三层：**提供/准入**（未配置、探测中、已公布待准入、拒绝、已准入、探测失败）；**读取**（未选、加载、成功有数据／空、部分、失败、原对象失效）；**动作**（可编辑→待回执→已保存／明确拒绝／部分保存／未知）。这些是各现有 controller 的视图投影。快变的挂载/请求结果按 admission namespace/代次与 Space 隔离：选中评论、回复草稿和操作按原地址；材料按原归属及材料身份（Context 还含 lane）；新建／追加草稿按原会话或新建键；Source 读按实例、Source 和路径；Native 读按项目、session、connectedAt 与组件。快速切换丢弃旧响应，关闭披露保留合法 selection/draft/focus；不承诺刷新或跨窗口可恢复原输入。

独立在线检查 Workspace 已退役并从正式导航与构建移除。源码目录上限18rem，剩余空间给只读原文；反馈材料沿共享 rail-content 内距呈现，文本预览不再重复复制／下载／原文工具栏，仍保留原附件下载。

## 共用场景的原生调用与缺口

| 场景 | 已接通及可复用的原生链 | 正式实施所需变化 |
| --- | --- | --- |
| **WB-1 找到并处理反馈** | [Feedback 原生合同](../../packages/api/src/feedback-service/schema.ts)：discover → listConversations/listFeedback → 选定才 readConversation/readFeedback → readAttachment(space, 原评论或回复, resource) 或 readContext(space, resourceAddress, lane)。状态 setStatus、回复 reply 独立；observeDecision/readHandling/compareDecision 可在合法只读范围运行；reportHandling/decideHandling 需原 basis、独立意图及写准入。复制使用原地址、已读内容及材料读取引用，不携带凭据。 | P0 合并队列概要、修正普通状态标签/统计及追加按钮准入；读者可达性与返回收拢到同一反馈 controller。队列不得扇出逐条正文，详情不预读附件正文。复制失败给出可恢复反馈，不当保存成功。 |
| **WB-2 源码形成可回读反馈** | [Source 合同与 client](../../packages/api/src/local-source/client.ts) discover → list/read(instance, source, path)；只在 available 后用 [sourceSnapshotAttachment](../../packages/api/src/local-source/snapshot.ts) 固定已读文本、version、digest、capturedAt，标 current-filesystem/buildMatch unverified。带原附件进入既有 ProductSubmission/submitFeedback；成功后从反馈 readAttachment 读回，磁盘刷新不改草稿已取快照。 | 已接壳共享 metadata discovery，分别表达未配置、拒绝与失败，目录和内容仍按选择读取；临时真实 provider 已验证提交后不可变快照回读。现有 [hosted binding](../../packages/api/src/hosted/binding/service.mjs) 限私有 local 开发 profile、同源且实际准入；远程或生产需要另选 provider 与准入合同，当前不纳入。文件历史关联不按标题或路径猜测。 |
| **WB-3 在线组件 → 材料草稿** | Native local 的 serverListSessions 与认证型的独立 ticket/listAuthenticatedSessions → 当前 session 的 getRuntimeInfo → 已公布并获准的 getComponentExploration／getComponentState／getComponentSource；见 [Inspection 协议](../../packages/inspection-contracts/src/protocol/contracts.ts) 及 canonical Investigation。当前 Workbench 已接树、状态、源码位置及显式字段到 FeedbackDraft；源码合同仅提供位置元数据。 | 已接 Workbench adapter 和 local 可选 feedbackExport 策略：仅导出用户明确选择、已读且允许带出的有限组件描述／状态／源码，记录原项目、会话代次、组件及采集时间和覆盖缺项，再以现有 FeedbackAttachment/submitFeedback 进入草稿；后台须仍执行 Feedback create grant。读权限不证明可跨范围发布：起步限明确归属的同一目标 Space 及允许发布的值，不用 local WS 同服务地址推断 Space 对应，无映射或策略不明则保留只读。只读时不得假装已捕获/发布。 |
| **WB-4 原请求、权限与旧链接** | 既有回复/状态、提交、人工处理 controller 保留原输入，使用 lookupRequest(space, requestId)，关联原 server、操作/地址和意图，匹配后应用结果并回读同一个主体；回执／成果部分保存时逐项呈现；not-found、错配、查失败仍保留未确定效果。 | P0 就地 ActionRecovery／设置索引／旧 hash 承接。切范围、重连不能把未知请求挂到新授权或派发；无原窗口输入的旧恢复链接可解释范围并进入设置，不借其他记录补造原请求。 |

**发现只读能力，不发现各目录。** Feedback discovery 已供 actor、Space、写 grant 和 Native 公布信息，[严格 schema](../../packages/api/src/feedback-service/schema.ts) 没有 Source 字段；壳可按同源 host/profile、现成的 Source discover 建立当前 admission/实例下的实际供给。初期保守做法：支持 Source 的当前同源挂载只探测元数据一次，成功发现 project 才显示菜单；失败在设置或旧文件链接保留重试。只有已知挂载无配置或提供方明确否定才显示“未配置”，连接/解析失败保持“无法确认”，拒绝保持“未准入”。如果旧挂载不能稳定区分“没有此绑定”和“请求失败”，先作为未知处理；需要无探测或完全可靠地分类时，才补 host 宣告/分类结果，并协调严格合同的客户端兼容。Native、历史候选由 profile／提供者事实决定，等待用户进入后再准入或列目录；Context、回复、恢复也不为菜单预读。无后端权限变化时，菜单规则不能改变 API 可读与可写范围。

**主体不等待回复索引。** 正式 Workbench 消费 `readConversationMembers` 与 `readFeedbackSubject`，选中的正文可直接阅读并打开附件目录。`readFeedbackDiscussion` 自动补齐该评论的回复，以原 Space、反馈身份和准入代次收口，沿原 ancestry 与 coverage 规则；读取状态与失败只显示在讨论区。旧 `readFeedback` / `readConversation` 仍保持原完整响应，旧服务没有新增路由时兼容回退；交接始终保留完整读链接。

**不把可读 Native 直接认作可保存现场。** 当前页面已有采集/反馈产品链，Native 也有自身 visual/review 协议；尚无本批 Workbench 对所选远程会话“捕获并持久化为该 Feedback Space 下 Context 引用”的调用与授权链。只有要求该能力时，才由 Runtime/Native owner 与 Feedback owner 定义选中目标的捕获、保存、可读 Space、原 Resource 引用及失败/撤权处理并验证真实 provider。P1 的最小组件文本材料仍经正式 Feedback 附件；不使用源码磁盘格式伪称运行构建，不以视觉预览或临时对象代替 Resource。暂不做通用 CRUD、跨项目统计、成员管理、远程写源码、无 provider 的文件评审或重复历史。

**旧现场链接按原地址承接。** `#/contexts?space=…&resource=…&fromFeedback=…` 中，`resource` 是精确的 Context 地址，`fromFeedback` 只表示返回哪条反馈。若该反馈详情有匹配的显式引用，可在其 MaterialReader 打开这一项；否则沿用独立 ContextReader 直接读指定地址（无需先列目录），仍提供返回。仅有 `resource` 时不推断关联反馈；仅有 `fromFeedback` 时回原反馈，不假定首项现场就是原现场；两者都没有才打开兼容目录。精确地址不可读则保留该地址及错误，不回退到另一个现场。

## 原型供给与接线批次

原型 owner fomu 已确认采用上表 ID，增加独立草稿和旧链承接。原型由静态样本供应：一个有序会话与独立评论；原评论和原回复的不同附件；可读且有原引用的已保存现场／没有现场；一个可读的项目文件及固定版本附件；local 文档和组件，认证样本独立准入；一个原状态请求由未知转原回执结果。另带已供给但空、只读、未配置、读取失败／状态受限样本。普通状态使用 resolved（已解决），无人工核对凭证不显示已确认。WB-3 组件材料及所有原型写入标示本地模拟；HistoryReader 仅在原型确有认证历史样本时展示。样本只需稳定的对象身份、关系、版本及显示值；不要求新增 API 或第二套业务存储。

[原型交付与实操记录](../prototype/workspace-review/README.md)已覆盖 1440/390 的 WB-1～WB-4；其认证、写入、核对只证明样本流程。正式旧链接验收另看同时提供原反馈与精确资源、资源不属于该反馈、资源不可读三种情况。

1. **P0，壳与反馈闭环。** Workbench 合并导航/设置和原控制器的恢复路径，兑现 WB-1/WB-4；API owner 与应用 owner 在后续真实环境分段比较目录与详情的首字节、队列可用和正文可见时间，查后台目录与准入成本。相同范围和素材复测；无逐条请求、无提前拉字节。无需为了导航新增目录 API。
2. **P1，源码与在线工具。** 同源 Source discover/快照→草稿→反读附件；Native 复用既有生命周期/读取并补组件材料草稿。验收换会话、组件卸载、拒绝和空文档、无映射时的只读，以及源文件修改后仍回读旧快照。要跨范围或持久化远程现场时先确认相应 provider 和授权，再扩大承诺。
3. **既有高级路径保留，待实际供给再展开。** 认证原历史或本机 history/review 只在相应 profile/供给下呈现。保持现有 SDK、canonical UI 与旧链接，原型验证后再由各 owner 更新正式 Sitemap 与 compose 映射。

组合评审用宽屏与 390px 逐条观察：WB-1 关闭材料后原评论、回复草稿和焦点仍在；WB-2 从草稿到反馈确认附件还是原所读版本；WB-3 丢失准入或切换 Document 后旧材料不能冒用为新选择；WB-4 未知及查不到都不出现重发，有匹配结果时回到原主体。以上是验收目标，原型实操与正式 provider 证据由各自 owner 单独记录。
