---
schema: task
status: completed
agent: workbench-uiux-contract-vune
description: 为原型工程化新UI提供原生领域类型、SDK/client映射与真实可消费的数据边界。
---

本任务贡献与完成边界见[新UI交付](../prototype-ui.delivery.md)。当前用户授权明确，三位各自直接执行，不子委派。

沿`.docs/designs/unified-feedback.md`和workbench当前领域模型，建立原型呈现到真实会话/独立意见/回复/资源/Context等的集中映射。优先Feedback↔Context完整路径，继续九入口实际provider输入/结果与能力。复用既有native contract/FeedbackClient/Context/Source/History/Recovery/Native，不以原型简单Feedback数组替代真实对象。和tipi/zelamo直接确定纯呈现props、状态/动作和owned files（建议`workbench/src/product/model`及既有模型文档）。不改两位的页面/CSS，不新建通用wrapper框架。

已有hooks/controller准入/草稿/unknown恢复可以抽出复用，合同应支持其真实状态；一份页面表示对应原生结果的投影，不能再维护并行领域状态。补充必要同源样本供设计对照，真实数据不假装样本固定数量；未配置能力与已拒绝区分。交付实际类型/映射及调用输入说明，尽早释放coder可消费边界，其余页继续并行补全。只运行有意义受影响类型/供给检查，既有业务规则不重复全套。

## 当前已释放的可消费边界

三方已锁`workbench/src/product`：tipi独占presentation、vune独占model、zelamo独占application/entry/host/build与原controller抽离。已直接通知双方首批接口并核对其props；原型`settings`统一为正式`connections`，Context lane收窄为native union，“最近更新”改成本次载入顺序，防止创造未承诺的排序事实。

[model/index.ts](../../../workbench/src/product/model/index.ts)已实际落盘，逐入口可import，不是文档型交付：

- feedback.ts：`feedbackQueueItem/feedbackSubjectView/feedbackDiscussionView/feedbackMaterialsView/conversationView/feedbackAttachmentInput`；原FeedbackClient results保留source，Review/Annotation/Response身份和owned materials分别成立。custom status显示原值，不以普通status制造人的核对记录；缺失explicit selection不替换。
- contexts.ts：`contextItemView/contextDirectoryView/contextReadingView/contextReadInput`；精确reference/lane/page/time/gaps保持，错误/未读/available/unavailable/not-found分别呈现，不复用错资源或错lane的旧read。
- workspace.ts：`frameIdentity/serviceProviderBoundaries/localProviderBoundaries`；九入口分别保留unconfigured/select-scope/requires-admission/denied/error/available。Native、HTTP Space、local Source准入不同，不因SDK有方法或原型有页面而显示provider可用。
- operations.ts：原mutation/handling/submission/lookup/SourceSave结果的呈现提示，returned不冒充saved，partial/unknown冻结提示不改变旧controller规则，原恢复validators仍核对完整input/scope。无新增请求派发或业务状态机。
- overview.ts：本次已载入计数/attention/retained；custom/absent status和complete保留，addressed不是人工复核总数，无虚假全局计数。
- retained.ts/native.ts/clients.ts：原Source文本与版本、关闭History source/snapshot/kind/id/version/continuation、RuntimeSession project/session/connectedAt及AuthenticatedHistoryReader状态；SDK类型直接公开再导出，无wrapper client或operation registry。

模型已更新[domain-model](../../../workbench/.docs/domain-model.md#原型工程化新-ui-的集中-native-映射)。新model production入口不import prototype/model数组或Mock；设计供给继续使用已有native-v2 fixtures/Mock，不重复样本或业务suite。

首轮集中检查：`node workbench/src/product/model/check-types.mjs`继承当前strict/skipLibCheck:false类型设置退出0；`node workbench/src/product/model/projections.check.mjs`有限新增表示断言通过（原identity/custom status、missing ordered member、显式Context及Response owner、lane gaps/错结果隔离、provider denied、partial/unknown、Source权限/版本及History续页）。两runner只创建/清理自己mkdtemp输出，无shared dist或运行数据变更。client类型再导出补入后仅补受影响type检查，不扩跑既有业务规则。

实际consumer已静态确认：presentation/native-blocks消费FeedbackQueueItemView/FeedbackSubjectView/ContextItemView；presentation Frame/ContextReader借ProductArea/ContextLane；application/feedback消费五个native投影，contexts消费contextItemView。应用真实host/后续其余入口消费与有限provider记录继续由zelamo提供，owner只读核对，未把首切片当完整新UI完成。

## 最终合同交付与接收限度

完整生产类型出口`model/clients.ts`补入后重新执行同一bounded type命令仍退出0。新view映射所需的Feedback/Conversation/Response/Context、Source/History/Native、Overview/Recovery/连接能力九入口范围已整批存在并可导入。已核对实际presentation/native-blocks及application首批imports，无prototype业务模型进入生产model；设计owner确认两侧props与ContextLane/ProductArea一致。已有native-v2 fixture/Mock继续从原开发入口供给，不新造一份样本数组。

实际caller核对将三处修正直接回原owner：Context默认选择后不能用空字符串`??`挡住reader地址；listFeedback limit必须进入原filter；Response材料读取保持Response owner但Context返回保留原Annotation。这些属于应用接线，未改其owned文件，也未扩大新业务协议。完整九入口组装、有限真实写回、构建和专业对照继续在implementation/design Task，不由这份合同Task冒领；后续如发现映射实际缺陷按影响修复，不重复未变套件。

结果已通过agentx交付lope/tipi/zelamo；root依赖/运行实例/原请求/旧资料/shared dist保持，不新增agent。完整可消费合同贡献已完成。
