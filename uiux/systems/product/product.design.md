# DancingAI 产品设计系统

当前共享实现与默认消费的收敛缺口、优先级和边界见[设计系统结构审阅](../../evidence/design-system-audit-20261117/review.md)。这是源码审阅与迁移建议，实施状态不从已有设计声明推导。

九入口的稳定Page/Layout/Block/关键Component、parts、真实源码和profile差异以 [Workbench组合与源码对应](workbench-composition.design.md) 为当前设计入口，供正式Sitemap消费；Context同fixture首闭环在该文记录。既有专业接受范围保持下文及原review的准确版本。

Context新增 [native-v2同fixture专业记录](../../evidence/contexts-native-v2-review-20261116.md)：实际catalogue场景直接消费正式组件及owned Mock，14状态配对与三项集中修正闭环；保留CLI review、结构JSON表示及320 tab局部横滚限度，不扩展为九入口同数据或最终用户接受。

认可依据是 [Workbench 原型](../../../workbench/prototype/README.md) 与其 6198 服务。正式共享源码继续由 [packages/ui](../../../packages/ui/src/index.ts) 维护；本目录是 UIUX 资源、设计决定和场景 owner。`product.web.ts` 仅绑定公共 entry，不复制组件；所有 public symbols 由 `@dancingai/ui` 输出。正式产品不导入 scenes/adapter 或原型模型。

视觉选定浅灰画布、白色任务表面、低对比分隔、紫色主操作；正文 14px、控件 13px、元信息 12px，4/8/12/16/24 间距节奏。原型极浅的元信息加深为 canonical muted，保持可读。Lucide 为应用图标家庭，通过 icon slot 传入；UI 包不新增图标依赖、图像或声音。没有新动效，reduced-motion沿现有规则。

`<Surface variant="workbench" density="compact" theme="light">` 显式启用此方向；默认 Surface、原 Runtime/Page 继续使用原有视觉。浅色/深色/系统主题共享语义角色，密度与主题不更换组件身份。主题/CSS权威唯一是 `packages/ui/src/styles/tokens.css`；`scripts/styles.mjs` 派生 styles.css、tokens.css 与 JS安装串，UIUX不维护第二套 JSON token。系统变量面板解释这个来源，不伪装可应用的独立文件编辑器。

代表性完整组合：216px 侧导航 → 290px 队列 → 弹性正文/固定编辑 → 286px 证据。Shell管视口、导航披露与页脚；TaskPage管标题/剩余高度；WorkspaceLayout管队列/主体/证据；SubjectLayout管局部正文滚动和固定编辑。数据、权限、路由、处理状态、回执均由实际产品 owner 提供。请参见 [原生模型](../../../workbench/.docs/domain-model.md)。普通反馈状态和人工确认是两个事实，StatusIndicator不内置任何领域映射。

断点属于实际容器测量，CSS token提供唯一数值：Shell 980px折叠菜单，工作区1000px以下证据进入native modal，580px以下队列成为局部横向选择器。证据同一reader始终挂载，宽窄切换只改变Dialog presentation。Escape/关闭恢复开启触发器；背景inert由native modal提供。布局不复制草稿，不推断业务结果。短屏将对象头和正文合并为一个局部滚动区，编辑留在当前主体底部；软键盘与系统辅助技术由集成阶段另验。

共享组件不为每个领域制造CRUD。Panel/Fact/RelationLink仅呈现传入事实/显式关系；ReplyComposer只发提交意图，caller持有草稿、待定、错误、未知及清空决定。未知冻结输入并交回原回执查询；组件没有重发机制。详细使用见 [README](../../README.md)。维护状态stable表示本owner承诺这些接口，不代表生产集成或用户最终接受。

UIUX宿主适配边界：当前工具的广域native-input选择器会覆盖消费者输入表面。仅在scene根将相关wb输入角色映射到同一hui变量；宿主设置跟随宿主明暗，正式产品无wb变量依赖。依据与后续工具修正建议见 [已确认反馈](../../.inbox/preview-style-leak.feedback.md)。这不是第二份token源。

## 九入口的组合与接收边界

2026-11-16，本轮按页面任务恢复覆盖。原反馈场景只能代表队列/固定回复/证据披露，不代表材料目录、原历史读者、资源能力或身份面板。`catalogue`补共享组合证据；**正式产品每页仍须以实际稳定状态和同任务原型比较**，不能从下面的源码消费、路由可达、类型通过或共享场景推导已被接受。应用拥有业务Blocks和真实数据/权限/动作；本owner拥有下表公共资源和视觉边界，缺口直接回本owner。

| 页面 | 原型区域与任务 | 应用Block / 当前源码消费入口 | 公共组合 | 正式接收的代表状态 |
| --- | --- | --- | --- | --- |
| 工作总览 | 范围摘要、真实待办/待核对、继续任务 | `service-feedback/ServiceOverview.tsx`；local `app/focused/LocalPages.tsx` | TaskPage / ObjectHeader；PanelGrid或应用面板网格；Panel + PanelBody；Fact、StatusIndicator、RelationLink | 已准入有记录、实际零项、读取失败、继续任务；计数来自可说明覆盖的真实集合 |
| 反馈处理 | 队列、对象头、问题/讨论、固定回复、就近材料/处理 | `service-feedback/feedback/*` 与local `app/focused/CurrentFeedback.tsx` | WorkspaceLayout / SubjectLayout / QueueItem / ObjectHeader / ReplyComposer / Dialog / AsyncResult | 同一主体和草稿；只读、pending/error/partial/unknown；窄屏披露/返回；独立人工复核 |
| 现场材料 | 搜索目录、材料对象头、六侧面、图像/代码、显式返回 | `service-feedback/ContextBrowser.tsx`、`contexts/ContextReading.tsx`（已消费新增接口；workspace模式） | ListDetail panels / CollectionRow / Panel container / PanelBody / ObjectHeader headingRef / Tabs container / ReaderSurface / MediaFrame / CodeBlock | 真实首项；显式缺失对象不fallback；可用图像、缺失侧面、搜索空；目录与原反馈返回、focus、同reader寿命 |
| 在线检查 | 当前项目/Document身份、树与目标、当前能力、检查/采集与恢复 | `service-feedback/NativeInspection.tsx`，消费原 public Investigation | TaskPage / ObjectHeader；Panel + PanelBody / Fact / StatusIndicator；复用原公共功能Block内的控件 | 未配置、断开、实际连接与当前选中目标；能力不可用/进行中/未知；不得用固定Context冒充当前在线状态 |
| 文件评审 | Source目录、当前文件/版本、文本与讨论、保存/交接 | local `app/focused/FilesWorkspace.tsx`、`SourceTextWorkspace.tsx`；service `CapabilityBoundary` | ListDetail或原文件布局的named slots；ObjectHeader / Tabs / Panel / ReaderSurface / Field / Textarea / Notice | 实际可读文件、只读Source、可写草稿、冲突/unknown冻结、固定交接；service未提供时说明profile并有继续入口 |
| 历史记录 | 原来源/版本目录、Review/Issue读者、原证据与上下文返回 | local `app/focused/History.tsx`（已消费新增接口）；service原认证history feature | ListDetail panels / CollectionRow / Panel / ObjectHeader headingRef / ReaderSurface / Notice | 关闭副本或认证历史的真实版本；明确缺项、只读、无在线连接；不会以当前文件替代原版本 |
| 操作恢复 | 原请求目录、冻结输入/步骤/回执、查询及返回 | `service-feedback/ServiceRecovery.tsx`、local `app/focused/Recovery.tsx`（已消费新增接口） | ListDetail panels / CollectionRow / Panel / ObjectHeader / ReaderSurface / CodeBlock / Fact / AsyncResult | 本窗口原请求与关闭副本分别呈现；pending/partial/unknown/缺失；核对只更新原操作，不出现重新提交 |
| 资源与能力 | 资源分类目录、职责、原身份/关系、当前方法与工作区入口 | `experience/ResourceCatalogue.tsx` + `service-feedback/service-resources.ts`；local `LocalPages.tsx`（已消费新增接口） | CollectionRow / ListDetail panels / Panel / ObjectHeader / ReaderSurface；Fact / StatusIndicator / RelationLink；领域方法表由应用Block拥有 | 7类原资源各自的身份/显式关系/实际方法；不同profile可用/未提供；搜索空与返回；不能压成7张导航卡 |
| 连接与权限 | HTTP身份、Space准入、Native项目、本地Source各自面板和操作 | `service-feedback/ServiceConnections.tsx` + local `LocalPages.tsx`；应用 `ProductPanel`显式消费PanelBody | Panel + PanelBody / Fact / StatusIndicator / RelationLink；原设置Dialog | 当前身份/授权、未连接、未配置、只读Source；各身份互不替代；凭据和连接设置仍归原owner |

源码路径相对于 `workbench/src`，local相对于 `workbench/local/ui/src`；这是设计归属和消费接点，不是静态源码足以证明的页面接受。nime维护逐页组合、自检和真实操作证据；设计系统owner toga直接对认可原型与实际产品作专业对照，修共享缺口并复核业务组合修正，给出专业设计结论。lope协调整体交付，不代替专业验收。共享组件、UIUX场景、实际产品设计接受和最终交付分别记录其准确范围。

本轮新增资源详见 [catalogue设计与消费规则](catalogue.design.md)。公共types/export在 `packages/ui/src/index.ts`；尤其注意CollectionRow link的选中是`aria-current="true"`，button是`aria-pressed="true"`。ReaderSurface body已自带16px阅读内边距；Panel对象头直接消费`ObjectHeader variant="panel"`（16px内距/16px主体标题），移除原应用header padding或外包PanelBody，避免叠加。reader body内再包一层PanelBody也会叠加间距。

Panel对象头补充：正式candidate初读暴露标题20px/贴边的跨页问题后，canonical ObjectHeader追加panel variant，统一资源/材料/历史/恢复的身份头组合。`uiux/evidence/catalogue/panel-header-results.json`对实际scene的1440与320×600证明对象头和reader正文同16px对齐、主体标题16px、页面标题24px及footer有界；不代替应用消费检查。

## 实际产品对照决定

2026-11-16，按 `uiux docs design-system/visual-comparison`，本owner对认可6198及实际service-v19/local-v18的九入口作1440×1000与390×844配对观察，再补另一profile的真实边界和本地选中反馈。原件及当前专业结论在 [实际产品复核](../../evidence/product-acceptance-2026-11-16/review.md)。材料pilot的原区域几何在 `uiux/comparisons/` 和既有pilot证据中；不同真实内容不做像素自动通过。

接受有任务依据的密度调整：材料目录290px与16px间隔代替原型300px与20px、正式工作区约上移34px。窄屏目录/读者可受控切换，原对象、侧面、草稿与显式返回必须连续。Feedback保持队列/主体/材料与固定回复；文件保持来源/目录/原文/固定保存和显式文件反馈入口；历史优先原来源/版本/原证据，不伪造Review或当前关系。HTTP、Space、Native与Source身份继续独立呈现。原型场景/样本控制不进正式产品。

需要真实Block恢复的内容由应用owner实现：Overview的连接状态、紧凑工作路径与最近留存；资源页的紧凑跨资源关系；Native当前Document/目标上下文；local Recovery原输入与回执优先、完整技术原件次要披露。Context首次显式深链应按已知可用侧面选择visual，首次目录结论之前不固化summary；后续refresh不得改用户已选侧面。不能把缺失Block或错误初始状态解释为真实数据差异。Native两列canonical树/调查可保留，但必须呈现当前Document和目标身份，并说明当前provider没有提供可安全嵌入的实时预览；不能伪造原型中间预览列。

上述五项已由nime完成应用消费，并由本owner在service-v22/local-v21完成实际专业接受。OverviewLayout/WorkPath和profile连接/留存、Context冷深链与同reader/侧面保留、OriginalJournal原输入/独立回执优先、CurrentDocumentContext均已核宽窄；ResourceRelations最终Source/Review可见短名保全称aria，320三行且首末方法整行能进入局部reader，目录返回焦点成立。接受的准确版本/原件、未通过的中间尝试与真实能力差异归上述review。专业接受没有改变数据/授权/效果owner，也不等于像素相等、全部业务或用户最终接受；6199资产/原数据收口仍由应用owner依既有授权完成。


## Feedback同源整页闭环

本批沿[完整composition](workbench-composition.design.md#feedback完整流程同源实现批次)恢复native会话和原Annotation主体、回复、Response材料及全部局部披露。由tipi完成[13状态配对与真实最终构建专业接受](../../evidence/feedback-native-v2-review-20261116.md)，不重开既有全站接受。Reference与实际共同消费canonical及原controller；共享披露不是独立像素参照。最终canonical Dialog header允许长说明换行、关闭按钮不收缩不折行；390真实basis披露与Escape/点击焦点返回均复核。正式Sitemap及领域效果分别仍归原owner。

## 原型母体新UI消费

[新UI呈现源](../../../workbench/src/product/presentation/presentation.design.md)直接抽取原型Frame、九入口Layout与业务Block；实际应用与标准CSF/Mock演示共同消费，未将旧高层Layout塞入母体。source逐项见[composition当前批次](workbench-composition.design.md#原型母体新ui工程化批次)，专业原件和接受/保留范围见[新UI专业记录](../../evidence/prototype-ui-review-20261116.md)。旧全站与Context/Feedback同fixture接受保留各自范围，不作为本批新呈现已还原的替代证据。
