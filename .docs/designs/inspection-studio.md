---
schema: document
status: active
description: Inspection Studio正式浮层、面板材料、对象数据工作区与原生接入边界。
links: [../../playground/prototypes/inspection-studio/README.md, ./unified-feedback.md, ./object-inspection/global.md, ../../.controller/tasks/inspection-studio-integration.task.md]
---

# Inspection Studio

正式 Page、React 和 browser 接入只提供当前 Studio。旧版面板及其手动挂载入口已从源码移除；历史实现可通过 Git 查阅。

用户确认的 [v1.4 原型](../../playground/prototypes/inspection-studio/README.md)是视觉和交互基准。正式实现复用原 Page、Runtime、HTML、CSS、对象及 Notes/Feedback owner，不导入原型样本，不建立另一个草稿或对象注册表。

公共browser mount、React挂载及没有Runtime插桩的页面消费同一Studio体验。Runtime/DOM能力来源和服务生命周期由内部适配负责，不构成需要项目使用者选择的另一套面板。所有宿主保留同一反馈标题工具、新建、反馈记录（草稿/已发送）与原编辑器；标题被外层接管时必须交还原按钮。HTTP连接配置通过标题栏图标按需打开，不占据常驻编辑行；真实未确认提交仍有核对操作，已确认成功的历史journal不显示为未知结果。

同源页面间的面板打开偏好只在当前页面提供相应能力时生效。没有 Runtime 的页面忽略此前的 Runtime 打开偏好：工具栏仍可用，工作区不会显示没有内容的浮窗。

## 工作区

一个可拖动、有视口边界的浮层容纳 Inspector 和反馈。顶部图标切换 HTML、React、CSS、对象与数据；选取按钮左侧选择组件/元素，右侧选择文字。宽度与分区可调，可暂时专注当前区块。详情独立滚动，复制、截图、保存和加入操作保持在底部。Inspector 标题栏的叉关闭整个浮层，包括反馈分区；顶部工具条仍可用于重新打开。隐藏面板保留原选中对象、范围、草稿和编辑器身份。

HTML/React 通过概览、属性/状态、结构分层；原 Runtime 能力通过标题栏更多图标进入。结构导航是可搜索的显式覆盖区，可悬停预览、确认深层对象；原 picker 的命中、祖先选择、Escape、焦点及生命周期继续归原 controller。源码入口只提供已有真实位置，不声称可读取源码正文。

结构范围为当前对象或页面；向下 N 层包含根及最多 N 层后代，支持连续非负整数和全部。树、复制及上下文共用投影；轮廓使用其可测且在视口内的节点。外部标签避让其他标签和浮层，保留边界引线与父子关系。最多绘制 200 个可见节点，范围投影遵循原 2000 节点预算；空间不足时保留边界、隐藏无法安放的标签。

## 当前面板材料

| 面板 | 加入内容 |
| --- | --- |
| 概览 | 原对象身份、源码位置、props/状态或元素属性，以及已观察的结构 |
| 属性与状态 | 原 props 和状态观察；界面显示已命名 Hook 的名称和值 |
| 结构 | 当前根、N 层或全部的精确投影、来源和范围 |
| CSS | 按当前搜索、Tokens/样式类、默认值过滤后的实际显示文本 |
| 对象与数据 | 当前对象的数据和关系；结构页保留原范围。显示视图不再丢弃已观察的关键数据 |
| 截图 | 完成的图片原字节与真实范围 |

面板复制及反馈正文使用可读的类型摘要：React 的位置、Props、状态和组件树，HTML 的定位、属性/状态、尺寸与元素树，对象/Canvas 的数据、关系与结构。完整 JSON 只作为可读取原件保留，不能用包装字段转储代替摘要；采样提示不进入正文，关键字段未提供则明确标注。

HTML/React 面板保存为 JSON 资源，包含 `origin.kind/scopeId/nodeId/view`，结构另含 `scope/depth`；内层 `ContextCapture` 保持原严格合同。对象材料保留来源代次、句柄、观察时间和视图，只序列化标准观察，不序列化原生 JS 实例或函数。

相机先采当前组件/元素，点击父级或页面才请求该范围；复制、下载、加入使用同一张已完成图片。切对象、撤回页面或取消后，晚到结果不能污染新对象。页面范围沿原 provider 当前可见视口，不承诺无限长页面拼图。编辑器加号截图成功后直接收集；原生图片粘贴保存为图片资源。

材料进入原 Notes/Composer/Ideas，保持原字节、CAS、提交 journal、逐项结果与 unknown/partial 恢复。成功来自真实 API；未知结果核对原请求，不自动重发。

## 对象与数据

共用浮层和操作，内容按“来源 → 对象 → 概览 / 数据 / 关系 / 能力”组织。DOM、React、Canvas 和业务对象从已发布的 `window.dancingai.inspection` 借用，适配器不重复注册。

一般关系是带类型的链接，可跳转其他来源，不假设父子树。不可见对象仍可查看、加入材料。高亮、对象/场景截图及导出只在来源实际提供时出现；图片显示真实的 `object/scene/viewport` 范围。属性变化需显式刷新，来源注册/撤回订阅不冒充业务属性更新流。界面可读方法说明，不隐式执行原生方法。

属性值共用 `StudioValues`：每项默认单行 JSON 摘要，长内容省略，点击或键盘确认后在独立 Dialog 查看完整格式化值；关闭回到原行。数组不默认展开成整段，不使用折叠箭头。复制和加入仍取完整观察，不保存摘要截断文本。

能力页的原生方法使用可搜索的紧凑列表；默认按名称显示非下划线方法，搜索覆盖原描述的全部方法。代码图标打开当前完整句柄、`objects.get`、参数数组和原生方法调用的 JavaScript 示例，可复制到所属页面 Console。显式业务描述提供参数时同步显示；浅层反射不能推导可靠参数表单。参数数组默认是未填写状态，执行前会提示补全，不把浅层反射方法误当成零参数方法；确认无参数后可显式填写 `[]`。对象参数使用所属页面的真实实例，例如 Three.js `add` 需要 `Object3D` 而非 JSON/undefined。复制复用 Page 的 HTTP/ShadowRoot 兼容工具，模态弹窗中的临时复制字段放在当前 dialog 内，保留焦点。此入口不运行代码、不猜测 method RPC。JSON client 的 `getOperations/invokeOperation` 仍只调用原合同支持的组件 operation；不代表全部 Canvas 原生方法已成为远程操作。

## 共享设计系统归属

Inspector、HTML/Runtime/Canvas/对象详情、反馈Composer/Ideas与CSS检查器统一消费 `@dancingai/ui` 的 `studio` Surface变体、canonical `--hui-studio-*` roles和有界布局。公共 `ToolPanelLayout` / `ValueSummaryList` 与DOM布局class的合同、示例和目录归[工具布局](../../uiux/systems/product/layout.design.md#有界工具面板与值摘要)，主题与host投影归[Studio主题](../../uiux/systems/product/theme.design.md#studio-紧凑变体)。Page保留具体对象和交互编排，不再拥有独立的颜色/紧凑尺寸表；以下原型提取记录说明视觉来源，不再代表tokens的当前归属。

选中组件后新增长状态，不能改变内容挂载区的可用宽度。共享挂载/值行布局限制最小内容宽度，值摘要省略但详情、复制和材料保留完整观察。独立嵌入Surface跟随上层明暗主题，草稿和选择不因主题或尺寸变化而重建。执行和正式入口证据归[统一任务](../../.controller/tasks/studio-design-system.task.md)。

## 实现归属

以下路径相对于 `packages/`；精确类型归原生合同及生成 schema。

| Block | 实现与供给 |
| --- | --- |
| 浮层、分区、ToolPanel | `page/src/v2/layouts/studio-layout.tsx`，公共 drag/preferences |
| Workspace | `page/src/v2/workspace.tsx`，原 HTML/Runtime/iframe/Canvas/反馈会话 |
| Inspector | `page/src/context-workspace/studio-panel.tsx`，原 provider/readSnapshot/capture |
| 轮廓与标签 | `inspection/src/overlay/exploration/structure-preview.ts`、`boundary-labels.ts` |
| 对象工作区 | `page/src/context-workspace/objects/adapter.ts`、`panel.tsx`，正式对象门面 |
| CSS | `page/src/context-workspace/css/` 与原 `inspection/src/overlay/css-workspace/` |
| 截图范围 | `page/src/context-workspace/studio-capture.ts`，原 preview/RPC 与 HTML/iframe port |
| 本地 React | `page/src/local/react-panel.tsx`、`react-studio.ts`、`react-image.ts`，原 observer |
| 反馈与材料详情 | 原 `page/src/feedback-ui/{ideas,context-composer}` 及 owning/borrowed/service wrapper |

## 原型提取与真实绑定

2026-11-16 用户指出此前接入沿用旧面板，未实现确认的原型。以下正式呈现直接提取 v1.4 的 `styles.css`、`compact.css` 和业务区块，再绑定原生供给；该次纠正没有重新设计 HTML/React/CSS 的体验。

| 原型 Layout / Block / Component | 正式实现（相对 `packages/`） | 原生供给或作用 |
| --- | --- | --- |
| `StudioLayout`、`InspectionConversationLayout` | `page/src/v2/layouts/studio-layout.tsx` | 原 drag/preferences；380×700 默认浮层、header 拖动、右下角宽高缩放、分区、专注返回；保留已挂载面板 |
| `Tool`、`ViewTabs`、紧凑展示角色 | `page/src/context-workspace/studio-controls.tsx`、`studio-styles.ts` | 原 Button/Tooltip；26px 操作、34px 标题、36px 主体标题、38px 固定操作栏 |
| `InspectorPanel`、`ObjectOverview`、`StateReader` | `page/src/context-workspace/studio-panel.tsx`、`local/react-panel.tsx` | 原 `InspectionProvider`、Runtime snapshot、local observer；平铺值行和状态摘要 |
| `StructureDepthControl`、结构导航 | `page/src/context-workspace/studio-panel.tsx` | 原结构投影、hover/selection、外部轮廓；连续深度/全部/恢复有限值共用范围 |
| `CssTokenWorkspace`、`TokenControl` | `inspection/src/overlay/css-workspace/{browser,tokens,editor}.ts`、`visual/studio-styles.ts` | Page 真实观察、原 preview lease 和 matching impact；颜色/数值/字体/布局可视控件 |
| CSS 搜索、修改过滤、固定 actions | `inspection/src/overlay/css-workspace/layouts/workspace.ts`、`page/src/context-workspace/css/` | 当前可见过滤同步复制/加入；可解析的 root Tokens 排前；不伪造未解析声明值 |
| `CaptureWorkspace` | `page/src/context-workspace/studio-panel.tsx`、`studio-image-dialog.tsx` | 原选中/父级/页面截图；CSS 也使用原截图链；已完成图片复制/下载/加入 |
| `FeedbackComposer`、`MaterialTray`、`DraftEditor` | `page/src/feedback-ui/context-composer/{blocks,view,layouts/composer,layouts/studio-styles}` | 原 Composer 材料与草稿；24px 横向材料、无边框正文、38px 常驻操作、紫色发送 |
| 会话记录、更多设置、材料详情 | `page/src/feedback-ui/ideas/{blocks,view,layouts/workspace}`、`context-workspace/feedback-panel.tsx` | 显式浮层；标题工具借到唯一反馈栏；原 CAS/journal/partial/unknown 核对保持可达 |

宽度调节沿原型为 320–620px（窄视口实际宽度受视口约束）；分区为 35–70%，短视口进一步保证反馈区至少 150px。默认文字保持可读，不通过缩放整块内容匹配截图。高级诊断保留原能力，以同尺寸图标披露；窄屏优先缩略模式徽标，不挤压操作。

## 能力边界

本地 React 使用原观察和真实 DOM 图片，不伪造 Runtime session；JSON 资源沿原材料端口保存。iframe 原端口没有多组件轮廓或本地 React 页面截图时，相应能力不显示或不可用。

CSS Tokens 使用颜色、数值滑块、字体/枚举及原可视编辑器。预览归原 lease，关闭或换目标回滚自身覆盖。影响高亮来自可读样式中的变量引用和选择器匹配，最多 200 区域；不证明级联胜出，不覆盖跨域不可读样式、完整 Shadow DOM/伪元素、容器/scope 条件和全部动态继承。iframe 不伪造父 Document 影响区域。

## 运行与证据

根目录执行 `node scripts/build.mjs inspection`、`node scripts/build.mjs page`；合同更新后运行 `node packages/page/scripts/generate-client.mjs`。`node scripts/dev.mjs` 启动真实 Playground/API/Workbench；`DANCINGAI_DEV_HOST/PORT`、`DANCINGAI_PLAYGROUND_DATA` 可指定隔离实例。

[浏览器配方](../../packages/page/test/experience/inspection-studio-browser.mjs)向指定隔离服务提交一条标记反馈，通过原 SDK 回读正文、面板 JSON、CSS 及图片字节。业务测试来源只在该 Document 注册。

```sh
STUDIO_TEST_ORIGIN=http://127.0.0.1:6237 STUDIO_TEST_ISOLATED=1 node packages/page/test/experience/inspection-studio-browser.mjs
```

证据默认保存于 `.local/inspection-studio-integration/evidence/`。2026-11-16 完整六组检查通过，页面错误为空，单次正式批量提交、九份材料回读及 320/390px 边界通过。相关构建、类型、回归和差异见[接入任务](../../.controller/tasks/inspection-studio-integration.task.md)。

该API闭环之后，因用户指出正式界面偏离原型，又完成了上表的原型提取批次。最终真实Chrome的`fidelity/live-report.json`、`disclosures-report.json`均通过且无页面错误，复核了组件/状态/连续深度、真实截图及直接收集、CSS computed修改/材料/回滚、专注返回、历史和设置；未重复提交正式反馈。320/390px Runtime标题所有操作均26px且无重叠；390×400视口反馈区仍有150px。配方和截图留在同一`fidelity/`目录，当前接入入口为`http://192.168.2.178:6237/`。

视觉比较为同Chrome、1440×1000、默认/专注/披露状态的完整浮层及Block裁图。已观察到380×700浮层、标题/主体/操作栏和紧凑值行保持原型的关系与密度；真实宿主初始y58与原型y80不同，返回行约有1.4px高度差。当前真实Playground与Reading Room原型的数据、数量和图片不同，这些图不能证明同fixture像素一致。CSS已解析值排前，未在root解析的声明保留原来源证据；复杂值使用原高级编辑器。Canvas专门增补归独立任务与5460入口，本次没有用6237默认无Canvas来源宣称它已通过。


## Canvas 与统一对象面板的实际映射

本地 Canvas 通过正式 `workspace.tsx` 的 Runtime ToolPanel → `CanvasRuntime` → 同一个 `ObjectInspectionPanel` 呈现；不是示例独立 UI。四库实例注册后，来源下拉只显示当前确有对象的画布。通用“对象与数据”入口也能枚举同一批来源；准星只在 Runtime 画布入口传入，通用入口使用列表选择。

| 能力 | 当前面板入口 | 边界 |
| --- | --- | --- |
| 精确命中与对象选择 | Runtime 来源下拉、标题准星、对象列表 | 需应用注册原库实例 |
| 属性和对象信息 | 概览 / 数据 | 使用刷新操作重新观察 |
| 对象关系 | 关系页，可跳转目标 | 不强制把所有关系变成树 |
| 层级和高亮 | 结构页的当前/场景、连续深度、边界、外部标签；树行悬停/焦点与对象行眼睛 | 结构只取同来源 contains；悬停结束释放原生高亮租约 |
| 对象区域 / 整场景截图 | 底部相机 → 对象截图 / 场景截图 | 区域截图保留背景与遮挡 |
| 透明对象导出 | 相机 → 导出对象 | 仅 Konva/Fabric；Pixi/Three 不显示该操作 |
| 反馈材料 | 图像对话框加入反馈；底部加入当前面板上下文；编辑器＋当前对象截图/结构 | 原 Notes 端口；PNG与预览同字节，结构材料使用当前观察范围 |
| 原生对象发现与方法 | 能力页字段摘要、方法搜索、代码图标 | 复制当前句柄的原生JS调用示例；运行地点为对象所属页面，不猜测JSON调用协议 |

现有5460四库真实Chrome验证覆盖上述主要选择、截图、结构与图片加入路径，报告 `.local/canvas-objects/report.json`；6237默认无Canvas实例，不用于证明四库呈现。

Canvas 与通用对象的快捷采集结果直接使用原生 PNG / JSON 资源，不构造 React `ContextSnapshot`。编辑器＋的对象结构与结构页共用当前根、场景范围和连续深度；截图默认采当前对象，完成即加入原草稿。来源切到 Canvas 后标题栏移除未激活的 React 控件。Notes 只读操作复用已挂载编辑器，不再次调用 `show()`；因此材料枚举不会取消进行中的异步截图或改变当前检查焦点。

### iframe Canvas

同源及原协议已准入的跨源 Canvas 均使用上述同一个 `ObjectInspectionPanel`，已移除远端旧explorer面板。`frames/canvas-adapter.ts`缓存有界原生观察，`frames/canvas-execution.ts`在目标Document执行观察、对象/场景截图、透明导出及可撤销高亮；通过既有FrameTarget传值。外层的结构深度/投影仍是同一份；多对象轮廓和外部标签在子文档测量、绘制，子页面滚动/缩放重新测量，标签点击通过租约回传选择。原生对象引用不跨通道。

PNG和面板JSON保留目标URL/frame路径，沿外层原Notes端口收集；目标导航、移除、换源、晚到结果遵守原frame generation与对象句柄校验，已冻结材料保留。跨源仍需子页接入并允许精确origin，不绕过浏览器隔离。运行中的示例为 `http://192.168.2.178:5460/iframe.html`。

`node examples/test/verify-canvas-frames.mjs`以隔离HTTP/Vite与真实Chrome核对同源/跨源各四库：单行值及完整详情、方法代码、结构范围、子文档高亮与多节点轮廓、PNG原字节和frame来源、原子页编辑器不变、移除frame后外层材料保留；两组errors=[]。证据 `.local/canvas-frames/report.json`、同目录截图及`browser.log`。5460实际入口另核对1016字符字段数组在240px值列只占约18.6px一行、详情和方法代码可达；截图不证明所有数据或所有视口都完成视觉验证。原本地320/390px验证保持其原范围。


2026-11-16 原生方法复制修正：用户报告 LAN HTTP `navigator.clipboard.writeText` 不存在及空参数 `Object3D.add` 告警。methods.tsx接入现有copyText；method-code.ts生成需显式填写args的模板，不执行或猜测参数；无参数描述时就地提示。HTTP fallback同时修复dialog外字段被inert导致复制空文本。验证入口：`pnpm exec vitest run packages/page/test/native-method-code.test.ts packages/page/test/copy-text.test.ts`、`node packages/page/test/native-methods.browser.mjs`（独立临时LAN HTTP，真实Dialog/按钮/复制事件，未填args不执行、补全原生对象后正常调用及复制失败反馈）、`node scripts/build.mjs page`。未修改原生方法合同、已有业务对象或运行服务数据。

### 浮窗拖动与缩放（2026-11-16）

主 Studio、独立反馈/想法窗口及 Inspection 的值详情、图像、方法和复制窗口统一使用 header 拖动和右下角双轴缩放；去掉侧边单独调宽及顶部窄拖条。标题按钮/输入不触发移动，尺寸调整固定左上角，拖动/窗口变化保持可达。检查和反馈之间的分隔线只分配内部空间。嵌入式面板由宿主分配尺寸，不叠加独立拖动。详情小窗在当前挂载中保留移动和尺寸，关闭不清空正文；正文独立滚动。

公共 `ui/dom` 提供 `bindFloatingPanelResize` 和可委派可见 heading 的 drag，Dialog 的 `floating` 为显式选择，不改变其它业务的默认模态行为。Chrome 验证主窗口 header 移动、固定左上角缩放、详情移动/缩放/重新打开、390px viewport 可达；10 项便携交互测试及 ui/page 正式构建通过。证据 `.local/panel-gestures/`。


### 排障提示与选择边界复核（2026-11-17）

反馈附件 `inspection-runtime-overview.json` 暴露了两条独立缺口：概览采集丢弃已观察的 props/结构，材料正文直接展开传输包装。现在所有视图保留已观察的关键数据，由同一个事实摘要投影负责面板复制与反馈正文；不额外触发采样或推断未观察状态。

| 检查对象 | 排障正文保留 | 正文移除 |
| --- | --- | --- |
| Runtime / 本地 React | 源码位置、Props、具名状态或实际槽位、当前结构 | 渲染转储、插桩内部属性、原始协议包装 |
| HTML | 唯一定位、可访问属性与状态、位置尺寸、可见内容、当前元素结构 | 重复名称、采样包装 |
| 统一对象 / Canvas | 来源、对象身份、当前数据、类型关系、已观察结构 | 传输句柄包装、图片 base64 |
| CSS | 当前过滤结果、属性值、声明位置、实际读取失败 | 重复采样说明 |

源码、状态或结构未提供时明确说明；实际读取失败不因去噪而消失。结构沿用当前根和深度，有界正文明确省略，完整原始附件仍可读取。选中的 Runtime 叶子必须保留在结构投影中，不能被同文件技术节点过滤规则删掉。Workbench 的侧栏导航项、搜索、工作区切换、用户菜单及顶栏面包屑、连接菜单具备独立 React 边界。

验证：Page 增量 TypeScript 编译、35 项提示/材料交接测试、HTML 6 项交互测试、本地 React 9 项及选中叶子结构回归 1 项通过。原 6237 页面真实 Chrome 验证独立子组件选择与源码/Props/状态/所选结构复制；浏览器配方为 `workbench/test/inspection-prompts.browser.mjs`。测试不提交用户反馈。Canvas/对象提示使用合同样本验证，不将默认无 Canvas 的 6237 页面作为四库运行验证。

### 插件显式连接已有本地工作区（2026-11-17）

Browser `connectService(endpoint)` 路由至当前 Document 的原 local owner；本地模式默认不发现服务，用户点击已配置地址的插件后才惰性载入 HTTP 服务。稳定的原 Composer submission port 读取当前准入状态，连接不替换编辑器、观察器、草稿和材料，也不自动提交。同地址重复激活复用连接；目的地变化必须通过原 journal guard，无结果待核对/进行中的操作才可切换。凭据、actor或自定义传输由宿主管理时拒绝跨目的地转移。

插件空地址只唤起，不能隐式撤销已有连接。完整 service-backed Runtime 的 inspection transport 继续由项目 endpoint 所有，不被该 HTTP 反馈操作改写。旧页面 owner 不支持此操作时明确提示更新接入并刷新。

6216 Reading Room 入口默认安装真实本地 Studio，`?tools=prototype` 保留原型。原型 Canvas 仅作为被检查的业务样本，真实模式禁用模拟选择和原型工具栏；CSS/HTML/本地 React 观察与反馈归公共 Page。该页面没有声称已安装完整插桩 Runtime。


2026-11-17 材料详情补齐：反馈中的“查看材料详情”原先仍直接展示 JSON，没有消费已统一的复制/提交摘要。现在 Context 引用及已识别 Inspection 资源默认显示同一份事实摘要，原始数据置于收起的披露区。HTML 将位置、尺寸和属性状态合并一行，角色在元素标题旁展示，结构保留当前/页面范围和深度；通用 gaps 不进入默认视图，真实读取失败保留。完整材料字节不改写。Page TypeScript 编译、32 项摘要测试和 3 项草稿/材料详情/上传预览测试通过。

真实 Chrome 在 6237 页面挂载同一 Composer 的内存材料样本，验证默认可读摘要、原始数据展开/收起、关闭回焦及 390px 窄屏可达。桌面和窄屏摘要均可直接看到范围与树，无默认 JSON 转储；未写入服务草稿或提交反馈。截图 `/tmp/inspection-material-desktop.png` 与 `/tmp/inspection-material-mobile.png` 为本次临时验证，不属于持久发布证据。


### 结构范围改为主动聚焦（2026-11-18）

结构默认从全局根展示；选中对象与聚焦根是独立状态。点击树、页面拾取或导航只更新选中对象和详情，只有“聚焦所选组件”才把该对象固定为结构根；“返回全局”清除聚焦。聚焦根和全部后代仍受展示层数限制，深度不因选择、聚焦或返回全局重置。页脚显示聚焦根名称；跨 provider kind/scopeId 清除旧根。树、边界、复制和反馈材料共享同一个投影，材料 origin 保留 selected/page 范围并附实际 rootId。

| 场景 | 操作及期望 | 验证入口 |
| --- | --- | --- |
| 初始全局 | 选择另一个对象仍展示全局 | portable/interactions |
| 固定聚焦 | 聚焦父组件，选择子组件，根和同级结构不变 | portable/interactions |
| 继续深入与返回 | 显式聚焦子组件后缩小范围；返回全局恢复全局，保持深度 | portable/interactions |
| 各消费一致 | 树、页面边界、复制和加入材料沿用实际聚焦根与深度 | portable/interactions、portable/html |
| 暂时收起 | 保留全局范围与展示层数 | portable/html-explorer |

验证：Runtime/Studio 41 项、HTML 6 项、HTML explorer 3 项、本地 React 投影 9 项通过，Page TypeScript 无输出检查通过。6237 原页面真实 Chrome 验证默认全局、显式聚焦、选中子组件后保持原 3 节点投影、继续聚焦及返回全局；未提交反馈。桌面截图显示紧凑结构工具栏与页脚“全局 · 向下 2 层”。390px 检查确认控件仍在渲染，但截图未呈现 Inspector，不能据此声称完成窄屏布局验收。


### 选择详情不重置结构与会话（2026-11-18）

调查确认两处叠加重置：`prepareTargetChange` 每次选择都重跑会话准备并发布空选择；Studio 又在每次 nodeId 变化时清空详情和结构，以 Promise.all 等两者一起恢复。当前会话已准入且相应能力有效时，目标切换复用该会话，只读取目标摘要；Studio 分开管理结构清单和所选详情。已在清单中的对象切换不重读结构，已有树行与顶部操作保留。首次读取、显式刷新、重新进入可见面板或选中清单外对象时可更新结构；更新期间保留原结构，provider 变化清除原范围。旧请求继续受选择、provider、active 和取消信号约束，不能覆盖新详情或结构。

| 场景 | 不变量与检查 |
| --- | --- |
| 同会话选择第二组件 | 控制器仅发摘要请求，不发连接/能力准备请求，不发布空选择或 waiting 状态 |
| 聚焦后选择已知子组件、等待详情 | 不读结构；同一批树行和导航按钮保留；标题使用已知清单名称；材料操作等待新详情 |
| 无关父级重渲染、改变深度、返回全局 | 不额外读详情或结构 |
| 显式刷新、隐藏后重新进入、未知对象 | 允许更新结构；旧请求不能覆盖新范围 |
| 页面普通计数按钮 | 不重置检查树和顶部导航，不出现标题读取中闪烁 |

验证：Studio/Runtime 42 项、HTML 6 项、HTML explorer 3 项、控制器选择/恢复与页面草稿 22 项通过；Page TypeScript 编译通过。原 6237 Playground 真实 Chrome 验证聚焦→选择子组件→连续点击页面计数→改变深度→返回全局：原树行与顶部导航节点保留，树行移除数 0、标题读取中闪烁数 0，无 pageerror。可重复入口：`node workbench/test/inspection-stability.browser.mjs http://192.168.2.178:6237/`；只操作页面样例与检查面板，不提交反馈。


### Workbench 同 Document 导航保留工具（2026-11-18）

6237 `/dancingai/ui/` 的真实会话页复现了 Playground 未覆盖的第三条重置：React `DancingAI` 将整个 href（含 hash/popstate）放入挂载 effect 依赖，Workbench 切换页面即释放 Page/Runtime lease 并重建全部面板。现在公共组件的 lease 跟随组件及 Document；endpoint/service/frames 配置变化或卸载才替换。Runtime 服务装配的有效性同样检查原 Document，而每次采集仍由原 URL、选择和取消信号保护，local HTML 的 URL scope 仍由原 owner 撤回重建。

回归：`portable/react-owner.test.tsx` 验证 hash/popstate 和普通重渲染保留 mount，配置变化与卸载释放 lease。`workbench/test/inspection-workbench-stability.browser.mjs URL` 在真实 Workbench 会话页依次聚焦、选择子组件、点击“资源与能力”导航、改变深度和返回全局，验证原树行和顶部导航保留。该环境 Page 及 Browser/API browser 产物已重建；6237 使用原 `/tmp/inspection-studio-live-20261116/data` 目录重启并保留 HMR 关闭，`CHOKIDAR_USEPOLLING=1` 处理系统 watcher 配额。Workbench 使用源码入口；新增 agent-handoff 公共入口也走源码 alias，避免旧 package resolver 缓存妨碍载入。未创建或提交用户反馈。
