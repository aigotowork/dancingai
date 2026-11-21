# 精简模式的有限验证

权威需求、模型、失败及实际结果在[本次 Task](../../.controller/agentation-lightweight/task.md)。本入口只操作自有构建、随机端口、临时 fixture、Chrome/Xvfb 和隔离浏览器数据，不替换默认 dist、锁或依赖树。

从仓库根运行 `node apps/inspection-page/test/lightweight/prepare.mjs`，然后 `node --test apps/inspection-page/test/lightweight/shared.test.mjs` 与 `node apps/inspection-page/test/lightweight/browser.mjs`。`LIGHTWEIGHT_CANDIDATE` 可选择独立候选目录，`LIGHTWEIGHT_EVIDENCE` 可选择新的证据目录。浏览器入口每次分配随机端口；所有自有服务、浏览器、Xvfb 和临时 fixture 在 finally 关闭。保留候选与证据供复查。

准备器构建当前 Feedback UI 和 Page ESM／声明，并执行 Page 全源码类型检查；构建、类型及候选绑定日志在本任务 `evidence/checks/current/`。Page 检查显式消费 Overlay 的公开 `development-source`，不改其实现或测试。实际 Server 以现有公开 Server + Events 构建独立 bundle；当前环境的 SQLite 模块由已安装的 design-workbench 参考包只读解析（可用 `LIGHTWEIGHT_SQLITE_ENTRY` 显式指定），场景使用内存 Inspection binding，不创建用户数据库。此依赖绑定不是新的安装流程。

浏览器主路径通过真实 Vite、Runtime、Client、Page、原生 picker、IndexedDB 想法集合和剪贴板。HTML 路径通过不注入 Runtime 的自有原始 HTML 路由及公开 Page mount 的 waiting bridge，只验证真实 DOM picker、保留与失效，不冒充 React。布局采用桌面和 390px 视口；真实触屏、软键盘及文件／服务端保存不在本场景。未知提交与模式投影由公共编辑器的针对性合同用例验证。

默认精简态的判据：仅一个圆环；展开即选择；就地默认无页签、材料按钮或复制／提交按钮；一个输入框、取消和添加；模式往返保持相同编辑器与引用。按需展开后的额外工具不计入默认复杂度。

## Movable comment continuation

新评论移动沿原local-page Task，运行仍由fila集中执行。两个独立消费补丁为
`../../.docs/comment-position.patch`与`../../.docs/locate-ack.patch`；都是作者改前→改后
的有限增量，不能用整份当前Page替代5312旧agentation-lightweight基底。后者原定位
字符串及四个移动接点在旧`page/chunk-YPSHSWPU.js`可核对，但目前未取得同版TS快照；
产物语义可对照不等于可重建来源齐全，不直接改该bundle/cache来冒充源码交付。

2030已在可重建1835 Page基底零偏移应用两补丁，另含已接受的观察1461、选择1574、
焦点1835差异；主控已准此明确的新基底继续装配，不再等待旧TS。新增移动5、定位2、
Page strict type/8入口ESM+DTS/正式格式及真实panel-drag已过。实际5312仍未更新此组，
下述完整公开评论/材料/session与390触摸路径尚未执行。

唯一旧composer连续性失败属于fixture的两层ShadowRoot及Ideas命名错误：外层Ideas
也有page-context标记，编辑器在内层root，实际label为想法正文/想法标题。精确续接
`../../.docs/composer-continuity-2030.patch`以**格式化后2030**的该test为基线，只有这条
原例变化；不带产品或另外5case增量。用原2030精确local alias配置仅跑
`updates late Runtime quick actions without replacing the shared draft, title or caret`。
它保留晚到/撤下真实按钮、同owner/两host/唯一正文编辑器/正文/title/caret及一次实际
callback断言，并通过原编辑标题按钮输入；不更改Feedback产品控件、超时或guard。

新基底公开依赖按[Page依赖合同](../../README.md)提供匹配的Feedback UI local/ideas/
session/browser及full Composer，API的service/feedback/local-feedback/context-links
四个browser出口与原transitive均需可解析，不手补出口或拼接旧dist。2031已实际续过
旧连续性1pass/5skip和单文件正式format；其后optimizer停在旧API祖先缺service产物，
不是formatter leaf或API进程故障。现在沿固定1447 API完整公开artifact/manifest/JS/DTS
准备新Page真实可达图，保原1970 Overlay/独立Client/Runtime/producer与线上进程。
原Task记录完整静态及literal delayed消费/有限影响；已过7项/type/build/panel及这条
fixture不因依赖准备重复。后续只原optimizer准入及原未到公开评论/5312可回滚交付。

作者案例在原`test/portable/composer.test.tsx`：自动→手动后新anchor/内容变化、两模式
关闭/重开与各自位置、编辑/提交控件不拖动、主触摸/取消/隐藏、visualViewport缩小、
销毁和subject排除；仅jsdom几何输入受控，使用真实ToolPanel与公共drag。原
`panel-drag-browser.mjs`的feedback手势改为明确移动入口，其他面板仍原heading。
诚实定位2例在原`portable/interactions.test.tsx`，沿原RPC/失败/撤回，不要求新paint协议。

作者未运行这些case；以上2030结果由fila执行。旧连续性只续真实失败，不重旧矩阵。

`comment-movement.mjs`导出`verifyVisibleCommentMovement({page, comment, expect,
readInvariant})`，只借已有browser/真实评论locator，不启动、构建或注入产品状态。
`comment`为原工具内`[data-surface="feedback"]`；`readInvariant`用既有公开导出动作
**更多：资料、复制与提交 → 下载上下文 JSON**读取完整冻结bundle，并结合原被动WS
见证的session/已确认对象；读完返回原评论布局，不创建或重发服务写入。helper执行
真实键盘和mouse移动，核实际坐标/入口边界及前后原invariant相等。

最小公开接续由原真实Native picker建立评论及`[#1]`，填写未提交正文后：精简执行
helper、点击/编辑原控件确认不误拖；标准入口**切换标准模式**后仍同正文/材料/对象/
session，再执行helper。用标准反馈内**关闭想法**与launcher **想法**重开，回到
**切换精简模式**，应恢复各自位置与原内容。精简**取消**会继续原picker，不能当简单
关闭；如走此分支，只通过原取消/选择完成返回，同原scope再核手动位置不追新anchor。
窄390px下重做有限移动/输入，并用runner已有touch-enabled context进行主pointer
touch拖动、取消/blur；不声称mouse动作或合成事件等于真触屏。视口/内容变更后检查
移动与关闭/取消入口可达及正文可滚动，不新增延迟、forceclick或定位器重试。

2020/1970既过组、原S1–S3/观察/selection不因本次重跑。原1950失败、1990未复现和
2021关闭后Runtime pinned仍留的边界保持；本helper不发clear、不补高亮请求。

## Native local-first continuation

2033已通过完整固定provider图与原生optimizer来源；首次browser停在旧fixture的
first-root/full-launcher前置，尚未进入评论。这不是已证明的注册拒绝或产品超时；
原记录只保出站register，expect实际5s/action12s。有限续验沿原授权20s，不重旧组。

作者`native-entry.mjs`与`../../.docs/native-comments-2033.patch`提供完整公开动作，
后者准确基于fila的`field/page-comments-2033/browser-native-bound.mjs`。fila的2040
staged已包含union/20s/reply关联，需保留这些工作合并helper，不能盲覆盖或只换locator。
helper不启动服务、不mount产品、不reconnect/RPC或读私有registry。原native插件/
Client/Runtime、projectId、definitionSource与protocol6内存binding保留。

1. 导航前装原闭根观察及有限WS probe。自然register成功reply、public
   `window.dancingai.runtime.ready`、`identityReady` committed与`identityStatus` ready
   各自留标量；module200只能证明加载。probe不留params/正文/凭据/任意result。
2. root default先创建唯一local闭根。通过`.inspection-local-toolbar`的**展开
   Inspection**取得原可写“想法正文”，保原ElementHandle；再点**完整检查**。
   local toolbar/panel隐藏，嵌套v2闭根中唯一`.dv-tools/.dv-tool-launcher`挂载。
   selector以实际local/v2根的union查找并遵守后继scope，不能永远挑第一个根。
3. full mode读取实际`data-mode`；标准时用**切换精简模式**。圆环collapsed才点
   **展开 Inspection**，expanded用**选择组件**；不Escape后猜按钮仍存在。先证明
   当前Runtime picker，再以picking/取消按钮/自然enabled成功reply确认原lease。
4. 点击真实业务对象后，必须在full feedback内出现同一个原编辑器与[#1]。
原helper明确比较DOM身份，不能改查重新出现的local panel或接受第二editor。
   之后沿原movement helper、bundle/对象/session、两模式/重开/新target、键盘及390
   触摸/viewport链；每个原20s guard保留，失败留准确阶段/owner/visible标量。

同一2033built另暴露原owner→full的呈现接线缺口：show/add进local owner不会调用
full proxy的setOpen，editorContainer也未移动。该缺口由本Page source修正，独立补丁
`../../.docs/native-entry/editor-presentation.patch`停靠同节点并把show/browse/close
交当前full surface，返回local时恢复原slot。有限新增作者例为portable composer两例
（同body/title/materials/caret/焦点、撤回signal与迟到material、失效lease清理）及
local-entry一例（真实MessagePorts/session add、唯一原editor/local仍隐藏、恢复）。
2050已由fila实际通过新3例、Page strict type、8入口ESM/DTS、正式format与native
optimizer。真实local→full同ElementHandle/唯一enabled及真实[#1]也已通过；完整评论
路径和5312更新仍未接受。旧2030/31/完整图/独立producer与1970因素不重跑或互换。


## Complete native comment journey after 2050

2050的标题等待停在精简评论的默认writing视图。实际provider的
`context-composer/layouts/composer.ts`把标题与下载等secondary controls放进原生
**更多：资料、复制与提交**；标准模式则移除该details并直接显示控件。这是缺少公开
披露前置，不是已证实的标题产品缺陷。不能给精简默认视图加测试专用按钮。

`native-comment-journey.mjs`一次负责这条剩余旅程；
`../../.docs/native-entry/journey-2050.patch`准确基于fila保留的
`field/page-native-editor-2050/browser-native.mjs`。复制新helper及它导入的原
`comment-movement.mjs`到runner旁，再应用patch。保留原native-entry、实际provider/
身份、20s guards、自然wire/probe、截图/模块原件和finally清理。这个增量只有consumer
与合同，不需要Page/Feedback重建、optimizer或重复2050的3例/type/build/format。

| 实际阶段 | 公开动作、完成点和回到原writing视图 |
| --- | --- |
| 精简标题/下载 | 在full feedback内展开“更多：资料、复制与提交”→“编辑想法标题”→“想法标题”输入→Enter结束。下载先订阅真实download，再点“下载上下文 JSON”；保存完整JSON，恢复原披露状态，再将原正文滚入可见区。不要在Page上Escape来代替返回。 |
| 标准标题/下载 | 先由launcher“切换标准模式”，确认data-mode；标题/下载直接显示，无`.composer-more`可点。仍等待真实下载并核同一正文/title节点和完整bundle/session。 |
| 两模式移动 | 复用原movement helper的移动按钮、键盘及mouse；编辑/选择/提交控件不是拖动入口。每阶段对完整冻结bundle和自然WS session做前后相等比较。 |
| 标准关闭/原记录恢复 | “关闭想法”→feedback隐藏→launcher“想法”→feedback显示→“查看想法”tab实际selected/list可见→准确原标题的唯一record→其真实open按钮→“写想法”selected/list隐藏。等待safeFlush后才出现library。不是first row，也不点“新建想法/加载最新想法”。 |
| 模式坐标 | 同视口、同writing视图核各模式手动x/y；不把整个boundingBox相等误作位置合同。mode/披露/列表可改变尺寸；390px或高度缩小可合法clamp。 |
| 390键盘/触摸/内容可达 | 原touch-enabled Chrome context；真实移动grip keyboard/mouse、CDP touchStart/Move/End和无移动touchCancel，保完整bundle/session。390×500先由可达移动grip用实际CSS step的有限ArrowUp移至top0，再访问More/取消/正文及原滚动；仅scrollIntoView不能移动fixed面板；不点取消来冒充关闭。该触摸输入模拟不证明真设备/软键盘。 |
| 新目标 | 回1440×1000，先核原bundle并记录当前同视口手动x/y；原正文Control+End确认插入点。launcher“选择组件”→picking/取消按钮→实际业务heading“订单工作台”(App)点击。等待同原editor新增[#2]、退出picker；精简对象资料由原OrderCard到App，原OrderCard引用及全部冻结材料逐值不变，新不同opaque component ID仍同session，title/原正文保留，只有一个新引用/marker/nextId增量，手动位置不追新anchor。 |

helper以原`native.editor` ElementHandle核DOM身份，不添加window产品状态、工厂、假
producer、RPC或grant。导出是当前content，不含保存revision/时间戳；因此纯模式与
移动阶段比较整个bundle有依据。首真实[#1]的Runtime reference就是原材料，不另加
文件改变编号以规避对象/材料守恒。

fila可按已授权在这一模型内自行处理已证明等价的公开selector/工具scope或完成点，
留原件和理由；遇实际状态/内容/位置/权限矛盾应回原owner，不force、隐藏工具、延迟
或放宽guard。2050的首editor prefix接受保持；此新完整helper尚未运行，完整评论及
可回滚5312交付仍待fila，不能把source-ready记成通过。


接续fila2084：实际`public-native-viewport-journey/result.json`的11checkpoint完整候选
评论链已过（包括两模式/重开/触摸/上移后缩窗可达及真实新[#2]），pageErrors为空，保
一个404诊断。通过属于fila的`browser-viewport-journey.mjs`；不为改用上面的未运行作者
helper再跑。作者helper已吸收真实缩窗上移操作，其更细title节点/target展示/newtarget
坐标断言不自动冒称已运行。新helper及patch只面向原2050隔离OrderCard/App fixture。

5312的原`examples/inspection/page-host.ts:58`直接公开mountInspectionPage，实际只有
v2，没有default local shell。LAN应沿原full launcher真实pick建立唯一editor后继续
同一移动/内容/材料/session旅程；不套local→full helper，也不改宿主或为工具重启。
default local→full同ElementHandle由已过隔离candidate证明，LAN分开记录。2086回执
已完成可回滚装配、正续LAN，尚不称LAN最终通过；5314与四预览保持。


### Direct host with a service and controls below the viewport

2090实际LAN未闭合，fila已回滚原两文件/1970cache；上节2086“正续LAN”是当时快照。
原direct-host不借local editor，已有feedbackService分支仍组合原Ideas/ContextComposer。
空间/提交secondary控件及资料使高度不同；download仍原Document/current、非空内容
启用→同步完整JSON/Blob/link.download，不另等服务保存或权限。纯评论旅程不切space/
actor、不提交/恢复旧请求/新建或加载记录。原inline pick沿addLocal，不新增服务写。

实际LAN已留bundle-1/2/3与01-lightweight checkpoint；下载timeout stack在standard
readInvariant阶段。不能把这些原件抹成“第一次JSON从未工作”，也不能补造缺失的
最终DOM/click/wire或完整LAN通过。缺口还包括runner没有立即处理download Promise
拒绝，原20s等待先于click结束而绕过catch/finally；fila已单独修工具责任。

完整helper现在每个title/More/下载/返回动作都先核实际目标的viewport bounds。
必要时从仍可达的移动grip，按实际CSS step发有限ArrowUp到top0，再走原控件的正常
scrollIntoView；标准没有More也做同样可达准备。它不在click失败后换locator重试，不
直写style/scrollTop。位置恢复须先见证，再主动上移以访问控件，后者是新的用户摆放。
下载等待只在这段准备完成后启动，同时以allSettled接住click/download的各自原20s
结果，保原错误文本并走原finally；只click成功不算导出完成。

精确后继`../../.docs/native-entry/journey-access-2088.patch`基于fila已经冻结的
`materials/page-native-editor-2050/journey-2088/test/lightweight/native-comment-journey.mjs`。
保原LAN业务绑定和当前运行输入，不把作者默认OrderCard/App字面值覆盖LAN。候选11
checkpoint/new3/type/build/format/optimizer均保留不重；LAN有限结果独立接收，无新
产品语义、检查或诊断样本要求。作者helper本身仍未运行，不冒称新断言自动通过。
