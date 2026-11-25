# 探索页面结构和定位目标

从页面的公开能力开始；目标 ID、session、版本和操作 ID 均从当前结果获取。页面内函数、DOM、Fiber 和 client 本身不能作为 JSON 传出 Playwright。

本页介绍 `dancingai.page` 的 JSON 定位流程。需要第三方对象来源、非视觉关系、原生句柄及方法链时，先读[全局 Inspection 探索](../../../../docs/guides/global-inspection.md)，使用 `dancingai.inspection`；它不要求增强 Runtime，也不沿用本页的 session/componentId 合同。

```js
await page.waitForFunction(() => Boolean(window.dancingai?.page));
const methods = await page.evaluate(() => window.dancingai.page.describe().operations.map(
  ({id, metadata, availability}) => ({id, effect:metadata.effect, availability})));
const detail = await page.evaluate(() =>
  window.dancingai.page.describe({method: 'runtime.rpc.search_components'}));
```

`describe()` 默认返回方法、效果、错误和当前路由可用性；按精确方法查询默认包含 inputSchema/outputSchema 和错误 dataSchema，批量获取 schema 可显式设置 `schemas:true`；`schemas:false` 明确省略所有 schema。默认摘要也省略仅与 schema 投影有关的 warning diagnostics，errors 保留。单独查看方法，避免把完整大 schema 放进每次探索上下文。`api.invoke({method,input})` 与直接调用使用同一原生校验。`whenReady` 等待路由可用，具体组件清单可能仍待首次 React commit；空清单可在明确期限内重新读取。

HTML 的通常路径是 `html.readStructure` → `html.query` → `html.readTarget/readBox/readAccessibility`，需要保留证据时使用 `html.capture`。例如：

```js
const observed = await page.evaluate(async () => {
  const api = window.dancingai.page;
  const {items, truncated} = await api.html.query({selector:'main button', limit:20});
  return {truncated, items: await Promise.all(items.map(async item => ({
    ...item, box: await api.html.readBox({target:item.target}),
  })))};
});
```

HTML target 的 `{kind,id,scopeId}` 是原 provider 的引用。可访问性结果是 DOM 衍生属性，不是浏览器完整无障碍树；`readAccessibility.role` 是显式 role 属性，`readTarget` 的元素摘要可推导原生语义角色，例如 output 的摘要为 status、未设 role 属性时 accessibility.role 仍为 null。结构、查询和源码结果中的截断、缺口及 continuation 都要保留；没有出现在有界结果中不代表页面上不存在。

插桩 Runtime 的通常路径：

```js
const overview = await page.evaluate(async () => {
  const api = window.dancingai.page;
  const info = await api.runtime.getInfo({});
  const structure = await api.runtime.readStructure({depth:8, technical:true});
  const candidates = await api.runtime.rpc.search_components({
    sessionId:info.sessionId, params:{text:'CounterPanel', limit:20},
  });
  return {info, structure, candidates};
});
```

`runtime.getInfo()` 提供当前 sessionId/scopeId；原 `runtime.rpc` 每次输入使用这个 sessionId。搜索全部组件时省略 `text`；传入时必须包含非空白字符且长度不超过 256，`text:''` 无效。搜索用 `nextCursor` 继续，直到拿到需要的对象或明确终止。`runtime.readStructure` 是当前有界清单的结构投影；还需要更深的详情时发现并使用 `get_component_exploration` 的对应 lane。

结构默认提供语义视图，可能过滤技术组件；需要探索完整的有界组件层级时显式传 `technical:true`。`truncated:false` 只说明该视图本次没有因预算截断，不证明视图未过滤节点。结合 search 和 exploration lane 继续发现。

同名组件应读取 `get_component_summary`、`get_component_state`、源码、locator 或几何证据区分；不要取第一个搜索结果就操作。组件名适合发现，当前 mounted componentId 才用于精确调用。自定义业务含义可以由应用的静态元信息提供，但 client 不会推断它。

原生 Runtime target 是 `{type:'component',componentId}`，用于 RPC params；Page 的采集/选择 target 是 `{kind:'component',id:componentId,scopeId:info.scopeId}`。两种表示属于不同层，应按精确方法 schema 构造。

未插桩页面可通过 `runtime.local.list/read/capture` 获取当前 observer 的组件、props 和 state slots。其 scope/id 不可代替插桩 Runtime 的 componentId，也不支持调用组件方法。拿不到插桩能力时继续使用 HTML/CSS 和浏览器原生交互，并在结果里保留能力缺口。
