# 以原型为母体的 Workbench 工程化评估

2026-11-16 · zelamo · 响应lope #36264。此轮只读调查及迁移设计，未修改应用源码、构建输出、运行实例或数据。CBM `list_projects`因daemon 30秒连接失败，结论依据下列当前源码，不作完整静态图覆盖声明。

## 路线与首个交付

直接从`workbench/prototype/src`的Frame、页面布局、Block、排版与响应式规则建立新应用。把真实准入/SDK和已有可靠业务控制器接到这些Block；不把旧`ServiceShell`/`FeedbackLayout`塞进原型Frame，不以旧页面换皮代替迁移。原型继续作为独立设计基准；新增工程入口保持与其可逐块比较。

建议首个可交付垂直切片为**“在原型Workbench中读取一条真实反馈 → 阅读显式关联的Context/原附件 → 返回原反馈 → 回复一次 → 核对原回执”**，同时交付独立Context目录和六侧面reader。它包含新Frame、反馈队列/主体/固定回复、证据披露、材料目录/reader以及一个真实写入与恢复动作，足以验证空间结构和领域边界。该切片不是宣称九入口全部迁完；新建/追加批次、处理声明/人工决策属于下一切片，未迁移的动作不得显示模拟成功。

首切片必须正确读取原Review会话及有序Annotation成员（包括独立评论），不把所有反馈强制压成一个原型数组。当前模型已要求的会话身份/进度可置于原型主体的紧凑上下文条，由设计owner决定具体编排；不复用旧大块header改变原型主体几何。

## 原型UI → 真实边界 → 复用能力

| 新UI起点（实际源码） | 真实接入/需要替换 | 旧能力的复用与抽离 |
| --- | --- | --- |
| `prototype/src/main.tsx#WorkbenchFrame`：sidebar/topbar/breadcrumb/main/statusbar、快捷导航、移动导航 | server/actor/space、连接状态和导航来自真实准入；去掉Reading Room固定身份、模拟计数、reset/reconcile业务效果 | `service-feedback/admission.tsx`的bootstrap、discovery、generation/AbortSignal、撤销与重新准入；将控制器从连接对话框JSX抽离。新连接Block使用原型布局，不能整个挂旧Boundary对话框充当已迁UI |
| `prototype/src/feedback.tsx#FeedbackWorkspace/FeedbackQueue`：标题、筛选、列表和工作区关系 | `listConversations`/`readConversation`与`listFeedback`/`readFeedback`；展示分页/complete/不可用事实，搜索仅覆盖已载入范围 | `FeedbackList.tsx`、`conversations/ConversationList.tsx`提取读取/选择投影；复用Page公共`selectFeedbackSummaries`、`feedbackTitle`、状态label。不复用旧QueueItem/ResourceLayout作为新布局 |
| `FeedbackDetail`主体、讨论tab、固定回复区域 | 保留Annotation原address、target、author/time、原Discussion；无可信tags/作者缩写时不补样本数据 | `FeedbackDetail.tsx#useFeedbackDetailController`已经拥有read/reply/status/lookup与冻结请求，但文件混有旧Layout/JSX，先移出该hook和editor状态类型；新Block消费其效果，保持原型DOM组织 |
| `EvidenceDisclosure`与`ui.tsx#EvidencePreview/RelationLink` | `metadata.feedbackService.contextRefs`与`readResources`/`readAttachment`；显示真实原图和缺失事实。原型重建示意图只在reference使用 | `feedback/FeedbackEvidence.tsx#feedbackReferences`是显式关系解码，可抽纯函数；Attachment读取/blob URL生命周期可抽hook。不要直接嵌入整个旧FeedbackEvidence布局 |
| `resources.tsx#ContextCatalogueLayout/ContextDirectory/ContextReader` | 独立`listContexts`/`readContext`及六lane，resourceAddress是身份；不要从Feedback数组推导目录/侧面数量/返回关系 | 复用`contexts/context-view.contract.ts`已有SDK别名、`view-memory.ts`身份分区与`ContextBrowser`读取逻辑；拆出目录controller、lane controller、原内容渲染。新reader以原型tabs/metadata/滚动结构组装，不沿用旧Panel/ObjectHeader外观 |
| `ui.tsx#PageHeading/Panel/SearchField/Status/Fact`及`styles.css` | 原型局部组件本身就是新应用UI起点；基础Button/IconButton/Dialog已消费`packages/ui`，继续保留 | 从当前canonical控件和token按需组合，不一轮把原型所有局部组件换成旧UI高层组合。Status改为接原生/custom状态的展示投影，原型三状态union不成为业务约束 |
| `FeedbackDetail`处理弹层/`CreateFeedback`（后续切片） | `observeDecision`→`compareDecision`→`reportHandling/decideHandling`；`submitFeedback`多会话/多评论和附件引用 | `handling/HandlingPanel.tsx`尚混合领域交互与UI，要先抽basis/compare/frozen attempt控制器；`FeedbackCreate.tsx`同理。复用`conversations/drafts.ts#submissionInput/validSubmission/submissionState`及原生合同，不移植setItems/update模拟写入 |
| 全局自用工具 | 仍走公开`dancingAI()`/`DancingAI`，独立host projectId与Runtime一致；canonical浮层不变成第二检查器 | 已交付SelfInspection的本Document endpoint/本地模式规则可复用；原型自用工具projectId与Workbench host不同，不能直接带入其固定service/数据目录 |

这里的“抽离旧能力”主要是**Workbench应用控制层**，不是另造领域服务。原生业务规则与数据合同继续归`@dancingai/api/feedback`、`@dancingai/feedback/model`及`inspection-contracts/context`；页面不新建Feedback DTO或复制SDK方法注册表。新UI必要props为展示输入/回调，原生类型用SDK导出或ReturnType派生。

## 建议目录及迁移批次

在`workbench/src`内建立原型来源的新组织；不新增package/install，不让正式产物运行依赖`prototype/src/model.ts`样本。

```text
workbench/src/
  application/               # admission/bootstrap、路由与作用域、应用生命周期
  workflows/
    feedback/                # 读取/回复/原请求、后续handling/submission控制器
    contexts/                # catalogue/lane读取与身份分区
  screens/
    frame/                   # 从prototype Frame及CSS迁入的真实应用Frame
    feedback/                # 原型Feedback layout与queue/subject/discussion/composer/evidence Blocks
    contexts/                # 原型Context layout/directory/reader与lane内容
```

这是目标责任示意，实施前按实际移出模块收敛文件；不为每个小函数造文件。旧源码保留到新消费者可用及引用闭包确认后再有界删除。

1. **建立原型母体与真实只读链（首切片内部批次A）**：迁入Frame/局部UI/CSS，先保留DOM层级/空间分配；抽准入与读控制器；路由沿原`navigation.ts`保持完整mount与space/conversation/feedback/resource/fromFeedback语义。接真实队列、主体、显式材料关系及Context六侧面，已知失败/缺失/部分读取均显示原结果。不能把这一步标为完整首切片已交付。
2. **完成回复与原请求恢复（首切片批次B）**：移出`useFeedbackDetailController`和原editor记忆，接原型固定回复与恢复披露；成功只依SDK原回执，未知冻结原输入仅lookup。首切片在真实一次回复、独立SDK读回、返回草稿/选择保留后接收。
3. **完成反馈业务深度（次切片）**：抽Handling/submission控制器，按原型本地披露实现报告/人工确认/继续处理、普通状态、多评论新建/追加、原附件与Context引用。原Review与Annotation身份及顺序保持，普通status不能替代人工决策。完成后才称Feedback完整迁移。
4. **其余页面**：以相同方式迁Overview/Resources/Connections/Recovery；在线检查复用真实Native准入及公开Page；Files/History来自`workbench/local`真实source/client。各入口不能将service模式没有的本机能力画成可用。首切片可路由到明确旧入口继续未迁任务，但旧页面不嵌进新Frame冒称迁完。
5. **入口切换/旧展示清退**：新生产入口、service/local构建与host资产选择齐全才切正式交付；保留旧深链到新路由的确定性解析。先确认引用再删旧展示CSS/Layout，不能动领域包、历史reader或运行数据。

## 风险与决策

- **样本模型失真**：原型`Feedback`含单个context、三状态、report/verified；真实Annotation可多引用、任意状态且处理声明/人工决策有独立证据。只取样本UI结构，不把模型扩写成第二合同；真实数据长地址/缺项由设计owner决定截断与披露，不回退假短ID。
- **会话结构差异**：原型单评论列表与当前会话默认队列不同。保留原型列表密度/主体分区，同时明确“会话/独立评论”集合及成员选择。原型没有的领域事实需要小范围设计决定，不授权照搬旧布局。
- **控制器与JSX耦合**：admission、Handling、Create仍引用旧Dialog/布局，直接import旧组件会把旧UI带回。先抽控制器再绑定新Block；原native input/output与请求恢复规则不改。
- **状态与准入隔离**：draft/attempt key沿namespace+space+address；endpoint/actor变更撤销旧generation并abort。拒绝异步旧结果覆盖新选择，不将撤销视图的草稿复制到新endpoint。
- **样式回退**：不同时加载`prototype/styles.css`与旧`product.css/service.css/experience.css`影响同一新页面；把原型样式搬入新Frame作用域，保留canonical基础控件。以原型当前DOM几何为基准，而非“都用了packages/ui”即视作还原。
- **权限与保存事实**：discovery capabilities决定动作，未提供Context lane明确不可用；unknown/partial/not-found不可折叠saved，lookup不重发。首切片不暴露未迁移的模拟新建/确认动作。
- **自用浮层视觉**：当前真实自反馈已记录顶栏工具条遮挡及390环与保存回复右缘重叠。迁移前可记录为独立公共placement问题，不把新Frame接入自检等同其视觉已解决；由设计owner判断与公共Page协调。
- **运行资产**：6211/6213均为固定真实产物及独立数据；6198是原型参考运行资产。迁移新预览另选空闲端口/独立产物及数据，不覆盖它们，不重置现有request/seed。

## 有界验收

先锁定reference原型、typed native Mock和真实服务三条来源：同一新UI消费原生Mock与真实SDK，reference原型只作视觉基准；不把原型数组/示意截图带入正式闭包。沿用现有`feedback/feedback-mock.ts`、`contexts/context-mock.ts`已验证fixture及场景，按迁移必需能力补owner供给，不重做业务样本。

首切片针对同组代表数据在1440×1000和390×844做Frame、反馈工作区、Context目录/reader的**区域几何/截图**对照；设计owner直接判断密度、主次、滚动/固定回复、drawer返回与焦点。真实长正文/URL、多材料、未保存source/state必须纳入，不能用空屏相似度代替。

行为验证限于本次承诺：队列选择及会话原顺序→原正文→显式Context引用/独立目录→六侧面available/unavailable→原图bytes→返回原反馈；一次真实回复及fresh SDK读回；受控unknown后只lookup同request、草稿保留；只读无写、切scope撤销、hash/back与390焦点/选择保留。代码抽离改变哪条保证才补相应有意义回归，不重跑已交付所有suite。生产构建检查新入口不包含prototype fixture/model和旧页面布局，已有原深链可访问；静态/浏览器证据明确区分Mock、真实保存和视觉判断。

本轮结果是可执行的切片设计与边界评估，尚未实施迁移，也未声称新UI的行为或视觉验收通过。
