# 上下文编写器

公共入口 `@dancingai/inspection-page/feedback-ui/context-composer`，原生合同见 [contracts.ts](contracts.ts)。快照类型来自 `@dancingai/inspection-contracts/context`；本模块拥有数字引用与 `formatPageContextPrompt` / `formatElementContext`，不再依赖 Capture 格式化实现。DOM 挂载接口内部使用具名 React JSX 组件，不要求 Chrome、Runtime 连接或全局页面导航；宿主提供 Document、CAS 草稿存储，以及独立可选的 capture/onBrowse。页面切换、采集准入与宿主侧栏由应用适配器管理。

```ts
const composer = mountContextComposer({
  document,
  persistence: {request: message => store.request(message)},
  capture: signal => captureSelectedContext(signal),
  onBrowse: () => explorer.show(),
});
// Explorer 的显式“引用”动作完成采集后调用；浏览、聚焦本身不调用。
composer.addReference(snapshot);
```

`container` 是可选 HTMLElement 父容器；省略时面板浮在 Document 右下方。内部拥有带 `data-harness-page-context` 标记的 Shadow DOM；嵌入模式可由父容器隐藏。`show()` 显示并聚焦，不读取存储覆盖本地文字。`dispose()` 释放 UI、捕获信号和计时器，不销毁借用的存储。宿主需要自行退出时调用；面板关闭/Escape 先隐藏，再通知 `onClose`；不会销毁冲突中的本地文字，`show()` 可重新打开。嵌入时不自动抢焦点，隐藏浮动页头与关闭按钮，由宿主提供唯一面板页头；可编辑反馈标题始终位于正文编辑区顶部。包含它的工作区可显式设置 `newDraftControl: 'host'`，由宿主提供唯一新建入口，原工具栏仍保留导出、材料与复制。独立 Composer 默认继续显示自己的新建草稿入口；`onNewDraft` 仍只委托创建动作，不隐式改变控制显示。

浮动模式通过公共 `@dancingai/ui/dom` 的 `bindFloatingPanelDrag` 从标题空白处拖动；按钮、输入和链接不触发拖动。位置保留在当前挂载内，关闭/显示不重建正文，viewport resize 保持标题可达；不保存到下次页面加载。布局释放时同时释放拖动监听和 pointer capture。嵌入模式没有本层拖动绑定，位置由宿主面板拥有。

正文与稳定数字引用保留原 `body/references/nextId/revision` 格式，增加可选 `title`、`resources: PromptResource[]`；原 DOM 草稿中的 `images: PromptImage[]` 仍按原字段读取、导出和保留，无需迁移。图片、文件、控制台文字材料与上下文共用 `nextId`。`PromptResource` 保存 `id/source/name/mediaType/base64` 及可选页面、采集时间和缺口；用户粘贴的 bytes 只表示用户材料，不声称是 Runtime 或 DOM 观察。正文粘贴实际 File 字节，也可调用 `addImage(image: PromptImageInput): boolean` 或 `addResource(resource: PromptResourceInput): boolean`；同名材料仍拥有不同 ID。异步读取以草稿身份和 UI 代次拒绝过期完成，关闭/重开后不追加旧材料。`validatePromptContent` / `validatePromptDraft` 抛出格式错误，宿主不得因此删除已有存储。引用在加入时复制为 JSON，不追踪实时对象；`addReference()` 在恢复完成之前或冲突期间返回 false，其他格式问题抛出错误。记录最近正文光标，引用插入 `[#n]`；删除其他引用不重编号。

每五秒合并保存一次，有且只有一个在途 CAS 写入；关闭、pagehide、页面隐藏尽力提前 flush，不能保证浏览器终止后的异步持久化。未知结果或冲突保留可编辑正文、复制与 JSON 导出，停止自动写入；显式“加载最新草稿”才替换本地内容。宿主串行处理 `expectedRevision`，不以采集授权或 Runtime 连接作为已有草稿的编辑前提。

复制给 AI 使用紧凑的事实摘要，原始 JSON 留在导出文件中。正文含实际文字时逐字保留；只有 `[#1][#2]` 的占位正文不再单独重复。`formatPageContextPrompt(references, body, resources?, title?, source?)` 接收当前材料和可选来源兜底；目标页面地址集中显示一次，多页用“Page 1 / Page 2”关联引用，同地址不同 iframe 仍独立定位。材料已有页面时不重复外层想法来源。React 组件投影源码位置、所选组件结构、Props 和当前状态；未提供时明确标注，不把渲染转储、采样说明或包装字段混入提示词。HTML 保留目标和定位，仅补充未重复的语义属性；Canvas 文件投影为对象与属性，不展开传输包装、采集时间或内嵌图片。Props 与状态保留 `0`、`false`、`null` 的类型；函数、React 元素及隐藏/不可读值使用语义标记。HTML 面板材料提供定位、可访问状态、尺寸、可见内容及元素结构；对象/Canvas 面板材料提供来源、当前数据、关系及已观察的结构。复制、提交与面板直接复制共用 `inspection-summary.ts`，原始材料保持完整。CSS 摘要保留属性与声明，移除重复采样说明，实际读取失败只显示一次。系统生成的预览、交接和新提交正文使用英文，保留用户原文和原始诊断；JSON 导出、原附件和已封存的请求不改写。

材料详情默认复用排障摘要；HTML 的位置、尺寸和属性状态合并一行，树每节点一行，保留当前范围与深度。通用 gaps 不占摘要，真实读取失败保留。原始 JSON 通过默认收起的“原始数据”查看，详情原文有界预览，完整字节仍由导出和附件持有。普通上传文本和二进制预览保持原行为。

Runtime 状态显示具名 Hooks 与外部状态值，不输出 RPC envelope、缓存标识或 UUID；不可用状态保留实际原因。结构使用冻结图的原 ID 推导祖先路径和所选子树3层；过滤 semantic:false 技术节点但始终显示实际选中节点，未展开的下级明确标注。整页 html envelope 标为页面结构/截图。

状态/结构/资源摘要合计最多 16,000 字符，每引用最多 4,000 字符，Inspection 资源最多 4,000 字符、其他资源最多 2,000 字符，组件状态/Props 最多 800 字符、结构最多 60 节点，超出时明确省略。限制不裁剪用户正文、数字引用身份、源码或持久读取位置。图片只显示原名或实际视角，文字末尾最多提示一次另附图片/文件；不展开 base64。原始 draft/bundle、导出 JSON 和提交附件的状态、结构、页面/iframe、采集时间、缺口和图片字节保持完整。

已保存引用优先使用宿主提供的真实 readUrl；允许它与 service scope 共存。通过公共 `@dancingai/api/context/links` 的 `contextReadUrl` / `contextImageUrl` 为原 canonical API readUrl 同步生成访问链接；该 leaf 复用 API 原 parser，不装配 Context HTTP client。仅在 summary.lanes 说明可用时给 snapshot/source/state/structure 详情，截图按真实 visual 数组顺序/role 给出实际 image route。非 canonical 的旧 reader 保留原链接；service-only 引用仍显示原 server/space/resource locator，不猜测域名或路由。这些链接沿用原服务授权，不在 URL 中加入凭证。“复制给 AI”与提交并列，复制不留存、不提交。宿主可提供 `copyText(text): Promise<void>`；未提供时使用本 Document 的 Clipboard API，失败展示可手动复制的完整文字。“下载上下文 JSON”包含全部已冻结引用、图片原字节与正文，`serializeContextBundle` 也可供其他宿主导出。编号仅在该 bundle 内有意义，不声称存在远程读取服务。[layouts/composer.ts](layouts/composer.ts) 只负责 host/shadow/style 与 header/editor/references/actions/status/preview/footer 命名插槽，不读取业务合同；嵌入时使用父面板边界，不重复边框、阴影和内边距。[blocks.tsx](blocks.tsx) 通过 `ComposerTitle`、`ComposerEditor`、`ComposerMaterials`、`ComposerActions`、`ComposerStatus` 等具名 JSX 组件创建界面与冻结引用列表，[view.ts](view.ts) 组合插槽并管理编辑和保存生命周期。

运行 `npm run build --workspace @dancingai/feedback-ui --prefix capabilities/feedback` 后执行同范围 `npm test`。DOM 测试覆盖原草稿恢复、独立浏览/捕获、冻结数据、光标、5 秒合并、CAS/未知结果、退出 flush 和下载；真实浏览器采用证据由 [产品 Task](../../../../../products/.controller/context-workspace/task.md) 管理。

## 可选持久引用

`addCapture(capture: ContextCapture): Promise<boolean>` 接受 Inspection 的 snapshot/structure/visual，立即冻结本地材料并保留数字标记，再调用可选 `retain(capture, signal)` 一次。返回 true 仅表示本地引用接纳。`capture` 回调可返回简单 snapshot 或完整 capture；`addReference(snapshot)` 保持同步、本地模式，已有调用不会隐式发远端写入。

宿主提供 retain 端口并转换 API 的 `{result, readUrl}`：saved 时把 URL 合并为 `reference: {...result.reference, readUrl}`；failed 原样返回 effect/message/steps。本模块仅使用 API 的公开纯链接 helper，不建立网络连接。只有 saved 结果显示持久引用；复制正文提供原源码、精简已采集状态和所选结构，同时保留 reader URL；未知、部分失败、异常保留本地材料与原步骤，不自动重放。传输异常无原步骤时按 unknown 记录。请求发出前本地记录待确认状态，关闭隐藏不会丢弃；dispose 中止信号，仍不声称远端未执行。

本模型验证上限为 32 MiB 编码后的 JSON、16 个资源（包括 legacy 图片），每个至多 8 MiB 原字节；这是有限数据校验，不保证宿主存储配额。浏览器草稿、文件传输及服务附件保留各自更小的限制；宿主拒绝保存时，当前内存材料仍可复制/下载 JSON，未知结果不得自动重放。超出校验容量的上下文仍保留在本地，可移除材料后继续保存。完整 bundle 包含 structure/visual、用户图片字节与 retention 步骤，可核对原结果。

## 提交与宿主附件区

可选 `submission: {original?: {content, result?}, label?, submit(content): Promise<CompositionSubmitResult>}` 接收点击时当前正文和引用的独立 JSON 副本，包括尚未草稿保存的修改；不要求先选对象。结果为 `saved/address`、`failed/message` 或 `unknown/message`，只投影宿主原提交结果，不替代文件服务、请求 ID 或恢复 journal。

在途禁止重复提交和新建；正文仍可继续编辑，完成结果不覆盖新文字。确认 saved 后，仅当前内容仍与提交快照一致时，以原 revision 做 CAS 空草稿写入，消费正文、标题、引用和本地材料；若已有新编辑，保留并保存完整新版本。清理冲突保留原稿并显示本地恢复提示。成功提示三秒消失，刷新恢复原 journal 时不重播成功提示。已知 failed 允许用户修正后显式再次提交；异常或 unknown 禁止本挂载再次提交、新建和加载覆盖，关闭再打开也不清除该状态。原意图及跨挂载恢复仍由宿主 journal 持有，宿主不得用卸载重挂绕过未知结果。没有 submission 时不显示提交按钮，复制/导出仍独立可用。

`footer?: HTMLElement` 借用宿主附件/原恢复区，挂到正文面板底部。组件不清空节点、不释放宿主监听器；dispose 时将其放回原父节点位置（原本无父节点则仅取下）。`getContent(): PromptContent` 返回当前本地内容副本，可供宿主恢复适配；正常提交优先使用 submit 参数，无需轮询。

Inspection 可在未创建 Composer 时独立采集、留存和复制服务引用。用户随后明确“添加到反馈”时，宿主调用 `addRetainedCapture(capture, savedResult): boolean`：参数使用原 ContextCapture 和成功 ContextRetainResult（含 readUrl/steps），本方法同步校验并克隆两者，追加本地数字引用，不再次调用 retain。返回 false 表示草稿尚不可写；宿主须等待自身草稿恢复完成。失败/未知结果不能冒充成功传入此入口；未保存材料调用 `addLocalCapture(capture): boolean`，即使配置了 retain，也只同步校验、克隆、追加本地引用，不发任何服务写入。`addCapture` 仍保留显式留存流程。

延迟创建编辑器时，先 `await composer.ready`：初始草稿恢复成功返回 true，失败或在恢复前 dispose 返回 false（读取未完成也立即结算 false）。随后仍需检查 `addRetainedCapture` 的返回值，因为之后的 CAS 冲突或加载可能撤回本地写入能力；ready 不代表持续授权。

## 共享呈现组件

DOM UI 实际消费 `@dancingai/ui/dom` 的 Surface、Button、IconButton、Textarea、Disclosure、Badge；通过 `@dancingai/ui/styles` 安装唯一生成样式并按生命周期释放。图标使用 lucide 的真实 X/Plus Node。局部 layout 只排列正文、引用、附件与操作区域，不再定义通用按钮/输入框主题；宿主附件 portal 位于同一 Surface 下。业务controller、草稿、未知结果与提交合同不变。

## 存储中立服务适配

提交正文与剪贴板共用摘要规则。原附件字节独立上传，正文只保留资源编号、名称、类型和相关事实，不附加剪贴板交付限制；文字复制仍明确图片或文件字节未随文本交付。

同一公共入口导出 `createFeedbackServiceAdapter({client, serverId, spaceId})`；准确声明在 [service/index.ts](service/index.ts)。`client` 使用 `@dancingai/api/feedback` 的原生公共合同。宿主发现并准入服务/空间，选定 actor，持有跨挂载 journal 和 Document 授权。适配器不选择后端、路径或空间，不创建网络 client。

服务宿主在用户点击提交后调用 `adapter.prepareMany({requestId, contents, attachments?, target?})`。计划保留每条评论的附件顺序、marker、已保存 Context 引用和原件。草稿的本地视觉、剪贴板、文件及未保存 Context 描述都由统一上传端口发送原字节；每个附件有独立请求 ID。宿主先保存计划，在收到上传回执后把资源 ID 填入同一条评论的 `attachmentRefs`，再保存并发送不含原件字节的批次。只核对上传回执不会触发提交；确认后需再次点击提交。Feedback 发送响应未知时，核对原批次 ID，永不重发原批次。已保存 Context 的内容不在 Feedback 请求里复制。浏览器草稿和离线导出仍包含原件。

宿主必须将返回的完整输入及 serverId/spaceId/actorId 持久记入原请求 journal，再调用 `adapter.submit(original)`。saved 投影为 `{state:'saved',serverId,spaceId,conversationIds,receipt}`，通用 UI 仅显示“已提交”，宿主通过原结果提供打开/复制身份操作；旧的 saved/address 只供显式文件兼容流程。只有原请求一致的 refused/effect:none 映射为 failed；异常、无效回执或空间不匹配均为 unknown。

`adapter.recover(original)` 只调用原 spaceId/requestId 的 lookupRequest，绝不创建反馈。not-found 仍为 unknown，不能作为重放许可。宿主在 unresolved journal 存在时禁止新提交，不能用卸载重挂绕过；原结果已知后才由宿主恢复界面。适配器不持有跨挂载去重表。不同 server/space/actor 使用独立 CAS 草稿 namespace；原全局/文件草稿不自动迁入，新目的地必须明确接纳。挂载期间 persistence/submission 必须固定原目的地，避免迟到 autosave 重定向。

目的地切换前调用 `await composer.flush()`，沿用当前 revision 串行等待在途 CAS 并保存等待期间新增的正文，成功才返回 true。冲突、未知写入、容量/格式错误、未就绪、未完成采集/留存/提交或已销毁返回 false；宿主应保持原编辑器和原目的地，不通过读取新 revision 强行覆盖。宿主在 await 与切换期间阻止新的用户动作；此方法不是目的地锁，也不解除原提交 journal。

未知提交可通过可选 `submission.recover(originalContent)` 与 `composer.recoverSubmission()` 恢复。配置 recover 后，结果旁直接显示“核对提交”，恢复中禁用，确认终态后隐藏。宿主可通过 original 恢复原冻结内容和回执，集合仅首次挂载采用它；Composer 在持有原 unknown 提交时调用 recover，传入原提交正文/引用的独立副本，绝不调用 submit；host 必须比对该内容与原 journal，并只对固定 server/space/requestId 调用 adapter.recover。返回 unknown/not-found 继续锁定；有效 saved/failed 只更新原提交状态，不覆盖更新后的文字，随后 flush 可安全保存。重复恢复点击不并发调用，销毁后迟到结果不应用。跨挂载 journal 仍归 host，不能用新挂载绕过 unresolved attempt。

从已准入服务的 `listContexts/readContext` 加入原 Context 时，saved retention 也可提供 `reference: {...nativeReference, service: {serverId, spaceId}}`，可与宿主提供的真实 `readUrl` 共存。`resourceAddress` 始终使用 native Reference 原 ID；host 读取原 snapshot/structure 等 lane 后调用 `addRetainedCapture`，不重采集、不重复留存。复制优先展示真实 reader URL；没有 URL 时只展示服务/空间/资源身份，不伪造公开 URL；JSON 保留完整 locator。服务 adapter 拒绝将带 service scope 的引用提交到另一 server/space；原 reader URL 草稿继续兼容，引用最终准入仍由 API 校验。

提交成功后，正文/引用仍与原提交一致时隐藏普通草稿保存提示；提交后新增修改明确标为“提交后有修改”，不暗示已提交反馈丢失。CAS、容量与未知保存错误继续显示，原5秒自动保存节奏不变。

## 本地插入与页面快捷操作

`quickActions?: {pageStructure?: ...; componentStructure?: ...; pageScreenshot?: ...; consoleErrors?: (signal: AbortSignal) => Promise<PromptResourceInput | undefined>}` 提供无需选中目标的页面结构、组件结构、页面截图和控制台错误入口。实际采集、页面根、深度、截图和控制台时间范围 authority 归宿主；Composer 暂时隐藏自己的 UI，取消旧采集，仅将最新结果通过 `addLocalCapture` 或 `addResource` 添加，绝不自动 retain。`undefined` 表示取消。工具条使用紧凑图标按钮，直接提供浏览、上传文件、导出 JSON、新建草稿、复制和提交，并为每个图标提供 accessible label/tooltip。

`composer.setQuickActions(actions?: ContextComposerOptions['quickActions']): void` 替换当前完整快捷操作集合；不传参数时隐藏全部快捷采集入口。图标节点保持挂载，是否可见取决于当前 callback 是否存在，点击读取最新 callback。宿主在 Runtime 就绪或退出时调用该方法，无需重挂载 Composer；草稿、标题、引用编号、光标和 CAS revision 不变。初始 `options.quickActions` 也由同一方法应用；更新不重放采集、保存或提交。

`getPromptImageAttachments(content): FeedbackAttachment[]` 只产出 clipboard raster 材料；`getPromptAttachments` 包含全部未单独保存的上下文与每个资源，资源只发出一次并以 `[#<id>]` 文件名保持 marker 关联。native adapter 已自动使用后者，宿主不能再次合并。显式文件流程可消费该纯 helper；准确类型使用 `@dancingai/api/feedback` 的 `FeedbackAttachment`，不引入另一套附件协议。

根 workspace 构建 Page 后执行 `node --test packages/page/src/feedback-ui/context-composer/{format,prompt-summary,service}.test.mjs`。回归覆盖 iframe 复制精简与原导出保真、多页面/同址不同 frame、假值与实际错误、Canvas 图片不泄漏、通用/无效 JSON 的明确截断；Composer/真实浏览器验证复制和导出消费。 真实消费入口为 `node examples/test/verify-prompt-copy.mjs`（需 iframe 样例运行在 5446/5447）。本轮类型检查、35 项格式/附件检查、3 项 Composer 复制/导出检查及真实 Chrome 流程通过；精确更新模块与浏览器产物，未重启 5432。

Saved collection 惰性读取只恢复 snapshot/structure 时，若 summary.lanes 声明 visual 但 visual 数组尚未加载，文字提供原 canonical readUrl 对应的真实“截图清单” visual-lane 链接；不会为了复制主动读取图片字节。实际 visual 数组已加载时使用逐张视角/索引链接；已知空数组不伪造截图。


## Inline presentation

`presentation: 'inline'` and optional `composer.setPresentation('inline' | 'standard')` reuse the original editor DOM, content, persistence and submission state. Inline displays a short input and Cancel/Add; supporting fields, references, copy and any admitted submit action are disclosed through More. Errors and unknown outcomes remain visible. Escape closes More before closing the editor and ignores IME composition.

Add flushes local content; it never submits Feedback or calls retention. A containing collection can supply `onFinishLocal(): Promise<boolean>` to finalize the current local idea and prepare the next one. False retains the current draft and outcome. Standalone composers flush and close. Standard remains the default for existing consumers. Mode changes alone never call completion, new-draft or submission.

写作组件保持原控制器拥有草稿与保存状态；React 字段不另存正文。根挂在面板 header，编辑和动作通过 portals 接到具名插槽，以便 DOM 布局移动后仍能交互，并能被文档内 Runtime 发现。销毁时释放同一组 React roots。组件或页面引用有图片时可展开预览；下载 JSON 和提交附件均保留原图片字节。

## Studio 紧凑呈现

`quickActions.componentScreenshot?: (signal: AbortSignal) => Promise<ContextCapture | undefined>` 由宿主采集当前组件。与页面截图、当前结构、附件一起收于底部 `+`；采集成功复用原 `acquire → addLocalCapture`，不再确认、不自动 retain 或提交。`undefined` 仍为取消，原 generation/Document/abort 准入保持不变。现有公共 `ContextComposerOptions` 导出承载此可选属性，无新 store 或顶层 export。

材料默认只显示编号、名称和图标。点击在同一 Surface 打开共享 Dialog，显示冻结图片、上下文/结构或资源文本；显式关闭或 Escape 返回原触发器，正文与原字节不变。内容区独立滚动，底部动作常驻；embedded 宿主需提供有界高度与 `min-height:0`。

本批验证关注：材料打开/关闭后正文、ID、字节与焦点保持；组件截图成功直接加入且不调用 retain；新采集替换旧请求、取消和卸载后旧结果不入草稿。原粘贴图片、Ideas、CAS、unknown/partial 提交核对沿用既有回归。

本次定向证据：当前源码独立 esbuild 产物上的 composer 回归 60 项通过；源码限定 TypeScript 检查通过（缺失的 Inspection React 公共 dist 类型直接映射其原生 observer 文件，仅用于检查）。隔离 Chrome 在 320/390/1440px 验证当前组件截图直接收集、图片详情与关闭焦点返回、单行材料横滚、正文区纵滚与底部动作位置不变、菜单不出视口及无页面横向溢出；运行产物位于 `node_modules/.cache/inspection-composer-luvalo/`。这些证据不代替整个 Page 构建或真实 Feedback API 保存/读取；组合验证由正式接入任务继续负责。

## 草稿材料移除与清空

草稿内已加入的评论仍可编辑其图片、文件与上下文；移除同时删除该评论正文里的对应 `[#n]`，不影响其他评论的同编号材料。工具栏的“清空当前草稿”直接清除当前正文、标题、已加入的评论和所有材料，沿用当前 CAS 保存队列写回空草稿；不新建想法或删除服务资源。清空会使在途粘贴/采集结果过期，避免旧材料再次加入。原提交 pending/partial/unknown 或本地保存冲突时禁用清空，保留原请求核对路径。

定向回归：`node --test packages/page/src/feedback-ui/context-composer/composer.test.mjs`，覆盖同编号材料按评论隔离移除、全草稿清空与保存、在途粘贴完成不复活，以及原提交 unknown 时禁止清空。

本次验证：Page 完整构建与 Product Workbench 类型/浏览器闭包构建通过；Composer 65 项及正式 Page/归档边界检查通过。隔离真实 Chrome 用共享 Composer 新产物验证物理点击图片叉号、清空正文与材料、刷新恢复为空，以及 390/1440px 清空按钮可达。Workbench 新 bundle 已更新到 API 资产；首次验证时 6237 的旧 Vite 实例仍返回缓存模块。随后经用户授权，沿用原端口、origin 和数据目录重启了该实例，加入页面导航清除服务端转换缓存，并将 Workbench 的 Page React/反馈 UI 解析到源码。真实 Chrome 已在 6237 验证图片粘贴、物理点击叉号移除、清空及刷新后恢复为空，未出现浏览器错误。隔离刷新回归见 `node --test scripts/dev-refresh.test.mjs`：源码文件删除重建后，打开页面和输入不变，手动刷新才加载新模块。Workbench 正式 bundle 的端到端接入验证仍不作为通过项。

## 已发送反馈

独立 Composer 的“已发送”打开同一只读 reader；嵌入反馈工作区时以 `historyControl: 'host'` 隐藏重复入口，由“反馈记录 → 草稿 / 已发送”统一导航，见 [反馈草稿工作区](../ideas/README.md)。列表 → 原正文 → 复制提示词/打开反馈详情，关闭或 Escape 返回原草稿并恢复入口焦点。背景编辑区暂时 inert，读取不flush或替换草稿。

`submission.history: CompositionHistory` 是宿主提供的只读 `list(signal)` / `read(id, signal)` 端口；read可返回原反馈管理 `href`。服务宿主借用同一Feedback client/space，按创建时间倒序、按需读取正文/材料链接；不下载全部附件字节、不创建历史存储。身份变化/关闭拒绝晚到响应；读取失败可重读。未提供历史端口的独立Composer仅显示当前挂载已确认的提交，明示列表不完整。原CAS和unknown/partial防重发保持。


### Offline textual handoff

`prepareConversationCopy` now preserves original valid UTF-8 text and JSON inline, up to 128 KiB each / 256 KiB total. Generated context JSON follows the same rule. This does not require an admitted feedback service; only binary, invalid UTF-8 or oversized material uses the existing exact upload/recovery path. Object and React summaries include supplied source locations. Compact summaries remain bounded, while inline original text retains deep fields and full source metadata. Actual HTTP clipboard failure still opens complete prepared text for manual copying.
