# 页面能力客户端

页面挂载完成后使用 `window.dancingai.page`。它由 Page 的原生 oRPC + Zod 合同绑定现有 provider、Runtime scope 和 Notes owner；输入、输出都经过原生校验。`window.dancingai.html/css/notes/resources/panels/events` 是相同对象的便捷入口。已有 `window.dancingai.runtime` 和 `window.dancingai.feedback` 保留，完整新 Runtime API 位于 **`window.dancingai.page.runtime`**。

完整[生成方法表](../schema/page-capabilities.md)和[参数、结果、错误及元信息](../schema/page-capabilities.json)来自同一合同。运行时 `describe()` 另外加入当前 provider 的 availability；描述本身不会连接服务或创建另一份 Notes。

`window.dancingai.page.objects`统一发现HTML、插桩/本地React、Canvas、状态来源和冻结资源，取得包含Document/来源/scope的JSON句柄后读取、采集及路由原组件operation。精确方法与示例见[统一对象机制](agents/object-handles.md)。原领域client继续拥有专门查询、CSS lease、Notes保存/提交与资源字节操作，所有入口仍由同一套原生合同构建。

页面内的原生对象探索使用另一个正式入口 `window.dancingai.inspection`：发现来源、检查对象关系，以 `inspection.objects.describe/get` 理解并取得真实对象，再直接用 JS 读取、调用及探索返回对象。它不经过 Page 的 JSON operation 协议，不能混用句柄，第三方来源也尚未自动投影到 Page JSON。Agent 的完整路径见[全局对象探索](../../../docs/guides/global-inspection.md)。

`objects.captureImage({handle})`提供HTML、插桩/本地React和四种Canvas库的独立图片资源，成功结果可直接交给`notes.addResource`并在原编辑器中预览。没有取得图像时明确拒绝；原`objects.capture`继续提供JSON观察材料。来源、实际截图范围与自动化示例见[采集图片到想法与反馈](agents/capturing-images.md)。

`runtime.local.getAtPoint({x,y})`返回同一原observer的`{scopeId,id|null}`，`readBox({scopeId,id})`读取该实例的后代DOM外框；`list().snapshot.boxes`提供同次清单的可用外框。统一`objects.query/describe/getAtPoint`也复用这些事实。两个同名组件需要以实际命中和完整scope/id区分，不能另建observer后按displayName匹配。

```js
const api = window.dancingai.page;
api.describe(); // 默认省略较大的输入/输出 schema
api.describe({capability: 'notes'});
api.describe({method: 'notes.addCapture'}); // 精确方法包含 schema
await api.discovery.describe({method: 'html.query'}); // 同样支持原生异步调用
await api.whenReady({capabilities: ['html', 'notes'], timeoutMs: 5000});

const {target} = (await api.html.query({selector: '#checkout'})).items[0];
const capture = await api.html.capture({target});
const requestId = crypto.randomUUID();
const result = await api.notes.addCapture({requestId, capture});
if (result.state === 'accepted') {
  const saved = await api.notes.flush({requestId: crypto.randomUUID()});
  console.log(saved.state); // saved 或 unconfirmed
  await api.notes.acknowledge({requestId});
}
```

`invoke({method,input})` 与对应直接方法使用同一 native binding。通过 Playwright 调用时在页面上下文获取 client，只把 JSON 结果传出：

```js
const description = await page.evaluate(() =>
  window.dancingai.page.describe({method: 'notes.update'}));
const result = await page.evaluate(async () => {
  const api = window.dancingai.page;
  const current = await api.notes.read({});
  return api.invoke({method: 'notes.appendText', input: {
    requestId: crypto.randomUUID(), expected: current.version, text: '\n待处理的问题',
  }});
});
```

Notes 的 `version` 是 `{draftId,revision}`，包含尚未保存的人工编辑；持有旧版本会得到 `conflict`。`persistence.revision` 是存储版本，两者用途不同。每个写入要求 requestId；同一 ID 和相同输入只派发一次，不同输入复用 ID 会被拒绝。输入在异步等待前冻结。`accepted` 表示本地编辑接纳，`flush.saved` 才表示原存储已确认，`submission.submit` 才可能提交到原服务。

写入结果未知时保留原 requestId，调用 `notes.lookupRequest` 核对；不能生成新 ID 重复写入。`acknowledge` 释放原结果的大对象，ID 继续作为不可重放的记录保留。只读请求不占用写入账本。每个 Document 会话最多保留 128 个未确认结果、4096 个写入 ID、8 个在途请求。旧版 Notes owner 不支持新合同会明确拒绝，代理不会创建第二个编辑器。

想法库操作也复用原存储和编辑器；修改和切换需要 `library.list()` 返回的集合 revision。切换先安全保存并暂时暂停编辑；集合 revision 可能因这次保存而变化，此时返回 `conflict`，重新读取后再决定下一步。独立 Composer 没有想法库 provider；未配置提交/恢复的宿主也会返回明确拒绝。

一条想法对应一个反馈会话。`notes.comments.commit({requestId,expected})` 把当前编辑内容及其材料保留为独立评论，继续编辑下一条；`comments.update/remove` 使用原评论 ID 和当前 Notes version。每条评论的 `[#n]` 材料编号独立，加入评论不会改变原资源句柄。`notes.format`、复制、保存和导出包含所有已保留评论及当前非空评论。

`notes.submission.submit` 发送当前会话；`notes.library.submit({requestId,ids,expectedRevision})` 一次发送所选想法，每条想法成为一个会话。批量发送前先 `notes.flush`，再读取最新 library revision。两者调用宿主同一提交端口，返回原生会话身份和逐项回执；旧 `feedbackId` 仍表示 Annotation。`partial/unknown` 时保留原稿并用 `notes.submission.recover` 核对原请求，不重新发送。原生服务、目录文件的授权和身份范围保持各自含义。

真实 HTTP/SQLite 浏览器验收：`PLAYWRIGHT_CHROME_EXECUTABLE=/opt/google/chrome/chrome node --test packages/page/test/unified-feedback.browser.test.mjs`，使用临时端口和数据库，覆盖多会话、独立材料/回复/处理进度及刷新后恢复。

Runtime 有两种供给：已接入的页面使用 `runtime.getInfo()`、`readStructure/capture` 及 `runtime.rpc` 下的原生方法，RPC 的 sessionId 必须来自当前 getInfo；目标 `{kind:'component',id,scopeId}` 的 scopeId 使用 getInfo 的 scopeId。未插桩的本地页面使用 `runtime.local.list/read/capture`，其 ID 仅在当前观察器有效；capture 返回可直接交给 `notes.addResource` 的真实 JSON 材料。它不会提供源码身份、源码 Hook 名称或操作执行能力。新增 `runtime.rpc.get_state_sources/get_global_state/get_layout_relations` 复用原 state adapter 与 Visual collector，按来源 generation 读取状态并返回有坐标依据的布局关系。探索、供给和公开组件方法调用见 [Agent 使用入口](agents/README.md)。组件 state 可含已接入 adapter 的 relatedGlobalState，不能单凭该字段断定组件订阅了该来源。原 Runtime 的 components 五个方法仍可使用。

CSS `readPage/readTarget` 包含变量、主题、分组样式、可读声明和缺口。样式来源归因、Visual、Audit、Issues、Review 与网络证据使用原 `runtime.rpc` 方法。`css.preview` 和 `css.theme` 借用原临时 lease，reset/release 只恢复仍由该 lease 拥有的值，结果中的 `preserved` 表示保留了页面后续修改。预览不会提交永久补丁；宿主释放时会回收其 lease。

`resources.list/stat` 返回材料元数据，`read` 按 summary/snapshot/structure/source/state/visual lane 读取冻结内容；原材料没有某 lane 时明确失败。附件文本按 UTF-8 字符边界返回 byte offset/nextOffset；二进制用 `readBytes` 分块 base64，单块最多 1 MiB。`import` 只登记显式提供的本地字节或采集值；加入 Notes 要另外调用 Notes 方法。资源读取不会再次采集或获取任意 URL。原反馈附件/Context/网络/Review 证据还可通过其原生领域方法按需读取。

`resources.captureConsole({})` 通过当前页面原有 Console reader 冻结可用的错误记录，返回可直接传给 `notes.addResource` 的文本材料。材料保留采集开始时间、条数、截断和缺口；无法恢复 reader 启动前的历史。

```js
const resource = await api.resources.captureConsole({});
await api.notes.addResource({requestId: crypto.randomUUID(), resource});
```

`panels` 操作实际 Workspace，`subscribe(listener)` 供页面内调用并返回取消订阅函数；Playwright 可用 `events.read({after,limit})` 读取有界事件，`expired` 表示 cursor 已超出保留窗口。事件包含 API 写入和原 Workspace 呈现变化。每次最多读 100 项，保留最近 256 项；事件不作为持久操作记录。

client 和目标绑定原 Document/URL。导航、原 Runtime scope 变化或卸载后，旧观察目标不能用于新页面；冻结 Notes 内容仍由原持久化 owner 保存。`getStatus().current` 用于核对原范围。`whenReady` 等待 provider 路由可用，实际元素、组件、原 Notes owner、权限和资源仍由每次调用验证；未知能力名称会保持 unavailable。

TypeScript 从 `@dancingai/inspection-page/client` 导入 `PageCapabilityClient`、`DancingaiPageClient` 和 `getDancingaiPageClient`。类型由 `ContractRouterClient<typeof pageCapabilityContract>` 派生，声明由根构建生成；无需另存一份客户端签名。

维护入口为 `src/client/contract.ts`，Notes 在原 Composer 的 `native-contract.ts`，Inspection/Feedback 继续拥有各自原合同。修改后在根运行 `node scripts/build.mjs service-contract`（修改该包时）、`node scripts/build.mjs page`、`pnpm generate` 和 `pnpm generate --check`。合同、包外 TypeScript 消费和共享 Notes 会话检查使用 `pnpm check:page-client`；真实浏览器检查使用 `pnpm verify:page-client`，可通过 `PLAYWRIGHT_CHROME_EXECUTABLE` 指定 Chrome。原 Page 回归使用 `pnpm check:page`。并行维护时将 tsc/browser 构建输出到临时目录，再仅同步本任务拥有的产物，避免清空其他运行者正在使用的 dist。

完整探索和自动化机制见 [Agent 文档目录](agents/README.md)。`pnpm check:runtime-queries` 检查来源选择、context更新及结果关联；`pnpm verify:page-agent` 在隔离真实服务/WebSocket/插桩React页面验收公开方法、状态/布局、Notes及生命周期。
