# 读取状态和布局关系

组件局部状态使用当前 `runtime.rpc.get_component_state`，保留 found/not-found/unavailable/error、Hook 名称与序列化缺口。结果中的 relatedGlobalState 是接入 adapter 提供的快照，不单凭该字段证明某组件订阅了某 store。

全局状态按来源发现和读取：

```js
const state = await page.evaluate(async () => {
  const api = window.dancingai.page, info = await api.runtime.getInfo({});
  const listing = await api.runtime.rpc.get_state_sources({sessionId:info.sessionId, params:{}});
  const source = listing.sources.find(source => source.label === '主面板状态');
  if (!source) return {status:'not-registered', listing};
  return api.runtime.rpc.get_global_state({sessionId:info.sessionId, params:{
    sourceId:source.id, generation:listing.generation, maxEntries:32,
  }});
});
```

来源 ID、kind、adapter、可选 label/version 及 generation 从真实列表获得。`captured` 返回当前来源的序列化快照；`unavailable` 保留原因。context generation 改变需要重新列举。Zustand 返回 store.getState() 的有界预览；QueryClient 返回有界 query key、status/fetchStatus、data/error 预览，不调用 fetcher 或 action。读取多个来源不保证跨来源原子快照。

应用在标准 Vite 接入中配置状态来源模块：

```js
// vite.config.mjs
plugins: [dancingAI({service: {/* 原服务配置 */}, adapterContextEntry:'/adapter-context.ts'})]
```

```ts
// adapter-context.ts，导入应用实际使用的对象，不能另建一份测试 store。
import {cartStore, queryClient} from './application-state';
export default function getContext() {
  return {
    publicApis: [
      {id:'cart', kind:'zustand-store', label:'购物车', handle:cartStore},
      {id:'queries', kind:'react-query-client', label:'页面请求缓存', handle:queryClient},
    ],
    libraryVersions: {zustand:'5.0.8', '@tanstack/react-query':'5.90.5'},
  };
}
```

版本值填写应用实际安装版本；示例版本只是验收环境。provider 必须同步返回 ClientAdapterContext；多个同类型来源使用各自稳定 ID。原 adapter 继续负责版本兼容与序列化限制。HMR 替换 context 会改变 generation；状态值变化通过重新读取观察。手工安装 Runtime 时可使用公开的 adapterContext / adapterContextSource。供给可用不等于任意全局对象可被枚举。

布局关系从同一次原 Visual 采集中取得：

```js
const layout = await page.evaluate(async componentId => {
  const api = window.dancingai.page, info = await api.runtime.getInfo({});
  return api.runtime.rpc.get_layout_relations({sessionId:info.sessionId, params:{
    target:{type:'component', componentId}, maxBoxes:64, maxRelations:128,
  }});
}, componentId);
```

也支持原 EvidenceTarget 的 region 类型，精确字段以 describe 为准。结果包含 scope、target、采集时间、viewport、`coordinateSpace:'viewport-css-pixels'`、boxes、relations、truncated 和 limitations。from/to 指向本次 boxes 中的 ID；关系包括 above/below/left/right/contains/overlaps/aligned。组件 root 可作为额外 box，因此 boxes 上限为 maxBoxes + 1；默认 64/128，最大 128/256。部分关系可因候选 box 或分析器预算缺失。

坐标属于采集时的 viewport CSS 像素。布局改变或滚动后应重新采集；旧结果是冻结观察。几何包含不等于 DOM 父子关系，重叠不直接证明遮挡点击，对齐不直接证明 CSS 因果。需要解释成因时再读取 computed style、style attribution 或使用真实浏览器命中/输入。

将读到的状态、布局或 trace 加入 Notes 时，可将 JSON 编码为原资源输入：

```js
// data 是先前获得的 JSON 观察，以下代码在页面上下文执行。
const bytes = new TextEncoder().encode(JSON.stringify(data, null, 2));
const resource = {source:'file', name:'exploration.json', mediaType:'application/json',
  base64:btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''))};
const accepted = await api.notes.addResource({requestId:crypto.randomUUID(), resource});
if (accepted.state === 'accepted') {
  const saved = await api.notes.flush({requestId:crypto.randomUUID()});
  if (saved.state !== 'saved') throw Error('保存尚未确认');
}
```

保留原 JSON 的 scope、source/target、时间和 limitations。source:file 是原附件入口，状态或布局不是重新识别的 DOM/Fiber 句柄。先发现 Notes 参数和资源大小限制；大结果应减小采集范围。
