# 原型母体的公共呈现

本目录是`workbench/prototype/src`的实际工程化呈现来源。正式应用、受控Mock演示和UIUX操作入口应导入同一index；它不读取service/provider、不包含prototype model/fixture，也不接管领域效果。原型冻结实例6198/6213及其原图保留，旧同fixture结论不作为本轮接受。

## 母体与本轮决定

直接提取原型Frame DOM、ui.tsx通用组合、Feedback queue/subject/discussion/composer、Context目录/reader、operations九入口区域和完整CSS。styles.css将原有选择器置于`.product-presentation`，保留原token值、媒体断点、图标和字体：216侧栏、58顶栏、30状态栏、290反馈队列、286证据栏、108标题区。基础Button/IconButton/Dialog/Surface继续消费`@dancingai/ui`。新身份、会话、provider缺项是领域真实扩展，不能把无作者/target/时间替换成原型样本。

1440原型图已读：首屏同时包含队列身份/标题/目标、主体状态和主要动作、问题正文、讨论及固定回复，证据栏独立滚动。390原型图已读：队列改横向局部选择，主体动作保留在正文前，正文局部滚动，回复固定；证据走1270以下native Dialog返回。此为候选比较的问题和基准，不是新页面已通过。

## 可直接消费的契约

- `frame.tsx#ProductFrame`：外控area/navigationHref、真实identity与connection/status slots；拥有移动导航披露、快捷导航和基础键盘生命周期。area沿model正式`connections`身份，不造settings路由别名。
- `feedback.tsx#FeedbackLayout`：heading/actions/toolbar/queue/subject/reading/composer/evidence/dialogs。仅布局和阅读滚动归本层，业务draft/result/member选择由application控制。Queue只称本次载入顺序，不虚称SDK保证最近更新。
- `native-blocks.tsx`直接消费model的`FeedbackQueueItemView`、`FeedbackSubjectView`、`ContextItemView`；缺项保留，不导入prototype样本结构。
- `contexts.tsx#ContextLayout/Directory/Reader`：独立目录与读者slots，ContextLane沿原native类型。六lane可选择查看缺项事实，不生成内容；CodeReading只读真实传入文本。
- `actions.tsx`：ConversationContext紧凑上下文条、InlineMaterial、HandlingFact以及Handling/Create/More Dialog具名展示slots。basis/声明/独立确认/原回执和批次结果由controller供给。
- `pages.tsx`：其余七入口Layout和具名Block（overview stats/attention/workpath、Native tree/document/inspector、File directory/editor/review、History原读者、Recovery冻结输入、Resource方法/关系、Connections独立Source权限），全部只接受事实/回调。ProviderBoundary表达缺配置和有效继续入口，不画假在线画面。

## 所有权与验证

presentation及本说明由tipi拥有；model由vune拥有；application、entry、host和controller抽离由zelamo拥有。尚在组装时不要把具名slots解释为已完成真实效果。宽窄截图还原由tipi直接读图，候选运行和必要整合检查由zelamo执行；字段投影由vune检查。完整九入口与隐藏披露后集中修正；专业报告另记录实际候选、数据、未覆盖路径及最终判断。

### 可操作呈现故事

`presentation.stories.tsx#ReadAndReturn`（稳定CSF ID `workbench-prototype-presentation--read-and-return`）导入`showcase.tsx#PrototypePresentationShowcase`，后者直接消费本目录正式组件及既有`createFeedbackMock` list/read/Context；队列选中、材料披露、Context六侧面、原图放大/下载及字面草稿往返均是本地呈现交互。新建/处理/发送禁用，故事不假造保存成功。其为设计消费示例，不替代application真实效果；不从index生产入口导出showcase，避免Mock进入正式闭包。故事发现/host沿应用现有配置整合，不复制native资源注册。

本批index、showcase和CSF已做一次有界类型检查通过；没有构建或替换共享ui/page dist。运行及图像接受仍以本轮实际候选的证据为准。

## 最终专业接受

本批实际组装、原型及真实宽窄读图、披露操作与最后两页修正已由tipi完成，[新UI专业记录](../../../../uiux/evidence/prototype-ui-review-20261116.md)接受声明范围。最终几何7px chip边缘差异、不同native表示、Context工具review、长Dialog和局部滚动、未配置provider均明确保留，不推导用户最终接受。

## 真实流程材料操作

`OriginalActions({text,label,downloadName?})`是只读原文操作：调用方传完整未经裁切text与具体资料label；downloadName存在时提供UTF8原文下载。组件负责复制结果、普通HTTP兼容fallback、失败后完整原文选择披露及Dialog返回；不推断权限、修改领域对象或报业务保存成功。CodeReading内建该组动作；其他ID/地址/正文由application就近绑定准确原值，避免重复控件。下载反馈只证明浏览器下载已发起，最终字节由运行检查核对。

反馈主屏移除原文工具栏与“更多操作”。`FeedbackControls` 在标题操作区直接提供状态选择、复制反馈链接、复制反馈上下文、处理复核与材料图标；状态直接走原 SDK mutation，权限/冻结及未知结果恢复继续由 controller 控制。`feedback-handoff.ts` 投影完整正文、讨论、检查现场引用和原身份 GET 材料链接，复用 inspection 的 `formatAgentHandoff` 封装及 HTTP clipboard fallback；不触发上传，不复制访问凭据。历史原请求保留在既有 recovery 入口。回复区加号唤起隐藏文件输入，已选材料可逐项移除；只带附件也可发送。复制成功/失败与上传失败保留必要反馈，去除操作解释文案。OriginalActions 继续供只读代码/材料使用。

真实长verification依据也沿相同局部滚动规则：HandlingFact子flex min-width0，pre最大60vh/640px并折行。最终390复核两pre宽200px无宽度裁切，长内容仍需反馈阅读区与依据两级滚动；详见[本轮专业结论](../../../../uiux/evidence/workbench-workflow-audit-20261116.md)。声明范围接受，不扩大既有全站接受。

## 反馈列表密度与时间顺序（2026-11-17）

按 conversation-54a76499574728674a628843a79ca2fb8820cabd7f26042414cb4c0e52d834c3 的实际 Toolbar / FeedbackRow 材料调整：队列用单行摘要和创建时间，行高36px；状态筛选与刷新28px。本段描述当时的设计。当前反馈行已移除 hover/focus 预览，点开条目读取详情；行内保持状态、标题和创建时间。无标题且无正文的Review在队列保留原身份，不为补标题预读每个会话；选中后才读取原成员及正文，不写回命名。内容较长的会话摘要单行截断，不挤压进度与成员选择。

当前已载入会话/独立评论按created_at倒序，等时保持原顺序，缺失/无效时间置末；这是创建时间，未声称最后活跃时间或未载入记录的全量顺序。投影回归包含有名/无名/多行内容、首成员摘要、缺失时间、等时稳定性与不修改输入。实际Chrome 1440与390视口核对队列、筛选、选择及键盘Tooltip，页面不产生横向溢出；原80px条目收紧到36px、47px筛选收紧到28px。

## Layout 区域的 React 选取（2026-11-17）

用户材料 `d4e34ac5d85c.yaml` 指向主导航aside。修正前，aside、header及其文字通过原DOM关联均命中整页`Surface`，边界1440×1000；它们不是被权限或工具排除，缺少独立React区域边界。`frame-regions.tsx`现在拥有`WorkbenchSidebar`和`WorkbenchHeader`，`ProductFrame`仅组合区域并保留移动导航/快捷搜索状态。原DOM标签、class、顺序及回调沿用；公开`productNavigation`仍可从frame入口消费。

回归场景：直接点击区域及其文字均关联到同一区域；Runtime点查询与DOM关联身份一致；真实pick选中侧栏后能继续选中header；两处搜索及移动导航开关仍可操作。`workbench/test/shell-inspection.browser.mjs URL`使用显式开发实例，沿公开Page RPC和真实pointer操作检查，不提交反馈或写业务数据。

同轮修复开发入口的authenticated-history模块解析：Playground将已有公开subpath映射到其源码，与其余Page开发接入保持一致，不依赖重建中的dist；正式包导出不变。

实际验证：同一6237实例上，aside与其brand文字均命中`WorkbenchSidebar`（216×1000）；header与breadcrumb文字均命中`WorkbenchHeader`（1224×58）。真实Runtime pick两处选中、两处快捷搜索及390px导航打开/露出遮罩关闭通过，无模块HTTP错误与未捕获浏览器错误。`tsc -p workbench/tsconfig.product.json --noEmit`通过。当前实例已恢复正常加载；新增开发源码alias按下一次配置加载生效。


## 子控件选择与有效上下文（2026-11-17）

用户附件 `b29c1707b342.yaml` 中的 Sidebar 概览只有父区域可选，且概览在加入前丢弃 props/结构。实际 6237 DOM 关联确认 `.nav-item`、工作区切换、搜索和用户入口命中 Sidebar，面包屑和连接按钮命中 Header：这些控件是父函数内的原生 HTML。现以 `WorkbenchNavigationItem`、`WorkspaceSwitcher`、`WorkbenchSearchTrigger`、`WorkbenchUserMenu`、`WorkbenchBrand`、`WorkbenchBreadcrumbs`、`WorkbenchConnectionMenu` 表达各自职责，保持现有 DOM、class、路由和事件。

回归场景：每种内部控件的 DOM 关联命中自身；区域留白仍能选择 Sidebar/Header；搜索、键盘返回和移动导航行为保持。脚本为 `workbench/test/shell-inspection.browser.mjs`。组件材料的采集/摘要策略见 `.docs/designs/inspection-studio.md` 与 Page Composer 说明。

## 共享呈现收敛（2026-11-17）

ui.tsx保留产品命名/图标/旧props映射，实际PageHeading、Panel、Fact、StatusIndicator、SearchField、RelationLink、Empty均消费公共UI。共享外观进入workbench variant；styles.css仅保留业务组合与上下文响应式规则，geometry.css拥有局部任务/图示几何。不得恢复数字刻度API。证据栏沿ResponsiveDisclosure保持同一reader，1270px阈值不变；丰富资料Preview区别于Tooltip短提示。Context/File侧面由ChoiceGroup统一键盘，代码/原图由CodeBlock/MediaFrame/ImagePreview呈现，原文动作和领域状态仍归应用。


### 反馈空状态与材料披露（2026-11-18）

`FeedbackEmptyState` 用原生 SVG 文档/讨论图形表达阅读区空态，与队列和材料空态共用；装饰图形不进入无障碍阅读树，加载和错误分别保留 status/alert。插画宽度、入场位移与节奏使用本地 `--wb-feedback-*` 变量，显式覆盖全局图标宽高，居中区域保留内边距。入场只执行一次，加载脉冲随 pending 状态结束；reduced-motion 使用静态图。

关闭证据时反馈 Layout 只分队列/正文两列；打开材料后使用原响应式披露。应用默认呈现非空附件，图片/UTF-8 文本自动加载；只有有效检查现场引用才展示对应分类，正文引用入口直接定位该现场。材料读取、反馈身份缓存和取消由 application 持有。


反馈队列长标题统一采用单行省略号，字号为 `--hui-font-meta`（12px）；每项以状态点、标题、时间组成紧凑横行，沿用36px最小行高。原ID、作者和目标保留于 Preview，完整正文仍在选中详情中，窄屏不再恢复为两行标题。

正文顶部 `FeedbackSubject` 标题同样单行省略，沿用 `--hui-font-control`（13px）与紧凑行高；无独立标题而使用正文投影时应用同一规则，原生 title 提供完整标题，正文阅读区不裁切内容。


### 操作通知（2026-11-18）

`notifications.tsx` 的 `NotificationProvider/useNotify` 供service和local入口共用。业务层提交成功/失败、复制/下载、上传失败及Runtime错误通过通知表达；阅读内容缺失、载入失败与冻结原回执继续在其实际阅读区表达。通知portal独立带hui主题，manual popover保持Dialog上方可见；最多四条，成功4秒关闭并在悬停/焦点时暂停，错误与有恢复动作的通知保留至关闭。按钮保留pending状态，未知结果提供核对原回执而非重发。1440/390真实6237验证布局及两个复制结果，测试覆盖计时、错误持久及恢复动作。


### 会话标题区收敛（2026-11-18）

`FeedbackSubject`不再在标题上方显示原yaml地址，身份仍供路由、链接复制和资料Preview。会话的`ConversationContext`嵌入同一header，只承载进度、追加评论和多成员选择；存在当前反馈时不再重复会话标题，单成员不画重复选择器。列表缺少Review声明标题时，消费native `memberPreview`的有限文本，保持12px单行省略；正文标题13px单行规则不变。
