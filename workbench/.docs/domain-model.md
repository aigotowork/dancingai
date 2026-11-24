---
schema: document
status: active
description: Workbench 当前工作区、兼容入口的领域关系、原生合同与 profile 消费边界。
links: [./experience.md, ../prototype/README.md, ../../.controller/workbench-redesign/tasks/contracts.task.md, ../../.controller/workbench-redesign/tasks/uiux-contracts.task.md, ../../uiux/systems/product/workbench-composition.design.md]
---

# Workbench 领域与调用边界

认可体验依据为[原型](../prototype/README.md)，原型 fixtures、FB/CTX 编号、模拟状态和成功不是合同。本模型说明当前原生能力及组装约束，精确字段只由链接的 Zod/oRPC 声明拥有。设计系统消费原生对象的显式展示投影，不新增 Workbench DTO 或操作 registry。

## 当前服务工作区

[工作区演进](../../.controller/workbench-redesign/workspace-evolution.delivery.md)将[已验设计](workspace-blocks.design.md)接到 `src/product/application/App.tsx`。以下描述当前 service 组合；后文的九入口矩阵仍记录各能力及旧 consumer，不代表当前主菜单有九项。本机配置模式继续保持独立的文件评审、历史和副本能力。

- 默认进入反馈处理，`overview` 兼容地址也显示反馈。主菜单和快捷导航使用相同的能力投影：已准入范围可访问现场材料与源码版本；项目源码只在同源 Source discovery 可读时显示；认证历史仍要求唯一显式 Project 绑定。产品工作区不再装配独立在线检查页。菜单发现不预读源码目录、Context 或所有反馈详情。
- 连接设置由顶部打开，展示实际 server/actor、Space grants、Source 和 Native 配置。`service:…` 是宿主提供的服务身份，不代表已建立用户账户体系。检查当前工作台为显式开关，不随普通后台访问启动 Runtime。原窗口请求索引留在设置与原回执兼容入口，未知效果仍在所属反馈内核对。
- 反馈队列最多加载 200 条，只描述本次载入匹配及覆盖。普通状态 `open/addressed/resolved` 显示为待处理/已处理/已解决，自定义原值保留；人工确认是独立处理事实。正文和会话成员用内容描述、紧凑单行标题，不默认展示存储 ID。复制链接、复制上下文、状态、回复和附件沿原反馈身份操作。
- 用 `readConversationMembers` 读取选中会话成员和状态，以 `readFeedbackSubject` 读取选中正文和材料目录，再独立请求 `readFeedbackDiscussion`。404 原处报错；讨论可独立重试；交接文本标注未完整读取的讨论，给外部 Agent 的公开完整读链仍可用。
- 附件仅读取当前选中材料，并自动展示可预览内容；描述和字节未读不等于没有材料。Response 的材料仍以原 Response 为 owner。关闭取消未完成读取，已读取字节可在同一读者内复用。显式 Context 深链先核对原反馈关联；不匹配或详情失败进入同一精确原件读者，不替换为其他材料。同一评论的材料往返不重读反馈，关闭恢复原触发焦点和回复草稿。
- 回复/状态 unknown 保留原请求与冻结输入，只观察原回执；not-found 或错配不能解冻重发。处理和批次按原生分步效应展示。追加同时需要 create 与 reply。完整提交释放活跃产品草稿，并按所选评论实际返回的会话/评论地址继续；partial/unknown 保留冻结原批次。旧 controller 消费者默认不改变释放规则。
- 退役 `#/service-inspection` 显示不可用，可显式打开反馈队列；不读取旧参数指定的对象。认证历史从 `#/history` 进入，组件检查从目标页面内的工具进入。
- 项目源码使用 `useProjectSource` 的同源 metadata discovery、`ProductServiceFiles` 的按目录 list 和选中文件 read，保持只读。反馈此文件通过公共 `sourceSnapshotAttachment` 固定原 instance、Source、path、version、digest、content 和采集时间，接入同一个 `ProductSubmission`；不把反馈附件冒充当前磁盘文件或保存权限。窄屏目录与读者分层，返回定位原文件行。
- 「开发 → 源码版本」按所选工作范围调用 `FeedbackClient.readSourceBuilds`；切换范围查看其他已准入项目。打开才读取版本目录，可按构建 ID 精确筛选。每条登记可打开按项目、版本筛选的反馈队列，反馈详情也可返回版本查询。按[发布状态设计](../../.docs/designs/object-inspection/source-locations.md#workbench源码版本)区别未启用、无记录、已发布和不可读；版本页显示登记摘要，不读取 map。

未配置、拒绝、读取失败与已观察空集合分别呈现。Toast 用于操作结果提示，原请求、失败原因和下一步核对仍就地保留。固定 Context、在线 Runtime 与普通 JSON 附件保持不同身份。

## 原生来源和 owner

| 能力 | 浏览器可用入口与实际声明 | 提供方 / 当前消费方 |
| --- | --- | --- |
| 服务 Feedback | `@dancingai/api/feedback`：`feedbackServiceContract`、`FeedbackClient`、`openFeedbackClient`、`discoverFeedbackService`；[schema](../../packages/api/src/feedback-service/schema.ts)、[类型](../../packages/api/src/feedback-service/contract.ts) | [provider](../../packages/api/src/feedback-service/provider.ts)；[ServiceBoundary](../src/service-feedback/admission.tsx)、[主体](../src/service-feedback/FeedbackDetail.tsx) |
| 原生 Feedback 文件语义 | `@dancingai/feedback/contract`：`feedbackContract`；[原生声明](../../packages/feedback/src/contract/contract.ts)、[schema](../../packages/feedback/src/contract/schemas/index.ts) | Feedback owner 的 records / queries / decisions / sharing；不能绕过宿主 grant |
| 统一 SDK | `@dancingai/api/contract`：`apiContract`、`ApiClient`；`@dancingai/api/sdk`：`openRemoteApiClient`；[组合合同](../../packages/api/src/sdk/contract.ts)、[client](../../packages/api/src/sdk/client.ts) | 同一原生链。`client.portable.feedback` 为上述服务操作；`feedback` 为 native file 操作，两者身份和准入不同，不互换 |
| 固定 Context | `@dancingai/inspection-contracts/context`；[schema](../../packages/inspection-contracts/src/context/contract/schema.ts)；服务使用 `FeedbackClient.listContexts/readContext` | [provider](../../packages/api/src/feedback-service/provider.ts) 按 Space 读；独立 HTTP 导入/图像使用 `@dancingai/api/context` |
| 在线 / 认证历史 | `@dancingai/inspection-contracts/protocol`：`inspectionContract`、`RPC_METHODS`、`RuntimeSession`；[合同](../../packages/inspection-contracts/src/protocol/contracts.ts) | [native transport](../src/service-feedback/native-transport.ts)、[AdmittedInvestigation](../src/inspection/AdmittedInvestigation.tsx)；认证历史 `@dancingai/inspection-page/inspection-ui/workspace/authenticated-history#createAuthenticatedHistoryReader` |
| 本地目录 Feedback / Review / 固定交接 | `@dancingai/api/local-feedback`：`localFeedbackContract`、`openLocalFeedbackClient`、`LocalFeedbackClient`；[合同](../../packages/api/src/local-feedback/contract.ts) | [binding](../../packages/api/src/local-feedback/binding.ts)、[domain services](../../packages/api/src/local-feedback/domain-services.ts)；[SourceWorkspace](../local/ui/src/files/composition/SourceWorkspace.tsx) |
| 本地 Source 文本 | `@dancingai/api/local-source`：`sourceFilesContract`、`createSourceFilesClient`；[原生合同](../../packages/api/src/local-source/contract.ts)、[browser client](../../packages/api/src/local-source/client.ts) | [Node binding](../../packages/api/src/local-source/node.ts)，由同一个 [focused host](../local/src/focused/index.ts) 挂载；`/node` 不进入浏览器 |
| 关闭副本历史 | `@dancingai/api/feedback-history#openFeedbackHistoryClient`；[client](../../packages/api/src/feedback-history/client.ts) | [focused host](../local/src/focused/index.ts)；[History](../local/ui/src/app/focused/History.tsx) |
| 原操作副本 | `@dancingai/feedback/intent-history` 的 `ProductPlanHistory` / `ReceiptObservation`；[host](../local/src/focused/recovery.ts) | [Recovery](../local/ui/src/app/focused/Recovery.tsx) 的既有同源只读 GET；不建立可执行操作集合 |

lili 拥有 `service-contract` metadata/local-client/index 及 Page 合同与派生生成；本任务不更改该体系。toga 拥有 `@dancingai/ui`，coder 拥有 UI 绑定、导航和组装。提供方必要修改仍落在上述原 owner。

## 对象、身份、关系与 retained facts

| 对象 | 身份与事实 | 关系 / 不变量 |
| --- | --- | --- |
| Space / 服务准入 | endpoint、server.id、actor.id、space.id 及本次 admission generation | discovery 仅列当前 actor 可访问 Space。能力分别为 create/reply/setStatus/handling/observeCurrent；每次调用仍由 provider 认证。展示名不是身份 |
| Feedback | `(serverId, spaceId, feedbackId)`，feedbackId 是不透明 provider 地址；正文载体为 `record.state` 的 valid/invalid/unavailable | 1 个 Annotation 可有 0..n Response；关系来自 `reply_to` 及 queries.discussion。ordinary status 是任意原字符串，不能由颜色/导航重写 |
| Response / handling | 原地址；正文、author、handling metadata | processing 与 verification 均为独立 Response；verification 包含 confirm/reopen、原 basis。人工 checkbox 是 UI 意图，不是数据库字段，也不自动产生处理记录 |
| Context | `resourceAddress` + 固定 summary，summary 带采集来源/时间/缺口 | Feedback 的 `metadata.feedbackService.contextRefs` 才是显式关联；markerId 是正文标记。Context 不归在线 Runtime 生命周期；同名组件、URL 或文本相似不能建立关联 |
| Attachment / Resource | 原 owner + 原 ref + 已解析 resourceId；摘要、媒体类型与字节读取分别拥有 | Annotation.resources / Response.outputs 才是关系。附件未解析/未读取不代表没有；完整性独立。外部 URI 保持未获取，不由工作台自动抓取 |
| Project / Runtime Document | Project 独立于 Space；Runtime 用 projectId、session.id、connectedAt 及本次 peer identity | 只允许 discovery.spaceBindings 中唯一显式绑定，或另行明确选定原 Project；同名不推断。Document/组件选择在该连接世代内有效，重连同 id 仍是新实例 |
| Durable Review / Issue | projectId + reviewSessionId；Issue 另带原 runtimeSessionId / issueId，页带 snapshotAt/cursor | Review open/completed/expired；历史读取不重放检查、不要求原 Runtime 在线，仍需当前历史读取权限。与 Feedback Review（ordered members）是不同资源 |
| Source / File | 本地配置 source.id、canonical directory；文件使用来源内精确相对路径 | Source id 稳定，但 rootId/bindingId/instanceId 是运行期 grant，不可持久冒充文件身份。`sources` 默认只读；旧 roots 沿原兼容默认。目录/scan/Origin/Document 边界由 host 检查 |
| Feedback Review / Handoff | Review 原 address、ordered member slots；Handoff 为固定 share 的原 address + digest + manifest | Review 成员顺序和重复 occurrence 保留；固定交接是有上限的当时内容与固定 assets，不能把可变最新读当原快照。导出/下载不等于发送 |
| Request / Receipt | 服务：server + space + actor + method + requestId + literal input；本地：instance/binding + requestId | 请求在效果前保留；同 id 不允许换输入或 method。副本恢复另有完整 target/source/reference/digest。缺回执不证明无效果；不提供自动重发 |

```mermaid
flowchart LR
  Admission[endpoint / server / actor] --> Space
  Space --> Feedback
  Feedback -->|reply_to| Response
  Response -->|handling basis| Basis[原反馈 / processing / selected materials]
  Feedback -->|显式 contextRefs| Context
  Feedback -->|resources| Resource
  Response -->|outputs| Resource
  Space -->|显式 spaceBinding| Project
  Project --> Runtime[Runtime session + connectedAt]
  Project --> DurableReview[Durable Review]
  DurableReview --> Issue[原 Runtime / Issue / trace]
  Source -->|host grant| File
  FileReview[Feedback Review] -->|ordered members| Feedback
  FileReview -->|固定内容及 digest| Handoff
  Request -->|原输入，独立观察| Receipt
```

## 九入口的可消费读写边界

| 入口 | 查询 / 操作及必需输入来源 | service / local 准入与续行 |
| --- | --- | --- |
| 工作总览 | service `listFeedback({spaceId,filter:{limit}})`、`listContexts({spaceId,limit})`；原窗口 recovery memory。local 用已配置 sources/history/recovery 及各自现有 list | 从真实读取呈现“已载入 N 条”和 complete；未读为未读取，拒绝为不可用。没有跨 profile 全局统计或全局 recovery catalogue。待复核只能来自实际读过的 handling 事实，不能按 addressed 数量当精确待复核总数 |
| 反馈处理 | `listFeedback → readFeedback`；`createFeedback`；reply/setStatus 独立；`observeDecision → compareDecision → reportHandling/decideHandling` | create/reply/setStatus/handling 写能力分别准入；观察/比较依据为读取，不能随 handling 写入口一起隐藏。provider 仍检查。local `list/target → discussion`、`createAnnotation/reply/setStatus` 及相同 decisions native semantics。原反馈/草稿不因筛选/分页改变 |
| 现场材料 | `listContexts → readContext({spaceId,resourceAddress,lane})`；来自显式 reference 或用户选中目录条目 | 服务允许；local 当前 focused host 不配置 Context catalogue，保留其原 materials/Resource 读取能力，不伪造 Context online 支持。显式 fromFeedback 才有原反馈返回关系 |
| 在线检查 | 当前 sessions → get_runtime_info → 实际树/组件/状态/采集操作；原生方法由 `RPC_METHODS` / native feature 拥有 | 服务 local relay 或 authenticated native admission；focused local 当前没有 Inspection provider。独立凭据、真实 Origin、Project、session、connectedAt、当前能力逐项核对；断线撤回 facade，未知效果留原尝试 |
| 文件评审 | local `createSourceFilesClient → list/read/save/lookupSave` 读写源文本；`openLocalFeedbackClient → session.roots → bind` 使用 target/discussion、createReview/setReviewMembers、previewShare/submitShare/readShare | 只在明确配置的本地 Source 中准入；源文本和 Feedback 载体保持不同身份。service 不从 Context.source 获得本地写权限 |
| 历史记录 | service authenticated history reader 的 refreshReviews/selectHistoryReview/selectReviewIssue 与各 loadMore/refreshReviewTrace；local `openFeedbackHistoryClient → session.sources → list/read/review/evidence` | 原 Review/Issue scope 或精确 source/snapshot/instance；跨页沿 provider nextCursor，不把一次返回当全部。只读，可返回显式原反馈，不从 Issue 名猜反馈 |
| 操作恢复 | 服务窗口内已保留请求 → `lookupRequest({spaceId,requestId})` → `recoverMutation/recoverHandling`；本地副本 `/api/feedback-recovery/sources` 和带 instance/source/reference/digest 的 read | 当前 actor 必须重新准入。found 还需校验原 server/scope/operation/literal input；not-found/unknown 保持冻结。local native same-process attempt 与只读历史副本不是服务 journal，不承诺同样的重启恢复 |
| 资源与能力 | 展示本模型所链接的静态方法说明、当前 discovery/roots/history session 和原对象链接 | 静态方法存在不代表当前可执行；入口跳现有调用路径，无统一 CRUD、无新 action registry。未配置项说明所属 profile，不能编造 0 或在线 |
| 连接与权限 | service discovery endpoint/server/actor/spaces/access；native ticket/authentication snapshot；local governance config 与 focused session/roots/binding.writable | 三类身份分开显示。切 endpoint/凭据/actor/capabilities 或 host instance，撤回旧准入、终止旧观察、保留原请求及草稿 key；断开观察不等于撤销已派发效果 |

### 资源方法的覆盖与当前可用性

资源目录是上述原生合同的展示投影，不拥有新的操作声明。原型 Feedback 的七组方法为列出/读取、创建反馈、回复、变更普通状态、观察/比较依据、报告处理、人工确认/继续处理；不能将其压缩成列读、回复、处理三组而丢掉已承诺的入口。附件和 handling 事实仍按原关系读取：当前主体可以从 discussion 中用 `readCurrentHandling` 识别事实，无需为展示重复调用 `readHandling`。精确方法、输入和结果继续由 [feedbackServiceContract](../../packages/api/src/feedback-service/schema.ts) 拥有。

合同支持、provider 已配置、当前身份准入、工作台有入口、已选择所需对象是不同事实。目录应逐项说明；API 有方法但尚无工作台入口时显示“API支持/当前工作台暂无入口”。“已配置”不等于已准入；已准入且有入口也可能仍需选择原反馈、Source、文档或原请求。只有相应对象、权限、输入和当前动作 guard 均满足时，动作才能表示当前可执行。分组入口或一个总的工作区链接不构成组内每个方法的可执行证据。

| 能力类别 | 当前事实与最小供给 | 展示及调用边界 |
| --- | --- | --- |
| 服务 Feedback 写入 | 选定 discovery Space；create/reply/setStatus 独立能力，handling 为 reply 与 setStatus 同时允许。回复/状态/处理还需原有效反馈；处理另需原 basis 和明确意图 | create 不要求先选已有反馈；状态入口不代表人工确认。pending/unknown 的原尝试不得因能力仍为 true 而重新派发。实际写入仍由 [provider](../../packages/api/src/feedback-service/provider.ts) 重查 |
| 依据读取与人口观察 | observeDecision/compareDecision/readHandling 依选定范围、原地址与 basis 读取，不要求 handling 写权限；observeCurrent 另需独立 observation grant | 只读者仍可进入依据读取/比较，写按钮独立禁用。人口观察与处理依据观察不是同一种操作；能力公布不能代替实际工作台入口 |
| Native 与认证历史 | discovery.inspection.clientPath / mode 仅公布配置；独立凭据、实际 Origin 和唯一 Space→Project binding 由 [transport](../src/service-feedback/native-transport.ts) 准入 | 尚未建立 peer 时为待独立准入；在线动作还需选择真实 session 并读取当前 runtime capabilities。认证历史需独立历史准入与原 Review/Issue，可不依赖在线 Runtime |
| 本地 Source 文本 | [focused session](../local/src/focused/index.ts) 的 sourceFiles 为 provider 配置位；保存候选须同时有 sourceFiles 与可写配置 Source | 总览只能说明已配置/待选择。选定 Source 后仍需实际 read.writable、原 version、当前 instance 和可提交的新意图；其他 Source 可写不能授予当前只读 Source 权限 |
| 本地 Feedback / Review / Handoff | current 为 roots provider 配置位；[正常 launcher](../local/src/focused/configuration.ts) 将配置 Source 映射为 roots，实际调用须由 session.roots 选择并取得 binding | 读取、依据比较、reviewMembers、previewShare/readShare 与写入分开。createAnnotation/reply/setStatus、Review 创建/改成员、固定 share 提交及处理决定均以原 root 与最终 binding.writable 为准；配置有任一可写来源只说明可供选择，不能称当前主体可写。Review/share 身份用上文原 address/ordered slots/digest/manifest，不用旧 Packet/itemId 替代 |
| 历史与回执 | history/recovery 是已配置关闭来源；Source receipt 还需原同实例 attempt；服务 lookup 还需原 requestId 与完整输入 | 待选来源/精确版本/reference/digest 与可读原件分开。没有保留原尝试时不能称已有可查询操作；not-found 仍不授权重发 |

上述条件由现有页面状态和原生结果供给，不增加全局方法 registry 或统一 readiness 协议。Command/Ctrl+K 等原型用户导航由 UI owner 复用原导航实现；它不产生新的领域操作或 grant。

### Feedback 页面读取与材料展示

独立评论目录先读取有限摘要；每页只为选中的 Annotation 调用 `readFeedback`，不在目录挂载时并行读取全部正文。会话目录只在选中 Review 后读取其原始成员与讨论。`readFeedback` 已返回附件 Resource 元数据和显式 Context 引用；用户打开关联面板后，默认切到非空附件类别并按原 feedback/resource 身份读取字节、校验原材料，再在面板内显示图片或文本。面板关闭时取消尚未完成的字节读取；外部 URI 不自动抓取。Context 是另一个显式保存的检查现场（页面、采集依据和可用侧面），Annotation 没有该引用时不请求 Context 目录，也不将附件误称为 Context。错误可在原附件身份下重试。同一反馈身份内缓存已成功读取的附件字节，关闭面板和切换分类不重复下载；未完成请求仍取消。正文的检查现场入口指定原 resourceAddress，优先于普通面板入口的附件默认项；刷新后失效的类别或资源选择回退至实际存在项。

Workbench 的反馈路由与本机、原生检查及认证历史按实际入口分包加载；开发服务的静态优化应涵盖由 Workbench HTML 挂载、未列入 Playground HTML 依赖图的 SDK 包。`useServiceRead` 在 effect 确认后发出请求，路由/范围/代次替换时取消旧请求并拒收迟到结果。接口耗时与开发模块转换耗时需分别观测，避免把服务请求慢和 Workbench 启动慢归为一种问题。Playground 开发优化缓存按端口隔离，避免并行 Vite 实例替换同目录依赖 hash；修改此配置需要运行实例重新加载配置。

### 集合、计数与真实缺口

服务 listFeedback 仅有 items/complete，没有 cursor 或 total；filter.limit 最大 500，现行 UI 读取 200、本地展示 25/页；这是已载入集合内分页。status 筛选在 provider 限额读取后应用，complete=false 时筛选空结果不能断言没有符合项。listContexts 最大 100，另有 unavailable；计数、缺口与 complete 必须一起显示。完整集合也只是该查询范围的当时观察，不是跨读取原子总数。

需要完整、大规模稳定人口观察时，现有 `observeCurrent` 提供受独立 observation grant 管理的 population/query/cursor 语义，见[合同](../../packages/api/src/feedback-service/observation-contract.ts)与[admission](../../packages/api/src/feedback-service/observation-access.ts)。不能在缺 grant 时绕用其他查询制造完整性；本次原型不要求新增聚合统计协议。

文件原型允许编辑源 .md/.tsx 内容并保存。既有 localFeedbackContract.save 是“页面证据/Resource 后保存 Annotation”，native records.edit 也只编辑 Feedback document。该真实缺口由新的 Source 自有原生合同补足；不能把源文本保存绑定到 createAnnotation/submitFeedback。新能力不放进 Project/Space 的 apiContract，也不改变服务 profile 的权限。

### 开发服务的只读源码与反馈快照

`dancingAI({service:true})` 在开发服务器上自动以 Vite root（或显式 sourceRoot）配置只读 `project` 来源；preview 不开放文件系统。宿主 API 可通过 `createDancingAI({sourceDirectory})` 选择根目录。Source binding 位于同一服务 mount 下的 `api/workbench/source-files`，仅限私网 local inspection/public 开发 profile，每次请求重查宿主 read grant，同时拒绝外来 Host/Origin。discover 返回来源 ID、读写属性和随机服务实例身份，不返回系统绝对路径。

正式 Product 文件页使用 discover → list → read，目录与文件选择分别保存在导航。服务实例/准入变化时旧读取结果失效；重启后的旧实例不能读取。读取返回的内容摘要与文件状态 version 分别表示字节身份和条件操作依据。现有路径、UTF-8、1 MiB、隐藏目录、依赖和链接边界继续成立。

快照合同由 [sourceSnapshotSchema](../../packages/api/src/local-source/contract.ts) 拥有。文件页的典型主动文件反馈可以把当前已读文本加入草稿，历史的源码快照仍按已有附件读取；这类材料来自当前工作树（`buildMatch: unverified`）。Page 的组件和 DOM 反馈仅保留[源码坐标](../../.docs/designs/object-inspection/source-locations.md#本地与中央服务的定位契约)，提交不读取文件正文。Workbench 在正文读取后独立请求已保存反馈的定位结果；同一结果进入复制给 Agent 的上下文，无源码预览依赖。

异步采集期间，pending 与同 Document/反馈范围的 preparation reservation 防止另一个消费者并发提交；准入变化则在发送前终止。完整原输入保留后才 dispatch；unknown lookup 使用原输入，不重新读取文件。快照作为普通 Feedback attachment 与评论同一请求持久保存，后续源文件修改不影响原附件。生产同版本归档、自动消费远程 map/sourcesContent 尚未提供。

### Source 文本的完整调用供给

1. 同源 `GET /api/focused/session` 读取 instanceId/sourceFiles，`GET /api/governance/config` 读取原 source.id/directory/writable。发现不创建文件、不授予配置之外的根；Node provider 每次重新检查选定 Source 与读写权限。
2. `createSourceFilesClient({origin:location.origin,instanceId})` 借原 loopback host；`list({sourceId,directory:'.'})` 返回最多 500 个直接目录项及 complete。目录递进使用原返回 entry.path，不接受系统绝对路径、..、重复斜线、反斜线、隐藏段或 node_modules；软链接不列入。此列表不是原子全树，也没有 total。
3. `read({sourceId,path})` 返回 available{content,version,writable} 或 unavailable。只接受现存普通文件、link count=1、无 NUL、严格 UTF-8、最多 1 MiB；BOM/CRLF/原 Unicode 不正规化，二进制/过大/读取期间改变仍不可用。
4. UI 以 `(instanceId,sourceId,path)` 保存草稿/原 read.version。新明确保存生成 requestId，冻结 `{sourceId,path,requestId,expectedVersion,content}` 后调用 save；实例字段由 client 绑定。version 是不透明 sha256 token，含原内容与文件身份/修改元信息，不能由 UI 自算。
5. saved{version,originalRequest} 表示原子替换与保存后读取已完成，仍需更新该主体观察。conflict{currentVersion,effect:none} 保留草稿并让用户显式回读/比较，不能自动套 currentVersion 重写。refused{effect:none} 说明原文件未修改。unknown{originalRequest} 冻结原输入，只 `lookupSave({sourceId,requestId})`，found 仍校验完整 originalRequest；not-found/unavailable 不授权重发。
6. 运行实例内按 Source 串行并在效果前保留请求；同 id 换内容/路径/版本拒绝，最多保留 64 个保存尝试，容量耗尽明确拒绝。回执是同进程内存观察，**不承诺重启恢复**；新 instance 的 not-found 不能推断旧效果，原文件实际内容独立存在。

保存只替换既存源文本，不创建业务文件或目录。临时文件位于原文件目录，模式沿原文件，fsync 后 rename；临时文件只由本次 owner 清理。写前两次读取校验原版本并重查 Source 路径/权限；本 provider 的竞争保存以同 Source lane 排序。外部编辑器不参加该 lane，最后检查与 rename 之间**没有 OS 级 compare-and-swap**；也不提供对敌意并发替换父目录的内核隔离。声明的 no-symlink 校验覆盖实际各次遍历，不能把它宣传为抵御任意外部文件系统并发的事务。saved 不承诺掉电持久性或远程投递。

同文件评审讨论可用原 `localFeedbackClient.target({file:entry.path,...})`，该关系来自原 file target 查询，不按 Feedback 标题/同名组件猜关联。Review/Handoff 仍由已有 Feedback sharing 模型拥有；下载任意当前文本只表示导出该文字，不是原生已固定 share 或已发送。

## 完整 caller 主链与状态

1. `openFeedbackClient({endpoint,serverId,headers/credentials})` 的 serverId 来自同 endpoint 的 discovery，actor 由服务器确定。选择 discovery.spaces 中的原 id；显示其 capabilities。
2. `listFeedback` 获得 summary.address，传为 `readFeedback({spaceId,feedbackId})`。仅 valid 的 Annotation 提供处理主体；invalid/unavailable 仍可阅读诊断，不套一个空白有效对象。
3. 用 API-authored contextRefs 进入指定 Context lane；用 attachment.resourceId 读取原 owner 附件。导航保留原 space/feedback/filter/page；回到原反馈恢复草稿，不把 Context 摘要转成当前 Runtime 准入。
4. 新明确回复生成一次 requestId，把 body/attachments/space/feedback 冻结，先存原窗口 attempt 再调用 reply。saved 后重新读取原 discussion；refused(effect:none) 可让用户开始新意图；unknown 或丢失回复仅 lookup 原 request。
5. `observeDecision({spaceId,feedback,processing?,materials?})` 的 feedback 为当前地址，processing 必须来自实际 `readCurrentHandling` 识别出的 handling processing Response；materials 为明确选择地址。basis 原样保留，不重新拼装。basis coverage.atomic=false、attachmentBytes=not-retained。
6. `compareDecision({spaceId,basis})` 展示 source/material 改变；report 使用原 basis、requestId、填写的 author/explanation。author 为声明署名，不代替认证 actor。`returned` 只说明领域结果已返回，仍要判断 result.ok / effect / steps。
7. 人工 confirm/reopen 是新一次明确决定，读取其原 processing 与当前依据、显示对比并独立勾选。confirm 需要 processing basis；UI 使用 `currentDecisionActions` / native owner 的 guard。保存后普通 status 与 handling 事实分别读取并展示。

| 状态 / 触发 | 可继续的动作 | 必须保留的事实 |
| --- | --- | --- |
| 尚无 attempt → 明确提交 | 派发一次；组件 phase=pending | 原 key、完整 literal input、requestId |
| mutation.saved | 回读原主体/讨论；允许用户开始新的明确意图 | 原回执 identity；saved 不代表新增人工确认 |
| refused + effect:none | 展示拒绝理由；新意图可编辑 | 原请求及拒绝；不能据此掩盖其他步骤效果 |
| unknown / 返回丢失 | 仅查询原回执 | 原输入冻结；查询未找到仍 unknown，无再次提交 |
| handling.returned + result.ok=false | 按 none/partial/unknown 与每步 effect 展示 | record 与 status 的 saved/none/not_attempted/unknown，不补偿、不整单重发 |
| lookup.found | 校验与原尝试匹配后回读原主体 | 其他 server/space/method/basis/choice 结果不得收下 |
| 连接撤回 / 选择改变 | 新范围重新准入；旧 read 不发布 | 原写入晚回执仍归原 attempt；关闭窗口不是领域回滚 |

普通 status 动作只改变 status；处理声明写 processing Response 后单独改 addressed；人工 confirm/reopen 写 verification Response 后单独改 resolved/open。竞争改变 basis 由 decisions owner 比较/拒绝，Zod 只能保证输入形状。状态写失败但说明已保存必须保留 partial。

## 设计系统 props 映射与组装约定

`@dancingai/ui` 不知道 Feedback/Context/Request 类型。toga 提供受控布局、QueueItem、StatusIndicator、RelationLink、ReplyComposer、AsyncResult；原生对象留在调用者。

| 原生值 | 组件消费 | 约束 |
| --- | --- | --- |
| summary.address/title/preview/status/model/omittedFields | QueueItem 的选中、标签、摘要、状态展示 | 用已有 public summary/title/label helper；省略不补虚假标题/状态，保留原 address |
| valid record.metadata.status | 独立 StatusIndicator 的 label/tone | 原值为字符串，tone 是展示规则；不能把 resolved 标成人工已确认 |
| `readCurrentHandling(response)` | 处理声明 / 人工确认的独立区块、原 basis、署名、说明 | ordinary 不产生 handling 标签，invalid 显示错误；不按普通 status 合成事实 |
| Context reference / lane result | RelationLink、证据 slot、局部 reader | 六 lane 各自 available/not-found/unavailable，缺 source/state/visual 不补空成功 |
| reply draft / attempt | ReplyComposer value/onValueChange/onSubmit、pending/disabled | UI owner 按原准入/主体 key 保存；pending/unknown 冻结，不在 close/resize/tab 时清空 |
| native result / request lookup | AsyncResult | unknown→unknown；partial→partial；refused/明确无效果失败→error；领域成功才 success。returned 本身不能映射 success |
| current capability / binding.writable | disabled、action description / profile 说明 | 组件只展示；provider 在每次效果前重查原 grant |

保留现有 [serviceLocation/serviceHref](../src/service-feedback/navigation.ts) 的 `#/feedback?space=...&feedback=...`、Context fromFeedback/queue/search/page；原型 `#/feedback/FB-0248` 不替代正式深链。local `#workbench/v1/...` 的 source 与 locator、原 `/projects/...`、history/recovery reference/digest 地址也继续精确解析。

## 实施、存储与证据边界

服务 journal 先 claim 原意图、效果独立发生、再 complete 回执。pending claim 或中断不能重放。provider 每次调用认证，并在原生写入前核验原 actor/space/capabilities；admission recheck 不能声称跨进程即时撤权。文件 owner 与 SQLite owner 保留其各自一致性机制，不由界面新建仓库/事务。

本模型复用现有字段、结果分支、retention 和原始路径；Source 文本是独立追加的本地 capability，不改源文件格式、Source 默认权限或既有 Feedback schema，不需要 migration/backfill。版本比较、写前 Source 校验、同实例 unknown 恢复及 browser/node 入口由新增原生 owner 拥有，不能宣称一次预读建立外部编辑器并发 CAS。

执行与检查结果记录在[合同 Task](../../.controller/workbench-redesign/tasks/contracts.task.md)。原生Source合同/provider、focused host真实HTTP、File/SQLite服务处理与恢复、Context/observation准入的定向检查已通过；nime 的实际SourceTextWorkspace与显式file target续行也已静态核对。UI 组装、宽窄屏和最终真实 profile 验收归 coder。临时真实 File/SQLite provider 与 HTTP 结果只证明各自受测边界，不代表用户运行实例或生产部署。

## UIUX 九入口：实际 caller、输入和结果类型

本轮对应[UIUX交付](../../.controller/workbench-redesign/uiux-alignment.delivery.md)。设计ID与组合由[composition映射](../../uiux/systems/product/workbench-composition.design.md)和[正式Sitemap](../../uiux/sitemap.json)拥有；它们描述界面，不取代原生路由或操作声明。下表给出实际符号和调用供给；具名界面区域若仍是函数内JSX，不宣称已存在独立React组件。原型`settings`对应正式`connections`，在线检查仍使用原`#/service-inspection`深链。

类型读取规则：服务原生操作及精确输入/输出由[feedbackServiceContract](../../packages/api/src/feedback-service/schema.ts)与[派生公共类型](../../packages/api/src/feedback-service/contract.ts)拥有。未额外命名的输入/结果直接用`Parameters<Client['method']>[0]` / `Awaited<ReturnType<Client['method']>>`；默认值处区分原`z.input`与解析后`z.output`，不另抄协议。

| 入口与主体身份 | 真实 caller / native 输入供给 | 输出、类型和下一步 |
| --- | --- | --- |
| **工作总览** `overview`；当前server/actor/Space，local为当前instance与配置Source | [ServiceOverview/ScopedOverview](../src/service-feedback/ServiceOverview.tsx) 并行调用`FeedbackClient.listFeedback({spaceId,filter:{limit:200}})`和`listContexts({spaceId,limit:100})`；space来自discovery选择。未知/partial数来自当前namespace原attempt。local [LocalOverview](../local/ui/src/app/focused/LocalOverview.tsx) 只消费focused session与`HostConfiguration` | `FeedbackListResult`和`FeedbackContextList`的items/complete/unavailable分别投影；读取失败分别不可用。local `LocalSession`表示配置位。导航带原space/对象；addressed计数只说明普通状态，不证明人工复核。无全局统计/跨profile总数操作 |
| **反馈处理** `feedback`；独立Annotation地址与Conversation Review地址分别保留 | [FeedbackList](../src/service-feedback/FeedbackList.tsx) / [ConversationList](../src/service-feedback/conversations/ConversationList.tsx) 读取原space+limit/filter；[ConversationWorkspace](../src/service-feedback/conversations/ConversationWorkspace.tsx) 用原conversationId读取ordered members，将已确认Annotation传给[FeedbackDetail](../src/service-feedback/FeedbackDetail.tsx)。[FeedbackCreate](../src/service-feedback/FeedbackCreate.tsx) 由明确会话/独立评论草稿、显式Context refs、附件构造并冻结`submitFeedback`输入；reply/status/handling仍走原方法 | `FeedbackListResult/FeedbackConversationList`、`FeedbackRecord/FeedbackConversationRead`、`FeedbackSubmitInput → FeedbackSubmissionResult`。returned还检查native ok及每步effect；`FeedbackMutationResult/FeedbackHandlingResult`保留refused/unknown和分步partial。成员coverage/position/read.state不可改成猜测关系；成功刷新原主体，未知转原request恢复。local [CurrentFeedback/Directory/LocalSubject](../local/ui/src/app/focused/CurrentFeedback.tsx) 使用`LocalFeedbackClient`原root/directory grant，经FileDiscussion/FeedbackDecisionPanel消费，不能拿service Space替代；旧SourceWorkspace仅保留旧文件路由消费 |
| **现场材料** `contexts`；Space内原resourceAddress，alias不是身份 | [ContextBrowser](../src/service-feedback/ContextBrowser.tsx) 调用`listContexts({spaceId})`；[ContextReading](../src/service-feedback/contexts/ContextReading.tsx) 调用`readContext({spaceId,resourceAddress,lane})`。目录选择/显式Feedback contextRefs供给地址，UI供给lane。focused local未配置此catalogue | `FeedbackContextListInput → FeedbackContextList`、`FeedbackContextReadInput → FeedbackContextRead`；底层[contextReadResultSchema](../../packages/inspection-contracts/src/context/contract/schema.ts)拥有available各lane值。not-found/unavailable不能补成空成功；可切其他侧面，fromFeedback才供给返回关系。新纯view/local Mock见下文 |
| **在线检查** `inspection`；Project/session.id/connectedAt及当前peer世代 | [NativeInspection](../src/service-feedback/NativeInspection.tsx) → [createServiceInspectionPeer](../src/service-feedback/native-transport.ts)：独立Native凭据、真实Origin、唯一显式Space binding供给准入；listSessions返回session供明确选定。[AdmittedInvestigation](../src/inspection/AdmittedInvestigation.tsx) 先`RPC_METHODS.getRuntimeInfo`再构造公开investigation facade | [inspectionContract](../../packages/inspection-contracts/src/protocol/contracts.ts)派生`RpcMethodParams<M>/RpcMethodResult<M>`及`RuntimeSession`；树/状态/操作需当前runtimeInfo支持。断连/世代改变撤回facade；固定Context不是在线身份，未知效果留原attempt。focused local无此provider |
| **文件评审** `files`；instance/source.id/相对path/原version，另有Feedback Review/share身份 | [SourceTextWorkspace/SourceEditor](../local/ui/src/app/focused/SourceTextWorkspace.tsx)：配置Source与session供instance/client；`SourceFilesClient.list({sourceId,directory}) → read({sourceId,path})`；原read.version+草稿+新requestId供`save({sourceId,path,expectedVersion,content,requestId})`。显式target链接到`/reviews`的[CurrentFeedback/Directory](../local/ui/src/app/focused/CurrentFeedback.tsx)，沿`openLocalFeedbackClient → session.roots → bind`供FeedbackSharingWorkspace操作createReview/setReviewMembers/reviewMembers/previewShare/submitShare/readShare；旧[SourceWorkspace](../local/ui/src/files/composition/SourceWorkspace.tsx)仍供旧文件路由 | [sourceFilesContract](../../packages/api/src/local-source/contract.ts)派生`SourceFilesClient/SourceFileSaveInput/SourceFileSaveResult`；available的content/version/writable供草稿基线；conflict/refused保留草稿，unknown冻结后lookupSave，found仍比完整输入。评审用[localFeedbackContract](../../packages/api/src/local-feedback/contract.ts)的`LocalFeedbackClient/Operations`与原native结果：ordered slots/digest/manifest不能由当前文档替代。service展示缺provider边界 |
| **历史记录** `history`；原Project/Review/runtime/Issue，或local source/snapshot/kind/id/version | service [NativeInspection](../src/service-feedback/NativeInspection.tsx)的`AuthenticatedHistoryReader`独立准入后调用refreshReviews/selectHistoryReview/selectReviewIssue/各loadMore及trace读取，输入来自原Review/Issue/cursor。local [History](../local/ui/src/app/focused/History.tsx) → openFeedbackHistoryClient → FeedbackHistoryWorkspace，session.sources+[原地址解析](../local/ui/src/app/focused/history-routes.ts)供精确locator | service [AuthenticatedHistoryReader](../../packages/page/src/inspection-ui/workspace/authenticated-history/reader.ts)与[原生history方法](../../packages/inspection-contracts/src/protocol/service/history.ts)保留snapshotAt/nextCursor/limitations；local [FeedbackHistoryClient](../../packages/api/src/feedback-history/contract.ts)的list/read/review/evidence返回HistoryResult，字节沿HistoryEvidenceWire base64/manifest读取。不可读保留locator，可加载后页；不重放在线动作、不宣称未载入页已读取 |
| **操作恢复** `recovery`；服务原server/actor/space/method/requestId/literal input，local原instance/source/target/reference/digest | [ServiceRecovery](../src/service-feedback/ServiceRecovery.tsx)枚举当前namespace的feedbackCreates/feedbackEditors/handlingDrafts；lookupRequest({spaceId,requestId})只观察。[recoverMutation/recoverHandling/recoverSubmission](../src/service-feedback/recovery/results.ts)用冻结输入核对。local [Recovery](../local/ui/src/app/focused/Recovery.tsx)从同源`/api/feedback-recovery/sources`取instance/source/target/records，再带reference/digest GET read | `FeedbackRequestInput → FeedbackRequestLookup`：found需身份/方法/输入匹配才更新原attempt，not-found/unknown保持冻结。local [recovery host](../local/src/focused/recovery.ts)沿`IntentHistoryResult<ProductPlanHistory/ReceiptObservation<ProductPlanOperation>>`，available/unavailable分别呈现；GET外壳目前由host+caller直接拥有，**没有原生oRPC操作**，不得借本轮制造可重发API。当前Source save回执另用SourceFilesClient.lookupSave |
| **资源与能力** `resources`；按原能力说明分组，不创建资源实例 | [ResourceCatalogue](../src/experience/ResourceCatalogue.tsx)由service [serviceResources](../src/service-feedback/service-resources.ts)或local [localResources](../local/ui/src/app/focused/LocalPages.tsx)提供静态说明+当前discovery/session/config projection，点击沿原router | 纯展示`ResourceDescription`含identity/relationship/operations/status/detail/href，操作签名归原native。API支持、provider配置、当前准入、已有UI入口、当前可执行分别呈现。无新CRUD/registry；未封装区域由composition标实际inline source |
| **连接与权限** `connections`（原型settings）；HTTP服务、Native项目、local host/source独立 | [ServiceBoundary](../src/service-feedback/admission.tsx)由bootstrap或明确endpoint/凭据调用discover/openFeedbackClient；[ServiceConnections](../src/service-feedback/ServiceConnections.tsx)展示原discovery。local [LocalPages](../local/ui/src/app/focused/LocalPages.tsx)消费focused session/governance config；root binding另由原client取得 | `FeedbackServiceDiscovery/FeedbackSpace/FeedbackInspectionDiscovery/ServiceAdmission/HostConfiguration/LocalFeedbackBinding`各自拥有意义。endpoint/actor/instance或能力变化撤回旧准入和观察，attempt/草稿仍归原key。HTTP拒绝和Native票据失败分别显示，历史独立准入不要求Runtime在线 |

### Context 纯展示与同源 Mock 供应

[context-view.contract.ts](../src/service-feedback/contexts/context-view.contract.ts)声明`ContextClientPort = Pick<FeedbackClient,'listContexts'|'readContext'>`、`ContextSource={generation,client}`，可直接接真实ServiceAdmission，只收窄既有能力。ContextDirectoryProps接原catalogue、search、selected resource、href和选择callback；ContextReadingViewProps接lane/result/error/refresh。ContextReaderViewProps/ContextCatalogueLayoutProps承诺身份、explicit return与slots；coder已将ContextDirectory、ContextReader、ContextCatalogueLayout及ContextReadingView提取为实际消费这些声明的展示符号。未获取值是loading，空items是已观察空集合，native unavailable/not-found是读取结果，异常是观察失败，四者独立。pane/search/lane/image disclosure归UI，窄屏返回不能重置资源或搜索。

固定供应为[createContextFixture](../src/service-feedback/contexts/context-fixture.ts) → [createContextMock](../src/service-feedback/contexts/context-mock.ts)。唯一目录输入仍为现有[feedbackFixtures](../prototype/src/model.ts)，八条顺序/目标/alias/关联反馈/可见时间由确定投影得到；display只供演示annotation，不能建立生产关系。Mock只在独立preview被import；真实页面仅import纯合同类型，无page-owned第二套材料数组。初选contexts/CTX-0086 / visual，范围reading-room-prototype。

基线`workbench-context-native-v2`成批更正早期演示形状：native source仅文件/行列位置，不提供演示函数正文；两个DOM记录CTX-0083/0081无component source/state，summary列四个已提供侧面，缺项返回unavailable。不存在的资源返回not-found，绝不默选第一条。通用结构/状态保留为**显式模拟**；采集时间固定原日期及UTC offset，旧可见时间标签独立保留。图像采用[固定PNG bytes](../src/service-feedback/contexts/context-visual.fixture.ts)，来自保留6198原型的`.context-reader .evidence-preview`（1440×1000、DPR 1，35,317 bytes），仍标“重建示意，非真实采集”。新reference与candidate共同消费本版供应；不修改旧6198和旧对照原件。

```ts
const mock = createContextMock(); // 在preview生命周期构造一次
const {spaceId, initialResource, initialLane} = mock.fixture;
const catalogue = await mock.client.listContexts({spaceId});
const original = await mock.client.readContext({spaceId, resourceAddress: initialResource, lane: initialLane});
// ContextBrowser的admission接mock；真实ServiceAdmission保持结构兼容。
mock.reset('partial'); // generation递增、清calls，页面重渲染后按新key观察
```

Mock严格实现native派生port，输入/返回均经feedbackServiceContract可执行schema，fixture在construction/reset整批parse。factory间无共享可变状态，返回值/fixture/calls均为副本；reset恢复固定数据、清读取记录、递增generation。方法立即生成快照，无后台timer/订阅；已返回Promise的旧快照由现有useServiceRead在UI source generation改变后丢弃，不写回新Mock。default/empty/partial/unavailable是开发控制，非领域操作；limit截断置complete=false。无写入、鉴权服务、HTTP、持久性或生产并发承诺。

集中检查见[本轮Task](../../.controller/workbench-redesign/tasks/uiux-contracts.task.md)，可运行`node workbench/src/service-feedback/contexts/context-mock.check.mjs`。实际消费为coder的[独立preview](../context-preview/README.md)和UIUX的[catalogue scenes](../../uiux/systems/product/catalogue.scenes.tsx)（图像/摘要/DOM缺项），均import同一ContextBrowser与Mock。coder的[实际调用/fixture记录](../context-preview/evidence/runtime.json)已保留两侧八记录与generation前后调用；[22项自检](../context-preview/evidence/check-status.json)证明受测读取、缺项、窄屏保留、reset及无live API调用。专业宽窄/隐藏状态对照归设计owner。九入口映射不等于九入口同数据截图比较。本轮不改native schema/provider/存储格式或迁移既有资料。

### Feedback 完整流程：原生 view 边界、同源供给与真实 seed

本批对应[Feedback 完整流程](../../.controller/workbench-redesign/feedback-flow.delivery.md)和[合同 Task](../../.controller/workbench-redesign/tasks/feedback-contracts.task.md)。[feedback-view.contract.ts](../src/service-feedback/feedback/feedback-view.contract.ts)的`FeedbackClientPort = FeedbackClient`直接复用完整公开客户端，`FeedbackSource`复用`ServiceAdmission`准入、signal、generation、namespace与撤回语义。纯展示声明为`FeedbackSubjectViewProps`、`FeedbackReadingViewProps`、`FeedbackComposerViewProps`及`ConversationHeaderViewProps`；前两项由[FeedbackSubject/FeedbackReading](../src/service-feedback/feedback/FeedbackSubject.tsx)消费，编辑由[FeedbackComposer](../src/service-feedback/feedback/FeedbackEditor.tsx)消费，有序成员由[ConversationHeader](../src/service-feedback/conversations/ConversationWorkspace.tsx)消费。Reading接独立discussion slot，Header接append/select intent；实际读取、导航、创建和草稿继续归既有caller，不在view里建立第二套业务状态。

固定供给为[createFeedbackFixture](../src/service-feedback/feedback/feedback-fixture.ts) → [createFeedbackMock](../src/service-feedback/feedback/feedback-mock.ts)。最终基线`workbench-feedback-native-v2`使用原`feedbackFixtures`的八条意见标题、正文、作者、顺序、状态、时间及两条原回复，并引用原Context `workbench-context-native-v2`的精确resourceAddress和summary。首三条显式组成`reviews/reading-experience.yaml`；其余五条未加入Review，八条Annotation均独立可读取。`comments/FB-0248.yaml`是初选。原URL保存在`metadata.feedbackService.target`；native Annotation.target采用真实provider相同的`{kind:'directory',ref:'.'}`。v2纠正初探v1把URL写进native local ref的无效建模，并补齐原回复时间、root next_reply与独立Resource描述。原型展示资料未因此改变。

原回复`responses/FB-0248-1.yaml`的`outputs`显式关联`resources/FB-0248-response-note.txt`，字节只按原Response owner读取；Annotation不能借用该材料。Annotation新增材料归`resources`，Response新增材料归`outputs`。Context引用在每次模拟写入前匹配本供给的原地址和原summary，改变或不存在的引用拒绝；Context图像仍为先前已声明的重建示意，不能当作真实采集或Runtime准入。

Mock通过原生schema解析入参/结果及JSON边界，完整seed另经`checkCurrentRecord`语义检查。`FeedbackAnnotationState`拥有普通状态规则，`FeedbackConversation`拥有有序追加与progress，`FeedbackSubmission`拥有原生步骤effect状态；讨论祖先和序号使用公开`discussionRoot/nextReplyNumber`。处理/人工复核直接组合公开`composeCurrentFeedbackDecisions`，内存reader/create/setStatus/resource ports仅提供存储供给，不复制basis校验、处理状态机或业务操作registry。它真实比较所选和声明材料的描述/字节digest；不读取的材料保留unavailable。原生`coverage.atomic=false`与`attachmentBytes=not-retained`保持原意。

| 开发场景 | 供给及调用结果 |
| --- | --- |
| `default` | 八条Annotation、一组Review、两条原Response及其一个独立Resource；允许明确新建/追加、回复、状态和handling |
| `readonly` | create/reply/setStatus/handling grants全false，写入refused；observe/compare/readHandling仍可读 |
| `missing` | 原FB-0247成员槽保留且read.unavailable；Response描述仍在，字节未提供，材料complete=false |
| `unknown` | 内存效果已发生，首次响应为unknown；只查原requestId可观察已保留回执，不自动重派 |
| `partial` | 批次第一个effect已保存、下一个明确none、其他仍none；附件的bytes/resource各列步骤。handling按原生服务返回record.saved/status.none，原status不变 |
| `refused` | 当前模拟写入口明确refused/effect:none；不制造成功 |

以上选择由`FEEDBACK_MOCK_SCENARIOS`唯一typed tuple提供给预览host，不是生产服务操作。`submitFeedback`覆盖多会话/多评论和明确追加；同批重复conversation目标按原生服务拒绝。相同原ID+完整输入只观察既有结果，改输入或method拒绝。unknown/partial走现有`recoverMutation/recoverHandling/recoverSubmission`核对原scope与完整输入；不存在的回执仍not-found，不证明可重发。控制供给明确不提供legacy `createFeedback`和`observeCurrent`（后者无grant），调用直接报不支持。

```ts
const source = createFeedbackMock(); // preview生命周期构造一次
const {spaceId, initialConversationId} = source.fixture;
await source.client.readConversation({spaceId, conversationId: initialConversationId});
// AdmittedServiceProvider消费source.admission；reference/candidate都使用同一native client。
source.reset('partial'); // 中止旧signal、递增generation/namespace、清calls和内存效果，恢复seed
// host重新渲染；旧队列/在途效果不能写回新generation。
source.dispose(); // 终止该host；dispose后不可reset
```

factory间namespace与可变状态隔离；返回fixture/calls/records均为防修改副本。fixture表示初始seed而非实时数据库快照，变化从client独立回读。完整异步写调用共用原生write lane，reset以旧signal/generation拒绝尚未执行和仍在途的旧写。这里没有HTTP、真实身份授权、磁盘持久journal、进程恢复或跨provider并发保证，不改native声明/格式，不涉及迁移与既有实例数据。

真实预览通过同一fixture模块的`createFeedbackPreviewSubmission({spaceId,requestId,contextRefs?,attachments?})`投影原八条标题/正文/target；只关联caller实际提供的Context引用/字节，不把controlled Context资源偷换成已导入的真实资源。原生submit要求conversations，所以首三条一组，剩余五条各自单评论Review；新native提交全部初始open，真实作者由provider actor供给，不伪造原型的addressed/resolved或处理历史。[独立host](../feedback-preview/server.mjs)实际导入自有页面DOM/PNG、提交该输入并由另一client回读；真实持久效果和完整UI验证由coder记录。

实际供给消费为[受控完整工作台](../feedback-preview/main.tsx)的`AdmittedServiceProvider → ServiceShell`与[同源参考](../feedback-preview/FeedbackReference.tsx)，不是另造业务页面。新集中有限检查为`node workbench/src/service-feedback/feedback/feedback-mock.check.mjs`，覆盖11组合同供给/实际recovery helper边界；独立types检查继承`workbench/tsconfig.current.json`并只选本批四个入口。旧Context48lane与原生全套未重跑。UI和真实调用证据见本批Task，Mock成功不能证明真实provider效果或专业视觉通过。

最终消费核对：[final-supply/supply.json](../feedback-preview/evidence/final-supply/supply.json)的candidate/reference均native-v2、八Annotation且实际调用原native methods；coder完整preview strict types及正式current隔离构建通过。真实6211 host保留`/tmp/workbench-feedback-real-state.json`，合同owner只读核对6组[3,1,1,1,1,1]、30步saved及独立client的首Review三成员/原Annotation/真实actor/open状态/精确已导入Context/原PNG Resource。这里只证明真实seed投影与受测独立读取，不代替后续整页操作和专业视觉接收。本批合同Task已completed。

后续[真实UI消费回读](../feedback-preview/evidence/real/runtime.json)已由合同owner只读核对：原scope/Annotation的reply→report→confirm→普通status分别留下1/2/3/3条Response，status为open/addressed/resolved/open；confirm basis引用原processing及原Annotation，声明署名不等同于认证actor隔离。append两评论读回5个ordered成员，新建两评论读回2成员；6个唯一UI写ID及seed共7份原lookup回执均found，handling/submission literal input与scope一致。原Context/PNG关系保持，零pageerror；所有真实效果仍来自coder自有files provider，既有实例保持。

## 原型工程化新 UI 的集中 native 映射

[prototype-ui Delivery](../../.controller/workbench-redesign/prototype-ui.delivery.md)以原型空间与呈现为母体，新 home 为`src/product`：presentation归tipi、application归zelamo、model归vune。生产[model/index.ts](../src/product/model/index.ts)仅发布真实native类型与纯投影；没有原型Feedback实体、样本数组、Mock或新client实现。`clients.ts`直接再导出公开SDK类型；原生声明仍是字段/操作唯一owner。

| 新呈现数据 | 集中投影与实际调用输入来源 | 保持的结果与边界 |
| --- | --- | --- |
| Feedback队列/主体/讨论 | [feedback.ts](../src/product/model/feedback.ts)：`feedbackQueueItem/feedbackSubjectView/feedbackDiscussionView`；`listFeedback({spaceId,filter}) → readFeedback({spaceId,feedbackId})`仍由原controller和admission供scope | 原address、custom status、缺失author/time/target、不完整summary及invalid/unavailable载体保留。Response携带自身address/read/handling/materials，不继承Annotation附件owner |
| 会话与有序意见 | `conversationView`接`readConversation`的原native value和明确selectedFeedbackId；Review和Annotation分别供身份 | 原position/ref/重复occurrence与native progress保留。显式missing成员不自动选首条，selectionConfirmed=false；进度不成为另一个会话状态 |
| 显式现场/原材料 | `feedbackMaterialsView`从feedbackService扩展用原`feedbackSchemas.contextLink/target`解析；`feedbackAttachmentInput`从原readResources link+原owner+scope供给 | Context为0..n typed references；无效声明有diagnostics且不猜关系。Context label/URL不建立关联。Response原owner不能换成选中Annotation；未解析resourceId保持不可读 |
| 固定Context目录/reader | [contexts.ts](../src/product/model/contexts.ts)：`contextItemView/contextDirectoryView/contextReadingView/contextReadInput`；scope来自admission、resourceAddress来自明确引用/选择，lane来自原view-memory | 原kind/basis/page/capturedAt/lanes保持。pending/error与native available/unavailable/not-found区分；不同资源或lane的旧结果不能投影到新选择。source/state/image内容不补样本 |
| 提交/处理/恢复 | [operations.ts](../src/product/model/operations.ts)接原mutation/handling/submission/lookup结果，仅提供state/label/tone/frozen/canLookup呈现提示 | returned不等于saved；处理none/partial/unknown与批次complete/partial/rejected/pending/unknown分别保留。冻结/动作由既有controller实施，原`recoverMutation/recoverHandling/recoverSubmission`仍核对完整原请求。not-found不授予重发 |
| 总览 | [overview.ts](../src/product/model/overview.ts)接本次Feedback/Context载入及caller原namespace中保留的unknown数 | counts只统计已载入普通status，absent与custom分别保留；addressed不是独立人工核对数量，无跨provider全局总量。Context按native目录顺序，不宣称全局最近 |
| 在线检查/认证历史 | [native.ts](../src/product/model/native.ts)：原RuntimeSession source与project/session/connectedAt；NativeHistoryView直接借真实AuthenticatedHistoryReader状态 | route不是安全iframe URL，未提供preview不得补图。原Native transport/feature owns实际树/检查/历史方法，HTTP身份不替代Native独立准入 |
| Source文件 | [retained.ts](../src/product/model/retained.ts)：sourceDirectoryView/sourceTextView接明确ConfiguredSource、原list/read与path；sourceReadInput要求真实instanceId/sourceId/path | 目录/文本state、complete、content/version/writable保留；Source配置和read两处均允许才显示可写。save冻结原version/content/requestId；conflict保留草稿，unknown只lookupSave |
| 原关闭历史 | historyPageView/historyReadSelection接FeedbackHistoryClient原session选择及sourceId/snapshotId/address kind/id/version | 原readonly reader、total/nextOffset/不可读原因保留；null continuation与未读undefined区分。不猜最新、不同版本或当前文件，不新建历史CRUD |
| Frame/连接/资源与九入口能力 | [workspace.ts](../src/product/model/workspace.ts)：frameIdentity、serviceProviderBoundaries、localProviderBoundaries | `unconfigured/select-scope/requires-admission/denied/error/available`区分。configured Native不是已准入；未配置本地来源不等于授权拒绝。HTTP Space、Native Project、local instance/source/binding分别成立。Resources是实际capability说明，无运行operation registry |

Feedback/Context生产consumer已开始使用上述集中投影，presentation/native-blocks直接消费view类型。原型Frame的settings已统一为正式connections，旧#/service-inspection和其他原ServiceLocation深链保持；页面与CSS不归model修改。controller按原namespace/space/address保存草稿与literal attempt，当前view不维护第二份领域实体。已有完整native-v2 Mock/fixture可由开发host直接import，model生产出口不再导出或包装样本；同一新presentation消费真实与受控源，原型仅作设计依据。

本批只检查新增表示承诺：`node workbench/src/product/model/check-types.mjs`继承当前strict设置；`node workbench/src/product/model/projections.check.mjs`校验原identity/custom status、缺失有序成员、显式Context/Response owner、lane缺项与旧结果隔离、未配置/拒绝边界、partial/unknown、Source原版本/权限及History原续页。既有domain/Mock/provider套件不重复。本批不改生产协议、持久格式和原数据；九入口实际SDK调用、真实写入回读与专业呈现验收归application/design owner，见当前Task。

真实流程审查另见 [workflow-data Task](../../.controller/workbench-redesign/tasks/workflow-data.task.md) 与 [data-review](../product-preview/evidence/workflow-audit/data-review.md)，执行范围由其 scenarios 拥有。Context 的媒体合同只约束声明类型与 canonical base64，不解析图片尺寸；实际 MIME、尺寸、字节与 digest 必须从原保存 bytes 独立核对，不能由展示 props 或 schema 成功推导。明确配置的 pinned History 副本只证明该固定资料的读取，不证明当前项目新生成历史。当前 UI 材料使用与切换隔离发现由 application/presentation owner 修复；本轮数据审查已完成，实际通过范围与静态分支核对界限见报告。

2026-11-16 真实两scope审查已确认 `workflow-reading` / `workflow-counter` 的原提交、独立SDK和当前model保持正文、target、references、snapshot/source位置及成员身份；追加后Review成员position=0/1。初次两Context只有summary/snapshot/source，PNG是Annotation附件，不能在Context visual补显示；后续Counter独立capture才有真实state（count=2/hidden=0）。Source version虽有sha256前缀，provider实际对stat stamp、NUL和bytes共同散列，是不透明版本条件，不是正文digest。固定History的28字节BOM/CRLF原证据与manifest/download逐字节一致。同Task最终已实际验证非空Response自有75字节材料，以及显式verification的原processing/basis/choice、record/status两步saved与fresh resolved；认证actor仍为service:workflow-reading，描述性author为受托核对操作者，不伪称独立自然人身份。

Workbench 草稿保留二进制原件和独立上传 ID。只有显式提交才上传；结果未知时核对原上传，确认后再用资源引用提交。受控 Mock 复用上传/回执/引用契约，保留原 owner 读路径和真实字节。

反馈读取修正验证（2026-11-18）：`vitest.materials.config.ts` 下 9 个场景通过；`build-current.mjs` 的声明与浏览器闭包检查通过。6247 只读代理使用本轮构建连接原服务，Chromium 观察首次进入仅 discovery/list，点击后才请求单个 feedback，打开材料才请求 attachments，关闭重开附件总请求仍为 1；390px 文档宽度无溢出。该代理一轮详情可见耗时 1.30s（服务请求 558ms），另一轮 3.65s（服务请求 3.05s），不足以证明服务端延迟已稳定解决。原6237开发实例仍返回旧 hash 的 `504 Outdated Optimize Dep`，需其运行owner重新加载已修改的隔离缓存配置；本次未终止原实例。

反馈主操作区支持直接选择普通状态，`submit(status,nextStatus)` 保存原身份请求并保留未知结果恢复；状态选择不代表人工复核。两个复制入口分别提供精确深链和 Agent 处理上下文，后者使用共用 inspection 文本封装及原服务 GET feedback/attachments 链接，Context 使用明确 POST lane 输入，不虚构跨服务读取权限。回复附件沿原草稿和不可重放请求保存，支持正文为空但确有附件的提交。

本批操作简化验证：Workbench 10 个组件/生命周期场景、Page 3 个 inspection handoff 场景通过，包含精确深链、带原附件链接的 Agent 文本、直接状态提交及仅附件回复。完整声明/浏览器闭包构建通过。Chromium 在 1440px/390px 实际复制两个文本并添加/移除附件，未向运行服务发送写入，两个尺寸均无文档横向溢出；关闭证据时不挂载 disclosure，消除隐式网格行占位。截图位于 `/tmp/feedback-actions-1440.png` 与 `/tmp/feedback-actions-390.png`，临时预览沿6247只读代理。

### 当前反馈修复清单与唯一调试入口（2026-11-18）

用户明确指定仅使用原项目6237进行开发、测试与调试；不再另起隔离预览/代理。6247是之前临时HTTP转发预览，不是正式架构；其缺少Runtime WebSocket upgrade造成连接失败，不能当作6237服务故障。后续按原 `scripts/dev.mjs` 运行方式更新6237，保留实例数据。

- 已实现：队列摘要按需读取、详情选中加载、旧请求取消；标题单行省略及紧凑字号；居中SVG空态/留白；材料打开自动读、非空分类、指定Context定位和身份内附件缓存。
- 已实现：移除正文原文工具栏和更多操作；直接状态控件；链接/Agent上下文图标；回复加号、附件移除及纯附件发送。此前验证在6247，不等于6237已验收。
- 已实现：复制、状态/回复保存、处理/新建提交结果、附件失败及Runtime连接失败统一toast；成功短暂展示，错误保留关闭与必要重试/核对；pending保留控件状态，不用页面底部大段反馈。阅读加载失败仍就近重试。
- 已验证：6237 HTTP、原反馈深链和Runtime/client WebSocket正常，无连接失败alert；1440px/390px无文档横向溢出，复制链接与完整上下文显示右上角toast，链接指向6237。浏览器注入clipboard writer检查文本，未发送真实业务写入。
- 性能未彻底完成：原Vite优化缓存失效504、详情服务请求波动需在6237重新测量，区分启动/列表/详情/附件耗时；不能以隔离代理耗时宣告解决。
- 身份事实：存在actor、空间授权、capabilities；当前专用开发服务公开模式返回service:projectId，不是个人用户登录。未授权新增账号/角色系统，本轮只明确现状。
- 后续一致性：文件评审6289历史预览和反馈6247构建曾不同步；均应回归当前6237，同源码不同列表组件的样式应按实际消费者核对。

本轮6237实际运行沿原 `node scripts/dev.mjs`，保留 `DANCINGAI_PLAYGROUND_DATA=/tmp/inspection-studio-live-20261116/data`、端口6237、原origin及HMR关闭设置。环境watch上限导致EMFILE，当前仅给该进程启用 `CHOKIDAR_USEPOLLING=1 CHOKIDAR_INTERVAL=1000`；没有修改系统上限或重建原数据。Vite按端口隔离缓存，移除根目录不能解析的显式 `@orpc/client/fetch` 预优化项；6237不再出现之前Outdated Optimize Dep 504。6247未监听，6289历史预览不作为验收入口。

Toast收尾同时覆盖连接错误、回执核对提示和文件反馈前置冲突；原文复制/下载共用通知，local profile也安装通知provider。成功4秒消失、悬停/焦点暂停；错误和需核对结果保留关闭与动作。通知使用原生manual popover顶层与正式hui主题，避免被处理Dialog遮住。回执与恢复输入仍保留在原恢复页，阅读失败保留局部状态。11项受控组件/生命周期测试通过；真实截图 `/tmp/feedback-toast-6237-1440.png`、`/tmp/feedback-toast-6237-390.png`。服务端详情读取波动与文件列表消费者一致性仍按上列待办继续，不将前端按需读取等同服务性能彻底解决。


### 会话列表摘要与正文标题合并（2026-11-18）

用户反馈 annotation-72c7dd4da28c91774d2942e8642ba400fccdd8192f5e29371cbb34717464b7ea：未命名会话列表显示yaml地址，ConversationContext与FeedbackSubject标题重复，正文不需长ID。根因为Review本身无title/description且content为空，旧summary只有Review内容；不能靠预读全部conversation detail补标题。

native conversations.list为这类空摘要增加可选memberPreview（明确首条Annotation地址、最多160个Unicode字符、truncated）。独立admit/accepts/checkCurrentRecord后才供给；有标题/描述/正文的Review不读成员，同一请求重复首成员复用读取；不查discussion/attachments，不修改持久数据。正式API沿native schema供给，Workbench title优先Review声明值，其次首成员文本；缺失文字使用简短空标题，不用文件地址充标题。身份仍供精确路由/复制链接/资料Preview。

FeedbackSubject内只保留一个紧凑标题，去掉主屏原ID；会话进度和追加评论作为同一标题区的紧凑上下文，多成员才出现切换，单成员去除重复select。open/addressed/resolved来自原native progress，不从标题推断处理结果。此前性能、Toast、附件等条目继续保留原完成与待办边界。

验证：native files/sqlite会话套件9项通过，新增无标题、Unicode边界、命名会话不读成员、次成员不预读及不可见成员不泄露断言；Workbench 11项材料/生命周期测试通过，追加标题合并与状态计数位置断言，集中投影检查通过。API/Feedback构建完成后沿原环境/数据重载唯一6237实例；实际宽窄页面证据另附本节后续记录。

6237消费验收：Feedback/API实际构建后按原环境/数据重载（PID 3121291，未另起服务）。Chromium打开用户conversation-a702…和反馈72c7…原深链，九个当次会话均为正文摘要；所选正文header仅1个h2，无重复strong或原yaml地址，原progress显示待处理1/待核对0/已关闭0，单成员无多余选择器。列表阶段仅1次conversations、所选1次conversation与1次feedback，没有为其他列表项逐个HTTP请求详情或附件；保留Runtime自身discovery。1440/390文档横向溢出均0，无alert/pageerror。截图 `/tmp/feedback-conversation-6237-1440.png` 与 `/tmp/feedback-conversation-6237-390.png`已实际读图。strict Workbench typecheck通过；第一次与API构建并行的检查曾因dist短暂缺失失败，构建完成后按依赖顺序复检通过。首次浏览器运行队列等待超时，随后真实重试成功；本条仍不将既有性能波动待办标为完成。


### 按命名空间缩短新ID（2026-11-18）

用户要求减少复制给Agent的路径长度，明确指出不需要全局唯一，记录ID可6/8位，前缀conversation→conv、annotation→anno。本轮选择目录+类型命名空间下8位纯字母数字base62（约47.6bit）新记录ID：`conv-xxxxxxxx`、`anno-xxxxxxxx`、`resp-xxxxxxxx`。native会话从原request/input id确定性派生，SQLite普通Annotation/Response也用8位纯字母数字随机后缀；普通文件note/reply原来已较短，不改显式调用方命名。记录由原exclusive create防覆盖，碰撞可拒绝但不能覆盖已有记录。

附件使用22位纯字母数字后缀（128bit）；其共享resources/bytes命名空间和先bytes后descriptor生命周期不能直接套用记录8位策略。前端反馈请求/草稿改为22位密码学随机，通用`createBrowserId`保留公开UUIDv4契约，新增`createCompactId`供反馈消费者复用。SHA-256正文digest/signature、原请求journal地址及API actor/server/space隔离哈希保持完整；旧请求lookup/重试仍返回原长地址，不产生双份写入。外部导入deterministic matching保留原键。旧反馈/会话/材料/链接全部不重命名。

已验收：native files/SQLite会话套件10项通过，覆盖conv/anno/resp+8位纯字母数字、附件22位、占用名称不覆盖、旧完整journal回放不二次写入；UI身份编码2项通过，22位保留全部128bit且原UUID API兼容；Page提交/恢复6项、Workbench材料/状态11项通过。strict Workbench类型检查通过，UI/Feedback/Page构建通过。此前列表/详情服务耗时波动、文件列表样式一致性待办仍保留。

用户后续明确随机后缀不含特殊字符：最终统一base62（0-9/A-Z/a-z），随机后缀无下划线/连字符；前缀与后缀之间保留一个阅读分隔符。例`conv-aB3dE7f2.yaml`、`anno-k8Lm2Np4.yaml`、`resp-9Qr5St6U.yaml`。8位从128bit摘要base62表示的低8位派生，避免截取补零表示高位造成有效空间缩水；附件/请求22位完整保留128bit。

6237最终验收：共享全量构建曾清理dist/WorkBench bundled entry，早期重载与类型/测试出现依赖暂缺；等其完成后恢复唯一6237，显式保留 `/tmp/inspection-studio-live-20261116/data`、原origin与polling环境（最终PID3660616）。过程中发现另一默认数据目录实例占用6237，已替换回原目录；未清理任一数据目录。最终原反馈72c7… GET为200/约0.42s，用户两个历史深链、九个会话摘要、单标题进度栏正常；1440/390溢出0、无alert/pageerror。真实浏览器 `isSecureContext=false` 时createCompactId长度22且纯字母数字。新8位记录写入验证在临时files/SQLite provider进行，没有向原空间添加测试反馈。
