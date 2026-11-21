---
schema: task
status: completed
owner: bamoze
description: 以用户确认的Inspection Studio v1.4原型直接重建正式呈现并绑定已接通的数据/API；修正此前复用旧界面导致的视觉与交互偏差。
links: [../../.docs/designs/inspection-studio.md, ../../playground/prototypes/inspection-studio/README.md, ../../.docs/designs/unified-feedback.md, ../../.docs/maintenance.md]
---

# Inspection Studio 正式接入

用户已确认 v1.4 的视觉与交互，授权接入真实数据与全部既有上游调用；只有关键交互确实无法通过现有 API 实现时调整上游。无需另行确认常规工程整合。保留运行实例、原型和历史证据，不对用户数据执行清理或迁移。

## 原生链与实现方向

- Page `runtime.ts → v2/root.tsx → v2/workspace.tsx` 与无服务 `local/presentation.tsx → Workspace` 是正式消费者；iframe cooperation 与 Canvas/local React 继续使用原 owner。
- Runtime `context-workspace/provider.ts` 已有原生结构投影；`captureRuntimeContext` 有真实摘要、props、状态和渲染信息；Overlay exploration 有真实轮廓、标签和数字深度。
- HTML provider 与 screenshot-provider 拥有元素身份、原截图范围及 Document 生命周期；不从原型 fixture 推断真实组件。
- CSS 的 `readPageCssTokens/readElementCss/createCssOverrideLease` 和 Overlay CSS workspace 已有可视值编辑；新增界面复用这些能力。
- `FeedbackPanel → ContextComposerPanel / ConnectedFeedbackComposer` 保留原 Ideas、材料字节、会话、提交 journal 和 unknown/partial 核对；不创建第二套反馈状态或直接伪造发送成功。
- 原型仅作为展示与交互基准，不从 playground 导入业务样本到正式代码。

实现批次：统一有界可拖动浮层与分区；原生面板的渐进详情、共享结构范围和常驻动作；截图按所点范围采集与图片材料；CSS 可视编辑/影响预览及当前面板材料；保留正式反馈提交与恢复。实际 contract 签名和所有状态位以源码为准。

## 关键不变量与验证

确认对象与瞬时 hover 分离；取消/切对象/切 Document 后旧异步结果不进入新面板。结构根与非负 N 层同时控制树、轮廓、复制、材料。标签在自身边界外，避让浮层和其他标签，移位保留关联。截图默认当前组件，仅在切范围时采集其他内容；添加入口成功直接收集。剪贴板图片保留字节为资源。正文与材料保持原存储/提交身份，未知结果不自动重发。

完成整个接入批次后运行受影响的类型/构建与定向场景，真实浏览器走通选取→检查→材料→正式反馈 API 保存/读取；隔离临时数据，保留几何、图片和请求证据，与 v1.4 对照实际偏差。

## 当前状态

用户再次指定 `http://192.168.2.178:6216/?scene=css` 为基准，并明确要求在原型上接数据。此前API闭环通过，但正式呈现沿用旧面板，不能据此认定原型已实现。本任务因此重新打开，并已完成直接提取原型Layout、Blocks、控件、样式和disclosure的纠正批次，绑定既有native供给。codebase-memory唯一索引属于其他checkout，本轮直接核对当前源码。具体映射归设计文档“原型提取与真实绑定”。

纠正批次：bamoze负责浮层/HTML/React呈现，vulado负责原型CSS工作区绑定，luvalo负责原型反馈呈现绑定。保留原provider、选取、lease、材料/CAS、提交/unknown恢复。完成整体批次后对照相同视口/状态的渲染，验证真正的数据与动作仍可用；技术证据不替代视觉验收。

### 原型纠正批次的完成证据（2026-11-16）

- 正式默认浮层380×700，拖柄10、标题34、主体标题36、图标26、固定操作栏38px；宽度320–620、分区35–70%，短视口保留150px反馈区。补回专注“返回”与当前对象；结构导航使用独立有界popover，不撑高Inspector。Runtime诊断也使用图标，修复异步ref初始化后才绑定浮层，320px标题工具互不重叠。
- Inspector提取概览/属性状态/结构、连续深度控件、来源popover和截图图标范围；清除原pre大块默认padding/background。原本的picker、current-view JSON、外部标签和截图冻结链保持。CSS直接重构为原型两行工具栏、Token可视控件/样式类、修改过滤及固定动作；已解析root值排前，后代声明仍可查。原生preview lease、逐项还原、impact pin/hover和过滤材料保留。
- 反馈提取横向24px材料chips、无边框正文、紫色发送、常驻38px操作栏；设置/历史/材料为显式披露，原工具借到唯一标题。保留原编辑器身份、CAS/journal；unknown/partial/CAS阻塞时仍能读历史核对，不能借此切换/重发。
- Inspection构建和CSS9项定向验证通过；Page最终源码类型检查/完整构建通过。纠正批次首次portable122中119通过，3条旧呈现断言已更新；受影响的Workspace9、HTML explorer3、Composer13、inventory23分别定向通过，共48例。未把这些定向重跑称作最新全量122重跑。另有原生interactions40、inventory23及local React9等此前有效证据。Composer60/Ideas19/service6由原owner交付通过。保留既有嵌套root的flushSync warning；无测试失败待修复。一次在dist重建期间启动Composer测试导致导入暂缺，构建后该13例已重跑通过。
- 最终真实Chrome `fidelity/live-report.json` 与 `disclosures-report.json` 均`status=passed, errors=[]`：实际组件/状态材料、深度5→全部→5、外部标签、三种懒采截图、加号直接收集、草稿保持、真实颜色computed改变/过滤CSS材料/离开回滚、CSS截图、专注返回、反馈历史与设置。320/390px Runtime所有标题操作均26px且不重叠；导航最大430px。390×400视口拖至上限后，反馈区实测150px，浮层在视口内。复核只操作独立草稿，未再次正式提交反馈；原9附件API读回证据继续有效。
- 同Chrome1440×1000并排捕获6216原型与6237真实数据版本的CSS默认/专注状态及对应完整浮层；复核Runtime、结构、截图、历史、设置、320/390px。实际布局与操作密度已还原；宿主顶部位置不同（原型y80、真实Page y58），专注返回行约有1.4px高度差。真实Playground的Token/内容/图片与Reading Room原型fixture不同，未声明同数据逐像素一致。原生CSS9-token真实观察/选择/影响/还原另有`/tmp/css-prototype-native.png`与对应owner证据。

原型纠正证据位于`.local/inspection-studio-integration/evidence/fidelity/`，保留`live-check.mjs`、`disclosures-check.mjs`配方、报告、原型/候选完整截图和Block裁图。可用入口`http://192.168.2.178:6237/`；自有detached PID2401071，PID文件和日志在`/tmp/inspection-studio-live-20261116/`，数据目录未变。6216原型、6211及其他实例保持。当前Inspection/Page共享dist写入窗口已释放给独立Canvas任务；其5460四库能力增补、源码和验证不冒充本次CSS/HTML/React原型还原结果。

### 实现与协作交付

- bamoze：统一可拖动/调宽/分区/专注浮层、原HTML/Runtime Studio、显式导航/悬停/深层选择、连续结构范围与外部标签、当前面板JSON材料、原保存/引用能力、文字选择及原Notes资源链整合。修复真实CanvasRuntime高度、稳定heading ref避免编辑器重挂载、resize的pointer/blur/unmount收尾。对象面板按已发布来源、概览/数据/关系/能力组织，面板数据冻结后加入，不被未刷新业务值替换。
- lazu：借用正式对象门面adapter，无第二registry；观察/原生方法说明、真实能力和image.scope、注册代次/晚到/owned lease处理；本地React面板保留原observer，真实Hook、结构投影与current/parent/page图片。adapter10例、local React9例与image2例通过，独立Chrome已消费真实Hook和PNG。
- buruvo：下述截图范围合同/传输/helper及结构preserveScope；迁移portable interactions40、inventory23、composer13（含原hook手势与componentScreenshot guarded forwarding）和原retention6，保留原有效覆盖。
- vulado：原CSS Tokens可视选择、真实影响匹配/租约、当前过滤CSS材料及frame路径；CSS8例、HTML explorer3、HTML6通过，独立Chrome证实computed变化、hover、材料和dispose rollback。
- luvalo：原Composer加号直接收集、横向材料chip及显式Dialog、固定操作；补齐owning/borrowed/service/local/Ideas完整flex高度链和v1.4紫色；复制预览改显式覆盖区/关闭/Escape回焦。源码Composer60/Ideas19例通过。真实289px反馈区在320/390/1440无溢出，正文独滚且actions不动，列表返回字节草稿保留。

### 此前API接入验证（不证明原型还原）

contracts/Inspection/Page构建通过，Page能力投影生成156个原生方法。最终CSS布局修正后Inspection/Page再次完整构建及Page noEmit通过。定向套件：portable11文件122例、service-feedback46例、frames/selection52例、CSS17例（包含共用Workspace9）及overlay/object27例全部通过。portable中保留一条既有嵌套React root的flushSync生命周期warning，无用例失败。

真实Chrome完整配方为 `packages/page/test/experience/inspection-studio-browser.mjs`；隔离服务 `127.0.0.1:6237` 使用 `/tmp/inspection-studio-live-20261116/data`，未写用户实例。2026-11-16 六组全部通过：

1. 原组件与命名Hooks，概览/状态/五层结构分别加入材料，复制结构，真实外部标签与几何。
2. 当前组件/父级/页面真实PNG；同张图复制与下载字节一致；加号直接收集；原生剪贴板粘贴为图片资源。
3. 原CSS颜色选择器实际改变computed值，真实影响区域，当前过滤材料加入，离开回滚自有预览。
4. 正式门面注册的业务来源、冻结显示值10（业务已变12）、刷新12、一般关系跳转、非视觉对象及真实scene图片范围。
5. 一次原`submitFeedback`批次请求完整成功，原SDK读回正文及9附件；分别核对state/overview/structure(depth5)、对象显示数据10、CSS文本和原始PNG字节。feedbackId为 `annotations/.icomments/annotation-ddcd607e38bca36e8d694d916a13dc5f045ae95915ab4a76d4074c4bcff3241c.yaml`，requestId `c0ded934-0df3-493d-b8c0-12706af5f4e8`。
6. 320/390px工作区边界与反馈actions可达；页面错误为空。

证据：`.local/inspection-studio-integration/evidence/studio-report.json`、`studio-readback.json`、`studio-{structure,selected,css,objects,feedback,320,390}.png`。初轮脚本使用旧create监听漏掉已成功的正式submit回执，在同一隔离数据目录留下另一条带标记测试记录；未重放同一请求，原数据保留。浏览器observer仅为测试观察closed roots，不改变产品shadow模式。

最终渲染复核发现CSS搜索被工具栏挤窄，已将原图标actions与Tokens/样式类/search明确分成两行，读取缺口改为info数量图标+可关闭浮窗。最终LAN Chrome在1440/390/320宽度均PASS：actions y123..149、filters y153..185；search宽234.86/234.86/164.86px，无横溢、无gap箭头；缺口popover打开/Escape关闭，errors=[]。证据`studio-css-final-{1440,390,320}.png`。本地/窄屏截图观察确认正文与Inspector内容独立滚动、操作可达，已冻结PNG确为原真实组件。

交付入口：http://192.168.2.178:6237/ ，Workbench同实例 `/dancingai/ui/`。右上圆形入口展开→React图标→结构导航选ComponentSample。局域网与Chrome独立复核真实`dom/react/public-apis`来源，无页面错误。最终服务detached PID1819419，日志`/tmp/inspection-studio-live-20261116/server.log`、PID文件同目录`server.pid`，保留同一隔离数据目录。构建后已重启自有6237清除Vite对临时缺失dist的解析缓存；其他运行实例与原型6216保持。所有生产文件及Inspection/Page dist已释放，无后续构建。

### 保留的能力边界

源码只承诺位置；页面截图为原provider当前可见范围。通用对象关系不是树，属性变化需显式刷新。iframe原port缺多对象轮廓/部分本地React页面截图时不伪造能力；CSS影响是有界可读声明/选择器匹配，不等同完整级联依赖分析。原RPC生命周期21例中既有WS冲突文案差异仍为20通过/1失败（下文），不是本次截图回归，未扩改原异常映射。

## 截图范围与冻结结构底层（buruvo）

已实现 screenshotRoles 从原生 preview schema/guard 经 client RPC、core acquisition 到 Page/iframe visual 路径的选择范围传播；省略仍采既有全部角色，非法/重复/不适用角色在采集前拒绝。单范围 preview 不可复用成完整 Issue evidence，完整显式角色集仍可复用。Page `context-workspace/studio-capture.ts` 提供结构与 Runtime/HTML 单角色截图 ContextCapture helper；HTML 使用 nodeId 并兼容 FrameHtmlProvider。原生 `html.capture.screenshotRole` 为兼容可选参数，省略仍走原 capture。

`captureStructure(input, selectedId?, {preserveScope:true})` 保留面板提供的根、技术节点和任意深度投影，只应用既有 2000 节点预算；省略参数保持原 page3/selected3。结构 helper 接收当前已显示的 InspectionStructure 和原 snapshot，不另行重读或扩大范围。

验证：contracts 与 inspection 独立 build 通过；Page 新增 10 例（含页面截图缺失字节与晚到 abort）、protocol preview 4 例、core preview 14 例通过；Context retention 19 例通过（含原深度3回归）。RPC lifecycle 21 例中 20 例通过，新增 screenshotRoles 真实 provider 调用通过；既有 WS mutation-conflict 用例期望详细冲突文案，当前 inbound executor 返回通用 `Runtime handler failed`，未改此非本范围行为。最终 Page noEmit 只剩并行 UI `v2/workspace.tsx:127` 的 ToolSurface.objects 索引错误，交回 bamoze；未改 workspace/UI/overlay。

集成余项由 bamoze 接收：最终 Page build 后运行 `node packages/page/scripts/generate-client.mjs` 更新 html.capture 可选范围的原生能力投影；浏览器完整材料/反馈验收仍归主任务。保留全部运行数据与实例，未清理任何 untracked 文件。

## 反馈复制与小交互优化（2026-11-16）

已将工具栏新增可见 Grip 拖动把手并按按钮实际挂载生命周期绑定；浏览器查出 StudioTool 引用晚到使首次 effect 漏绑，已改为 callback/state 引用驱动绑定。Feedback composer 的预览、导出操作常驻资源栏，标题/标签保留独立设置入口。复制时冻结当前评论与材料，补充任务说明、原页面和评论材料关联；新资源经 portable Feedback `publishMaterials` 复用原 Resource owner，返回带空间准入的 GET 原字节链接，不创建 Feedback/Conversation。已有 retained readUrl 复用；未知上传只按原 requestId 查询，不重放。发布次数上限按16材料分批，普通HTTP无randomUUID使用getRandomValues。无服务时带资源复制明确失败并保留原稿，文本可直接复制。

成功复制、材料采集、导出使用共享 transient notice 短浮窗；复制准备期间禁用重复点击，失败保留可操作信息和原内容。历史默认全部当前存储想法，打开时安全 flush 后重新读原 library；本站筛选、搜索、标签保留，明确不代表跨站点存储/跨设备历史。

验证：API→Page顺序构建通过；API files/sqlite 资源发布+既有Feedback共9例通过；Composer/Ideas/handoff 83例通过；portable 其余110例通过，composer独立13例通过（初次并行构建造成缺失dist，重跑该suite确认）。API原生合同HTTP/JSON Schema投影已重新生成并通过check。隔离6241 Chrome真实路径通过：工具栏移动、文本复制tip及自动消失、粘贴PNG上传后复制、重复复制不重复上传、历史记录可见，page errors=[]。证据 `.local/inspection-feedback-polish/{browser.mjs,report.json,final.png}`。测试服务使用 `/tmp/inspection-feedback-polish-20261116/data`，未向6237写测试资源或反馈；6237保留原 `/tmp/inspection-studio-live-20261116/data` 并加载新构建，其他实例/6215固定输出保留。

6237最终普通HTTP Chrome复核：`isSecureContext=false` 下复制成功tip为“已复制，可粘贴给 Agent”，页面errors=[]。当前自有服务PID1112861，独立6241验证服务已停止，测试证据与数据保留。

## Runtime能力面板与下载命名（2026-11-16）

用户原截图资源已通过原GET下载并实际打开，PNG 487×545，59881字节。resourceId以.yaml结尾是Feedback原资源记录地址，接口返回实际PNG原字节；原Content-Disposition只有attachment未带文件名，已补RFC5987 UTF-8原始name。用户同一链接已返回`image/png`和`attachment; filename*=UTF-8''image.png`。files/sqlite材料测试两例校验媒体类型、中文原文件名与原字节均通过。

原Runtime资料/检查/操作已存在真实读写Owner，但`runtimePresentationStyles`未被当前Studio导入，是原截图近乎无样式的根因。本轮接入同一样式Owner并完善三任务图标分段导航、紧凑键值行、渲染内容与状态分组、检查范围与结果、按选中操作显示参数。对象/原始Props/状态/回执/旧检查读取/操作记录均通过独立Dialog详情，不再默认竖向铺JSON或箭头折叠；原任务visited状态、检查结果、操作确认与unknown保护保持。

工作区缩放角显式`nwse-resize`和hover反馈、pointer-events:auto。发送箭头由字体字符改SVG mask绝对居中；窄屏截图发现角标压住跨ShadowRoot的发送按钮，增加从外层工作区继承的composer action inset变量，保留两个独立点击区域。

证据`.local/inspection-runtime-polish/{browser.mjs,report.json,facts.png,checks.png,operations.png,mobile.png}`：真实6237选ComponentSample→能力三面板、原始Props详情、显式检查原生unavailable、发现真实空操作目录、390px工作区、无页面错误/无Feedback写入；Props/State行28px。当前原生组件audit返回projection-unavailable，UI保留原结果并可选整页检查，不伪造finding。API→Page构建通过；portable workspace/composer与investigation共36例通过。末轮仅修窄屏inset后重建Page并定点复核。

末轮Page构建通过，窗口已向zelamo/lope明确释放。最终6237 Chrome重新走通，390px发送按钮x329..355、缩放角x359..377，无点击区域重叠；resize computed cursor=nwse-resize、pointer-events=auto。report.status=passed，errors=[]，writes=[]。自有6237当前PID1278530，原数据目录不变；运行源码已加载最终样式，刷新可见。

## Playground 管理入口接入新版 Workbench（2026-11-16）

原侧栏与Inspector均指向内置旧`/dancingai/ui/`。Playground Vite新增可选`DANCINGAI_WORKBENCH_ORIGIN`：canonical管理入口302到同源`/workbench/product.html`，保留query/hash并强制当前宿主`endpoint`，仅代理product入口与assets，业务API仍由当前原生service提供。未配置不改变其他开发实例。README记录运行和显式宿主构建限制。

最初只读验证6215 fixed资产时，业务discovery/原4条会话已读通，但新版自身Runtime构建预期`workbench-product`与6237实际`dancingai-development`不符；不能用业务连接正常掩盖该alert，也未关闭身份校验或替换构建字符串。与lope/zelamo确认采用每宿主显式构建：`WORKBENCH_PRODUCT_PROJECT=dancingai-development WORKBENCH_PRODUCT_OUT=/tmp/inspection-studio-live-20261116/workbench-ui pnpm exec vite build --config workbench/vite.product.config.ts`通过。仅生成独立UI资产，未重建API/Page/shared dist，不改6215/6240。

6237当前PID1438838，保留`/tmp/inspection-studio-live-20261116/data`；环境保留CHOKIDAR_USEPOLLING=true、原DEV_PORT/ORIGIN/DATA，新增WORKBENCH_ORIGIN=http://127.0.0.1:32993。只读静态server PID1438795，绑定127.0.0.1随机32993，目录为上述独立输出。PID/port/log文件分别为同目录`workbench-ui.{pid,port,log}`；Vite日志和PID沿用`server.{log,pid}`。恢复时先启动该静态目录server，再将其实际端口作为WORKBENCH_ORIGIN启动原Playground，原数据目录不能改变。

最终真实Chrome只读验证PASS：侧栏/Inspector实际popup均进入新版Product，同源endpoint6237，discovery server及space均dancingai-development；resources hash深链完整；原会话6932...和原评论8cb4...读取，附件原GET200，真实PNG1908×962成功解码；新版自身Inspection入口已就绪，无mismatch alert、无JS错误、无Feedback写入。证据`.local/inspection-workbench-link/{browser.mjs,report.json,workbench.png,resources.png}`。早期失败为首次Vite optimize重载及测试误把资源能力目录当附件目录，修正测试读取原会话后通过；没有为验证创建或修改用户反馈。

交付入口仍是http://192.168.2.178:6237/dancingai/ui/ ，现在自动进入新版；直接新版地址为http://192.168.2.178:6237/workbench/product.html?endpoint=http%3A%2F%2F192.168.2.178%3A6237%2Fdancingai%2F 。每宿主构建部署的限制仍保留，未宣称单一资产已跨项目可移植。

## 单一6237开发入口与标准管理页挂载（2026-11-16）

用户进一步要求自己也使用用户标准`dancingAI({service})`集成，不接受Playground临时代理/特殊管理路径。此前静态UI代理方案已由本节取代：删除Playground自定义middleware、`/workbench/product.html`路径及`DANCINGAI_WORKBENCH_ORIGIN`依赖。原6237独立静态server PID1438795已核对身份并停止，文件及数据保留，6215/6240未改。

公共Vite插件`componentService`新增仅serve生效的`service.workbenchDevelopment:{html,entry}`（相对Vite root），在原生binding.layout.uiPath同一路由加载源码、复用公开renderWorkbenchBootstrap(binding.bootstrap)并经当前server.transformIndexHtml处理。普通用户不配置此项仍用随包管理页；preview不使用源码覆盖。Playground只配置该选项和workbench插桩范围，所有API/Runtime/项目仍使用原标准binding。同一6237开发进程无其他端口依赖；管理入口固定`/dancingai/ui/`，源码修改刷新即可、配置修改重启、不必构建Workbench。

排查自检查ready但无工具发现Product admission在初始连接后history.replaceState追加endpoint，会使Page正在挂载的Document URL失效；已让具有原生bootstrap的入口不再执行这个独立候选的query持久化逻辑。原生身份校验仍完整保留。当前源码变化同时包含其他owner更新，未重建API/Page/UI dist。UI styles子路径按已有UI/dom方式直指源码，避免并行UI重建的短暂dist缺失。

插件tsc严格编译及emit通过。实际源码更新验证位于`.local/inspection-workbench-source/{check.mjs,report.json}`：临时追加唯一CSS变量、浏览器刷新读到、恢复原文件后再刷新确认消失，status=passed/errors=[]/restored=true；不写用户业务数据。最终管理页和原材料路径结果以下续记为准，早期Vite依赖优化重载及并行UI dist短暂缺失的失败原件不算成功。

最终Chrome只读链路PASS：sidebarUrl与inspectorUrl均`http://192.168.2.178:6237/dancingai/ui/`，无endpoint query/内部文件跳转；hash资源深链保留；原6932...会话和截图原GET读取、PNG1908×962；自用Inspection工具可见就绪，无project mismatch，errors=[]、Feedback writes=[]。证据`.local/inspection-workbench-link/report.json`（最终status=passed）及其原截图。末次源码刷新/恢复探针也通过。6237 launcher PID1750357（配置变更可能使同进程Vite自行重启），日志/数据目录不变。独立静态服务已停止后完成这些验证。
