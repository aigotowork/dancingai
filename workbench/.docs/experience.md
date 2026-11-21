# 当前 Workbench 产品组合

服务版当前演进见[正式交付](../../.controller/workbench-redesign/workspace-evolution.delivery.md)与[业务 Block 设计](workspace-blocks.design.md)。服务壳按已准入范围和实际 provider 提供反馈、现场材料、项目源码、源码版本及认证历史；连接、身份和回执索引归顶部设置。设计上的九入口仍可标识兼容深链。当前界面调整见下节，其后保留首批九入口组装和原型对齐的依据。

## 2026-11-21 · 清退独立检查页与列表预览

正式 Workbench 不再提供「开发工具／在线检查」页面。已从侧栏、快捷导航、产品路由和 UIUX Sitemap 移除。旧 `#/service-inspection` 只迁移到同范围的反馈队列；显式 `view=history` 迁移到独立历史入口。不会把原 session 或其他参数猜成反馈记录。页面内原位检查、已保存的现场材料与认证历史继续独立使用。旧实现及其专用测试归[历史快照](../../.archived/workbench/retired-product-native/README.md)。

反馈列表在悬停和键盘聚焦时都不再打开记录预览。行内展示状态、标题和创建时间；选中记录后在详情阅读作者、正文和关联材料。长标题仍是完整的可访问名称。

## 2026-11-21 · Workbench 界面走查与优化

使用 [ui-craft 1.0.21](https://github.com/educlopez/ui-craft/tree/v1.0.21) 的审计、密集管理界面、响应式、状态和动效指引，结合 `route_task`、`ux_coverage`、`acceptance_bar`、token 静态检查与真实 Chrome 截图。工作台的主要任务是从队列定位反馈、核对正文及原现场、回复并返回原队列；开发、权限和恢复有独立入口。保留 `@dancingai/ui` 的浅色、品牌紫、语义状态色及系统字体；紫色定位线连接侧栏当前入口和队列当前记录。时间及列表计数用等宽数字。

| 走查发现 | 界面修正 | 要保住的任务 |
| --- | --- | --- |
| 检查工具启用失败的持久提示盖住顶部控件；工具就绪后悬浮入口与回复发送重叠 | 在「连接设置 → 当前页面」呈现检查状态和重试；工具就绪时回复栏避让 | 反馈操作不中断，仍能检查工作台 |
| 窄屏导航背景仍能拿到焦点；范围卡片与底部身份看起来都能切连接 | 用原生模态抽屉隔离背景；身份和范围是信息，连接按钮是操作；多范围才显示选择器 | 不误切范围，关闭后回到原触发位置 |
| 快捷搜索没有空结果或键盘选择 | 按名称、分组和路由键搜索可用入口；方向键移焦，Enter 打开，Esc 返回 | 跨入口后回到原记录和窗口草稿 |
| 窄屏详情重复显示队列筛选；排序箭头像下拉；状态仅靠色点 | 详情内保留返回、刷新、状态和现场等对象操作；队列独立保留筛选、匹配数及清除；状态辅以不同图标 | 更多屏幕空间用于正文和回复，筛选不覆盖选中记录 |
| 独立现场深链离开目录，窄屏回不到原条目 | 宽屏目录与阅读并排，窄屏按当前地址显示一个面板；返回保留筛选并回焦原行 | 读材料的不同侧面，返回目录或原反馈继续 |
| 页面标题行占空间，表格内滚动不便于键盘访问 | 缩短标题槽；源码版本表保留列语义并让内部滚动区可聚焦 | 首屏更早进入工作对象，窄屏可继续看其他列 |

模态和抽屉以 200ms 滑入或淡入，离开立即释放焦点，减少动态效果时直接呈现；去掉空态弹跳、保留加载占位及稳定状态。反馈整体仍使用队列、阅读、回复和证据四个区域。选中记录、原请求核对与各项权限继续由既有调用者持有。

浏览器回归入口为 [craft.browser.mjs](../test/assembly/craft.browser.mjs)，接受显式 `PREVIEW_STATE`、可选 `EVIDENCE_DIR`。对同一隔离样本比较 1440、768、390、320px，核对键盘、回焦、草稿、只读、材料返回、菜单断点和减少动态效果。兼容入口按样本实际提供的状态走查；不以未配置 provider 代替已准入应用的操作验收。站点仍固定浅色，本轮不加入全局主题、图表或新业务能力。

实测 30 个浏览器检查点没有页面脚本错误或整页横向溢出；320×640 的反馈正文滚动区由 171px 增至 220px，390×844 由 375px 增至 424px，均保留回复和材料入口。源码版本另以原生 API 发布两个隔离版本，验证 320px 的版本筛选、清除和键盘横向滚动。产品构建及领域投影检查通过。完整 Reading Room 跨发布采集用例未通过：候选运行分别遇到版本读取或跨页反馈入口超时，修改前包的对照运行也遇到 Chrome 响应体读取失败；范围化的版本 UI 验证不替代这条用例。

## 历史组装依据

全站设计结构入口为[正式Sitemap](../../uiux/sitemap.json)与[路径/ID/slot边界](../../uiux/sitemap.design.md)。九入口的具名Layout、Block、关键Component、parts、隐藏状态及实际源码对应由[组合设计](../../uiux/systems/product/workbench-composition.design.md)拥有；契约、数据和类型源继续归[领域模型](domain-model.md)。原型/产品既有接受与新UIUX方法补齐分别记录于原重构Delivery和[追加交付](../../.controller/workbench-redesign/uiux-alignment.delivery.md)，后者先建立Context的同fixture实际消费闭环，不能将其扩大为全站同数据基线。

2026-11-16：按[认可原型](../prototype/README.md)组装九入口：工作总览、反馈处理、现场材料、在线检查、文件评审、历史记录、操作恢复、资源与能力、连接与权限。精确领域和 profile 供给见[领域模型](domain-model.md)。service 仍由唯一 ServiceBoundary 拥有客户端与准入；local 借 focused session/configuration 及原生 Source/Feedback/history/recovery 调用，不含原型 fixture 或模拟效果。

共享布局与控件来自 `@dancingai/ui` 的 `Surface variant="workbench"`、WorkbenchShell、WorkspaceLayout、SubjectLayout、TaskPage 与原子控件。Feedback 使用队列、同主体阅读、固定回复和证据披露；窄屏横队列与局部证据模态保留挂载子树。队列搜索/状态筛选在工作区工具栏始终可达。旧 `#/feedback` / `#/contexts` / `#/service-inspection`、原 literal query/fragment 和 Context fromFeedback 保留。

主产品由 Surface 的明确 viewport 高度约束与 `WorkbenchShell fit="container"` 组成。连接摘要/范围合入唯一 Shell header，设置 Dialog 仍由原 ServiceBoundary 持有；TaskPage 的灰画布承载白色 Workspace，九导航分为工作空间、留存与交接、管理。反馈标题消费 canonical 16px subject token，正文保持14px；搜索/状态只保留一套。Context 原图可用既有 Dialog 放大，嵌套 Escape 只关闭当前层并恢复原焦点。

服务版工作台默认挂载 DancingAI，切换工作区保留该检查器；「连接设置 → 当前页面」可关闭或重开。它只使用宿主验证过的同源公开 Inspection 入口来连接 Runtime，不跟随业务连接切换服务；其他服务配置或 Runtime 连接失败时提供浏览器本地检查。切换检查器不改变主工作台身份或草稿，Playground 仍独立装配其开发场景。local 通过原 CurrentFilesProvider.button 槽消费 canonical Button；窄屏队列次要操作在本地 Dialog 中，原回复/独立处理仍使用同一 Page 调用，短屏保留完整主提交。

local 新 `/files` 消费 `@dancingai/api/local-source` 的真实 list/read/save/lookupSave，草稿按 host instance/source/path 留在窗口；保存只使用原 read.version，冲突保留草稿，unknown 冻结完整原输入且仅核对原回执。`/reviews?target=...&source=...` 通过原 client.target 定位文件反馈，回复、独立处理/复核、顺序 Review 与固定 Handoff 沿公共 Page/LocalFeedback 调用。Page FileDiscussion 的可选纯 renderLayout 槽只暴露已有 header/notices/body/editor/materials/footer，不复制业务、不改变默认消费者。

local 同源导航由 React Router 接收，保存每入口的实际地址，跨工作区不刷新 Document。旧 `/current`、`#workbench/v1/`、`/reviews`、`/history`、`/projects/...` 与 `/recovery` 继续解析；未配置能力给出具体 profile 边界。服务恢复页只读取本窗口同 namespace 的原创建/回复/状态/处理请求，并复用原 recoverCreation/recoverMutation/recoverHandling 校验。Source 保存回执与原关闭副本恢复分开呈现，不重发任何未知操作。

总览由共用OverviewLayout保留四指标、关注任务、连接状态、4步WorkPath和最近留存；Service只投影本次bounded Feedback/Context及本窗口未知创建/回复/处理，local用实际Source/host配置且明确原历史未读取。资源页先给具名ResourceRelations关系条，再进目录/身份/方法/边界；短按钮名保留完整aria与对象事实，只选择既有目录身份，不建第二registry。

FeedbackCreate从唯一admitted client消费原生创建合同，显式标题/正文/可选目标，不推断关联材料；标题限200个Unicode字符。原请求一经发出冻结输入，unknown只lookup原回执。WorkbenchFrame的快速导航以Command/Ctrl+K或header按钮进入，消费九工作区的实际记忆地址；领域对象搜索仍归原工作区，不供应样本结果。只读范围可独立observe/compare处理依据，typed比较结果以原source/material事实呈现，完整原结果收在details/CodeBlock；写入字段仅在原写权限成立时提供。

现场材料、资源与能力、历史和操作恢复使用明确的目录/阅读组合：`ListDetail variant="panels"` → `Panel fit="container"` / `CollectionRow` / `ObjectHeader variant="panel"` / `ReaderSurface`。Panel对象标题统一16px，页面标题保持24px；正文显式消费PanelBody，阅读面由ReaderSurface拥有唯一正文内距。两pane在窄屏持续挂载，由业务控制目录返回及原选中行焦点，不以Feedback队列强套所有资源。

Context目录可默认展示第一份真实载入且已准入的材料，显式resource包括缺失地址始终优先。冷显式深链等待目录结论后初始化唯一reader，已知visual才首选图像；同key目录刷新保留用户选中的lane与reader。目录错误仍允许literal原对象读取，不能替换成默认材料。ContextBrowser持有原目录读取/选择状态，ContextCatalogueLayout组合ContextDirectory与ContextReader两个真实业务Block；ContextReading拥有六侧面，只有一个原lane读取。对应稳定观测标识为contexts-workspace和context-directory/context-reader/context-reading，落在既有根上，不增加wrapper；侧栏维持原summary/Select默认。搜索不撤回当前阅读，只有fromFeedback字面关系显示返回原反馈。图像放大/下载读取实际原字节，不补造缺失侧面。

local历史的公共FeedbackHistoryWorkspace增加可选纯renderLayout/renderRow/renderRecord/renderMaterial槽；HistoryRecordBlock将记录摘要、完整身份和原材料分块，源选择、列表/精确版本/原证据及关系检查仍由原reader拥有，默认consumer不变。不默认选最近来源或最新版本。恢复按本窗口Source保存、关闭journal与浏览器原输入分来源展示，原reference/digest/完整原target保持不变，只lookup原回执；浏览器输入必须显式读取，不代表服务端已保存。

NativeInspection用一个容器Panel承载原页面选择和当前canonical Investigation主体，凭据/连接详情在原项目连接Dialog披露；主区拥有剩余高度和局部滚动。准入、原session身份与原组件调用仍由既有Native链持有，不改变Runtime UI。资源目录的方法是profile事实投影，窄屏方法正文与长状态分行，避免状态标签挤压可读宽度。

九入口的实际Block/公共组件/consumer/代表状态映射与用户拒收后的诊断见[coverage-repair](../evidence/assembly/coverage-repair/diagnosis.md)。全页稳定载入/选中/边界的视觉证据独立于原业务通过结果，不再以route可达扩张为设计接收。

正式产品的隔离启动/浏览器走查位于 `test/assembly/preview.mjs`、`test/assembly/walkthrough.mjs`；当前执行结果与宽窄原件见 `evidence/assembly/` 和[组装 Task](../../.controller/workbench-redesign/tasks/assembly.task.md)。下文保留此前调用模型和历史证据；其中旧三入口外壳及抽屉尺寸已由上述 canonical 布局取代。

# 统一资源工作区

依据[统一设计](../../../products/.docs/inspection-feedback-experience/unified-service.md)，当前 Workbench 只装配一份 portable 服务客户端；目标页面内的 canonical Inspection feature 仍由页面宿主拥有；源码不包含旧目录/registry/历史宿主或双产品入口。构建以相对 asset base 生成一份可搬移的 `index.html` 与资源闭包，服务前缀由 API 的 bootstrap/layout 合同注入。

| 责任 | 当前拥有者与声明 |
| --- | --- |
| endpoint、HTTP admission | `ServiceBoundary`；先读 API `inspection-service-bootstrap`，再用 `@dancingai/api/feedback` v3 discovery/open。bootstrap 只给位置与 profile/access，不给权限；换 endpoint/凭据、401/403、actor/space/capability 变化先卸载旧视图，AbortSignal 与 generation 栅栏拒绝晚返回 |
| 范围、集合与返回位置 | `service-feedback/navigation.ts`；hash 只有范围/对象/过滤/页码偏好，不是准入。`#/feedback` 是根；`#/contexts` 共用同一 scope；旧 `#/service-inspection` 只做迁移；无效旧 hash 不 fall through |
| 正文、回复、材料与集合 | API scoped read/list/reply/status/attachment；共享 public RecordContent/Coverage/摘要选择与标签。portable `{items,complete}` 不伪装成完整 CurrentQueryResponse；200 条内本地搜索/25 条局部分页，缺项/截断如实显示 |
| 人工处理 | `handling/HandlingPanel` 调 canonical `currentDecisionActions`、`readCurrentHandling` 与 API observe/compare/report/decide。精确原依据、独立处理声明、显式 confirm/reopen 与人工复核 checkbox；provider 原 record/status steps、changed/partial/unknown 原样保留。状态字段不是人工确认 |
| UI 草稿/原尝试 | `recovery/drafts.ts` 只保留本窗口原 literal draft/request/result，key 为 endpoint/server/actor/access/admission generation/space/feedback。不会缓存领域记录或权限。pending/unknown 冻结输入，只 lookup 原 request；not-found 不授权重发；切换后晚结果仍通知原 UI key |
| Context | 同一 client 的 catalogue/readContext，显示原 resourceAddress/lane 与 unavailable。保存的结构/状态/图像不授予在线 Document 权限 |
| Native admission | 唯一 spaceBindings 中原 project + 单独凭据 + 浏览器实际 Origin。canonical ticket guard 与 transport 拥有票据/过期/socket；不导 Node-only remote SDK，不把 HTTP actor 当 native credential |
| 在线检查 | `AdmittedInvestigation` 借 public Investigation，不复制 store。每次调用前后查原 session/project/connectedAt；操作前重查 runtime capabilities；连接/选择改变撤回 facade，未知操作保留且不重放 |
| 认证历史 | public `createAuthenticatedHistoryReader` + `ReviewHistoryWorkspace`，借同一个当前认证 transport；无在线 Runtime 也能按原 Review/Issue 读取。构造不产生领域写入，退出 dispose reader 再关闭 socket |

布局承接[管理原型](../../../products/.docs/inspection-workbench-prototype/design.md)：共同 compact Surface 覆盖准入与实际工作区，窄导航、范围栏、队列、当前反馈阅读/讨论和证据辅助栏构成同一工作区。正文 14px、队列/控件 13px、辅助 12px，颜色与控制沿 `@dancingai/ui` canonical tokens，空间槽和滚动由局部 layout/CSS 拥有。原型 fixture 与模拟请求没有进入产品源码。

| 体验组件 | 实际责任与寿命 |
| --- | --- |
| `experience/WorkbenchFrame`、`WorkspaceDialog` | 主导航与 skip focus；canonical Dialog 上的局部 Tab 边界。连接、更多操作、处理对话框关闭时保持子树，Escape 与关闭返回触发控件 |
| `layouts/ResourceLayout`、`WorkspacePane` | 桌面队列与主体并列；760px 以下队列为局部模态抽屉，1040px 以下证据为局部模态抽屉。同一个 pane 子树切换 native inline/modal 容器，不在 resize 时重新创建 Context reader、附件 URL 或回复编辑器 |
| `layouts/FeedbackLayout` | 主体标题、滚动阅读、底部回复与证据的空间槽；不获取客户端或执行业务 |
| `feedback/FeedbackSubject`、`FeedbackEditor` | canonical 标题/标签/原正文/Coverage/处理事实；有缺口的讨论范围默认可见。普通状态是更多操作中的独立动作，当前对话框和主编辑区均有真实操作结果 |
| `feedback/FeedbackEvidence`、`contexts/ContextReading` | 只使用原 API-authored target/contextRefs 与 attachments；真实 Context 六种 lane、显式附件读取/下载与部分/不可用。对象离开时释放字节 URL，不由相似名称建立反向关联 |
| `handling/HandlingPanel` | canonical observe/compare/report/decide 与独立人工 checkbox；报告处理、人工确认/继续处理各自成立，step 的 saved/none/not_attempted/unknown 原样保留。对话框关闭后主体仍提示 pending/unknown/partial，回到原依据及回执 |

同主体显式刷新可保留当前读取观察与编辑器，只在本次局部读取期间标记忙；换 key 立即隐藏旧数据，读取失败如实显示，不保存第二份领域缓存。回复/状态结果更新原窗口 draft key；卸载或换 admission 后晚结果不能刷新/夺走另一主体。pending/unknown 冻结原输入；lookup 的类型、范围、server 与 literal 原请求仍由原 recovery helper 精确核对。

选中反馈时，标题焦点表示导航已到该主体容器；真实读取完成前标题可为“阅读与处理”，不能把 focus 或 hash 改变当作详情完成。读写场景的详情完成点是同一选中地址在 canonical `RecordContent` 的“记录身份与元数据”中出现、局部读取 `aria-busy=false` 且有效记录的回复编辑器出现；标题此时来自该记录。当前身份/地址与 canonical 正文中的记录地址须同时相等。过滤/页码只改变集合偏好，不进入 `FeedbackDetail` 的 key、读取 key 或草稿 key；空筛及清除筛选都应保留选中身份、原正文/标题和同一草稿，不能用占位标题作为守恒基线。

Context 的 `fromFeedback` 是显式来路，随原 queue/search/page 编入 fragment；它只恢复同一 space 的原反馈入口。材料页进入时聚焦材料标题，返回原反馈时聚焦其标题并恢复同窗口草稿；关闭局部抽屉则返回原触发控件。独立进入材料目录时不猜测某条反馈来源。凭据、准入权限和领域记录都不进入 hash。

窄屏标题与主动作继续完整显示；目标/材料数量经「目标与材料」局部披露读取，材料不完整仍在收起状态独立显示。刷新原反馈在窄屏「更多操作」中可达，完整服务/actor 在「连接设置」内可查，顶部身份摘要按单行槽呈现；正文/控件字号不变。这个调整针对原320长内容样本仅184px阅读区的真实拥挤，实际改善幅度归局部候选复核，不从CSS推断通过。

```mermaid
flowchart LR
  Q[已载入队列与过滤] --> F[原反馈与讨论]
  F --> E[就地 Context / 附件]
  E --> F
  E --> C[材料页与显式来路]
  C --> F
  F --> R[回复与原请求结果]
  F --> H[canonical 处理 / 独立人工核对]
  R --> U[unknown 冻结原输入]
  H --> U
  U --> L[只核对原 request 回执]
```

新体验源码的必要案例位于 `test/service-feedback/experience.mjs`：由集成 owner 提供已准入的真实候选 Page、隔离可写反馈及同 owner 公共 client，调用 `exerciseWorkbenchExperience`，不自行启动服务或浏览器。样本应是 open 反馈，含真实 Context/state 和附件；覆盖窄屏空筛选保主体、队列/证据焦点返回、resize 保附件 URL/草稿、Context 返回、实际回复独立回读、处理声明与独立人工确认。`exerciseWorkspaceUnknownReply` 接收 owner 明确给定的实际 reply URL matcher，让真实请求保存后丢失响应，验证冻结、原 lookup 及只写一次；不猜协议路径或模拟领域成功。

独立 UI 候选由 fila 执行必要主路径与受影响的边界切片，pending 切主体后晚结果、只读/无关联、Context unavailable与literal返回、handling partial/unknown原lookup、1440/390/320实际操作和定向视觉复核均有有限接受；具体拒绝/权限等保证仍沿其原合同与已接受case，不扩称全组合。本专业只读接收原件；完成范围归[当前体验 Task](../../../products/.controller/inspection-integration/implementation/workbench-experience.md)，已有canonical handling/recovery结果不因界面改动重复全prefix/native组合。

定向场景接点在 `test/service-feedback/experience-boundaries.mjs`，由执行 owner 提供实际 matcher、已准入 Page/public client 和隔离 provider，不自行启动或安装：

| Export | 最小真实输入与效果 |
| --- | --- |
| `exercisePendingSubjectReply` | 两个可写反馈和实际 `replyUrl`；route.fetch 真保存，只暂存响应。B 编辑期间释放后，回 A 查原 requestId/唯一真实回复，B 草稿与焦点保留 |
| `withOneHandlingStatusRefusal` | 在绑定 isolated File space 前用返回的 `feedback` facade；执行 `arm()` 后只在指定反馈的一次 setStatus、原 API admission 已通过处抛错。真实 canonical record 已保存，状态未写；原 owner 仍拥有存储/关闭 |
| `exerciseHandlingResultBoundary` | 新 open 反馈、实际 `reportUrl`；`mode:'partial'` 接上述 `statusFault`，`mode:'unknown'` 真保存后丢响应。关闭重开后原输入/步骤/活动可见，lookup 原 journal，只 report 一次；partial 不能重新提交已保存说明 |
| `exerciseContextUnavailableReturn` | 真实关联且缺 source 的 Context、完整 `filter:{queue,search,page}`。先验证同窗口草稿往返，再独立验证材料页 reload 的 literal fromFeedback/resource/filter 返回；reload 不承诺草稿持续。`requireSpecialFeedbackAddress` / `requireSpecialResourceAddress` 仅对真实合法 `?/#` 地址开启，不能用特殊搜索词替代地址覆盖 |
| `exerciseLargeLoadedCollection` | 原 space 中超过200条真实 Annotation，公共 list 实测200且 complete:false；25条/页与8页，选中后等同地址canonical记录/局部读取完成/有效编辑器再记基线；空筛及清除筛选后同身份/标题/正文/草稿守恒。详情完成、空筛与清除三个checkpoint保留对应DOM/截图/实际值，不以焦点或固定延时替代读取完成 |
| `observeWorkspaceDensity` | 已选中的真实长标题（至少40字点）/长正文（至少300字符）/至少6条实际讨论与材料样本；1440×900、390×844、320×844，检查主体/处理/编辑器/回复按钮在 viewport，记录截图/DOM配实际区域几何/字号及滚动/编辑器/抽屉连续。函数不从无溢出或像素数据自动宣布体验通过 |

partial 接点复用 public `Feedback.decisionsWithAdmission` 的真实失败通道，正如 canonical current-decisions cases 对 writer/status 分步 effects 的验证；没有复制领域规则、直接伪造 HTTP response 或安装第二 provider。执行结束由 fila 关闭 browser/service/owner 与移除 task data；故障 facade 不进入产品源码或固定服务。

1280 原四个 boundary helper 已通过，后续不重复。pending helper 使用 B 隐藏披露中的真实原尝试序列做释放前后精确相等检查，不要求空操作区存在于 accessibility tree；仍检查 A 原 request 的 saved、唯一 SDK回读和 B 身份/草稿/焦点。`verifyOriginalReplyReceipt` 是已有请求的只读终点，可在原 browser 已关闭时补 journal/data 见证，不能冒称恢复原窗口memory。`trackWorkbenchRequests` 为后续必要只读导航记录逐 request 的start/response/end phase/time与主框架导航，不为原来缺少phase的一次abort补造原因。`exerciseNarrowDisclosureRevision` 只复查新改的320/390目标披露/更多刷新/草稿/字号和阅读几何，不重跑原四个已过效果。

窄屏定向 helper 的准确输入为 `{page, spaceId, feedbackId, capture}`：Page 已准入实际候选，`feedbackId` 是该服务中真实保存的长内容反馈地址，`capture(label, geometry)` 留下对应截图、DOM 与测量。函数不要求某个固定地址或旧窗口 memory；为避开独立的大集合读取成本，可在新隔离小 owner 通过公开 API 保存相同标题/正文、六条讨论与材料，明确记录新身份和原素材来源。已公开读出的 FeedbackRead 中标题/正文来自 `record.record.metadata.title` / `record.record.content`，讨论来自 `discussion.responses.items[].read.record.content`；不是将整个读取响应作为新记录写回。

真实样本准备沿 `createContextClient({endpoint}).importCapture({capture})` → `client.createFeedback({spaceId, requestId, title, body, contextRefs:[{markerId:1, reference:imported.result.reference}], attachments})` → 六次 `client.reply({spaceId, feedbackId:created.feedbackId, requestId, body})`。capture 为已有真实历史保存数据，附件为公开读取的真实字节；各写入须返回 saved。新的 Context 引用/服务 provenance/资源地址由本次公共服务生成，不跨 owner 搬原引用或复制原请求、author、时间及元数据。此准备只写新隔离数据；原样本和既有请求保留只读。

调用 `exerciseNarrowDisclosureRevision({page, spaceId:'review', feedbackId:created.feedbackId, capture})` 后，在同一 Page 调整到1440×900，仅确认 `.feedback-subject-provenance` 仍有 `open`、完整标题和目标/材料可见、同一回复草稿保留，并记录桌面展开。320/390的阅读高度与同内容原观测比较，正文14px/控件13px和完整操作保留；不从更高的阅读区域或单张截图自动推导体验接受，也不重跑已过主链/四个边界。

该定向切片已由 fila 实际执行，并在[当前体验 Task 的1480接收](../../../products/.controller/inspection-integration/implementation/workbench-experience.md#1480-窄屏功能与视觉专业接受)完成原专业三图/操作/几何复核：320/390 的目标材料披露、更多中刷新、关闭返回原触发器与同草稿通过，同页1440展开保留。新隔离服务公开保存与原样本逐值相同的完整标题、430字正文、六条讨论和真实附件，使用新 Context 引用及新请求身份。320可同屏读约两段要求并继续固定回复，390能多读部分要求；讨论仍在同一局部阅读区下方，证据经入口披露。仍需滚动，未据此接受整体舒适度、触控/软键盘或辅助技术。此修正无需再改源码或重跑旧场景。

原207集合的公共读取已由1622候选在原server/space/actor、limit200/15s下单次3961.806ms真实返回200项/complete:false。large helper曾因过早保存占位“阅读与处理”而失败，原件保留；仅修详情完成点的1723续接现已通过25行、1/8→2/8、覆盖提示，以及c125在详情/空筛/清除三个checkpoint的完整身份/标题/正文/草稿及hash范围/反馈地址守恒，清除后回25行/1/8。三个checkpoint的原DOM与witness均相符，非只比较capture的基线值；这不意味着遍历全部8页。pageErrors空、无新增写入且临时资源清理，不重公共成本诊断、旧pending/窄屏/四个边界或build。专业Task已completed，原件与范围见[1723接受](../../../products/.controller/inspection-integration/implementation/workbench-experience.md#1723-专业接受与完成边界)；四个在线预览尚未换新资产，旧HTTPS一次无phase读取取消原因仍未知。

本轮随包/前缀接入的实际支持见[专业 Task](../../../products/.controller/inspection-integration/implementation/workbench.md)及 [run-state](../../../products/.controller/inspection-integration/evidence/integration/run-state.json) 的 `after.workbench/externalSession/serviceDiscovery`：fresh strict/build 与单资产公共包通过；真实外部 files/session/deep-prefix Workbench 完成正文、Context/state、附件、实际回复及同 owner 独立回读、深链刷新，pageErrors/failedRequests 均空，close 保留宿主路由。默认挂载/两个 owner 明确选择的管理读回切片已接受；原两份错误期待导致的 incomplete 报告保留。metadata/撤权401是 Page 连接结果，未证明 Workbench 已准入后换人。SQLite/native 完整管理 UI、HMR、多实例并发、完整布局/焦点/密度及所有未知效果恢复仍不能由这些有限结果推导。

场景与证据：`test/service-feedback/browser.mjs` 使用真实临时 File provider 验证认证→28 条集合→返回/草稿→回复/状态独立读回→丢失回执 lookup→处理声明/人工 confirm/reopen→Context 缺项→无原生能力/无旧入口。当前 native.mjs 沿 canonical createHostedApi 和显式准备的产品包图，验证独立凭据/票据、树、认证历史与窄屏；SQLite 临时数据和 synthetic relay 不推导真实业务页面支持。早期 File runner 证据保留原范围。实际截图/DOM/geometry、失败尝试与 cleanup 归[Task](../../../products/.controller/inspection-unified/tasks/workbench.md)。canonical hosted runner 只证明 task-owned SQLite service 与当前 Workbench UI；synthetic Runtime 不推导真实 xsaas Runtime 或生产采用，后者由集成任务拥有。

专业产品对照增补：Native的CurrentDocumentContext具名呈现当前app/route/project/session/connectedAt，明确RuntimeSession未提供可读页面预览；继续原树/调查两列，不改Runtime UI或准入。local Recovery的OriginalJournal优先呈现原native输入、派发/本地结果和独立副本回执，完整记录/路径/plan在Disclosure+CodeBlock。刷新仅重读原reference/digest，无回执保留未知、没有重发入口。
