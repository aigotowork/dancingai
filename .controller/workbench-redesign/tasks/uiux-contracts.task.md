---
schema: task
status: completed
agent: workbench-uiux-contract-vune
description: 补齐九入口与原生接口/类型的对应，并供应Context view contracts和同源确定fixture/Mock。
---

贡献：将命名组件所需数据/回调落在可消费声明和真实来源，补足此前没有同数据重建基线的缺口。复用既有native声明和client，不创建第二业务协议/操作注册表。

拥有`workbench/.docs/domain-model.md`增量映射及必要的`workbench/src/service-feedback/contexts`内独立view-contract/Mock/fixture模块；与coder约定新文件名后编辑，避免其现有Context编排文件冲突。九入口需明确主体身份、实际caller、输入供给、结果/失败、原生声明与类型源；Context需可直接import的纯view props/local port、同prototype展示fixture、constructor/reset和必要六侧面读取。原型方便形状不是native领域模型，保留缺失/只读/未知语义，不伪造生产持久性。提供给coder实际消费的路径和必要类型/有限运行检查；更新本Task。只对新增保证验证。

## 本轮整批产物

- [domain-model](../../../workbench/.docs/domain-model.md#uiux-九入口实际-caller输入和结果类型) 补九入口主体、实际caller、native输入来源、输出/失败/续行与公共类型归属，记录当前会话/独立评论模型及local recovery GET无oRPC声明的边界。
- [纯view合同](../../../workbench/src/service-feedback/contexts/context-view.contract.ts) 提供native派生ContextClientPort/ContextSource、目录/阅读/reader/layout props、preview初始UI。与zelamo约定后落地，不改其ContextBrowser/Reading。
- [fixture](../../../workbench/src/service-feedback/contexts/context-fixture.ts) 唯一目录源为既有原型feedbackFixtures，保留八条顺序与展示annotation；[visual](../../../workbench/src/service-feedback/contexts/context-visual.fixture.ts) 保存旧6198重建示意PNG，未冒充真实截图。
- [Mock](../../../workbench/src/service-feedback/contexts/context-mock.ts) 提供createContextMock → client/generation/fixture/calls/reset与default/empty/partial/unavailable，仅原listContexts/readContext，完整native schema parse、独立factory/副本/明确scope拒绝，无第二生产协议或CRUD。

基线workbench-context-native-v2已与tipi/zelamo商定：native source仅位置；两个element记录无component source/state（4侧面，缺项unavailable）；新reference/candidate共用更正版fixture，6198与运行数据保留。初选contexts/CTX-0086 / visual，space=reading-room-prototype。

## 集中检查与消费

完整声明/Mock/fixture与九入口文档批次形成后集中检查；首轮发现summary字面量推宽、element snapshot缺必需text，按原native补齐后仅复跑受影响检查，均已通过。

- 严格TypeScript noEmit通过：`pnpm exec tsc --noEmit --strict --target ES2022 --module ESNext --moduleResolution Bundler --jsx react-jsx --esModuleInterop --skipLibCheck --lib ES2022,DOM,DOM.Iterable workbench/src/service-feedback/contexts/context-view.contract.ts workbench/src/service-feedback/contexts/context-fixture.ts workbench/src/service-feedback/contexts/context-mock.ts workbench/src/service-feedback/contexts/context-mock.check.ts`。
- `node workbench/src/service-feedback/contexts/context-mock.check.mjs`通过。native schema construction/reset解析、八条×六lane=48读取（44 available、4 unavailable）；scope拒绝、非法地址/limit、缺资源not-found、限额complete=false、返回副本隔离、empty/partial/unavailable、reset generation/calls、AbortSignal、独立factory全部通过。runner只创建并清自身临时输出，不碰共享dist。
- 模型与Task的本地链接检查无缺文件；九入口映射覆盖当前service Conversation/Annotation和local CurrentFeedback/Directory→FileDiscussion/FeedbackSharingWorkspace实际caller，旧SourceWorkspace明确归旧文件路由，未把历史caller冒充正式入口。
- zelamo已将正式ContextBrowser/Reading收窄至ContextSource并实际消费纯props；[preview](../../../workbench/context-preview/README.md)的reference/candidate都构造本Mock，通过原client调用供给。[runtime.json](../../../workbench/context-preview/evidence/runtime.json)实际记录两侧同baseline、同八条fixture及初始generation0/重置generation1的list/read；[check-status.json](../../../workbench/context-preview/evidence/check-status.json)记录22项通过、errors/requests为空。此证据由coder执行，我已核对原JSON与实际源码绑定，未另跑同一UI suite。
- UIUX [catalogue.scenes.tsx](../../../uiux/systems/product/catalogue.scenes.tsx)实际导入相同ContextBrowser/Mock并提供图像、摘要、DOM缺项代表状态；不是只写Block名的文档映射。当前独立预览监听`0.0.0.0:6210`（2026-11-16核对PID1361470）；进程与专业视觉对照归zelamo/tipi，不由本Task重启或接管。

本Task合同与供应边界完成，无合同阻塞。专业对照与Delivery接收由各自owner继续；原schema/provider/持久性/HTTP与九入口全站同fixture视觉结论均不由本Mock证明。未写现有ContextBrowser/Reading、未再派agent、未更换原实例资产或操作运行资料。
