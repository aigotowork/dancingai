---
schema: document
description: Browser 顶层捕获、冻结本机历史、明确候选导航、可选页面身份与真实 Chrome 验证入口。
---

# Browser 临时审阅

原扩展 IndexedDB 的独立只读入口是 `@icomment/sources/browser/project` 的 `openBrowserIntentHistory({name})`。它只连接已存在的 version-1 库，缺库返回 undefined；创建事务立即中止，即使与删除并发也不新建库，不请求持久化许可。`get/list/actionReferences/close` 保留原请求、字节和本地 delivery，使用原 producer 同一纯校验；读取到本地 unknown 不代表未执行，action reference 也不是原 Product plan 或成功凭据。实际宿主及证据见 [Browser 原资料说明](../../../apps/browser/docs/legacy-recovery.md)。

[BR-C01](.controller/capture-preview.md)实现无需页面 Web SDK、项目或 Client 的文字/元素捕获。公开本地入口为 [createBrowserSource](src/index.ts)，宿主加载入口为 [MV3 manifest](../../../apps/browser/feedback-host/manifest.json)。已发布为 `@icomment/sources/browser`，终端扩展由 [Browser app](../../../apps/browser/README.md) 装配；文字宿主证据以该任务为准。[BR-C03](.controller/screenshot-region.md#final-actual-public-acceptance--2026-09-24)另提供真实许可的视口/区域 PNG、隐私遮挡与测量坐标；各能力的证据和限制分别归所属 Task。资料见 [Module](.xmeta.yaml)。

## 使用

在 Chrome 的扩展管理页启用开发者模式，按 Browser app 文档构建并加载其明确选择的扩展输出。在普通 HTTP(S) 页面选择文字后点击扩展动作，或按 `Command+Shift+Y`（macOS）/`Ctrl+Shift+Y`。动作只临时授予该页 `activeTab`；扩展无长期站点权限、自动 content script 或后台采集。

预览显示“临时预览，尚未保存”。“选择页面元素”进入单次点击选择并阻止该次点击的页面动作；Esc/“取消采集”保留正文与原预览。“关闭”释放监听器和选取状态。重新启动审阅、失败与取消均不隐式保存；关闭或刷新会丢失正文。

“截取可见视口”获取当前可见页面；“框选截图区域”接受用户在顶层视口内的拖框。“添加隐私遮挡”先指定不透明黑色遮挡，再截图。采集时面板与拖框层会隐藏，预览里的蓝框独立于 PNG 字节。截图失败保留正文与已有预览，并通过“确认仅保留已有文字”显式接受本次视觉缺口；关闭会释放临时图片字节与 object URL。

面板由原生按钮、textarea、details 和只读冻结引文组成，采用封闭 shadow root 隔离页面样式。状态区说明准确失败，详情区给出 DOM/text-quote/可证明的 rect 及缺口。正文可编辑，但未接入任何持久化、Source 注册或业务写入。

## 公共适配器

```ts
import { createBrowserSource } from '@icomment/sources/browser';

const source = createBrowserSource({
  document,
  artifact: { version: actualArtifactVersion },
  isPagePermitted: () => currentHostPermission,
  identity: 'origin-path',
});
const range = document.getSelection()!.getRangeAt(0).cloneRange();
const result = await source.capture({
  selection: { kind: 'text', range },
  policy: { context: 'selection', maxInlineBytes: 16_384, maxCaptureBytes: 65_536 },
  signal,
});
// result.value 仅为冻结 CaptureFacts；没有规范 ID、Client 或保存。
source.dispose();
```

调用者必须提供实际 adapter artifact version 和实时页面权限判定；扩展直接使用 `chrome.runtime.getManifest().version`。profile/version、Sources contract version 与 artifact version 是独立字段。元素输入为 `{kind:'element', element}`。`session.cancel()` 使旧采集和候选观察失效，`dispose()` 可重复调用。`resolve`/`open` 已提供下述有条件导航。许可截图需要显式提供 `screenshotHost`，其结果通过下面的专用类型入口读取。

## 本机候选与冻结历史

[BR-C02-local](.controller/resolve-navigation-local.md#final-local-acceptance--2026-09-24)提供 `createBrowserNavigation` 和组合后的 `source.resolve`/`source.open`。调用者显式提供已有的 `{sourceId, resourceId, sessionId, projectId?}` 关联、原 `target` 与 `originalRevision`；页面地址或 SDK 描述不会创建这些身份。解析只针对获准顶层文档，在预算内保留完整候选及同一落点的多个 selector 支持；超出完整观察预算会失败，不把截断集合当作唯一候选。

```ts
const source = createBrowserSource({
  document,
  artifact: { version: actualArtifactVersion },
  isPagePermitted: () => currentHostPermission,
  association: authorizedAssociation,
});
const resolution = await source.resolve({
  target: originalTarget,
  originalRevision,
  representation: { kind: 'current', context: {} },
});
if (resolution.ok) {
  const observation = resolution.value;
  const displayCandidates = [...observation.candidateFacts];
  // UI 可重排 displayCandidates；用户选择后才调用此回调。
  const onUserChoose = (candidateKey: string) => source.open({
    intent: 'observed-candidate',
    target: originalTarget,
    originalRevision,
    observation,
    selection: { observationId: observation.observationId, candidateKey },
  });
}
// 审阅结束时调用 source.dispose()。
```

保留原 observation，只重排独立显示列表。打开前同时校验公开 D-024 结构、宿主保留的原观察、完整关联及真实落点。伪造或跨次请求返回 `invalid-input`；内容、节点、文档、导航、权限、会话或项目变化，以及取消、释放与关闭，使原先有效的选择返回 `selection-expired`。不会在 B 失效后自动改开 A，也不会触发页面业务点击。已有 canonical candidate 调用仍须完整 Core selection、revision 和 ObservationBinding；`current-resource` 与 `historical` 保持明确分支。

`createBrowserHistory({kind:'local', facts})` 冻结已有捕获；`read()` 返回独立文字、附件字节、`fragment` 范围和可见缺口。已有授权历史使用 `{kind:'authorized', target, revision, evidence, scope, gaps}`，数据必须由应用事先取得；`scope` 显式为 `full` 或 `fragment`。将该 handle 作为 `history` 传给 source 后，匹配的 `open({intent:'historical', target, revision})` 会创建真实只读冻结视图，包含原文字、精确已提供字节的下载链接与缺口；没有可用内容则报告 unavailable，不以当前页替代。source 释放其视图/object URL；借入的 history handle 仍归调用者，最后另行 `history.dispose()`，原事实与字节不被删除或修改。

原生扩展 UI 的 `startBrowserReview(document, artifact, {association, target, originalRevision, history?})` 接受同一显式应用上下文，提供独立历史、候选列表与选择控制。显式上下文变化会结束旧审阅；普通 native action 再激活保留本次正文。这条本机导航入口只支持本机或已提供历史；其原边界见 [BR-C02](.controller/resolve-navigation.md#local-progress-and-remaining-persisted-history)。已交付的项目保存/原回执恢复见下文 BR-C04 与 [Browser app](../../../apps/browser/README.md)；不能把 C02-local 的证据扩张成持久历史重开的验收。

## 可选 Web SDK 描述

`readBrowserWebIdentity(document, {policy: BROWSER_IDENTITY_POLICY, isCurrent}, elements?)` 使用公开 Web SDK decoder，按 root-before/node/root-after 采样，并独立核对顶层 document、节点归属和调用者提供的实时权限/会话条件。省略 `elements` 时有界枚举已发布节点；返回的 `isCurrent()` 必须在使用结果前复核。默认有限预算见 [BROWSER_IDENTITY_POLICY](src/web-identity.ts)，调用者可通过 source 的 `identityPolicy` 明确覆盖。

`createBrowserSource` 的 DOM 捕获和候选解析已消费该 reader。可用描述只增加可选 build/component/stable-id selector 提示；无 SDK、未知主版本、混合世代、foreign node 或超预算不会变成身份/权限证明。普通 no-SDK 捕获继续工作并保留明确缺口；不完整描述不能证明唯一候选。真实页面 registry 与扩展的联合验收另见 [WS-C03](../web-sdk/.controller/browser-integration.md)，本机受控描述 fixture 不替代该证据。

## 许可截图与区域

扩展已接入真实 `activeTab`/`scripting` 截图宿主。自行组合适配器时，调用者提供 `ScreenshotHost`；它必须在采集前后核对请求文档、frame、所属窗口的 active tab 和导航状态。普通文字采集不需要该宿主。使用专用 `captureScreenshot` 可直接获得 `ScreenshotFacts.visual` 的类型信息：

`@icomment/sources/browser/chrome` 的 `installBrowserScreenshotBroker(readiness, {authorize, schedule?})` 允许宿主注入 `BrowserScreenshotSchedule`，在多个功能之间共享原生截图额度。调度器须有限等待、遵守 `signal`、在调用 `capture` 前等待 `assert()`，且至多调用一次，不重试失败。broker仍拥有原Document、URL、活动页、viewport/zoom和grant检查；请求最多存活5秒，dispose撤销pending。省略schedule保持独立消费者原有600ms快速拒绝行为。采集不是原子DOM/像素快照，不改变原反馈的ref、revision、附件或receipt。

```ts
import { createBrowserSource, type ScreenshotHost } from '@icomment/sources/browser';

const source = createBrowserSource({
  document,
  artifact: { version: actualArtifactVersion },
  isPagePermitted: () => currentHostPermission,
  screenshotHost: permittedNativeScreenshotHost satisfies ScreenshotHost,
});
const image = await source.captureScreenshot({
  selection: {
    kind: 'region',
    rect: { x: 40, y: 60, width: 160, height: 100 },
    redactions: [{ x: 50, y: 75, width: 100, height: 30 }],
  },
  policy: { context: 'selection', maxInlineBytes: 16_384, maxCaptureBytes: 8_388_608 },
  signal,
});
if (image.ok) {
  const { transform } = image.value.visual;
  const { bytes, manifest } = image.value.attachments[0];
  // bytes 是最终脱敏 PNG；manifest 的 SHA-256 / byteLength 描述这些精确字节。
  // transform 记录测量后的图像/视口比例与裁剪根；不会创建永久 EvidenceRef 或自动保存。
}
source.dispose();
```

整个视口改用 `{kind:'viewport'}`，也可附 `redactions`。示例矩形仅演示形状；真实坐标必须来自当次用户选择，全部采用顶层 `viewport-css-px`。裁剪、布局/visual viewport、滚动、DPR、实际 PNG 尺寸和缩放均记录在 `visual.transform`；桌面缩放的均匀比例经图像双维度核验，不能只乘 DPR。pinch/panned visual viewport 或无法证明的变换会明确失败。跨域 frame 的可见像素可以在用户重新框选顶层区域后取得，不代表读取了该 frame 的 DOM。

返回的图像与标注框分离。遮挡先于 PNG 编码、SHA-256 和长度计算；附件字节由调用者按共享约定视为不可变，不得在后续重试时重新采集代替。后续上传失败仍是已取得的 evidence，不能改写成捕获时 missing。当前能力只提供有界临时证据，没有完整页面/历史、DOM 与像素原子性、stage、上传或保存承诺；详见 [C03 用法与限制](.controller/screenshot-region.md#screenshot-usage-and-acceptance-limits)。

## 证据范围

- 文字/元素路径只捕获获准顶层文档的普通 DOM 文字；不遍历 shadow root、frame 内部、输入框、textarea、select 或 contenteditable 值。元素文字是其普通 DOM text-node 内容，不声称与 CSS 渲染文字或可访问名称相同。没有可用文字的元素保留定位线索和明确局限。
- URL 默认保留 origin/path 并剔除 credentials/query/fragment，记录 redaction 与身份不足的 gap；`identity:'full-url'` 由调用者明确选择，仍剔除 credentials。title 在同一次同步采样中固定。不会依 URL 自动合并资源。
- 引文、标题、地址、选择器、viewport 和捕获时间在异步步骤前取得。选择变化、DOM mutation/脱离、路由/同 URL 世代变化、viewport 变化、取消、撤销授权及过期结果均拒绝发布。浏览器主线程中的同步采样不等于整页历史快照。
- `WebRevision.availability` 始终为 `partial`，evidence 为 `bounded`，附 `full-revision-unavailable`。文字路径提供 inline text；截图路径另返回真实 acquired PNG 及对应 manifest，不伪造完整 revision 或 text-position。rect 只使用有依据的顶层 `viewport-css-px`；文字路径在不支持的 visual viewport 变换下省略 rect，截图路径则明确拒绝无法证明的变换。
- `maxInlineBytes` 限制引文 UTF-8 字节；`maxCaptureBytes` 限制整个序列化 facts。超限返回 `invalid-input`，原选区/正文不被截断或替换。文字面板采用 16 KiB / 64 KiB；截图面板的最终 PNG 加元数据预算为 8 MiB，另有 32 MiB 原始编码和 40 百万像素处理上限。超限不发布伪图像。

## 构建与验证

从项目根目录运行已发布的独立脚本：

```sh
npm run build:browser --prefix capabilities/capture
npm run test:browser --prefix capabilities/capture
```

`build:browser` 仅发布 Browser 适配器与公开依赖闭包；manifest、classic content-script 和 UI 归 Browser app。`test:browser` 仅跑纯测试，不把自动 skip 的宿主项当作通过；实际 Chrome 验证须显式选择隔离资源。


[纯测试](test/capture.test.mjs)消费实际 Sources/Core 公共入口并验证 web facts 可绑定、精确 Unicode、不变性、预算及能力声明。[真实宿主测试](../../../apps/browser/test/feedback/capture-host.test.mjs)使用 Node 标准库、安装的 Chrome 和隔离 profile，经 Chrome DevTools Protocol 加载真实 MV3 扩展、触发 native action，再验证正常与失败路径；不依赖 Playwright、Puppeteer 或新安装。

宿主测试必须显式设置 `BR_C01_PRIVATE_ROOT`（已登记的 `/tmp/icomment-br-c01-zime-*` 目录）和 `BROWSER_ARTIFACT_DIR`（实际扩展输出）；未设置时明确 skip，不能作为宿主通过。受控 HTTP fixture 仅监听 `127.0.0.1:19482`；该端口需空闲。测试记录实际版本/PID/通过案例，退出时关闭本次 Chrome/server 并删除本次 profile，不接触用户浏览数据。SDK、截图、导航产品功能、Client、持久化及跨浏览器兼容均不在该证据范围。


### C03 截图验证

[C03 纯坐标测试](test/screenshot.test.mjs)消费公开 Browser 入口；[真实截图测试](../../../apps/browser/test/feedback/screenshot-host.test.mjs)加载实际发布的 MV3 扩展，验证视口/区域/遮挡的 PNG 像素、digest/长度、DPR 2 与 125% 桌面缩放、权限、取消/导航竞态及原生预览释放。最终结果是 11 项原生用例（12 个测试）、4 项纯检查、公开正反类型消费和真实 acquired 字节的 `bindCaptureFacts` 检查，具体产物来源、限制及清理见 [C03 验收记录](.controller/screenshot-region.md#final-actual-public-acceptance--2026-09-24)。这不扩张 C01 的原验收范围，也不代表其他浏览器或持久化能力。

宿主检查显式设置 `BR_C03_PRIVATE_ROOT` 和绝对 `BROWSER_ARTIFACT_DIR`；必须先登记新的任务私有根、确认 `127.0.0.1:19563` / `19564` 空闲，不能复用已退役资源。测试缺少参数会 skip，不能作为通过。`BR_C03_CASE` 可定向执行一个新增检查。C03 验收后的原私有根与所有进程、端口、profile、临时图像已释放。

### C02-local 导航验证

[导航纯检查](test/navigation.test.mjs)与 [reader 检查](test/web-identity.test.mjs)覆盖原观察、冻结字节、拒绝/过期、canonical 绑定和有界描述。[真实宿主检查](../../../apps/browser/test/feedback/navigation-host.test.mjs)消费实际发布 MV3 artifact，经 native action 进入真实 extension isolated world。十组已接受导航/reader/UI 检查使用发布回执 #17217；最后新增的一组历史视图检查只以 `BR_C02_HISTORY_ONLY=1` 对 #17394 定向运行。Chrome 版本、准确命令、产物 digest 和清理分别记录于 [本机验收](.controller/resolve-navigation-local.md#final-local-acceptance--2026-09-24)，不把不同产物来源合并成一次重跑。

宿主测试需显式设置已登记的 `BR_C02_PRIVATE_ROOT` 和绝对 `BROWSER_ARTIFACT_DIR`；没有参数会 skip，不能当作通过。其 fixture 使用 `127.0.0.1:19642`，CDP 使用独占 pipe；测试私有 profile 在退出时删除。已有验收资源已退役；后续运行应另行登记自己的资源并相应调整测试的根目录约束。证据只证明受控本机/已提供历史，没有持久历史获取、保存或实际页面 SDK registry 的联合声明。


### 可信项目保存与恢复（BR-C04）

Browser app 的 `feedback-host/project-worker.ts` 安装器 注入完整 scoped Client、固定原目标、回执校验和已有动作端口。Sources 不导入 Product；Sources 提供 portable delivery 与项目状态/store 公开入口，app 负责 terminal worker。默认 descriptor 来自当前扩展真实 artifact version 的统一 `describeBrowserSource`。已有页面内临时预览仍是独立的 project-free 入口。

项目界面为 `extension/project-view.html`。原生扩展操作只授予指定顶层文档的采集，最终来源、资源、正文/缺口批准都在 extension origin。完整意图与精确 acquired bytes 先在一个 IndexedDB 事务中原子完成，再允许 worker 派发；每次 8 MiB acquired bytes、1 MiB 元数据，队列最多 16 条/128 MiB，超限明确失败。`strict` 是耐久提示，实际 persisted/quota 结果在界面显示；不是 profile 外备份。

未知意图只用原目标/key 查询。not-found、expired、unavailable 或 stage 更新均不触发重采、改 key 或自动重放；权威已提交而本机记录失败单独显示。未知期间正文变化只是本机工作副本；确认原 capture 后，以独立 `editBody` 动作处理。原 Product action 在本地仅保留 opaque reference/target，最多 256 条，准备/执行/恢复仍归 Product 的唯一 journal。已确认副本可明确移除，未知 capture 不可删除。

历史通过完整 FrozenAnnotation 与 context-owned evidence 读取，在扩展界面默认展示原始正文及字节。当前页 resolve/open 必须另点一次，且不改历史或业务状态。登记来源、Review 成员和提交 Review 都有独立准备/确认；保存草稿不隐式提交 Review。

新增检查与实际证据边界见 [BR-C04 Task](.controller/submission-recovery.md#stable-public-runtime-handoff)。私有检查需显式 `BR_C04_ARTIFACT_DIR`，只运行该 Task 的新测试；实际 Chrome/native/两 provider 证明由 Product 的统一窗口承接，不能由注入测试替代。

### 文字评论附原页面截图

`combineBrowserCaptureScreenshot(text, image, policy)` 保留文字captureId、target和revision；宿主在两次相邻观察前后证明同一原Document。成功图片使用独立 `feedback-screenshot` revision/evidence key与同资源 `context` role，web URL及loadedAt必须相同，字节不与文字冒充原子快照。失败则保留原文字和明确missing visual，不产生图片附件。

保存由原Feedback provider决定。宿主通过原capture receipt的 `evidenceBindings` 将该key映射为确切EvidenceRef，按原Annotation basis读取；不能用当前页面重新截图替换历史图。已存上下文读取可用同资源、同web URL/loadedAt的PNG context识别此图，保留它自己的revision。实际canonical filesystem保存/重开回读检查见 `browser/test/capture-screenshot.test.mjs`；Browser HTTP准入及真实扩展证据归本轮[连接Task](../../../products/.controller/browser-product-usability/tasks/connection.md)。

## Page CSS observation and preview

`@icomment/sources/browser` exports `readPageCssTokens(options)`, `readElementCss(element, options)`, `formatCssObservation(observation)` and `createCssOverrideLease(element, options)`. [Native contracts](src/styles/contracts.ts) own the exact types; [canonical CSS design](../../../products/.docs/inspection-feedback-experience/context-workspace.md#css-observation-and-transient-preview) owns cross-host composition.

`compactCssProperties(properties)` projects an existing observation without rereading it. Default selected-style formatting omits property-specific initial values, zero spacing/radii and inactive borders; meaningful zeros such as opacity, size, inset, z-index and flex-shrink remain. Custom properties remain verbatim. Use `formatCssObservation(observation, {includeDefaults: true})` for the full original values.

Page observations include `themes` discovered from readable simple root/body selectors for `.dark`, `.light`, `.theme-*`, `data-theme`, `data-color-mode`, `data-color-scheme` and `data-bs-theme`. Only unconditional/layer rules supply choices; unavailable or conditional stylesheets do not imply support. `createCssThemeLease(observation.themes, options)` applies an observed `(id, value)` to the original root/body. Reset/dispose restores owned attributes or theme classes while preserving unrelated classes and concurrent page edits. Replaced Documents/roots and unknown choices are rejected. This previews existing themes; it does not edit source CSS, class rules or application theme state.

Pass `{document, isPagePermitted, isToolUiTarget?}` from the original admitted Document. Reads are synchronous and return copied data. HTML and runtime-provided exact Elements, including shadow interiors and SVG, use the same selected-style API; Runtime identity resolution remains with its original provider. No traversal, selection, persistence, clipboard or Runtime connection is created by this capability.

Page tokens preserve actual case-sensitive names, optional `rootValue` resolved on documentElement, and raw declarations with inline/stylesheet provenance, selector/href/rule path, priority and unevaluated conditions. Bounded `usedBy` lists observed property names from readable variable references; pending-substitution shorthands use the same curated CSSOM association as selected declarations. This is partial declaration evidence, not a count of active page references or proof of cascade victory. Local-only declarations need not resolve at the root. Structured `gaps` distinguish `limit`, `stylesheet-inaccessible` and `shadow-excluded`. Page token scans cover bounded light DOM, document sheets and adopted/imported sheets; selected computed styles use the supplied Element's own scope.

Selected observations also retain bounded readable declarations matching the actual Element, including shorthand associations and literal `var()` references resolved on that Element. `formatCssPropertyDetails(observation, property)` projects the original evidence for host rows; `formatCssObservation` includes it in copy text. Matching declarations do not establish cascade winners, active conditions or complete inherited chains. Unreadable sheets and unsupported escaped variable references remain explicit gaps.

`CSS_PROPERTY_GROUPS` provides the layout/spacing/typography/colors/background/borders/radius/shadow/motion profile; `CSS_LIMITS` caps tokens128, declarations512, visited elements512, sheets64, rules2048 and strings2048. `limits` may lower those ceilings, including zero; invalid limits throw. Additional fixed ceilings bound computed enumeration4096, declaration visits16384, rule nesting8 and names256. Tool subtrees and their stylesheet declarations are excluded.

Preview is explicit: `lease.apply([{property: 'padding-left', value: '20px'}])`, `lease.reset()`, then `lease.dispose()` when closing, changing targets or withdrawing permission. Only profile longhands and real custom properties are accepted; batches reject shorthands/invalid values before page writes. A lease owns at most128 properties, accepts at most64 per call, and rejects oversized original inline values rather than truncating restoration data. Reset/dispose restore only values whose current value and priority still match the last applied override; concurrent edits appear in `preserved`. Reapply adopts an intervening edit as its new baseline. Cleanup remains possible after detachment/permission loss; dispose is idempotent. The host owns one lease per target. An external write of an identical value/priority cannot be distinguished by CSSOM comparison.

Focused source-only Chrome verification (no shared build):

```sh
node capabilities/capture/browser/test/css.browser.mjs
node capabilities/capture/node_modules/typescript/bin/tsc -p capabilities/capture/tsconfig.browser.json --noEmit
```

## 无 Runtime 的轻量元素上下文

`@icomment/sources/browser/context` 独立提供同步 `readElementContext(element, {document, isPagePermitted})` 和纯 `formatElementContext(context)`，不创建反馈事实或持久记录。宿主先取得原 Document 的明确许可，选择其普通 DOM 元素，再将普通数据用于页内预览/复制。失败抛出 Error，宿主负责展示与恢复。

输出包含原页面 origin/path 与标题、时间、标签、DOM 推导的角色/名称、有界文本、最多20个直接子元素摘要、可支持的 viewport rect、CSS 候选及当时匹配数。重复 ID 不被视为唯一；没有唯一属性候选时提供最多32层的结构路径。名称是部分语义线索，不是浏览器完整 accessible-name 算法或 AX tree。文本最多4000字符，单次文本遍历最多1000个返回节点，截断保留明确缺口。表单/编辑器值和 frame/shadow 内部不读取；定位线索不建立跨导航身份。

原生宿主接线、场景与验证见 [页内定位 Task](../../../apps/browser/.controller/page-context/task.md)。公开入口消费测试位于 Browser 宿主的 `src/test/element-context.test.ts`，复用其现有 jsdom/Vitest，不为 Capture 增加依赖。

## 可移植上下文

`@dancingai/inspection-context` 定义规范 `ContextSnapshot = ElementContext | ComponentContext`；Capture [公开入口](src/context/index.ts) 仅重导出该类型并实现 HTML 采样。DOM 采样仍使用 `readElementContext`；Runtime 采样由获准宿主提供 component/source、原 sessionId、capturedAt、有限 JSON state 和 gaps，本包不打开 Runtime 连接。数字引用、`formatPageContextPrompt` / `formatElementContext` 与完整 JSON 导出由 Feedback `/context-composer` 拥有；调用者应从该公共入口导入格式化函数。

## HTML Inspection provider

`@icomment/sources/browser/context` exports `createHtmlInspectionProvider`, an HTML acquisition adapter for the Inspection-owned `InspectionProvider` contract. It does not persist context or create Runtime component identity.

```ts
const provider = createHtmlInspectionProvider({
  document,
  scopeId: admittedDocumentId,
  isPagePermitted: () => admissionStillCurrent,
  isToolUiTarget: element => toolRoots.has(element),
  maxNodes: 1000, // optional; clamped to 1–2000
});
const nodeId = provider.registerElement(selectedElement);
const structure = await provider.readStructure({rootId: nodeId, depth: 2, technical: false});
const capture = await provider.capture(nodeId, abortSignal);
// The host retains capture through Inspection context, then gives Feedback its reference.
provider.dispose();
```

`registerElement` assigns a stable opaque ID within the admitted provider scope using a WeakMap; `resolveElement(id)` returns the still-admitted Element or undefined. CSS locators remain snapshot hints, never provider identities. Reverse lookup holds WeakRefs, not strong DOM references. Hosts must supply distinct scope IDs for distinct admitted lifetimes and dispose providers on withdrawal.

`readStructure` defaults to body/document root, one effective layer, semantic HTML nodes. Technical mode includes non-executable structural elements without changing depth. `depth` must be a positive integer; Infinity, NaN, zero, negative and fractional values are rejected. Use `depth: 2000` to request traversal within the node budget; explicit capture uses this bound. Filtered wrappers preserve effective parent relationships. Labels are tag names, never form values or inferred component/source identities; provenance is `dom-derived`. Finite positive rectangles are omitted for unsupported viewport transforms. Missing geometry, requested-depth omissions, frame/shadow exclusions and budget truncation are explicit. Form/editor interiors, executable content and tool subtrees are excluded even in technical mode.

`capture` invokes the existing `readElementContext` and gathers the selected subtree synchronously in the same JavaScript task, using one timestamp; it yields only after both observations and rechecks admission, abort, target attachment and disposal before returning. This is one DOM observation turn, not an atomic browser-layout transaction. Permission loss, full-URL navigation (including same-document changes), foreign/disconnected elements, frame/shadow interiors and disposal invalidate operations. It installs no listeners and retains no snapshots.

The existing `readElementContext` also accepts optional `isToolUiTarget(element)`. Root selection, descendant text, accessible-name label references and direct-child summaries consistently exclude those subtrees; existing calls without that predicate retain their behavior. Provider callers should supply their tool-root predicate for application-specific roots.

Source-only check, from repository root with installed Chrome:

```sh
node capabilities/capture/node_modules/typescript/bin/tsc -p capabilities/capture/tsconfig.browser.json --noEmit
node capabilities/capture/browser/test/html-provider.browser.mjs
```
