---
schema: design
description: 当前工作区的稳定设计身份、Layout/Block/关键组件/parts与真实React源码映射；Context同fixture对照入口。
links: [./product.design.md, ../../comparisons/README.md, ../../../.controller/workbench-redesign/uiux-alignment.delivery.md]
---

# Workbench 组合与源码对应

此文供正式 [Sitemap](../../sitemap.json) 消费设计身份和组成，不定义第二套路由、组件注册表或领域类型。默认应用入口现为 `workbench/src/main-product.tsx`，服务版由根构建发布到 `/dancingai/ui/`，本机版由 `workbench/local/ui/src/app/main.tsx` 装配 `ProductLocalApp`。产品呈现组件见[新产品呈现设计](../../../workbench/src/product/presentation/presentation.design.md)。

下方既有 `service/local` 源码表记录此前 ServiceShell 和本机旧页面的映射，保留作历史验收依据，不代表当前默认消费。旧 ServiceShell 只由受控 Feedback preview 使用；其旧入口已迁至[归档目录](../../../.archived/workbench/README.md)。设计 ID 仍沿既有 `ProductArea`，与样本文字、业务对象地址及DOM位置无关。

表内源码均相对仓库根，`文件#符号`表示实际源码符号；“内联区域”明确表示该符号中的已存在区域，**不是一个已实现的同名React组件**。ID可通过对应关系定位，不宣称全部已写DOM marker。`K`是有独立职责的关键Component，parts是它包含的公共控件、局部组成和资源角色，不为每个图标再建业务Block。`L`为Layout，`B`为业务Block。相同设计职责可有不同profile的实际实现，不能由共享primitive推断同一个业务组件。

## 页面、宿主与公共壳

| Page ID / 任务 | 原型入口与实际Page符号 | service消费 | local消费 |
| --- | --- | --- | --- |
| `overview` 工作总览 | `#/overview`；`workbench/prototype/src/operations.tsx#Overview` | `workbench/src/service-feedback/ServicePages.tsx#ServicePages` → `ServiceOverview.tsx#ServiceOverview` | `workbench/local/ui/src/app/focused/LocalOverview.tsx#LocalOverview` |
| `feedback` 反馈处理 | `#/feedback`及样本对象；`workbench/prototype/src/feedback.tsx#FeedbackWorkspace` | `ServiceWorkbench.tsx#ServiceWorkbench` → `FeedbackDetail`或`ConversationWorkspace` | `workbench/local/ui/src/app/focused/CurrentFeedback.tsx#CurrentFeedback` → `FileDiscussion` |
| `contexts` 现场材料 | `#/contexts`；`workbench/prototype/src/resources.tsx#ContextWorkspace` | `workbench/src/service-feedback/ContextBrowser.tsx#ContextBrowser` | `FocusedWorkbench.tsx#FocusedWorkbench`内联`unavailable` → `CapabilityBoundary`；没有服务Context目录 |
| `files` 文件评审 | `#/files`；`workbench/prototype/src/operations.tsx#FilesWorkspace` | `ServicePages` → `CapabilityBoundary`；没有本机Source | `workbench/local/ui/src/app/focused/SourceTextWorkspace.tsx#SourceTextWorkspace`；显式旧`#workbench/v1/`由`FilesWorkspace.tsx#FilesWorkspace` → `files/App.tsx#App`保留 |
| `history` 历史记录 | `#/history`；`workbench/prototype/src/operations.tsx#HistoryWorkspace` | `NativeInspection` → `AuthenticatedHistory` → `HistoryReader` → `ReviewHistoryWorkspace`，仅authenticated；否则`CapabilityBoundary` | `workbench/local/ui/src/app/focused/History.tsx#History` → `FeedbackHistoryWorkspace`；保留`/projects/...`原深链 |
| `recovery` 操作恢复 | `#/recovery`；`workbench/prototype/src/operations.tsx#RecoveryWorkspace` | `workbench/src/service-feedback/ServiceRecovery.tsx#ServiceRecovery` | `workbench/local/ui/src/app/focused/Recovery.tsx#Recovery`，另`SourceSaveRecovery`、`BrowserHistory` |
| `resources` 资源与能力 | `#/resources`；`workbench/prototype/src/resources.tsx#ResourceCatalogue` | `ServicePages` → `workbench/src/experience/ResourceCatalogue.tsx#ResourceCatalogue`；`service-resources.ts#serviceResources`供给 | `LocalPages.tsx#LocalPages` → 同一`ResourceCatalogue`；`localResources`供给，不合并两个profile的能力事实 |
| `connections` 连接与权限 | 原型`#/settings`；`workbench/prototype/src/operations.tsx#SettingsWorkspace` | `workbench/src/service-feedback/ServiceConnections.tsx#ServiceConnections` | `workbench/local/ui/src/app/focused/LocalPages.tsx#LocalPages` |

service未展开的文件名在`workbench/src/service-feedback/`，local在`workbench/local/ui/src/app/focused/`。产品实际路由由`workbench/src/service-feedback/navigation.ts#serviceLocation/serviceHref`及`FocusedWorkbench.tsx`拥有，Sitemap不得替换它们。Page ID `connections`不随原型`settings`改名；旧 service-inspection 只作为兼容迁移地址。

| kind / ID | 原型source | 实际source与parts |
| --- | --- | --- |
| L `workbench-shell` | `workbench/prototype/src/main.tsx#WorkbenchFrame`，`.workbench-frame` | `workbench/src/experience/WorkbenchFrame.tsx#WorkbenchFrame` → canonical `WorkbenchShell`；navigation/header/content/footer、skip link、profile |
| B `workbench-navigation` | 同上`.sidebar` | `WorkbenchFrame`内联navigation槽；`NavigationGroup`、`NavigationItem`、Lucide图标、明确active page、profile |
| K `workbench-scope` | 原型workspace-switch，仅演示 | service `ServiceWorkbench.tsx#ServiceScope`，`Field/Select`来自已准入spaces；local header为configuration label，无Space selector |
| K `workbench-page-heading` | `workbench/prototype/src/ui.tsx#PageHeading` | `workbench/src/experience/ProductPage.tsx#ProductPage` → `TaskPage` heading；service主任务由`ServiceWorkbench`直接供heading；title/actions/description |
| B `workbench-quick-navigation`（披露） | `main.tsx#WorkbenchFrame`的command Dialog | `WorkbenchFrame.tsx#QuickNavigation` → `WorkspaceDialog`、`SearchField/RelationLink/Empty`；只搜索工作区，内容搜索归各任务 |
| B `workbench-mobile-navigation`（披露） | `main.tsx#WorkbenchFrame`的mobileNav/sidebar/scrim | canonical `packages/ui/src/patterns/workbench-layout.tsx#WorkbenchShell`内navigation Dialog；关闭/Escape归还菜单trigger |
| L `task-page` | `.area-page`或反馈page | canonical `TaskPage`；heading与剩余高度content，见`ProductPage`/`ServiceWorkbench`/`FocusedWorkbench`实际调用 |
| B `profile-capability-boundary` | 原型均有模拟能力，无对应真实供给 | `ProductPage.tsx#CapabilityBoundary`；`ProductPanel/Empty/StatusIndicator/RelationLink`。未提供能力保留当前profile、原因和可继续入口，不能填入另一profile的数据 |

原型说明Dialog、样本重置、模拟身份与scenario selector只属于原型/隔离预览，不映射成正式产品的权限管理或业务能力。正式连接设置见末节。工作区快速导航与侧栏消费同一份实际可用入口，按名称、分组和路由键查找；不搜索领域对象。

## 总览：`overview-workspace`

原型为`operations.tsx#Overview`的stats-grid、overview-grid；真实Layout是`workbench/src/experience/Overview.tsx#OverviewLayout`，slots为metrics/coverage/attention/path/connection/retained，主列承接待办与下一步，辅列承接身份和原留存。local与service共享此Layout，数据投影不同。

| kind / ID | 真实source / 原型区域 | key Component与parts |
| --- | --- | --- |
| L `overview-workspace` | `Overview.tsx#OverviewLayout`；原型Overview整体 | stat-grid、main、side；`ProductPanel` |
| B `overview-metrics` | service `ServiceOverview.tsx#ScopedOverview`的metrics；local `LocalOverview`的metrics；原型stat cards | K `overview-metric`：`ProductPanel` + value + `RelationLink` + icon；service载入数与本窗口未知数，local配置能力数 |
| B `overview-attention` | service `ScopedOverview` attention；local `LocalOverview` attention；原型“需要关注”Panel | K `overview-attention-row`：`RelationLink` + feedback title/status，或Source label/writable；空/错/正在读取 |
| B `overview-connection` | `ServiceOverviewConnection` / `LocalOverviewConnection`；原型“连接状态”Panel | K `overview-connection-facts`：`Fact/StatusIndicator/RelationLink`；HTTP/actor/Space/Native与本地主机/Source不互换 |
| B `overview-work-path` | `Overview.tsx#WorkPath`；原型“工作路径”Panel | K `overview-work-step`：ordered index + `RelationLink` + next-task description；local文件链与service反馈链分别供给 |
| B `overview-retained` | `ServiceOverviewRetained` / `LocalOverviewRetained`；原型“最近留存”Panel | K `overview-retained-row`：`RelationLink/Notice/StatusIndicator`；service按已载入Context排序，local尚未读取原历史不得伪造最新项 |

## 反馈：`feedback-workspace`

原型`feedback.tsx#FeedbackWorkspace`的toolbar/FeedbackQueue/FeedbackDetail/EvidenceDisclosure。service由`layouts/FeedbackLayout.tsx#FeedbackLayout`组装canonical `WorkspaceLayout`和`SubjectLayout`；未选对象由`layouts/ResourceLayout.tsx#ResourceLayout`承接。local `CurrentFeedback.tsx#Directory`的`layout`回调消费同一canonical Layout，内容来自public `FileDiscussion`；不存在一个跨profile通用FeedbackDetail。

| kind / ID | 真实source | key Component与parts |
| --- | --- | --- |
| L `feedback-workspace` | service `FeedbackLayout` / `ResourceLayout`；local `Directory`的layout回调 | toolbar/queue/subject/evidence；`WorkspaceLayout`，主体`SubjectLayout`有header/reading/editor |
| B `feedback-filters` | service `FeedbackList.tsx#FeedbackFilters`；local `Directory` toolbar | K `feedback-search`：`SearchField`；K `feedback-collection-mode`：service会话/独立评论`Select`；K `feedback-state-filter`：状态`Select`；创建/刷新/分页 |
| B `feedback-queue` | service `AnnotationList`或`conversations/ConversationList.tsx#ConversationList`；local `Directory` queue | K `feedback-queue-row`：`QueueItem`（local/annotation）或Conversation列表实现；原身份、title/preview/time/status、Coverage与空/错 |
| B `feedback-subject` | service `feedback/FeedbackSubject.tsx#FeedbackSubject`；local `LocalSubject`的renderHeader | K `feedback-subject-header`：h2 focus、status/target、返回、处理/材料/更多/refresh；`Badge/Button/StatusIndicator` |
| B `feedback-reading` | service `FeedbackReading` → `FeedbackDiscussion`；local `FileDiscussion`的body/notices/footer | K `feedback-original-requirement`：public `RecordContent`；K `feedback-discussion`：reply attribution/body/handling facts、`Coverage` |
| B `feedback-reply` | service `feedback/FeedbackEditor.tsx#FeedbackComposer`；local `FileDiscussion` editor | K `feedback-reply-composer`：canonical `ReplyComposer`，local沿public当前文件editor；draft、pending/readonly、unknown冻结、原回执入口 |
| B `feedback-evidence` | service `feedback/FeedbackEvidence.tsx#FeedbackEvidence`；local `FileDiscussion` materials | K `feedback-evidence-type`：Context/附件切换；K `feedback-context-selector`：`Field/Select` + rail `ContextReading`；K `feedback-attachment`：`Attachment`原字节、读取/下载/图像/缺项 |
| B `feedback-conversation` | service `conversations/ConversationWorkspace.tsx#ConversationWorkspace`；原型没有这一生产差异 | 会话身份/独立评论列表、选中评论及`FeedbackDetail`，`CommentMaterials`与`SubmissionResult`；local不虚构此service会话API |

披露Block与其真实owner：

| ID | 触发与实际source | 内容/关闭/返回 |
| --- | --- | --- |
| `feedback-evidence-dialog` | 材料trigger → canonical `WorkspaceLayout` evidence presentation；原型`EvidenceDisclosure` | 同一个evidence reader宽窄变更不重建；modal关闭/Escape回trigger，原草稿仍在 |
| `feedback-handling-dialog` | “处理与复核” → service `FeedbackDetail.tsx#FeedbackDetail`的`WorkspaceDialog` → `handling/HandlingPanel.tsx#HandlingPanel`；local `LocalSubject` → public `FeedbackDecisionPanel` | K `feedback-basis-comparison`：service `BasisComparison`，原依据/变化/材料digest；说明、独立确认勾选、report/confirm/reopen、partial/unknown；关闭不伪造处理完成 |
| `feedback-more-dialog` | service“更多” → `FeedbackDetail` Dialog → `FeedbackMoreActions`；原型`FeedbackDetail`的more Dialog | K `feedback-status-editor`：普通状态`Field/Select/Button`；原身份与操作历史details，普通状态不替代人工确认 |
| `feedback-create-dialog` | service `FeedbackCreate.tsx#AdmittedCreate`；local `Directory`的compose Dialog | service会话/独立评论/材料批次；local目标文件 + public `FeedbackComposer`；关闭保draft、结果供原owner处理 |
| `feedback-queue-actions-dialog` | local窄屏“队列操作” → `Directory` | 创建/refresh/评审等原queueActions，关闭回trigger |
| `feedback-sharing-dialog` | local“评审与固定交接” → `Directory` → public `FeedbackSharingWorkspace` | 既有ReviewEditor/ShareComposer/FixedReader；K `feedback-review-members`、K `feedback-fixed-reader`；原型文件Handoff模拟不冒充此生产合同 |
| `feedback-response-materials` | service `FeedbackSubject.tsx#ResponseMaterials` details → `ResponseEvidence` | 回复原材料独立读取，返回主体仍为原Annotation；展开/收起不授予别的记录权限 |
| `feedback-reading-coverage` | service `FeedbackDiscussion` details、local `Directory` Coverage | 本次读取范围/不完整项；不把未载入当无回复 |

## 材料：`contexts-workspace`

原型`workbench/prototype/src/resources.tsx#ContextCatalogueLayout/ContextDirectory/ContextReader`；正式service `ContextBrowser.tsx`中的同名Layout/Block保留四主ID。local只有`profile-capability-boundary`，不能用本地附件伪装服务目录。首纵向闭环只选择此页；比较供给与专业判断另见本文末节。

| kind / ID | 真实source | key Component与parts |
| --- | --- | --- |
| L `contexts-workspace` | `ContextBrowser.tsx#ContextCatalogueLayout` → `ListDetail variant="panels"` | directory/reader两持久槽；pane list/detail；宽290px目录与16px gap沿已接受调整 |
| B `context-directory` | `ContextBrowser.tsx#ContextDirectory` | K `context-search`：`SearchField`；K `context-material-row`：`CollectionRow` + Layers + label/address/kind/侧面数/selected；page/time留在选中身份；refresh/count/completeness/empty/error |
| B `context-reader` | `ContextBrowser.tsx#ContextReader` | K `context-object-header`：`ObjectHeader variant="panel"` + headingRef + status；原resource/basis/time；K `context-directory-return`：窄屏目录返回；K `context-feedback-return`：显式fromFeedback返回 |
| B `context-reading` | `contexts/ContextReading.tsx#ContextReading` → `ContextReadingView` | K `context-lane-tabs`：canonical `Tabs/TabsList/TabsTrigger/TabsContent`；`ReaderSurface`、refresh、各侧面状态；六侧面为visual/structure/state/source/snapshot/summary |
| K `context-visual` | `ContextReadingView` visual分支 | `MediaFrame` + 原PNG/JPEG/WebP + caption/放大/下载；无图明确不可用 |
| K `context-structured-content` | `ContextReadingView` structure/state/source/snapshot分支 | `CodeBlock`，只读native值；source是位置，不编造可信源码正文；element无组件state应显示native缺项 |
| K `context-summary` | `ContextReadingView` summary分支 | `Fact`：label/page/basis/capturedAt/url/lanes；缺项与空值由native区分 |
| B `context-image-dialog`（披露） | `ContextReadingView`中放大trigger → `WorkspaceDialog` | 同一原图、可关闭/Escape、归还放大trigger；K `context-enlarged-image`；不是新Context或新路由 |

数据权威仍在client与native contracts；组件提取和view props由vune/zelamo接回。契约路径为`workbench/src/service-feedback/contexts/context-view.contract.ts`，fixture与Mock相邻，由vune持有。`ContextReadingView`是纯展示边界；`ContextReading`负责读取/侧面owner，`ContextBrowser`负责原路由与选中对象。首次已知visual进入visual，refresh保持用户选lane，显式不存在的resource不fallback。

## 文件：`files-workspace`

原型`operations.tsx#FilesWorkspace`的Source目录/文件content-review切换/评审上下文三列。local主消费是`SourceTextWorkspace`，有明确Source/path/version、固定保存与evidence；旧文件应用只在显式旧深链中保留。service只有能力边界，不得称已接入同一Source组件。

| kind / ID | 真实source | key Component与parts |
| --- | --- | --- |
| L `files-workspace` | `SourceTextWorkspace.tsx#SourceTextWorkspace` → `WorkspaceLayout`；选中文本由`SourceEditor` → `SubjectLayout` | queue/subject/evidence；原文局部滚动、保存固定，窄屏文件反馈披露 |
| B `file-directory` | `SourceTextWorkspace` queue | K `file-source-select`：`Field/Select`；K `file-directory-row`：directory/file rows与上级返回，path保留；读错/无配置 |
| B `file-editor` | `SourceTextWorkspace.tsx#SourceEditor` | K `file-object-header`：path/status/版本核对；K `file-text-input`：`Textarea`原文/draft/readonly；原版本与冲突提示 |
| B `file-save-actions` | `SourceEditor`的SubjectLayout editor槽 | K `file-save-control`：save/pending/unknown冻结/核对原回执；冲突时明确放弃草稿再读最新，不能自动覆盖 |
| B `file-review-context` | `SourceTextWorkspace` evidence槽 | `RelationLink`“查看此文件反馈与评审”、Source writable/status、说明；实际FileDiscussion在反馈页沿显式Source/path返回 |
| B `file-review-dialog`（披露） | 窄屏文件反馈trigger → canonical `WorkspaceLayout` evidence | 原source/path保留，关闭/Escape回trigger；正式评审与交接由`feedback-sharing-dialog`读原Review/Share |
| B `file-handoff-dialog`（原型披露） | 原型`FilesWorkspace` handoff Dialog | source/file/fixed time/export样本；正式对应是public `FeedbackSharingWorkspace` → `ShareComposer`，并非本地文件编辑器同名Dialog |
| L `legacy-files-workspace`（保留） | `FilesWorkspace.tsx#FilesWorkspace` → `workbench/local/ui/src/files/App.tsx#App` / `composition/SourceWorkspace.tsx#SourceWorkspace` | 仅既有旧hash path；保持原来源、选择与原文件应用，不强行映射成主SourceTextWorkspace |

## 历史：`history-workspace`

原型`operations.tsx#HistoryWorkspace`是模拟Review/Issue目录与原依据。local读关闭原副本，service authenticated读原Native Review/Issue；对象和identity不同。共同设计责任为原目录/原版本/原内容/原证据与返回，不能宣称同一个读者组件。

| kind / ID | 真实source | key Component与parts |
| --- | --- | --- |
| L `history-workspace` | local `History.tsx#HistoryPresentation` → `ListDetail`；service public `packages/page/src/inspection-ui/workspace/react/authenticated-history/workspace.tsx#ReviewHistoryWorkspace` | local source/snapshot/kind/id/version导航与reader；service native history目录/详情；各自滚动/窄屏返回 |
| B `history-directory` | local `FeedbackHistoryWorkspace`的collection/navigation，由`HistoryPresentation`承接；service `ReviewHistoryWorkspace`目录 | K `history-source-version-navigation`：显式原来源/副本/版本；K `history-record-row`：local `CollectionRow`/service public历史列表 |
| B `history-reader` | local `History.tsx#HistoryRecordBlock`；service authenticated-history `resource.tsx`与workspace的当前资源读者 | K `history-object-header`：原记录title/version/只读；K `history-record-content`：public HistoryContent / native review/issue内容；不读当前文件替代原版 |
| B `history-material` | local `History` renderMaterial → `ProductPanel`；service public历史material detail | K `history-original-evidence`：原字节或明确缺项；固定成员与原证据分别呈现 |
| B `history-provenance`（披露） | local `HistoryPresentation`的来源与副本details、`HistoryRecordBlock`完整原记录details | K `history-original-identity`：source/snapshot/address/version；service按其原Native identity，不能伪造相同fields |
| K `history-directory-return` | local `HistoryPresentation`/`HistoryRecordBlock`返回；service public workspace返回 | 保留原source/snapshot/filter，焦点回目录；历史读取不重放执行 |

service local-Native模式不提供认证历史，继续显示`profile-capability-boundary`及Context/在线继续入口。local未配置history也为同设计职责的边界，不以样本Review替代。

## 恢复：`recovery-workspace`

原型`operations.tsx#RecoveryWorkspace`是原attempt目录/冻结输入/原回执。service和local真实来源不同；本窗口回执、关闭journal副本、本机浏览器保留输入不得混成一个真相。

| kind / ID | 真实source | key Component与parts |
| --- | --- | --- |
| L `recovery-workspace` | service `ServiceRecovery.tsx#ServiceRecovery` → `ListDetail`；local `Recovery.tsx#Recovery` → `Tabs` + journal `ListDetail` | 原目录/reader，local另有saves/browser来源tab；两profile分别供数据 |
| B `recovery-directory` | service entries list；local `Recovery` sources/records list | K `recovery-request-row`：`CollectionRow`、requestId或source/reference/digest、state/dispatch；空/错保持原义 |
| B `recovery-original-request` | local `Recovery.tsx#OriginalJournal`（已有marker）；service `ServiceRecovery` reader的冻结输入区（内联） | K `recovery-frozen-input`：原scope/actor/input；`Fact/CodeBlock/Disclosure`，输入保持冻结 |
| B `recovery-receipt` | local `OriginalJournal`原结果与回执观察Panel；service `ServiceRecovery`原结果区 | K `recovery-original-result`：state/steps/local outcome；K `recovery-receipt-lookup`：只查原request；local刷新只读副本观察与service lookup不能混称效果 |
| B `recovery-technical-record`（披露） | local `OriginalJournal`三个`Disclosure`：完整输入、独立回执、完整原件；service原输入/result `CodeBlock`主视图 | 原来源/reference/digest/完整原字节，明确展示层次差异；不把技术原件压过输入/回执主层 |
| B `recovery-source-saves`（local tab） | `SourceTextWorkspace.tsx#SourceSaveRecovery` | K `recovery-source-save-row`：原Source/path/requestId + lookup + 冻结原输入details；仅本实例本窗口 |
| B `recovery-browser-inputs`（local tab） | `BrowserHistory.tsx#BrowserHistory` | 仅浏览器保留原input/history；不能以保留草稿证明服务保存 |
| K `recovery-origin-return` | service原feedback/conversation链接；local SourceSaveRecovery原file链接及journal目录返回 | 原身份/选择保留，pending/partial/unknown不出现替代提交 |

## 资源：`resource-workspace`

原型`resources.tsx#ResourceCatalogue`的resource-map/catalogue-layout。正式两profile共同消费`workbench/src/experience/ResourceCatalogue.tsx#ResourceCatalogue`，由各自view投影提供七类条目；真实source/reference/能力状态保持profile差异。

| kind / ID | 真实source | key Component与parts |
| --- | --- | --- |
| L `resource-workspace` | `ResourceCatalogue`的product-catalogue-workspace → `ResourceRelations` + `ListDetail panels` | 关系/目录/reader，不把七类压成导航卡 |
| B `resource-relations` | `ResourceCatalogue.tsx#ResourceRelations` | K `resource-relation-link`：canonical `Button`显式选目录；Feedback→Context、Request→Receipt、Source/File→Review/Handoff；短可见名保全称aria |
| B `resource-directory` | `ResourceCatalogue` list槽（内联） | K `resource-search`：`SearchField`；K `resource-type-row`：`CollectionRow` + Shapes + name/count/selected；empty清除 |
| B `resource-reader` | `ResourceCatalogue` detail槽（内联） | K `resource-object-header`：`ObjectHeader panel` + 工作区`RelationLink`；`ReaderSurface`、identity/relationship `Fact`、boundary footer |
| B `resource-methods` | `ResourceCatalogue` product-method-list（内联） | K `resource-method-row`：index/label/detail/`StatusIndicator`；具体方法状态归profile/native投影，不在设计资源中造CRUD |
| K `resource-directory-return` | `ResourceCatalogue` back | narrow返回当前目录、保selection并聚焦`aria-pressed`行；reader内首末方法可局部滚入 |

## 连接：`connections-workspace`

原型`operations.tsx#SettingsWorkspace`是2×2样本Panel；真实service `ServiceConnections`与local `LocalPages`的connections分支，采用canonical Panel/PanelBody事实组，不能伪造一个共享Connections组件。

| kind / ID | 真实source | key Component与parts |
| --- | --- | --- |
| L `connections-workspace` | service `ServiceConnections` product-panels/product-connections；local `LocalPages` product-panels（各为现有内联Layout区域） | 事实面板grid，窄屏页面局部滚动、长地址换行 |
| B `connection-http-identity` | service `ServiceConnections`“反馈服务”Panel | K `connection-service-identity`：server/actor/access/endpoint `Fact` + `StatusIndicator`；`ServiceConnection`设置入口 |
| B `connection-space-grants` | service `ServiceConnections`“反馈范围与能力”Panel | K `connection-space-capability`：每Space id/name与各native grants，普通状态/处理/观察独立 |
| B `connection-native-admission` | service `ServiceConnections`“在线项目”Panel | native mode/配置事实 + inspection `RelationLink`；独立认证入口为`native-connection-dialog` |
| B `connection-local-host` | local `LocalPages`“本地主机”Panel | instanceId/origin/current/history/recovery配置事实；K `connection-host-identity` |
| B `connection-source-permissions` | local `LocalPages`每个Source Panel；service“本地来源与辅助检查”只说明未提供 | K `connection-source-permission`：sourceId/directory/writable/条件保存边界 + 原Source文件链接；service没有可枚举Source |
| B `connection-profile-boundary` | local独立能力边界Panel；service本地来源说明与`SelfInspectionControl` | 不互借HTTP/Native/Source身份；真实可继续入口；辅助检查沿当前public Page功能 |
| B `service-connection-dialog`（披露） | service `admission.tsx#ServiceConnection` → `WorkspaceDialog` | endpoint/token/连接状态与撤回规则由原owner持有；K `connection-credential-form`；关闭/Escape回设置trigger |

## canonical parts、资源与消费链

所有公共符号从`packages/ui/src/index.ts` / `@dancingai/ui`消费；`uiux/systems/product/product.web.ts`为UIUX绑定，非第二份实现。

| 实际source | 被上述Block使用的parts / 角色 |
| --- | --- |
| `packages/ui/src/patterns/workbench-layout.tsx` | `WorkbenchShell`、`TaskPage`、`WorkspaceLayout`、`SubjectLayout`：槽、尺寸、局部scroll、窄屏evidence与固定editor |
| `packages/ui/src/patterns/workspace.tsx` | `ListDetail`、`ObjectHeader`、`CollectionToolbar`、`EvidenceLayout`、`AsyncResult`：列表/详情、身份/焦点、披露/状态 |
| `packages/ui/src/patterns/workbench-controls.tsx` | `Panel/PanelBody/PanelGrid`、`CollectionRow/QueueItem`、`SearchField`、`NavigationGroup/NavigationItem`、`Fact/StatusIndicator/RelationLink/ReplyComposer` |
| `packages/ui/src/patterns/reader.tsx` | `ReaderSurface/CodeBlock/MediaFrame`：toolbar/body/footer、只读技术值、原图及caption/actions |
| `packages/ui/src/primitives/controls.tsx` | `Surface/Button/IconButton/Input/Textarea/Select/Field/Badge/Notice/Empty/Disclosure`：可访问的基础行为、语义variant/state |
| `packages/ui/src/primitives/tabs.tsx` | `Tabs/TabsList/TabsTrigger/TabsContent`：manual activation、键盘/focus、container reading |
| `packages/ui/src/primitives/dialog.tsx`；`workbench/src/experience/WorkspaceDialog.tsx` | canonical `Dialog`及应用包装：modal、Escape、focus return与应用overlay边界 |
| `packages/ui/src/styles/tokens.css` → `packages/ui/scripts/styles.mjs` | 唯一theme/foundation/semantic roles及派生CSS；`packages/ui/src/styles/components.css`是组件使用；没有新token副本 |
| `workbench/src/experience/experience.css`、`workbench/src/service-feedback/product.css`；local `focused.css` | 应用Block的局部语义布局/样式，引用canonical tokens；不是新的UI库 |
| `lucide-react`各实际调用处 | Layers/Search/ArrowLeft/RefreshCw等图标slot；既有图标家族，不新绘或栅格化 |
| `workbench/prototype/src/ui.tsx#EvidencePreview`及`prototype/src/styles.css` | 代码绘制Reading Room演示图原件；明确重建示意，不当真实采集。Context同源fixture的确定PNG由合同owner从此建立/记录来源 |
| `uiux/systems/product/assets/reader-fixture.png` | 既有catalogue阅读示例原件，只是scene展示资源；不替代Context八条同源fixture或生产图片 |

public业务parts保持原owner：local `packages/page/src/feedback-ui/features/current-files/FileDiscussion.tsx`与`sharing/Workspace.tsx/ReviewEditor.tsx/ShareComposer.tsx/FixedReader.tsx`；local历史`feedback-ui/features/history-reading/FeedbackHistoryWorkspace.tsx`；service Native `inspection-ui/workspace/react/experience/investigation.tsx`及`react/authenticated-history/workspace.tsx`。设计系统不得复制这些实现或把provider/service移入UI目录。

## 宽窄、滚动、披露与返回

| 组合 | 宽屏与scroll owner | 窄屏及continuity |
| --- | --- | --- |
| 公共壳/任务页 | shell占容器，header/footer固定，任务取剩余高度；主导航独立 | 菜单本地Dialog，关闭回trigger；task heading与主动作保留 |
| 总览/连接 | 任务页面滚动；Overview主辅列，Connections事实grid | 单列同页滚动，无伪造折叠业务状态；长身份换行 |
| 反馈/文件 | 队列/主体/证据，主体阅读滚动，editor固定；evidence自己的reader | canonical窄队列/证据Dialog；同主体、draft、选中材料保留；关闭回trigger，文件可回明确Source/path |
| Context/资源/恢复/local历史 | `ListDetail panels`双持久槽；directory rows与reader body各局部滚动 | list/detail受控pane；返回按钮可见、同selection/lane、focus回原行；Context原反馈返回有显式relation |
| Native/认证历史 | canonical public workspaces拥有内部scroll/窄屏披露；当前Document身份在上方 | 当前session/target不被别的样本替代；public组件返回，不伪造中间预览 |

这些规则复用现有实现与已接受的密度适配，不表示所有Block已做同数据像素比较。新增source映射不需要移动组件文件；后续需要独立提取的内联区域应由拥有实际代码的coder完成，不能靠文档符号声称已实现。

## Context同fixture首闭环

协作边界：vune拥有native投影、view props、`context-fixture.ts`、`context-mock.ts`的construction/reset；zelamo拥有`ContextBrowser/ContextReading`实际消费/纯展示提取、`workbench/context-preview`宿主及操作自检；tipi拥有隔离`ContextReference.tsx`、配对config和专业判断。lope消费此文形成正式Sitemap，不代替设计对照。

参考保留6198实例与原始资料；新pair仅在隔离6210的`/reference`与`/candidate`，两侧用同一版本fixture，原型source/element state纠正同步两侧。query只准备UI状态：`context`、native `lane`、`pane=list|detail`、`image=open`、`q`。默认首条visual；宽1440×1000，窄390×844，必要时320×844；保留directory/reader/reading及父Layout几何，图像Dialog另观。

当前基线`workbench-context-native-v2`实际经owned Mock的list/read供给双方，初始fixture深相同、PNG字节一致、generation reset及原resource/lane调用留有 [最终运行证据](../../../workbench/context-preview/evidence/final/runtime.json)。工具报告只作declared-match，不把声明当已验证供给。

最终 [Context专业记录](../../evidence/contexts-native-v2-review-20261116.md)接受本轮canonical呈现和三项集中修正：目录两行保留类型/侧面数、ObjectHeader去重保留focus及双返回、workspace图像释放通用附件高度上限。14状态完整配对分保留的 [六wide报告](../../evidence/contexts-native-v2-refined-20261116/index.html) 和 [剩余八状态报告](../../evidence/contexts-native-v2-remaining-20261116/index.html)；前者总体incomplete（后八中断），后者完整review/exit2，没有合并伪绿。专业接受与CLI review分别记录；结构native JSON与原型树不等价，320宽tab条需局部横滚，不称六项默认同时可见。

新隔离入口为`http://192.168.2.178:6210/reference` / `/candidate`，运行、query与reset见 [preview说明](../../../workbench/context-preview/README.md)。既有UIUX catalogue增补实际`context-actual/context-summary/context-missing`，复用正式ContextBrowser及同Mock；九项场景操作见 [观察结果](../../evidence/contexts-native-v2-catalogue-20261116-completed/observations.json)。22项preview操作、受影响类型及隔离构建由zelamo完成，UIUX check/authoring types由tipi完成。旧实例与全部原件保留，其他八入口不扩展为同数据比较或生产全部迁移结论。

## Feedback完整流程同源实现批次

本批按 [Feedback Delivery](../../../.controller/workbench-redesign/feedback-flow.delivery.md)落实真实已存在的会话模型和整条工作链，不把旧单评论原型当领域合同。下表沿本文件稳定ID补本批实际边界，包含默认隐藏区域；正式Sitemap仍由lope拥有。主要使用者在当前Space中选择会话/Annotation、阅读原要求和材料、保存回复、报告处理并独立人工复核，异常只核对原请求。

| 组合/稳定设计身份 | 实际具名source与parts | 权威、状态及返回 |
| --- | --- | --- |
| L `feedback-workspace` | `layouts/FeedbackLayout.tsx#FeedbackLayout`或`ResourceLayout` → canonical `WorkspaceLayout`；toolbar/queue/subject/evidence | 290px队列、弹性主体、286px材料；窄队列局部横向选择，材料本地Dialog，同一reader挂载；shell/TaskPage沿原实现 |
| B `feedback-filters` / `feedback-queue` | `FeedbackFilters`、`AnnotationList` / `ConversationList`；集合Select、SearchField、状态Select、Create、QueueItem、分页、coverage | 会话摘要与独立评论索引分别读取；搜索只作用于已载入摘要，换集合不改领域身份；Context返回保collection/filter/page |
| B `feedback-conversation` | `ConversationWorkspace` → `ConversationHeader`；位于SubjectLayout header、原Annotation对象头之前；会话title、progress、Append、Field/Select有序成员 | native Review不是Annotation；position与不可读取成员保留，显式未确认成员不fallback；选中评论仍经readFeedback读取 |
| B `feedback-subject` / `feedback-reading` | `FeedbackSubject`、`FeedbackReading`；K `feedback-discussion`由`FeedbackDiscussion`拥有；原Annotation header/RecordContent、reply attribution、Coverage、处理事实 | 只读可阅读与比较；原要求、处理声明、人工核对分别呈现；未完整读取不当无回复；discussion以Component marker观察，不另立同名B |
| B `feedback-reply` | `FeedbackComposer`；canonical ReplyComposer、`feedback-operation-results` parts → `FeedbackEditor.tsx#OriginalResult` | `FeedbackDetail.tsx#useFeedbackDetailController`统一拥有原editor/read/reply/status/lookup编排；按namespace/Space/Annotation分区，Context往返和Dialog关闭保draft；unknown冻结输入只查原回执；operation-results是原reply/status结果parts，以Component marker观察，不另立B |
| B `feedback-evidence` / `feedback-response-materials` | `FeedbackEvidence`、`ResponseMaterials/ResponseEvidence`；Context/附件切换、原引用Select、ContextReading、Attachment | Annotation与每条Response分别拥有材料；Context链接保原Annotation为return subject，resource read仍归原Response；缺项不按名字猜关联 |
| B `feedback-create-dialog` | `FeedbackCreate` → `AdmittedCreate`；conversation/comment选择器、CommentMaterials、SubmissionResult | 新会话/显式追加、多个会话与逐条独立评论；关闭保全部原输入、上传与结果；partial/unknown不允许重发，只有原lookup |
| K `feedback-context-selector` / `feedback-attachment` | `FeedbackEvidence`中已知Context selector与附件原字节读取 | 去材料页保原会话/Annotation/collection/filter/page与draft；Context目录/rail侧面按source namespace共享UI记忆，不混入业务请求 |
| B `feedback-handling-dialog` / K `feedback-basis-comparison` | `HandlingPanel` → `BasisComparison`；原basis、处理说明、author/explanation、独立勾选、step results/lookup | observe/compare不赋予写权；report/confirm/reopen沿native当前动作；普通status不同于人工事实，partial逐步效果与unknown原输入保留 |
| B `feedback-more-dialog` / K `feedback-status-editor` | `FeedbackMoreActions`；status Select、原请求历史/身份details | 不绕过原controller守卫；有能力才写status，不生成伪造处理声明 |
| 已有recovery页面/原请求返回 | `ServiceRecovery`与`recovery`原draft/results owner；原请求列表、receipt lookup、显式返回 | UI return view不写进业务input；关闭副本、未知写入、partial逐项结果均按原native含义，不能自动重发 |

service路径均相对`workbench/src/service-feedback/`。本批不要求为了名字移动现有文件；private具名Block仍可在其owner模块内。canonical仅新增WorkspaceLayout/TaskPage的`data-ui-layout`与SubjectLayout的`data-ui-block`观察透传，不加wrapper或更改布局/事件；业务markers由coder落在其真实根。

### 同源参考与可操作组合

合同与fixture位于`feedback/feedback-view.contract.ts`、`feedback-fixture.ts`、`feedback-mock.ts`，由vune拥有；基线`workbench-feedback-native-v2`，Space沿`reading-room-prototype`，首Annotation`comments/FB-0248.yaml`，首会话`reviews/reading-experience.yaml`明确组织原前三条，另外五条仍是独立Annotation。Context引用精确消费原native-v2 fixture，材料归属不从相似标题推断。

tipi拥有`workbench/feedback-preview/FeedbackReference.tsx`及局部CSS：独立的原型派生队列、对象头、问题正文、讨论及会话扩展；与candidate共享已接受canonical Layout/控制器/Context读者及真实Create/Handling/More披露。共享部分是明确的同实现消费证据，不伪装成独立像素参照。Reference无业务状态机、领域写入算法或第二组样本，读写效果均经同owned native client和原controller；新会话头是native模型扩展，旧6198不变。

coder拥有`workbench/feedback-preview`宿主：6212 controlled `/reference`及`/candidate`均在完整WorkbenchFrame/同provider内，6211接自有新根的真实服务。query只准备本地披露和开发场景；原feedback hash仍由真实navigation拥有。UIUX既有workspace增`feedback-flow`入口，iframe消费同6212实际全工作台，避免再造与产品路由互相干扰的scene工作区。旧primitive board明确保留其范围。

整批reference、组成、共享观察透传、flow入口和配对config形成后，再集中做type/运行/读图与必要修正；主要专业问题为1440/390下会话上下文、原主体/讨论、固定draft与材料的有效密度，以及创建/处理/更多/原回执的局部披露和Context往返连续性。本owner已完成13状态配对读图及真实e构建最终390处理披露复核；[最终专业报告](../../evidence/feedback-native-v2-review-20261116.md)接受本批整页、披露和Context连续性，保留工具review、前四状态报告总体incomplete及后九状态完整review。canonical Dialog长说明/关闭按钮修正已操作验证焦点返回。实际6211、受控6212及UIUX6196沿原实例；原Context6210当前未监听。接受范围、窄屏局部滚动/长选项截断、真实provider缺项及窗口内草稿边界见报告，不扩展为全站再次接受。

## 源码版本：`source-builds`

服务版 `App.tsx#WorkspaceContent` 将当前准入和范围供给 [ProductSourceBuilds](../../../workbench/src/product/application/source-builds.tsx)。公共壳与任务标题保持原布局；`source-build-catalogue` 组合项目标识、`source-build-search`、`source-build-table`、分页及真实读状态。反馈中缺少构建映射时可直达同项目版本；本机配置模式不注册此入口。[业务设计与合同](../../../.docs/designs/object-inspection/source-locations.md#workbench源码版本)定义状态与发布边界。

## 原型母体新UI工程化批次

本批按[prototype-ui Delivery](../../../.controller/workbench-redesign/prototype-ui.delivery.md)重新落实原型呈现，不能用前批旧UI的同源接受替代。三方home为`workbench/src/product`：tipi拥有presentation、vune拥有model、zelamo拥有application/entry/host。没有第二套仅供比较的参考组件；演示与正式供给共同消费下表实际export。样式从原型完整提取并作用域化，保留原来的几何、tokens、断点与canonical基础控件，避免旧service.css高层布局介入。

| 页面/区域 | 新实际呈现source（相对workbench/src/product/presentation） | parts/组装输入 |
| --- | --- | --- |
| 共享壳/导航 | `frame.tsx#ProductFrame` | sidebar/workspace-identity/command/topbar/breadcrumb/main/statusbar；窄屏以原生 Dialog 组合相同导航组，关闭回触发器；identity、navigationHref、counts、status、overlays来自application |
| Feedback工作区 | `feedback.tsx#FeedbackLayout/FeedbackToolbar/FeedbackQueue` | toolbar、queue、subject、reading、composer、evidence、dialogs；queue不承诺未获SDK保证的排序 |
| Feedback队列/主体/讨论 | `native-blocks.tsx#FeedbackQueueItem/FeedbackSubjectBlock/FeedbackBodyBlock`；`feedback.tsx#FeedbackDiscussion/FeedbackComment` | 原生view保原address/author/时间/status/正文/显式材料缺项；固定composer由原controller控制 |
| Feedback会话/披露 | `actions.tsx#ConversationContext/HandlingDialog/CreateFeedbackDialog/MoreFeedbackDialog/ReplyResult`；`feedback.tsx#FeedbackEvidence` | 紧凑会话上下文/有序成员、basis/声明/人工意图/原回执/逐项结果；1270以下证据native Dialog |
| Context目录/阅读 | `contexts.tsx#ContextLayout/ContextDirectory/ContextReader/CodeReading`；`native-blocks.tsx#ContextDirectoryItem` | 原resource/lane、六侧面、metadata、内容、显式返回；不从反馈数组推导目录 |
| Overview | `pages.tsx#OverviewLayout/StatPanel/AttentionRow/WorkPath/ConnectionSummary` | 原型stats/attention/connections/workflow/recent；计数限定真实读取覆盖 |
| Files | `pages.tsx#FilesLayout/FileDirectory/FileRow/FileReader` | source/tree/search、原文textarea/review、固定保存/交接、关联evidence；保存许可/冲突仍归controller |
| History | `pages.tsx#HistoryLayout/HistoryRow/HistoryReader` | 原来源/版本/列表/只读结论/原依据，不以当前数据代替 |
| Recovery | `pages.tsx#RecoveryLayout/RecoveryReader/ReceiptResult` | 原请求目录、冻结输入、独立结果、lookup/显式返回，不重发 |
| Resources | `pages.tsx#ResourcesLayout/ResourceRow/ResourceReader/ResourceMethod` | 紧凑关系、目录、职责/身份/方法/边界/source |
| Connections | `pages.tsx#ConnectionsLayout/SourcePermission/ProviderBoundary` | HTTP、Native、Source、access分别准入/配置；不存在provider不显示模拟成功 |

[呈现设计/使用边界](../../../workbench/src/product/presentation/presentation.design.md)记录原型原图的宽窄观察和具体props/slots。新UI仍在真实装配，本节实际文件成立不等于九入口专业接受；候选与同源数据到位后记录新报告，不重做无关领域规则或启动旧实例。

本批最终已完成正式6215实际组装的九入口宽窄专业读图、四Feedback披露操作及集中修正；[新UI最终专业报告](../../evidence/prototype-ui-review-20261116.md)接受声明的原型母体呈现和真实能力边界。最后仅复读390 Feedback/Resources，保留chip边缘7px几何差异、Context review和未配置provider；正式Sitemap仍由lope按本批真实render消费source，既有文档中的“待组装”是形成阶段记录，不替代该最终结论。
