---
schema: task
status: completed
owner: bamoze
description: 将Canvas实验能力迁入正式对象内核并在实际Canvas示例的新UI中可操作。
---

用户指出6237看不到Canvas，核查其无canvas场景且正式bridge只有bounds/captureScene。承接已确认统一对象模型与6216原型，复用现有四库registry/adapter、Page材料端口和统一objects内核。bamoze负责整体shell/common/React/CSS/composer及6237；本任务负责Canvas能力、Canvas呈现与examples/canvas实际消费者，不改其文件，不占共享dist，发布前协调。

实现链：原库实例注册 → 同一Canvas registry → 正式ObjectInspectionProvider（原生对象、contains、命中、bounds/高亮/对象裁剪/scene截图/按引擎明确支持的透明导出）→ 统一Page对象呈现与原Notes资源。截图裁剪保留遮挡/背景，独立导出只在引擎确实能重绘子树时提供；不把scene当object。原示例四库作为真实对照，不添加虚构来源。

验证用例：4库真实来源/树/属性/原生实例；局部截图尺寸与scene区分；Konva/Fabric透明导出透明像素/不含兄弟节点；缩放/移动/删除/注销/异步迟到失效；高亮租约清理；UI选择→资料/关系→图像→原材料端口。测试与实际浏览器通过后更新当前设计，未迁移能力明确列出。

已完成：Canvas 正式 bridge 提供高亮/局部截图/整场景截图，Konva/Fabric 通过原引擎公开方法透明导出；Page 本地 Canvas 改用统一对象面板，复用原准星与 Notes 材料端口；来源改为紧凑下拉框。结构仅按显式 contains 构建，当前/场景与深度统一约束呈现及冻结材料。文档已更新至当前实现。

交付验证（2026-11-16）：

- Inspection/Page strict 类型检查和顺序正式构建通过。共享 dist 写入经 bamoze #34548 release，未改动6237进程/数据。
- `pnpm exec vitest run packages/inspection/test/runtime/objects/canvas-capabilities.test.ts packages/page/test/object-structure.test.ts`：5项通过，覆盖原生身份、能力声明、来源清理、异步图片变化失效、contains/深度和冻结投影。
- `node examples/test/verify-canvas-objects.mjs`：真实 Chrome 四库源码消费通过。
- `CANVAS_PACKAGES=1 node examples/test/verify-canvas-objects.mjs`：真实 Chrome 四库公共构建产物消费通过。
- `CANVAS_ORIGIN=http://192.168.2.178:5460 node examples/test/verify-canvas-objects.mjs`：现有局域网实例通过，无需重启。四库准星选取阻断业务点击、原生句柄身份/命中、截图局部尺寸与scene区分、Konva/Fabric透明像素、图像预览→加入反馈→资源原字节一致、深度0与整个场景结构/边界均验证，page errors=[]。证据 `.local/canvas-objects/report.json`、`workspace.png`。

使用：打开 `http://192.168.2.178:5460/`，展开工具栏 → React / Runtime Inspection → 来源下拉选择画布 → 准星选对象 → 底部相机或结构页。6237本身没有Canvas场景，不作为Canvas验收页。

边界：本轮迁移本地Canvas；跨iframe远程Canvas仍走原面板。Pixi/Three提供区域/场景截图，尚无独立对象透明导出。普通属性变化使用面板刷新重新观察。执行与收尾由lazu fork后的fifi完成。


后续用户要求与bamoze逐项核对能力呈现，双方独立复核5460发现：面板主路径正常，但Composer“＋”的当前组件截图/结构仍绑定HTML/React。本任务的fifi补齐结构树hover/focus高亮并复用StudioDepthControl；bamoze接手并已完成快捷采集合同、Canvas/通用对象绑定和最终共享构建。当前支持表见inspection-studio设计的Canvas映射。

补充收尾（bamoze，2026-11-16）：

- 编辑器＋随当前Canvas/通用对象显示“当前对象截图/结构”，通过原资源端口直接加入PNG或精确范围JSON，不构造React/DOM上下文。选中身份、来源代次、取消与异步迟到继续校验；截图默认当前对象，结构沿用当前根/场景与连续深度。
- 切到Canvas时，未激活的React标题控件不再借入可见标题；结构树悬停/焦点使用原生高亮租约，离开/切换时释放。
- 发现原Notes只读调用会经mount.show再次唤起Composer、递增采集代次并取消进行中的异步截图。修正为ensure已挂载原编辑器；初次读取仍按原owner挂载，后续观察不改变呈现或采集生命周期。反馈会话测试同步修正陈旧mock路径与releaseOwner接口。
- Page strict类型检查、正式Page构建通过；反馈会话8项通过。此前当前采集合同的Composer61项、Workspace/Composer/inventory便携45项保持通过。
- 扩展四库真实Chrome配方在源码、公共构建包、现有LAN5460均通过，errors=[]；覆盖准星阻断业务点击、原生身份/命中、对象/场景尺寸、Konva/Fabric透明像素、预览与Notes PNG原字节、结构hover租约、＋当前对象截图尺寸、＋结构depth0/当前范围、无残留React标题控件及320/390px范围控件边界。LAN另暂停真实Pixi extract，等待中读取Notes后恢复，截图仍成功收集；不是用任意延迟等待掩盖取消问题。
- 证据 `.local/canvas-objects/report.json`、`workspace.png`；源码/公共包/LAN执行日志同目录保留。最终截图在恢复1600px视口并等待两帧重绘后观察，浮层标题、结构页、固定操作栏与反馈区完整呈现；直接在viewport切换后截图曾出现未完成重绘，不据其修改产品样式。该截图不能证明所有引擎状态或同fixture像素一致。
- 6237真实Playground浏览器启动与Page client可用、errors=[]；保留现有6216/6211/6213/5460进程和原数据，没有重复提交服务端反馈。

上一轮本地四库范围完成时，跨iframe远程Canvas仍沿原面板；该缺口由下面的用户追加范围补齐。Pixi/Three没有独立透明导出；未注册实例的自动发现、React renderer关联和普通属性自动更新仍不计入本次完成。

用户后续要求（bamoze接手并完成）：补齐跨iframe的同一新版面板；嵌套JSON默认单行摘要、点击独立详情；澄清原生方法描述/JSON client operation/普通JavaScript调用的区别。复用原受准入FrameTarget，子Document负责原生观察、截图及高亮租约，外层沿用ObjectInspectionPanel和原Notes；不跨文档传原生实例，不增加任意JS远程执行。方法列表提供搜索与当前句柄的可复制JavaScript示例，在所属页面Console执行。默认按名称显示非下划线方法，搜索可查原描述中的全部方法。独立iframe示例为`examples/canvas/iframe.html`，现有5460直接可访问。

追加范围结果：

- Page strict类型检查与最终Page构建通过，共享dist窗口协调并释放；未改6216/6211/6213进程、固定产物或数据。
- Frame workspace原14项、Canvas跨Document适配2项、单行值详情1项通过。Canvas新测试验证原生身份、目标文档可撤销高亮/外部标签点击回传、原范围截图、拒绝过期代次/撤回来源/任意执行命令，且不返回子页原生实例。
- `verify-canvas-frames.mjs`在同源与明确准入跨源各完成四库，errors=[]：单行值/完整详情、原生方法代码、结构当前范围depth0、子文档原生高亮与多节点外部标签、PNG原字节及frame来源、已有子编辑器内容不变、移除frame后外层原材料保留。完整证据`.local/canvas-frames/report.json`、`browser.log`和同目录截图。
- 5460本地四库新源码仍通过原配方；实际`5460/iframe.html`也已跑通，`.local/canvas-frames/live-review.json`记录1016字符字段数组在240px值列只占18.6px单行，点击可读全文，方法代码详情可达且errors=[]。长数组和代码Dialog渲染复核完整，保持固定操作栏与主面板高度。最终方法列表默认过滤和搜索另由`method-review.json`保留实际浏览器结果。
- 配方修正保留原边界：Vite fixture的允许来源必须在React编译前注入；移除iframe后保留一个已失效的disabled导航选项属于原恢复行为，不能要求其目录只剩一个option。同源页面共用原Ideas持久库，因此以先建立的子编辑器内容作不变性对照；不把稍后初次读取共享库的材料当作子页写入证据。

方法调用的产品判断：已声明的组件operation仍用原client合同；原生Canvas方法用`inspection.objects.get(handle)`之后的普通JavaScript。当前UI提供方法描述/搜索/复制代码，没有新增面板内JavaScript运行器、猜测参数表单或通用invoke协议。用户询问的可编辑JS运行区作为后续方向，若做应以显式选定的所属页面/对象执行、显示返回值和异常；本任务不把它计为已实现。

用户追加浮窗交互（2026-11-16）：主 Studio 取消左侧调宽/窄拖条，header 拖动、右下角宽高缩放；Inspection 详情及独立想法/反馈沿用公共绑定。保留内部 split、草稿、选择和正文独立滚动。10 项交互测试通过，Chrome 验证 header 移动、anchor 固定缩放、详情关闭重开位置以及 390px 可达；证据 `.local/panel-gestures/report.json`。
