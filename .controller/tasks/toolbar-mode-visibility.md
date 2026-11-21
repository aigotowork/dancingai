---
schema: task
status: completed
description: 修复点击精简模式后整个工具bar消失。
---

用户实际问题：点击“精简模式”之后整个bar不见。Controller lome；新coder负责诊断、修复、浏览器和截图验收，不再委派。不是解释模式设计或让用户清storage。

默认URL https://192.168.2.178:5432/?dancingai=true，实例.local/lan-example。已修复免token、提交回执、React/Runtime文字入口，保留这些改动及原用户数据/草稿/证书。旧Task react-inspection-example.md 有功能证据；不要由其有限模式测试推断新报告不成立。原进程Caddy696797/dev1161061；可必要重建Page、协调实例刷新/重启并留运行，不改部署。

起点：packages/page/src/v2/workspace.tsx、lightweight/controls.tsx、host/tool-workspace.tsx、TwoPanelLayout/CSS/placement与preferences。检查standard→lightweight重排、launcher位置/展开状态/hidden/DOM卸载、关闭面板影响、旧storage及窄屏；实际定位根因而不是猜测用户误点关闭。新鲜上下文和有持久偏好上下文均复现，用户当前模式切换路径优先。

验收：标准→精简→标准多次切换、精简展开/收起/重新打开、React面板打开时切换、390px及桌面、刷新保留偏好均有始终可见且可操作的launcher，位置在视口内；无丢失React入口、提交草稿或重复host。真实看截图判断bar/面板样式与位置，记录根因、修复、有限回归证据于此Task。仅必要针对性测试，不重跑迁移全套；完成后服务保留供用户打开。

执行者 dodo（不委派）。当前模型：mode 与面板 disclosure 独立；launcher 始终挂载。standard 使用可拖动/持久位置；lightweight 使用视口右下固定位置，应停止 standard 拖动绑定并释放其 translate，返回 standard 再读取原位置。不得清偏好或重挂整个 workspace/编辑器。CBM仅有旧 /xpm 索引，结构结论采用当前源码。

针对性用例：

| 起点/组合 | 操作 | 不变量/预期 |
| --- | --- | --- |
| 干净偏好，桌面/390px | standard→lightweight→standard多次 | 每一步launcher所有控件在视口内，可用真实鼠标点击 |
| standard拖到较低处，持久position | 切lightweight/收起/展开/刷新/返回standard | 精简固定右下不继承位移，标准恢复原位置并夹紧 |
| 旧偏好position超出390px视口 | 刷新standard，再切lightweight | 自动夹紧，偏好不被布局刷新重写 |
| React面板打开、反馈草稿已填 | 切模式/收起/重开/关闭面板 | 入口不消失，草稿与同一host保留 |

先验证原始DOM/hidden/rect和真实指针拖动反例，再修复共享ToolLauncher的拖动生命周期；Page定向构建、LAN真实浏览器截图与几何/命中验证为交付检查，不运行迁移全套。

2026-11-15 dodo 诊断/修正与中途环境事故：

- 已复现根因：launcher DOM仍在、hidden=false、hostHidden=false；standard真实指针拖动(-350,+300)写入translate后切lightweight，CSS仅transform:none未清translate。drag handle隐藏使bindFloatingPanelDrag.place因heading无尺寸退出。1440×1000时launcher从standard(591.734,316)变为lightweight(735.75,1241.8125)..(1074,1284)，完全在屏幕下方；干净未拖动偏好不触发。
- 修正shared TwoPanelLayout/ToolLauncher：仅standard非subject拥有drag绑定，切lightweight dispose恢复原translate，返回standard重读原launcher position；同一launcher/editor/workspace不重挂。补充UI drag keepFullyVisible选项仅用于launcher，按整栏高度夹紧，普通长面板默认仅标题可达。位置持久记录不因refresh改写。
- 已执行通过：node scripts/build.mjs ui；node scripts/build.mjs page；PLAYWRIGHT_CHROME_EXECUTABLE=.../chromium-1248/chrome-linux64/chrome node packages/page/test/panel-drag-browser.mjs。源码回归增加真实原生按钮点击切模式、390px/两行launcher、旧position(1800,1500)恢复、保存偏好不变；原有独立面板/保留节点与草稿/subject除外检查保留，通过结果含modeSwitchAfterDrag/narrowModeSwitch/restoredLauncherFullyVisible=true。
- 第一轮实际LAN Chromium已通过44点（桌面1440×1000、390×844）：新context不注入storage/token、真实drag/ElementHandle.click；三轮standard/lightweight、React开着切、关闭React、收起/重新展开、两种模式刷新、已有偏好/旧越界偏好；全程单launcher、每个控件可见且center命中、同一编辑器草稿、存储position保持，pageErrors=[]。旧极端position最后一例曾出现整栏底边849>844但所有按钮在屏内，触发keepFullyVisible补充修正；不能拿此轮声称最后整栏严格边界已通过。
- 已实际看截图：原始消失、桌面修复后、390展开/收起/React面板/恢复标准共6张。修复后精简右下入口清晰可操作，390宽精简栏(35.75,785.8125)..(374,828)，React面板(16..374)与栏同屏；恢复标准栏两行，按用户原拖动位置浮在反馈上，符合原位置恢复但会遮挡部分内容，可拖走。截图只证明此刻布局；React真实数据能力沿用前任务，不以截图扩张支持。
- 09:21:15发生外部删除：agentx event1982，luna在并发任务执行find清理所有dist与.local，导致.local/lan-example全目录（数据、证书、历史/当前证据、脚本）被删。非本任务操作，违反保留数据条件；原Caddy696797/dev1161061仍存活。已紧急报告lome并指出/proc/1161061/fd/22..25保有deleted SQLite可恢复。最终严格整栏LAN回归运行被此事故中断；Task暂不完成。等待controller协调数据恢复，避免停原进程与重复重建冲突。浏览器证据原文件已被外部删除，当前留存此记录及会话已实际查看的图像，不能声称原证据路径仍可读。

Controller后续说明：目录删除由另一Agent的新项目结构整理触发；授权恢复独立LAN目录/证据并完成最后回归。lome已在.recovery/lan-example保存原PID1161061的SQLite/WAL/SHM备份，不停止原服务、不重初始化DB。外部find也删掉node_modules依赖内部dist，因此按原锁pnpm install --force --frozen-lockfile恢复依赖，再按原脚本重建消费者需要的产物。恢复与UI修复分开记录。验收脚本已放入packages/page/test/experience/toolbar-visibility-browser.mjs（默认URL和输出目录可由EXPERIENCE_URL/EXPERIENCE_EVIDENCE_DIR覆盖），不再只放.local。

最终交付（dodo，2026-11-15）：

- toolbar缺陷修复完成，共享ToolLauncher同时服务Runtime Workspace与host/tool-workspace。standard拖动生命周期与lightweight固定布局互斥；退出standard恢复translate而非用CSS遮蔽累积位移，回standard读取原持久位置。UI `keepFullyVisible`让launcher整栏夹紧，默认面板行为保留。未改mode默认值、LAN准入、反馈提交逻辑或React入口。
- 最终源码：packages/page/src/v2/layouts/two-panel-layout.tsx；packages/ui/src/dom/floating-panel.ts。恢复构建另给packages/page/src/service-feedback/local/index.ts:101的onAccessError明确标注已有ServiceConnectionError类型（原语义不变，未引入any/放宽strict）。
- 最终浏览器证据重新生成且仍在：[结果](../../.local/lan-example/toolbar/result.json)，status=passed、44 checkpoints、pageErrors=[]；[执行日志](../../.local/lan-example/toolbar-verify.log)。运行 `node packages/page/test/experience/toolbar-visibility-browser.mjs`。最后一轮ready等待真正的`button[aria-label="React / Runtime Inspection"]`，避免把同名预挂载panel region误作入口已就绪。检查覆盖整栏边界、每个按钮可见与center真实命中、单launcher、三轮互切、React打开时切换/关闭、展开/收起/重开、两种mode刷新、草稿刷新前后原文一致、原position不被模式/布局刷新改写。
- 最终实际截图已查看：[桌面拖动后切精简](../../.local/lan-example/toolbar/1440-light-after-drag.png)、[390精简](../../.local/lan-example/toolbar/390-light-after-drag.png)、[390收起](../../.local/lan-example/toolbar/390-collapsed.png)、[390 React](../../.local/lan-example/toolbar/390-react-light.png)、[390旧越界偏好恢复标准](../../.local/lan-example/toolbar/390-old-offscreen-standard.png)。桌面栏(1085.75,941.8125)..(1424,984)，390精简栏(35.75,785.8125)..(374,828)；收起仍有圆环和React文字入口。React面板与底部栏同时可用；旧偏好标准栏换成两行，最终(32,765.8125)..(390,844)，所有控件完整在屏内。标准恢复用户拖动位置可能覆盖业务/反馈部分内容，这是原位置偏好，工具栏可再次拖走；未擅自重置用户位置。
- 源码浏览器回归重新通过：[日志](../../.local/lan-example/toolbar-regression.log)，含modeSwitchAfterDrag/narrowModeSwitch/restoredLauncherFullyVisible与原independent/pickingAndReopen/narrowForeground/headerReachable/sameDraftAndSelection/embeddedSubjectExcluded。恢复后依赖、核心包与API/Page分段构建已通过；根全build被SIGTERM143中止，未当作编译失败或全build通过。恢复Page最后日志[toolbar-build.log](../../.local/lan-example/toolbar-build.log)。Workbench原bundled静态资产未被删，真实浏览器已打开检查与反馈工作台并显示DancingAI development / service:development；没有为恢复重复跑迁移全套或重新提交反馈。
- LAN保持原Caddy696797/dev1161061，不停进程、不重置实例、不重发凭据、不清用户storage；入口仍为 https://192.168.2.178:5432/?dancingai=true 与 https://192.168.2.178:8823/ui/ 。本任务浏览器context全部关闭。
- 重要环境交接给lome：外部结构整理删除了原.local/lan-example与依赖dist（event1982）。原SQLite已由lome从存活fd抢救到.recovery/lan-example并加入.gitignore；新.local/lan-example目前只重建证据/日志，不是完整可重启实例。private.json、reading-room.private.json、证书私钥和原启动脚本/历史证据尚无归档恢复结果，原进程仍以内存配置/已打开数据库提供服务。不能声称所有被外部删除的文件已恢复，也不要在缺receipt时bootstrap原DB。UI Task按已可用消费者与明确交接关闭；实例配置持久恢复由controller继续负责。未验证另一台物理设备/证书信任，未扩张React provider能力或重跑反馈提交验收。

2026-11-15 新用户要求（lome #2532/#2695）覆盖此前LAN方案：改为普通HTTP直连LAN（http://192.168.2.178:5432/?dancingai=true、HTTP工作台），免证书/代理/token。仅显式development LAN模式允许私网HTTP与WS，生产host默认HTTPS与原角色/票据边界保留。保全原DB/原请求，复用volu一致性恢复，不在缺receipt时重初始化。真实浏览器须验证React/工具栏/单次提交与Workbench读回，并收口当前入口文档，旧HTTPS Task标历史。Task重新active执行本次追加范围。

当前因果证据：09:40:05另一结构整理event2452再次删除.local/dist/.vite；存活Vite首页200不能代表其所有资源可加载。另新Chromium默认信任策略实际捕获ERR_CERT_AUTHORITY_INVALID（.local/lan-example/reopen-before.json），这仅证明该context不信任CA，不能推断用户设备具体错误；按最新要求停止TLS方向，改HTTP。UFW inactive、LAN地址/监听正常，localhost2019属于另一全局Caddy不得改动。

HTTP实现与验收模型：原始私有receipt已由volu按原DB凭据摘要验证恢复；两SQLite一致性快照（含两附件原bytes）+receipt复制到.local/lan-http/data，哈希见restore-manifest.json，原.recovery-private不改。新副本只通过原operator的setOrigins追加三个精确HTTP origins，原身份/请求/凭据不旋转；原Node1161061继续保留以防回滚。准备新直连进程后才退出旧LAN Caddy释放其IP端口，loopback旧Node端口不冲突。用例：默认生产host/角色broker拒绝private HTTP、显式LAN各角色接受、public HTTP即使LAN也拒绝；HTTP缺FetchMetadata接受但错误Origin/Host/显式cross-site拒绝；真实HTTP浏览器crypto.randomUUID缺失时React/工具栏/反馈ID仍工作；原三请求读回不重发+单次新提交工作台读回。截图/Clipboard等安全上下文限定能力按真实可用性说明，不伪造或全局替换crypto。

2026-11-15 HTTP直连最终验收（dodo）：

- 新实例 PID 1776930 保持运行，监听 192.168.2.178:5432/6296/8823；原 Node PID 1161061 保持运行，未重置原数据库、凭据或用户数据。HTTP 数据副本 `.local/lan-http/data` 使用恢复快照及原 receipt，Workbench 最终产物已安装至 `packages/api/assets/workbench/bundled`，旧产物保留在 `.local/lan-http/first-http-workbench`。
- `packages/api/test/lan-http.test.ts` 与 `packages/vite-plugin/test/lan-http.test.ts`：3 tests passed。覆盖默认拒绝、显式私网 HTTP 各角色准入、public HTTP 拒绝、HTTP 缺 Fetch Metadata 的真实浏览器边界和错误 Origin/Host/cross-site 拒绝。
- `node packages/page/test/experience/toolbar-visibility-browser.mjs`：status=passed，44 checkpoints，pageErrors 为空。真实 Chromium fresh contexts 在 1440×1000 与 390×844 检查标准拖动后精简、三轮模式切换、React 打开、收起/重开、偏好持久化、刷新及旧越界位置；每一步检查整栏和每个控件视口边界及真实中心命中。结果 `.local/lan-http/toolbar/result.json`，截图目录同处；旧失败轮保存在 `.local/lan-http/toolbar-before-client-flag`。
- 新增真实 HTTP 消费者流程 `packages/page/test/experience/lan-http-browser.mjs`：status=passed，pageErrors=0，`isSecureContext=false`、`crypto.randomUUID/subtle` 均不存在；实际展开 ReadingRoom→ArticleReader，读取 Props/Hook，Mark as read、保存文字 note，等待缓存 TTL 后点两次重新读取，读回 `read=true`、note 和 Hook 值。实际只提交 1 条反馈，requestId `2c6dc02bddb8ff0e064cd028b7d7b507`，receipt `annotations/annotation-c9cea782-ee48-4293-b8cf-ea477a0ad263`；Workbench `http://192.168.2.178:8823/ui/` 精确读回并刷新再次读到，截图及回执在 `.local/lan-http/journey/`。
- 实际截图已查看：`.local/lan-http/toolbar/390-light-after-drag.png`（窄屏精简栏完整可操作）、`390-collapsed.png`（收起后仍保留 launcher）、`1440-light-after-drag.png`（桌面栏贴近右下）、`journey/react-before.png`、`react-updated.png`（真实组件属性/状态）、`journey/workbench-readback.png`（真实反馈记录）。HTTP 非 secure context 下剪贴板/屏幕捕获/依赖 WebCrypto 的能力继续按浏览器限制；没有伪造 secure context。
- 文档收口：根 README、Reading Room、service、API authentication、Vite remote/trusted host 已明确当前 direct HTTP LAN 与 production HTTPS 边界；历史 Self Feedback/5440 说明仍保留其历史证据语义。当前浏览器流程 README 已改为 HTTP 工具栏入口。
- 完成条件：修复、真实浏览器截图检查、原数据/身份保留、单次反馈及 Workbench 回读均已完成；HTTP 服务继续运行。

2026-11-15 lome #3651 用户再次报告当前 HTTP React panel 不见，重新执行新context/偏好/产物证据调查，不能以旧44点结果代替当前验收。

2026-11-15 用户再次报告 React 面板缺失（lome #3651），dodo 当前实例复查与修复：

- 没有将旧44点作为本次结论。对当时运行的 `http://192.168.2.178:5432/?dancingai=true` 新 context 点击 React / Runtime 文字入口，真实出现 ReadingRoom 树；截图 `.local/lan-http/reopen-react.png` 已实际查看。未复现“全新context完全无入口”，不能把用户原始现象归咎缓存，也不能断言用户与自动化所见一致。
- 进一步复现持久 `runtime.compact=true` 的真实可用性缺陷：点击 React 文字入口后仅显示顶部 42px 图标条，panel hidden=false 但树不可见；standard 入口原先还会因 runtimeOpen=true 直接关闭 compact 面板。失败因果在 `.local/lan-http/react-reopen/result.json`（DOM compact=true、按钮可见性）和 `after-react-click.png`，截图已实际查看。此前工具栏检查未覆盖 panel compact 持久偏好，是前轮验收缺口；该分支已确认，是否等同用户当前缺失分支尚待其观察信息。
- 修复 `packages/page/src/v2/workspace.tsx`：显式 openInspection(runtime) 同时 setRuntimeCompact(false)，standard 对已打开但 compact 的 React 面板先展开而非关闭。保留位置、其它偏好、连接与原反馈草稿/请求；不清 storage，不修改 HTTP 免token/反馈业务。完整展开后的 standard 再点击仍关闭，原交互保留。
- 必要 Page 构建通过 `.local/lan-http/react-reopen-build-page.log`。运行中 PID1776930 的 Vite 实际请求了 `packages/page/dist/...`，当前 served workspace.js 含 setRuntimeCompact(false)。入口/host 模块/workspace 响应均200；产物hash与进程cwd/命令见 `.local/lan-http/react-current-artifacts.json`，当前浏览器模块 URL 见结果 modules。此次未停原Node1161061或HTTP1776930。
- 新增 `packages/page/test/experience/react-panel-visibility-browser.mjs`，仅真实 UI 点击，不提交反馈：1440×1000、390×844，各 lightweight/standard，默认context打开 React→展开ReadingRoom→选择ArticleReader；实际点击收起后从入口重开、收起关闭后刷新重开、保持收起并刷新后入口重开。每步完整 panel 可见、compact=false、ReadingRoom 树可见，Props与Hook真实可读。当前结果 `.local/lan-http/react-panel-final/result.json` status=passed，32 checkpoints，errors=[]、writes=[]。
- 实际查看最终截图 `.local/lan-http/react-panel-final/390-lightweight-data.png`、`390-standard-data.png`、`1440-standard-data.png`、`390-lightweight-default.png`：右下 React 文字入口可见，点击后的面板与树、ArticleReader Props 可见；Hook 值另在结果逐次记录。小屏标准栏为两行、React 面板在栏下，精简面板位于视口右上；未以Runtime注册存在代替面板可用。
- 当前可复现操作：打开上述 URL → 右下“React / Runtime” → ReadingRoom 左侧箭头 → ArticleReader。无需token或先切standard。若用户仍报告完全无按钮，应继续依据其当前屏幕/路径定位，不能拿本轮有按钮的截图否定另一分支。

2026-11-15 用户原反馈 HTML 截图失真（lome #3750/#3870），dodo 有限截图修复交付：

- 原材料：反馈 `annotations/annotation-ab9e0d00-2ae6-4633-afc4-b3fbe8e775bd`，requestId `253d8c95e4f9450d5f47bed505de1ea0`。只读 SQLite 导出原记录、5个附件至 `.local/lan-http/user-screenshot/`，每个bytes按原metadata digest校验；原图 selected `sha256:9fddd493156da094f15b9c9aa51bbd3f8883096e3f124568fa37d32e4ae8746d`，parent `sha256:ed434bd47bedd4ddb6fb8f315a2d71a5b45c0a679e2c91b4dec0c878aaa5d1d5`，page `sha256:e8ea893172653d9873587d7b930c393bfb1e46fb7c9c3708b86d5a9087147939`。原记录/资源metadata完整保存在 original-record.json/original-resources.json，包含source地址。另真实Workbench页面点该原记录“附件·5→context-2-selected.png→读取材料”，取其blob bytes导出 `workbench-original-selected.png`，与上面selected摘要完全一致；`workbench-original.png`记录真实工作台读取。
- 三张原图（selected/parent/page）及Workbench原图均已实际view_image读取：原页面58px大标题区域画成约14px重叠小字，selected裁图还混入下方intro-copy；page中同样损坏，故不是Workbench展示缩放。用户确认普通自动更新Chrome、当时真实业务大标题正常。原context viewport 1908×962，h1 rect x266.5/y195/w350.453/h118.313。字体宽度差异只是环境差异，不当作根因；本机Chrome156/系统147直接provider起初均正常。
- 因果复现：同一HTTP业务页、1908×962，插入一个普通div的open shadow root，仅其内部局部style `h1{font-size:14px;line-height:14px;margin:0}`。真实业务h1仍58px且geometry不变；真实screenshot-provider生成图立即成为与原图相同的小字叠字/裁图混入intro-copy。证据 `user-screenshot/shadow/native-selected.png` 与 `shadow/provider-before-selected.png` 均已看图。html2canvas-pro 2.5.1对自定义tag创建shadow clone，但普通div的shadow children被展平到light DOM，局部style变成document全局规则，改变克隆标题的font/line-height及其后布局。原图可见额外第三方浮动控件，但无法仅凭原静态材料确定哪个具体扩展/控件贡献了style；不要求用户禁用扩展或清缓存，修复此边界泄漏本身。
- 修复：`packages/page/src/screenshot/scene.ts` 将原“仅data-inspection-page-subject恢复shadow”改为捕获所有可读非观察器shadow边界的结构选择器，onclone在对应host重建shadow（已由renderer保留的不重建），递归恢复嵌套边界及adoptedStyleSheets。不往原文档加临时属性、不改业务字体、不删除未知第三方内容。结构路径考虑renderer将custom tag变div以及忽略工具节点的行为；边界无法匹配时报采集错误，避免发布被污染图。
- 对照还定位独立滚动条问题：真实Chrome页面有15px gutter，renderer iframe无gutter，克隆的内容宽度更宽，390标题从三行变两行、裁图混入下方intro-copy。`screenshot-provider.ts` 在有原gutter时给clone保留原root布局宽度。失败轮 `html-screenshot-before-gutter/390-0.png` 与对应native-heading.png已实际看过；修复后保持三行。原页布局、状态、HTML/React选择和draft不被改写。
- 验证：Page最终构建exit0，日志 `user-screenshot/build-page-final.log` / `.exit`；provider现有6项针对性测试全部通过 `user-screenshot/unit-final.log`（原Composer shadow、字体、placeholder、清理/取消、closed subject限制继续通过）。新增持久真实消费者runner `packages/page/test/experience/html-screenshot-browser.mjs`，运行中HTTP、系统Chrome147、1908×962与390×962：真实HTML入口→选择h1→读取截图→三种selected/parent/page图→添加本地反馈引用，带普通div/nested/custom邻居/adoptedStyleSheets局部样式反例；原业务heading计算font/geometry不变，生成图标题墨迹宽度与底边对照native误差不超8px、完整尺寸文字墨迹保留。`html-screenshot-final/result.json` status=passed，2完整场景，errors=[]、writes=[]。本轮只添加隔离context本地草稿引用，未远程提交/重发原反馈。
- 最终实际view_image查看 `html-screenshot-final/1908-0.png`、`390-0.png`、`390-native-heading.png`、`1908-2.png`、`390-local-feedback-with-capture.png`：大标题保持58px/40px、原换行、无小字叠字，page其他业务样式正常，生成图为当前HTML工具原链产物。桌面native标题右边319/bottom118，生成right319/bottom117；390 native right181/bottom114，生成right181/bottom113，1px来自像素裁切取整。DOM renderer仍不是浏览器原生逐像素capture；未承诺所有外部CSS/closed shadow受支持。
- 原用户反馈/metadata/content与5附件bytes最终再次对比全部未变：`user-screenshot/preservation-check.json`。当前HTTP Node1776930、原Node1161061继续运行，未改数据库/credentials/Workbench bundled产物；仅必要重建Page由Vite提供新源码，免token、HTTP直连、前轮React compact及工具栏修复保留。截图缺陷已在可复现条件下修正并验收。

2026-11-15 lome #4022 原用户截图证实standard缺React按钮，重开处理真实连接/关联失败静默隐藏与恢复路径，保留截图缺陷修复。

2026-11-15 lome #4022 React入口缺失最终修复（dodo）：

- 用户材料 `.local/lan-http/feedback-793f/image.png` 显示standard栏没有React文字/图标；这是入口缺失，不能用前轮compact面板修复或干净上下文成功否定。当前HTTP真实消费者仅使独立 `/__dancingai/client-ticket` 返回503即可复现完全相同的按钮列表，`react-initial-failure-before/result.json` 的reactButtons=0；截图 `react-initial-failure-before/client-disconnected.png`。另在已成功连接后关闭真实Client WS，旧runtime.ts会dispose整个工具挂载，见 `react-missing-before/client-disconnected.png`。上述图已实际读取。原用户截图不能恢复其具体失败请求；503是受控因果反例，不宣称用户当时必然收到503。
- 根因：Workspace将React入口能力错误绑定到瞬时 `scope.isCurrent()`，关联/连接失败即静默移除入口，虽然HTML与反馈仍正常；初次关联失败没有UI恢复操作。另runtime.ts的断线回调会直接移除整个v2工具，阻断重连并丢失当前呈现。scope撤销本身是正确的权限边界，不应撤掉launcher。
- 修复：`v2/workspace.tsx`、`v2/lightweight/controls.tsx` 将已配置controller/session的入口与实时scope分离，两模式及收起圆环保留React入口，标识连接中/未连接/关联失败。点击失败状态显示原连接信息及“重新连接 React / Runtime”，复用controller.reconnect与session.refresh，通过原host票据供应重新准入；没有伪造scope、token、tree或自动越权。未连接时不渲染旧Runtime树，v2断线保留同一工具壳/反馈editor；legacy v1沿用原关闭语义。共享 `host/tool-workspace.tsx` 仍按真实host Runtime能力提供入口，HTML-only host不增加假入口。
- 新持久runner `packages/page/test/experience/react-connection-browser.mjs` 在1440/390、standard/lightweight完成44项检查：初次Client ticket失败、重试仍失败、恢复真实HTTP200票据与ArticleReader Props/Hook、真实Client socket后续断开、再次恢复、精简收起后断线/重连；同一editor及草稿保留，errors=[]、writes=[]。结果 `.local/lan-http/react-connection-final/result.json`，退出0。此44项是新增连接失败场景，与前轮toolbar44项不同，不合并冒充一次运行。
- 已实际view_image查看 `1440-standard-initial-failed.png`、`1440-standard-failure-detail.png`、`390-lightweight-failure-detail.png`、`390-lightweight-recovered.png`、`390-lightweight-collapsed-disconnected.png`（均位于react-connection-final）。390收起截图右下圆环和React未连接按钮完整可见；恢复图为真实ReadingRoom/ArticleReader树、Props，底部React入口可操作。
- 定向现有测试 `v2-session.test.ts`、`authenticated-session.test.ts`、`screenshot-provider.test.ts` 三文件17项全部通过，日志 `react-connection-unit.log`。保留此前工具栏位置/持久偏好/刷新44项、React compact32项、HTML截图shadow/gutter修复与原反馈材料；本轮无远程反馈写入、不清storage、不改用户数据库/凭据或Workbench bundled资产。最终Page构建和HTTP产物核对另记于下。

- 最终Page构建exit0，`react-connection-build-final.log`显示Built；HTTP实际读取workspace/runtime/host三个新dist模块均200并含相应修正（Vite转换引号由内容正则核对），示例首页与Workbench也均200。交付核对 `react-connection-delivery-check.json`。原Node1161061与HTTP Node1776930均存活，服务保留 `http://192.168.2.178:5432/?dancingai=true` / `http://192.168.2.178:8823/ui/`。当前追加范围完成，无未合入的必要构建或等待检查。

2026-11-15 lome #4177：重开调查真实频繁刷新authentication unavailable，旧故障注入44只证明恢复UI。先抓无route默认HTTP刷新票据/认证响应和初始化生命周期；不清storage、不旋转原身份、不委派。

2026-11-15 #4289/#4351 development LAN连接基线变更（dodo）：用户明确移除LAN票据复杂性。已确认专业模型：沿用现有local Runtime注册/Client业务RPC，Node固定现有projectId，/runtime与/client固定角色，Hosted显式developmentLan且单个public portable项目时才选择local relay；精确Host、私网Origin清单检查在升级前完成，拒绝URL附加/credentials/subprotocol，连接关闭立即移除会话及相关呈现。无账户认证、无票据、无短有效期或浏览器时钟判断；生产/remote仍使用原authenticated binding且无LAN回退。原foundation/SQLite保持原项目与记录、Feedback/Context持久化保持现有消费者；LAN实时relay只持有进程/WS寿命会话，刷新/断线使用新sessionId，不恢复旧scope。

移除机制/消费者：LAN remote-development-host配置→改用现有localProject公开端点投影；Node长期凭据/broker issuer/supplier→不构造；runtime/client-ticket网络与authenticate RPC→改local注册及现有server.list_sessions；LAN Workbench ticketAccess→现有inspection.mode=local自动连接；public开发配置不含任何credential。保留的remote凭据/issuer/handshake有独立真实生产消费者，不删除其安全模型。Runtime断线复用已有localProject生命周期退避重新注册，Client断线由其Page控制器仅在明确local连接模式重连；取消/页面dispose释放定时器，业务写入不重放。

设计依据：原真实HTTP200 Client票据遇浏览器落后500ms可稳定触发原native invalid-ticket并显示用户同样authentication unavailable（react-refresh-client-clock-before/result.json，图已实际看）；未证明用户具体clock差。正常clock连续20次票据/握手均成功但3次probe点面板早于自动open导致隐藏，不能记为认证失败。新要求不把票据视为不可改约束，撤回未构建的clock等待补丁，改删LAN整条非必要链。

2026-11-15 #4177/#4289/#4351 development LAN最终交付（dodo，不委派）：

- 当前默认LAN已删除整条非必要认证前置。`packages/vite-plugin/src/local-project/lan-host.ts` 的 `createDevelopmentLanHost` 只提供公开project/role endpoints，复用现有localProject连接生命周期；Reading Room不再调用remote host、读取LAN credential config、构造issuer/broker/supplier、请求票据或发送server.authenticate。service/development保留原receipt/数据库身份，只在独立token模式生成旧private配置。旧文件保留备份而非擅删用户材料。remote helper去掉accessMode=lan，token/Document approval是明确独立模式。
- 服务边界：`packages/api/src/hosted/lan-inspection.mjs` 将显式developmentLan的单public项目实时WS交给现有local binding/relay。服务端固定原projectId，精确Host及私网Origin清单在upgrade前检查，角色由/runtime和/client固定路径选择，不接受URL凭据/附加query或subprotocol。原foundation/SQLite仍拥有原项目和持久数据；LAN实时scope只有进程/socket寿命，断线即撤回，重新注册产生新sessionId，无票据过期/时钟判断。生产host未开developmentLan仍走原认证链，无匿名回退；原native行政HTTP也仍需原凭据。
- 删除原LAN匿名换票入口：移除AuthenticatedInspectionOptions.lanAccess、HttpControl的Node clientCredential替代、discovery.ticketAccess。Workbench发现现有mode=local后自动直连，不显示原生项目凭据表单；远程mode=authenticated仍保留独立凭据和票据。README、service README与两份Vite接入文档/API authentication文档已改为当前模型。未重写领域RPC或反馈协议。
- 资源寿命：Runtime复用现有localProject指数退避重连（500ms..5s），Page Client仅在明确local reconnectOnDisconnect下重连，dispose取消timer，scope撤回与原命令/未知提交保护保留，不重放业务请求。Page宿主保留同一Document工具/反馈；本地状态每秒更新不再反复mount.open抢回反馈前景。390模式测试还发现标准入口在Runtime已open但被反馈前景隐藏时会反向close，现先激活runtime；仅当前已完整可见时才toggle关闭。
- 原票据调查结论保留作设计依据：错误字符串属于API原生统一认证失败投影，不等于长期credential失效。当前真实原凭据可获取HTTP200并完成WS认证；独立Client阶段浏览器时钟落后500ms时，真实200票据稳定触发native reason=invalid-ticket，与用户错误图一致，见react-refresh-client-clock-before/result.json和1440-0.png（已实际读图）。这证明旧设计存在跨设备时钟脆弱点，不能凭截图宣称已取得用户设备clock差。未继续发布clock等待/重试补丁，新LAN直接移除了整个失败链。
- 最终真实浏览器：持久runner `packages/page/test/experience/lan-direct-browser.mjs`，系统Chrome147，无route/routeWebSocket、无token或票据注入、默认HTTP URL。1440/390各10次连续刷新，持久standard/lightweight切换，两同时在线tab，实际浏览器native WebSocket.close(4001)分别断开Client/Runtime并自动重连，原tab/另一tab真实ArticleReader Props与Hook逐次可读，收起后刷新仍可操作；38个检查点通过，26次原生runtime.register，ticketCalls=[]、authenticationFrames=[]、errors=[]、writes=[]。证据 `.local/lan-http/lan-direct-final/result.json`，日志lan-direct-browser-final2.log及exit0。不是把旧44故障注入当成启动验证。
- 已实际view_image读取最终390-refresh-9.png、390-runtime-reconnected.png：完整ReadingRoom/ArticleReader树及真实Props、底部React文字launcher同屏；桌面client/runtime-reconnected图同样已看。失败阶段分别保留在lan-direct-close-code-before（测试用了浏览器不允许的1012 close code，改合法4001）和lan-direct-before-foreground（发现上述390前景入口缺陷）；它们未混入最终通过结果。
- 当前新Workbench bundled真实读取亦通过：`.local/lan-http/lan-direct-workbench/result.json` status=passed，tickets/auth/errors=[]，选择明确原sessionId，原生Refresh component tree→ReadingRoom→ArticleReader→状态，读取draft/saved Hook，且无原生项目凭据输入；direct.png已实际看。前轮probe未点该产品的显式Refresh component tree，树未加载不是连接失败，原图独立保留。
- 单次真实写入与读回：`lan-http-browser.mjs`使用独立输出lan-direct-journey，真实Props/Hook变更后提交恰好一次，requestId `861d85a05ac78dfbeda3bf45463d8a4b`，新feedback `annotations/annotation-b3b64c97-8a4e-451e-895c-3387d505eb50`。receipt先落盘防重复，再真实Workbench精确记录读取与reload通过；result status=passed，ticketCalls/authenticationFrames/errors=[]，writes=1。workbench-reload.png已实际看。本轮未重发用户原反馈或前轮验收请求。
- 构建/定向回归：API/Page/Vite插件分包构建exit0（lan-direct-build.log）；最后插件consumer修正构建lan-direct-plugin-delivery.exit=0；最后Page前景修正lan-direct-page-final.exit=0；Workbench严格源码/依赖闭包与候选构建exit0，候选复制到原bundled，旧bundled归档保留。6测试文件20项通过，lan-direct-unit-final.log/exit0：真实LAN注册project固定/断线会话撤回/外部Origin拒绝、匿名native票据401、原远程token/Document approval6测试及Page会话/权限测试。初轮使用inotify碰EMFILE，改CHOKIDAR_USEPOLLING=1重跑窄范围后无unhandled错误，不把首轮失败算通过。未跑无关迁移全套。
- 数据与实例：切换前一致性SQLite快照与原private config在 `.recovery-private/2026-11-15-lan-direct`；最终lan-direct-preservation.json显示40条原feedback_documents及18条bytes原行完整未变（新单次反馈新增2文档），原项目/review/两credential完整未变、private.json bytes完全一致。当前HTTP Node2476608保留运行，原Node1161061保留；旧有票据HTTP Node1776930已为加载新服务模型有序退出，未重初始化DB。`lan-direct-delivery.json`核对两个入口和当前Page模块均200、生成入口没有票据supplier、两个PID存活。
- 当前入口保持 `http://192.168.2.178:5432/?dancingai=true` 与 `http://192.168.2.178:8823/ui/`，无清storage、无人工重连、无人工凭据。保留原工具栏位置/偏好、React compact、HTML截图shadow/gutter及原附件修复。实际浏览器在本机直接访问LAN IP；未冒充另一台物理设备的观察。所有本轮测试context已关闭，服务继续供用户打开。

2026-11-15 #4654 重开（dodo）：提交成功消费本地提交快照、短暂提示、HTTP同步复制回退；未知原请求继续保留，pending期间新编辑不清空。实际拥有者为ContextComposer及Ideas CAS persistence，不能只清textarea。验证桌面/390单次提交、下一草稿刷新、系统剪贴板和未知/并发编辑。

2026-11-15 lome #4654 反馈成功体验完成（dodo，无委派）：

- 根因：ContextComposer 的 saved 仅写永久“已提交”；DestinationEditor 永久渲染原请求详情/继续编辑，并以 server/space/id 当复制内容，HTTP navigator.clipboard 不存在后转永久手工复制。Ideas 的独立 CAS 集合才拥有正文持久值，故只清 DOM 或附件 Map 会在刷新恢复旧稿。新行为在编辑器 owning 层比较冻结 submittedContent 与当前完整 PromptContent，再以原 revision 写空内容；正文/标题/引用/images/resources 一起消费。若在 pending 中有更新，保留并立即持久保存整个新稿，CAS/存储错误保留原稿和恢复提示；pending/unknown journal 未清、未自动重放。
- 移除 Ideas 的已完成内容内存去重表，防止用户显式输入相同新反馈被误判旧提交。消费后空稿防重复点击；新内容可直接提交，不再经过“继续编辑”。宿主 journal 仍在，下一次明确发送前仅 acknowledge 已知终态。恢复 original journal 的公开投影只在集合首次 mount采用；刷新时确认 saved 只进行快照清理，不重播成功提示，unknown 仍恢复原始输入并只查询原请求。
- 成功文字三秒消失，复制入口六秒消失；复制成功提示三秒消失，正常成功不显示技术详情。取消旧成功 timer，避免其抹掉下一条 pending状态。HTTP复制 helper 首选 Clipboard API，没有 API 时在点击同步栈执行 execCommand；借助点击源 root 正确进入 closed ShadowRoot，恢复真实焦点/input选择和普通选择范围。复制现有 Workbench serviceLocation/serviceHref 定义的 #/feedback?space&feedback 地址，保留管理入口base；不造API路由、不再复制裸locator。
- Page最终build成功：feedback-ux-final3-build-check.log首行Built。最终服务/React/复制/持久journal回归5文件30项全过：feedback-ux-verified-service.log/exit0；编辑器58项全过：feedback-ux-verified-composer.log/exit0，包括同稿消费、新编辑保留、未知恢复、恢复不重播、CAS清理失败保留、下一pending不受旧toast timer影响、closed shadow焦点选择。前轮高负载本地连接测试1s等待超时（系统load28、收集耗时86s），同源重跑30全过；保留原失败日志，不记作通过。
- 最终真实默认HTTP浏览器证据 .local/lan-http/feedback-success-proof/result.json status=passed、2 writes、无ticket/errors。系统Chrome147，1440/390各一次真实提交含文本附件，成功后正文与附件清空，原生Control+v粘贴出真实Workbench链接，管理页按精确feedbackId读回原文/附件；下一草稿正常自动保存后真正reload，仅新文字恢复、无旧成功提示。HTTP isSecureContext=false且navigator.clipboard=undefined，原生粘贴证明同步fallback写入浏览器原生剪贴板，不是mock返回值。图已实际view_image查看390-refresh.png、1440-refresh.png、390-copied-link-readback.png及前轮390-saved/1440-saved，底部launcher始终可见可操作。
- 最终两条request：8058413cd50b4b20f7ec44104c39a314 与 d7e674c2512f55b961b484daa25e2f8f（以proof/result.json为准）。测试先落receipt避免任何同请求重发。早期独立UI验证有3条成功receipt（最终全链前），失败原因分别是空状态被可见性filter隐藏、人工pagehide触发host卸载、390管理页命中隐藏响应式副本，非服务失败；已改测试为真实reload/可见管理pane。总共5条显式验收写入及全部回执清单保留feedback-ux-write-inventory.json，不删除验收数据或把失败轮算通过。
- 数据/实例：feedback-ux-preservation.json最终逐行比对原40反馈document、18 bytes、原project/review/2 credential全部未变，原private receipt字节未变，Node1161061/2476608存活，HTTP5432/8823均200。无需重启Node/API/替换Workbench bundled。保留LAN免token、反馈原资料、React/HTML截图和本轮mazu完整组件截图修复。共享build时与mazu协调，未覆盖其源文件，最后Page build包含双方变化。
