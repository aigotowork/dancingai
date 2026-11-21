---
schema: task
agent: workbench-redesign-toga
status: completed
description: 将已认可的后台原型封装为正式产品可复用设计系统、布局与组件。
---

输入：[原型与资源/场景](../../../workbench/prototype/README.md)；[交付](../workbench-redesign.delivery.md)。专业入口 `.agent-guides/local/roles/design-system.md`，用户已授权实施，不再委派。

结果：可直接给 coder 使用的 canonical tokens、紧凑控件/状态与布局组件及 typed props；代表性完整工作区的 UIUX 场景；明确产品组件归属、公开 import 与交互约定。复用 packages/ui，不能复制 prototype/src 样本业务逻辑进正式组件或建立第二套主题/组件体系。保留公共 UI 消费者兼容；业务数据/授权/效果留其领域。界面依据当前原型，重点三栏队列-主体-证据、局部弹层、对象头/主次动作、紧凑集合/关系/状态、固定编辑区及窄屏/焦点连续性。

写入：packages/ui 的合适 canonical 资源和 exports、所需 UIUX 资源/场景；如果有 Workbench 私有布局，则放应用所有者并明确可消费边界；拥有本 Task 和自己的专业设计说明。不得改 API/存储/合同或组装正式 workbench 路由。不碰 prototype 与其6198服务。先报告采用的文件归属和 typed 接口草案，随后完成实际实现和受影响检查。与合同专员交换数据展示和动作约定，接口可用时立即通知 lope 释放 coder。

完成：组件源码、typed props、public import、场景入口、必要检查和宽窄屏实际观察均可消费，剩余真实业务接入由 coder 承担；关键视觉决定回写当前 owning design。不得止于设计文档。

## 当前结果

已完成本Task的共享封装、九入口通用呈现补齐与正式产品设计还原专业验收，提前交接 lope / nuza / nime且已实际消费，无设计系统阻塞。最终专业接受service-v22/local-v21，实际Layout/业务Block与宽窄结论归`uiux/evidence/product-acceptance-2026-11-16/review.md`；6199资产/原数据集成收口仍由nime/协调owner完成，不能从此Task completed推导Delivery接受。组件、typed props 和 dist 均可从 `@dancingai/ui` 使用；样式为 `@dancingai/ui/styles.css`，显式 `<Surface variant="workbench" density="compact" theme="light">` 选择已认可方向，默认 Runtime/Page 消费者保留原有视觉。

- 组件与类型权威：`packages/ui/src/patterns/workbench-layout.tsx` 的 WorkbenchShell / TaskPage / WorkspaceLayout / SubjectLayout；`workbench-controls.tsx` 的 Panel / NavigationItem / NavigationGroup / QueueItem / StatusIndicator / RelationLink / SearchField / Fact / ReplyComposer；全部同名 Props 由 `packages/ui/src/index.ts` 公开。复用既有 Surface / Button / Input / Textarea / Dialog / ObjectHeader / AsyncResult，不导入业务包或 prototype/src。
- token 唯一源：`packages/ui/src/styles/tokens.css`。`scripts/styles.mjs` 同步 CSS 与 src/dist 的安装串及TS编译输入；旧的被忽略generated.ts曾被TS优先解析，已纳入同一生成器派生，已证明 public uiStyles 与 dist/styles.css 逐字一致，避免增量构建的 JS 资源未拷贝造成分叉。
- UIUX 资源/设计：`uiux/systems/product` 的 workspace / controls / layout / theme 四组，真实 public components 的完整反馈工作区、控件状态、空槽和主题场景。当前决定归 `product.design.md`，用法与重跑入口归 `uiux/README.md`；无第二主题、无业务成功模拟。
- 受控边界：caller 持有主体/草稿/权限/结果；onSubmit 仅意图，不自动清空。普通状态与独立人工复核分别供应。evidenceOpen/onEvidenceOpenChange 控制窄屏 native modal，同一reader不重挂载。业务模型沿 `workbench/.docs/domain-model.md`，本Task未改合同或正式应用组装。

## 检查与实际观察

`pnpm exec tsc -p packages/ui/tsconfig.json`、`node uiux/scripts/check-types.mjs`、`uiux check .`、`uiux build .` 通过；所有 manifest 的 public symbols 实际导入成功。`uiux/evidence/results.json` 中37项有界断言通过（含6次native焦点轮转），0运行时错误；`static-results.json` 证明静态build的4组场景实际加载，控件提交/空槽切换可操作。基础组件10组浏览器回归通过（含新增嵌套原生Dialog），原件在 `uiux/evidence/foundation/2026-11-15T19-05-05.092Z/`。根安装/锁未改，无共享clean。

已观察1440×1000、390×844、320×844与390×600实际scene容器，并额外在真实390px浏览器视口操作证据modal。1440同时呈现四项队列、问题/预期/采集依据、材料/报告/回复和明确关联事实；窄屏队列横滚，搜索可操作，14px正文和固定编辑区保留。短屏对象头与正文共享局部滚动，编辑不越界。Escape/关闭恢复触发器，背景焦点被拒绝，主体/各主体草稿/同一reader DOM跨主题、密度、披露与宽窄返回保持。只读/pending/error/partial/unknown显式呈现，pending拒绝重复提交，unknown冻结输入且无重发动作，空搜索可清除返回。

nime提出wide重复“工作导航”标题已在Shell内隐藏视觉header并保留aria命名；narrow标题/关闭保持。浅/深/system模式已检查；深色输入使用#24242e背景和#eeeef5正文，状态含文字，不只靠颜色。UIUX宿主广域input样式泄露由限定scene适配映射到同一hui变量修复；工具owner反馈留 `uiux/.inbox/preview-style-leak.feedback.md`，正式产品无wb变量依赖。

截图：`feedback-desktop.png`、`feedback-390.png`、`feedback-320.png`、`feedback-short.png`、`feedback-dark.png`、`evidence-modal-viewport-390.png`，均在 `uiux/evidence/`。这是组件/场景证据，真实业务写入、权限与持久化、实际用户接受、触控软键盘和系统辅助技术验证仍由正式集成/产品验收承担。

## 当前预览与交接

UIUX：`http://192.168.2.178:6195/?system=product#product/workspace`；实际HTTP200，PID3750806，监听0.0.0.0:6195。重开为 `uiux dev . --port 6195`，勿重复占用已运行实例。认可原型 `http://192.168.2.178:6198/` 仍为原PID3657943且HTTP200；5432未操作。nime继续正式service/local消费，数据/动作问题直接回nuza，本组件owner可处理真实集成暴露的UI边界问题。

## 正式集成接收修正

lope v3发现真实host外置连接摘要叠加100dvh，正式应用发送按钮越界；原场景容器几何不能代替正式host接收。nime修host/页面职责与重复工具层；本owner已增 `WorkbenchShell fit="container"` 和 NavigationGroup，提供正确的受约束高度与三组导航边界。nime已确认实际消费。四个尺寸在增加40px外部host行的场景中均验证完整editor仍处于约束父容器；37项场景断言/静态build与场景检查通过。最终三组导航、320可操作搜索和固定回复已再观察。该canonical修正完成，Task恢复completed；正式产品v3拒收、后续真实host组装/视觉接收仍由nime/lope闭环，不以场景通过代替Delivery接受。

## 嵌套证据披露修正

nime真实host验证发现：原图Dialog的Escape通过React合成cancel冒泡，错误关闭父证据Dialog并丢失子层opener焦点。已在canonical `Dialog.onCancel` 加 `stopPropagation()`，配合既有 `preventDefault()` 只请求关闭当前层；public props不变。新增回归先复现红，再修复为绿：内层Escape/关闭不关闭父层，回到子opener，内层和父层备注保留，再Escape父层回外opener。TS emit和10组基础浏览器检查、UIUX静态构建通过；green原件 `uiux/evidence/foundation/2026-11-15T19-05-05.092Z/`，最初失败原件保留 `2026-11-15T19-04-34.496Z/`。已立即通知nime消费dist继续其真实geometry，不修改正式应用，也不重跑领域检查。

## 九入口页内能力修正

用户对正式材料页/九入口拒收后重开。canonical底座已加载，但目录raw链接、Select替代六侧面Tabs、资源仅导航卡、Panel正文无明确body/scroll组合，属于消费缺口与共享能力不完整；不通过全局--wb别名掩盖。已向lope/nime交付结构判断：复用ListDetail/Tabs并补PanelBody/CollectionRow/ReaderSurface等呈现边界，领域Context/Methods/Connections Blocks归nime。当前正在实现共享接口与非反馈代表组合，正式九页接受仍由应用与产品owner逐页核对。


### 本轮共享结果与证据

新增canonical `PanelBody / PanelGrid / CollectionRow / ReaderSurface / CodeBlock / MediaFrame`；扩展原 `ListDetail variant="panels"`、`Panel/Tabs fit="container"`、`ObjectHeader headingRef/headingLevel`，全部同名Props和public imports来自`@dancingai/ui`。源码仍归`packages/ui/src/patterns`、`primitives/tabs.tsx`和唯一styles/tokens；内部`use-compact.ts`仅复用实际容器测量，不公开成业务API。原默认continuous/content保持；Panel不自动给所有children加padding。CollectionRow anchor输出`aria-current="true"`、button输出`aria-pressed`，已提醒nime修实际返回query。ReaderSurface已提供阅读padding，避免内嵌PanelBody叠加。

约290px目录与弹性reader分离成panel；实际自身760px断点以activePane披露两个持续挂载pane。caller提供目录/返回、原链接focus与显式对象focus；不默认选首项/改route/替换缺失对象。Tabs复用Radix手动激活及forceMount，六侧面可达；CodeBlock转义文本，MediaFrame只消费真实child。nime已确认Context仍一个原生useServiceRead，workspace侧面按选择读取，rail默认保留；领域Blocks/数据/动作未迁入UI包。

新增UIUX `product/catalogue` 两个可操作场景：材料目录/六侧面/实际截图承载（明确是组件夹具，不冒充采集证据），以及职责/关系/方法/独立身份/原回执意图的组合。manifest/design/scenes/public binding与canvas已连接；共享设计和九入口“原型区域→业务Block→公共资源→实际源码/代表状态”映射在`uiux/systems/product/product.design.md`。应用诊断/实际逐页证据仍归nime，不并发改其记录。

检查：增量`node packages/ui/scripts/styles.mjs`与`pnpm exec tsc -p packages/ui/tsconfig.json`通过；public导出实际加载，安装uiStyles与dist/styles.css逐字相同。`node uiux/scripts/check-types.mjs`（修正图像导入后）通过；`uiux check .` valid，11个资源；`uiux build .`实际包含两场景及95.65KB图像资产。未跑已绿原生/旧反馈/嵌套Dialog套件。

`node uiux/scripts/verify-catalogue.mjs`30项定向断言通过：1440×1000/390×844/320×844/390×600；目录返回所选link焦点、选择聚焦真实对象头、Tabs方向键仅移焦点/Enter激活、缺失侧面、同pane/图像/输入DOM和值连续、空搜索清除、明确缺失对象不换首项、fixed footer、dark token、PanelBody显式padding和贴边表格、320px panel grid、0runtime errors。`verify-catalogue-static.mjs`6项通过：静态场景/图像加载、真实390px浏览器视口返回与输入保持、方法组合、回执意图不改未知展示、0runtime errors。

原件在`uiux/evidence/catalogue/`：`results.json`、`static-results.json`，宽/390/320/短屏/深色材料及宽/320能力组合截图。前两次driver失败（forceMount六面板的strict locator、focus模式下隐藏tile几何）原结果保留`first-run-driver-failure.json`、`hidden-tile-driver-failure.json`；对应读取已修为active panel与可见canvas，非产品行为失败。旧`remaining-results.json`仅为当时driver原件，不计green结果。能力截图后续聚焦tile并用足够高host捕获完整窄屏纵向内容；不把全长图片误作一视口。

实际设计观察：桌面目录行、对象身份、六侧面/媒体、固定返回footer明确；320去掉场景重复padding后有288px工作区，六Tabs局部横滚、目录入口/返回可达。能力页桌面三面板比较，窄屏按顺序纵向阅读，表格贴边、facts正文显式内边距；不声称全部面板同一视口。图像为已存在UIUX真实截图，仅验证图像frame。触控软键盘/系统辅助技术、正式九页视觉/真实host高度与全部业务路径仍属集成接收，未被这些场景覆盖。

UIUX `http://192.168.2.178:6195/?system=product#product/catalogue` 实际200，原PID3750806；认可原型6198实际200，仍原PID3657943。无prototype/native合同/正式应用组装改动，无停实例/共享clean。公共接口先行通知已释放nime消费；本轮最终结果交lope，专业Task completed，Delivery继续active。

nime最终确认（消息#14293）：已将Context/local恢复返回焦点匹配修为aria-current=true，去除ReaderSurface双padding并给identity头显式16px；真实host逐页稳定读取与窄屏路径继续由其验证。本owner不据其首轮截图宣布页面接受。

### Panel对象头归属补充

lope初读正式candidate仍见资源/历史/恢复对象头贴边且20px；本Task为此共享呈现补充恢复active。扩展ObjectHeader variant=panel统一16px内距与16px主体字级，由nime去除应用重复padding并全页消费；本owner补场景和定向宽窄几何检查，正式页面/媒体caption操作仍由nime接收。


Panel对象头补充已完成并立即交nime：`ObjectHeaderProps.variant?: 'default'|'panel'`，panel直接放Panel内，canonical拥有16px四周内距与`--hui-font-subject`16px标题；默认20px及TaskPage24px保持。应用需删除旧对应padding/外包PanelBody，不能重复叠加。材料UIUX已消费同一variant，不使用局部选择器补丁。

增量UI TS、UIUX authoring types及static build通过；`verify-panel-header.mjs`9项定向检查通过，0runtime errors（1440与320×600标题字级/和reader正文同16px对齐/页面标题24px/footer有界）。`panel-header-results.json`与两张截图归原catalogue证据目录。观察320短屏：对象身份与六侧面明确，返回仍可达，媒体在有限阅读body中局部滚动；本图不证明实际图片caption/放大/下载可达，nime按真实host实际材料继续验证。先前30项目录/reader和6项静态结论在原范围保留，未机械重跑。此共享Task再次completed，正式candidate初读仍未整体接受。

### 材料pilot纯观测透传

gabi/nime对齐命名Layout/Block pilot时，按请求给ListDetailProps增加可选`data-ui-layout`/`data-ui-block`并透传原根div；无wrapper/领域ID/行为变化。应用与原型分别由nime/gabi添加最终标记和真实组件映射，本owner未改其文件。增量UI tsc及public @dancingai/ui静态渲染确认属性落原根、两个pane结构保留；此低影响观测增量不新增测试、不重跑绿色交互/几何套件、不扩张v17实际可用性/6199切换接收条件。源码/dist已通知三方可用；共享Task状态保持completed。

## 正式产品设计还原专业验收

按lope消息#16698接回完整专业责任，直接对认可6198及service-v19/local-v18实际候选做Page Layout/业务Block宽窄对照。先消费nime自检、diagnosis/ready/final原件，补必要实际host只读观察，不重跑绿业务。共享缺口由本owner修，业务组合直接交nime并复核，最终专业结论由本owner给出，6199切换等此结论。既有共享Task专业结果保留，不再以组件场景替代正式页面接收。

首轮实际专业对照已完成：九入口1440×1000/390×844原型与实际候选配对36图，补另一profile边界和本地选中反馈；当前结论/证据归`uiux/evidence/product-acceptance-2026-11-16/review.md`，设计决定回写`uiux/systems/product/product.design.md`。五项需修已直接交nime且获确认同slice处理：Overview连接/路径/最近留存Blocks、Context显式深链首次visual、local Recovery输入/回执优先与完整原件次要披露、紧凑ResourceRelationships、Native CurrentDocumentContext。其余基于真实profile的结构适配逐项记录理由，未用UIUX/typecheck/功能绿替代页面判断。等待新不可变candidate后本owner亲自复核；Task active。6199已在新暂缓消息到达前按旧授权切换，不回滚数据或重复切换，实际运行不等于专业接受。

service-v20/local-v19已实际复核24图+4张Overview390下半区：Overview、Context、Recovery、Native四项修正专业接受，均0pageerror/横溢出，Context同reader/摘要刷新与跨宽窄保留已亲验。首个driver错误期待同hash切窄屏重置图像，已修期待并保留原件，不是产品失败。资源随后service-v21/local-v20只缩Source仍使local320出现第四行，关系区228px/reader约156px；本owner与nime均如实未通过，方法滚动/返回本身已可操作。当前唯一待办是nime对关系选择钮可见名再作有限压缩、aria保全称并先实际量宽，随后本owner只补资源最终片，不重跑已绿其他四项/领域写路径。准确证据与差异归上述review，Task active。

最终service-v22/local-v21资源修正已专业接受，Task completed。实际Source/Review短名保全称aria，local320关系三行、reader约192px；本owner10张最终资源图及4张首末方法滚动图证明完整方法/状态可读、中心可见、目录返回原选项焦点，0pageerror/横溢出，原件归`resource-v22-v21`。五项实质差异至此全部闭环，已立即通知nime继续原授权下的集成收口；其余四项和九入口/双profile沿准确已有原件与未变源码，不重跑已绿业务写入。nime最终定向核21资产hash/390/320/0mutation，shared既有type/UIUX/build/交互检查保持原范围。认可6198/UIUX6195仍原PID且200，无停实例/共享clean/native合同/正式组装改动。本owner最终结论已写当前review与product.design.md，lope当前AgentX不可达，向其投递结果并保留投递状态，另告知bigboss/应用owner。

最终投递完成：AgentX `send @lope --intent inform --file /tmp/workbench-design-final-result.md` 返回`Sent to: lope`，已将完整结果送达lope；bigboss亦已告知。先前lope停止导致的进度投递失败不影响此最终成功回执。设计侧无剩余工作，不由本owner代改Delivery或应用组装/host。
