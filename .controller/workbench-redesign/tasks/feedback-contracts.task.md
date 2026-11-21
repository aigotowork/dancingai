---
schema: task
status: completed
agent: workbench-uiux-contract-vune
description: 为完整Feedback流程提供原生派生view合同、同源fixture与可reset Mock，并对接实际consumer。
---

贡献与范围见[Feedback完整流程交付](../feedback-flow.delivery.md)。延续domain-contracts专业绑定，与tipi/zelamo直接约定模块边界，不再派agent。复用统一反馈模型、公开FeedbackClient、原生schema及既有Context供给，不能复制DTO、业务状态机、operation注册表或新造持久API。

拥有必要的Feedback view-contract/fixture/Mock新模块和`workbench/.docs/domain-model.md`对应增量。优先交付coder可import的原生派生本地port/props，再完成确定供给；模型边界/合同精确形状由你决定。覆盖会话有序评论、独立Annotation及Response材料归属、新建/追加多评论、权限/缺项、reply/handling/review与原request lookup语义。fixture要与Context资源和范围实际相连，不只名字相同。

提供可构造、调用记录、reset/lifetime明确的typed Mock，供参考与实际组件共用；只模拟原生支持操作与结果，真实持久效果由coder的独立服务集成证明。集中执行新增合同/供给必要检查；不重跑已有48lane/全套原生业务检查。与coder直接核对实际消费和有限真实调用记录，不以baseline声明冒充供给。

完成时更新当前模型及本Task，交付声明/constructor/fixtures/reset与消费证明、原生兼容性和模拟限度；不接管现有Feedback编排、真实服务生命周期或设计判断。

## 已交付供给与实际消费

- 原生边界：[feedback-view.contract.ts](../../../workbench/src/service-feedback/feedback/feedback-view.contract.ts)直接借完整`FeedbackClient`/`ServiceAdmission`。`FeedbackSubjectViewProps/FeedbackReadingViewProps/FeedbackComposerViewProps/ConversationHeaderViewProps`已分别由原FeedbackSubject、FeedbackReading、FeedbackComposer、ConversationHeader实际消费；Reading discussion及Header select/append slot已与zelamo直接约定并落盘。未修改其既有编排。
- 构造/样本：[createFeedbackFixture](../../../workbench/src/service-feedback/feedback/feedback-fixture.ts)、[createFeedbackMock](../../../workbench/src/service-feedback/feedback/feedback-mock.ts)。基线`workbench-feedback-native-v2`，八条原意见、一组显式Review（首三条）、两条原Response、一份归原Response的Resource、原Context-v2八个精确引用。v2将native target纠正为真实provider的directory `.`，公共URL仍在feedbackService.target；补原回复时间与next_reply，不改变原型可见业务资料。
- 可直接使用`createFeedbackMock({scenario?})`，返回`admission/client/fixture/calls/scenario/reset/dispose`。`FEEDBACK_MOCK_SCENARIOS`供host唯一typed枚举；default/readonly/missing/unknown/partial/refused语义见[领域模型](../../../workbench/.docs/domain-model.md#feedback-完整流程原生-view-边界同源供给与真实-seed)。factory内native write lane串行整次操作；reset中止旧signal、递增generation与namespace、清调用/效果并恢复seed；dispose后不可reset。
- 领域复用：普通状态由`FeedbackAnnotationState`、会话追加/progress由`FeedbackConversation`、批次effects由`FeedbackSubmission`、回复祖先/计数由公开`discussionRoot/nextReplyNumber`、报告/人工复核及basis比较由公开`composeCurrentFeedbackDecisions`。没有复制handling状态机、DTO registry、持久API或page fake CRUD。输入/输出经原native schema，JSON差异经`jsonSchema.parse`转换，无unchecked cast。
- 真实seed：[createFeedbackPreviewSubmission](../../../workbench/src/service-feedback/feedback/feedback-fixture.ts)仅投影八条原标题/正文/target，材料仅收caller实际传入。submit原生结构使首三条一组、余五条各单评论Review；新生产状态全open、署名由provider actor供给，原型status/处理历史未冒充真实事实。
- 消费：[受控完整工作台](../../../workbench/feedback-preview/main.tsx)用`AdmittedServiceProvider → ServiceShell`；[reference](../../../workbench/feedback-preview/FeedbackReference.tsx)用同一native source；[真实host](../../../workbench/feedback-preview/server.mjs)import同一seed函数，导入实际DOM/PNG再submit，由另一client独立回读。生产UI不import Mock/fixture。

## 集中检查

`node workbench/src/service-feedback/feedback/feedback-mock.check.mjs`通过11组有限边界断言：八意见/显式ordered Review/原Context；Response原owner字节；普通reply/status独立；native report→confirm→reopen、processing guard/stale basis；多评论新建/追加与bytes/resource步骤、同ID原输入观察与变更拒绝；readonly/refused；unknown原lookup并使用实际`recoverMutation/recoverHandling/recoverSubmission`；partial已存字节/说明与未变status、不重放；missing成员/材料、scope/unsupported；factory/reset/abort/dispose；真实seed投影。补查native回复sequence使旧basis可识别变化，改变Context summary明确拒绝。runner只建并删除自己mkdtemp的`.feedback-contract-check-*`，不写shared dist。

类型检查以独立临时tsconfig继承`workbench/tsconfig.current.json`（strict、skipLibCheck:false、vite/client+node），files仅本批contract/fixture/mock/check四入口，`pnpm exec tsc -p <owned-temp>/tsconfig.json --noEmit`退出0。第一轮149处领域JsonValue差异、canonicalJson输入的Context catchall unknown已由native schema边界修复；最终不保留cast。旧Context48lane和原生全套未重跑。

实际consumer已静态核对四个props imports、host constructor/native calls及real seed input调用。coder受控13组已通过（首轮10组、两组locator修正、Recovery单组修正），专业视觉与真实provider效果仍分别由design/coder承担；本Task只读其有限调用记录，不将Mock检查代替UI或生产证明。保留6196/6198/6199/6202/6210及全部原数据、`.local`、私有恢复文件和shared outputs。

## 最终消费核对与限度

[最终同源快照](../../../workbench/feedback-preview/evidence/final-supply/supply.json)已只读核对：candidate/reference均为native-v2、八Annotation，同一原native methods/input和`contexts/CTX-0086` visual；两侧factory相互独立。四props实际消费与source generation隔离已落盘；coder最终完整preview strict tsc退出0，正式current严格入口和隔离4872模块browser closure亦通过（`/tmp/zelamo-feedback-current-20261116-c`），生产闭包不含Mock/fixture。

真实服务已在6211运行（PID1888970），仅属于coder自有新files provider。只读核对其保留的`/tmp/workbench-feedback-real-state.json`：seed原输入6组[3,1,1,1,1,1]包含8原标题/正文，30个bytes/resource/annotation/conversation步骤全saved；原8 Annotation/6 Review地址保留。另一真实client回读首Review positions[0,1,2]，原Annotation status=open、author=真实actor“独立预览用户”，feedbackService.contextRefs精确等于已导入自有DOM/PNG的Context reference，Attachment为原owner的actual-page.png Resource且complete=true。没有调用或改动用户既有实例。真实UI后续reply/handling/人工复核的完整链与专业宽窄视觉验收由coder/design任务继续；本Task的实际供给/constructor/接口/有限真实seed消费已完成，不把未结束的整批Delivery标为完成。

后续真实UI消费补记：只读核对coder最终[real/runtime.json](../../../workbench/feedback-preview/evidence/real/runtime.json)，当前自有PID1957442/root `/tmp/workbench-feedback-real-NDfc7c`，原seed根与失败记录保留。四个原Feedback回读scope均为feedback-flow-real/feedback-flow/原Annotation，status依次open→addressed→resolved→open，Response数1→2→3→3，普通setStatus未制造处理记录；processing/verification保留原reply_to/thread，confirm basis精确指向原processing和原Annotation，声明署名不同（不等同于认证actor隔离）。原Annotation Context reference始终精确一致，PNG资源归属与complete保持。append读回有序5成员、新建读回2成员，四条新增Annotation均独立open。请求记录仅六个唯一UI写ID，含seed共七份lookup均found；handling/submission原回执逐一匹配完整literal input和server/space，普通mutation匹配原server/space/feedback。58个自有provider文件、零pageerror。核对仅读取既存证据，未启动host、重发写入或重跑UI；不扩展为专业视觉接收。
