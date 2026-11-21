# 独立浏览器探索记录

执行者：`page-client-exploration-fano`。目标仅为 `http://127.0.0.1:45357/`，标题 `Agent exploration`。使用根目录已安装的 Playwright，Chrome `/opt/google/chrome/chrome`，headless，viewport `1440 × 1000`，device scale factor `1`。本报告时间以浏览器实际返回的 UTC 时间为准；首次观察为 `2026-11-15T19:15:27.034Z`，最终冻结为 `2026-11-15T19:22:09.775Z`。

结果：完成独立探索。主面板经公开 setValue(6) 后，UI/Hook/store 均为 6、双倍 12；对照面板 UI/Hook/store 保持 11、双倍 22。库存 Query 缓存已读取，两个面板横向对齐、相距 32 CSS px。79,271 字节冻结 JSON 已加入当前宿主原 Notes，同一 draft 的 flush 明确返回 saved；回读字节完全一致。非法空搜索、失效 HTML target、过期 operation revision 均已得到实际拒绝结果。

应用资料仅阅读本目录六份使用文档，业务事实来自 `window.dancingai.page` 的 describe 和实际调用；未阅读实现源码、测试脚本、其他 Agent 对话，也未运行现成验收测试。会话强制要求的项目行为指导另行读取，不作为应用行为证据。只写本报告；浏览器的计数修改及原 Notes 附件写入属于任务明确授权的应用操作。未直接访问应用 store、ref、Fiber、内部全局，未操作 5432 或其他应用实例。公开 RPC 返回的 source 位置、Hook 序列化值和 descriptor 的 `source:'ref'` 仅作为返回证据保留，没有据此读取源文件或调用 ref。

## 已确认的结构、身份和状态

HTML：`body → main → h1 + p + div → 两个 article`。每个 article 有标题、两个指标格、增加按钮及命名 output。React：`ExplorationApp → CounterPanel × 2 + DancingAI`，每个 CounterPanel 有两个 MetricTile。HTML 的结构不被当作 React 树，也不被当作浏览器原生无障碍树。

| 对象 | 定位证据 | 初始 Hook count | 初始公开状态来源 | 初始 UI |
| --- | --- | --- | --- | --- |
| 主面板 | article 名称为主面板；box `(32,139.4375,322,259.8125)`；匹配 React 节点的同一 box；locator path 含本次发现的 `key:primary` | 2 | label 主面板状态，count 2 | count 2、双倍 4、output 主面板计数=2 |
| 对照面板 | article 名称为对照面板；box `(386,139.4375,322,259.8125)`；匹配 React 节点的同一 box；locator path 含本次发现的 `key:secondary` | 11 | label 对照面板状态，count 11 | count 11、双倍 22、output 对照面板计数=11 |

ID 与 operationId 全部取自当次真实结果，未硬编码；下文原值仅记录历史证据。首次两个 ID 分别为 `component_9fce5659bf324a5d929c679b8e6f49b3`、`component_fefa6d28c6e04a95b801a65b6b6d87ae`。同名搜索 `truncated:false`，无 nextCursor。后续重连时搜索顺序实际反转，对照面板成为首项，因此不能以首项确定主面板。

父组件同一次 `get_layout_relations` 返回：主面板和对照面板均被父 box contains；主面板对对照面板 `aligned(delta:0)`、`left(distance:32)`，反向 `right(distance:32)`。坐标为 `viewport-css-pixels`，`truncated:false`，限制为 `geometry-is-not-css-causation-or-hit-testing`。这里证明本次几何关系，未据此推断 CSS 成因或点击遮挡。

公开状态来源列出两个 `ecosystem.zustand / zustand-store` 和一个 `ecosystem.react-query / react-query-client`。用实际 source ID 和本次 generation=1 调用 `get_global_state(maxEntries:32)`，库存查询缓存为：

```json
{"status":"captured","adapter":"ecosystem.react-query","value":{"queries":[{"key":["inventory"],"status":"success","fetchStatus":"idle","data":{"available":8,"refreshed":false},"error":null}],"total":1},"limitations":["serialized-preview-bounded","query-entries-bounded"]}
```

读取没有触发 fetcher。每个状态来源分别采样，不宣称跨来源原子一致性。`get_component_state.relatedGlobalState` 对对照面板也返回了主面板 store 快照；此字段不能证明组件订阅或归属，两个 store 的判断以具名来源读取为准。

## 实际命令和公开调用

浏览器由根目录的 `node --input-type=module -e '…'` 命令启动，脚本的浏览器初始化片段如下；同一 Node 进程通过 stdin JSON 请求执行后续表达式，并仅在进程内保存 JSON 证据。没有写自动化脚本文件，也未使用 `pnpm verify:page-agent`。

```js
import {chromium} from 'playwright';
const browser = await chromium.launch({executablePath:'/opt/google/chrome/chrome',headless:true,args:['--no-sandbox']});
const context = await browser.newContext({viewport:{width:1440,height:1000}});
const page = await context.newPage();
await page.goto('http://127.0.0.1:45357/');
await page.waitForFunction(() => Boolean(window.dancingai?.page));
```

实际执行的调用片段如下，变量均来自前一步真实结果。

```js
const discovery = await page.evaluate(() => window.dancingai.page.describe());
const exact = await page.evaluate(method => window.dancingai.page.describe({method}), method);
// 实际 describe 顶层为 {diagnostics, operations}，不是 {methods}。
const observed = await page.evaluate(async () => {
  const api = window.dancingai.page, info = await api.runtime.getInfo({});
  const html = await api.html.readStructure({depth:8,technical:true});
  const react = await api.runtime.readStructure({depth:8,technical:true});
  const search = await api.runtime.rpc.search_components({sessionId:info.sessionId,params:{text:'Counter',limit:20}});
  const sources = await api.runtime.rpc.get_state_sources({sessionId:info.sessionId,params:{}});
  return {info,html,react,search,sources};
});
```

具体方法 schema 均先按精确方法 describe 发现，包括 get_component_summary/state/operations、get_global_state、get_layout_relations、invoke_component_operation、html.readTarget/readAccessibility、notes.read/addResource/flush/lookupRequest、resources.read/readBytes。默认 describe 的结果只在 Node 中保存一次，后续选择输出 id、availability 和所需 inputSchema。

本宿主公开 HTML、CSS、Notes、资源、面板、Feedback 与插桩 Runtime RPC 等方法，availability 均从实际结果检查。`runtime.local.list/read/capture` 则为 unavailable，reason=`Local React observation is not enabled in this host`；没有因插桩 Runtime 可用就推断 local observer 也可用。没有调用未授权的 Feedback 提交或无关写操作。

```js
await api.runtime.rpc.get_component_summary({sessionId:info.sessionId,params:{componentId:component.id}});
await api.runtime.rpc.get_component_state({sessionId:info.sessionId,params:{componentId:component.id}});
await api.runtime.rpc.get_global_state({sessionId:info.sessionId,params:{sourceId:source.id,generation:sources.generation,maxEntries:32}});
await api.runtime.rpc.get_layout_relations({sessionId:info.sessionId,params:{target:{type:'component',componentId:rootId},maxBoxes:32,maxRelations:128}});
const operations = await api.runtime.rpc.get_component_operations({sessionId:info.sessionId,params:{componentId}});
const chosen = operations.operations.filter(o => o.name === 'setValue');
// 只在唯一匹配且主面板已用 DOM/React box 对应后调用。
await api.runtime.rpc.invoke_component_operation({sessionId:info.sessionId,params:{componentId,operationId:chosen[0].id,discoveryRevision:operations.revision,args:[6],confirmed:false,initiator:'ai'}});
```

发现的三个方法为 `getSnapshot(read)`、`reset(local-state)`、`setValue(local-state)`；setValue 参数为 `{name:'value',type:'unknown',required:true}`，providerErrors 为空且未截断。首次调用 revision `5:9:0`，结果 `status:succeeded`、`value:{count:6}`，policy `allowed/local-state/allowed-by-default`，traceId `operation_c273bffb32824b46a022d387d491ffb6`。随后用此次 html.readTarget 返回的唯一 CSS locator 调用 `page.waitForFunction`，在 `2026-11-15T19:17:13.375Z` 确认 output 文本已经为 6；没有以固定延时作为成功依据。

## 已执行的非法、失效和恢复分支

| 分支 | 实际调用或触发 | 返回与处理 |
| --- | --- | --- |
| 非法空搜索 | `search_components({sessionId,params:{text:'',limit:20}})` | `BAD_REQUEST / Input validation failed`；issues 在 params 上为 `Invalid input`、`Invalid operation parameters`。改为 Counter 搜索后成功；没有派发业务修改。 |
| HMR 后旧 HTML target | 已发现的旧 output target 再 `html.readTarget({target})` | `STALE_SCOPE / Original HTML target is stale or unavailable`。重新取得 client/info 并重新 query/search，未把旧 ID 自动映射成同名新对象。 |
| 重建中的入口 | HMR 期间精确 describe | `Cannot read properties of undefined (reading 'page')`。重新 waitForFunction 并重建整个观察范围后恢复。 |

在首次 setValue 成功之后，共享 dist 编译触发运行中页面重建，原 session `session_35e006837b094b05989d0a9d5a9e55d1` 变为 `session_090e91b1afc34dc498679912e5c5a728`，两个组件 ID、HTML scope 和 Notes draft 一并改变，主面板回到 2、对照仍 11。第二次恢复过程中又发生 HMR，已恢复引用再次失效。此处是外部构建干扰，不把首次 trace 的 succeeded 当作新 document 的当前状态，也不把已知成功的调用伪装成未知结果重试。lili 确认暂停发布共享 dist 后，重新 waitForFunction、getInfo、query/search、状态来源和 operation discovery，建立新 scope，再对新主面板执行一个有独立 trace 的 setValue(6)。最终核对与 Notes 保存均在同一新 session 内完成。

额外执行的过期 operation 分支：在成功修改并重新发现 revision `6:11:0` 后，用此前真实发现的 `5:9:0` 调用同一公开 operation，args 仍为 `[6]`。返回 `status:rejected`，policy `denied/unclassified/stale-discovery`，rejection `{category:'stale',code:'stale-discovery',message:'Operation discovery revision is stale'}`，traceId `operation_90e505a1282d4ab387541d2b89cffd3b`。这是有意验证旧 revision 的拒绝，不是复用旧 revision 完成业务修改。之后再次读取两个 Hook 和 UI，仍分别为 6 和 11。

## 最终修改与 Notes 保存证据

最终 session 为 `session_a5b0fd5902aa45acb6c00c4ff37d2976`，scope 为 `agent-exploration:1:session_a5b0fd5902aa45acb6c00c4ff37d2976:3`。主面板本次 ID 为 `component_0975ba8dd7c446faa7511c5c6a0f8d3e`；对照为 `component_11a0bb14f7a648e2911918af59bc0ef9`。重新按 article 名称及 DOM/React box 唯一匹配后才选择主面板，未通过旧 ID 或搜索顺序迁移身份。

最终 setValue 调用的实际结果节选：

```json
{"traceId":"operation_a388d0b1644c469b94dde4c13830e084","status":"succeeded","value":{"count":6},"policy":{"outcome":"allowed","safety":"local-state","reason":"allowed-by-default","confirmed":false}}
```

`2026-11-15T19:20:54.636Z` 完成 DOM 条件等待。`2026-11-15T19:21:13.783Z` 重新采集两个 Hook、全部三种具名来源、HTML target 和布局；Playwright 使用本次 readTarget 返回的 locator，分别核对 `count()===1`、`isVisible()===true` 和 innerText。主 article 显示 `主面板 / 计数 / 6 / 双倍 / 12 / 增加 主面板6`，output 为 6；对照 article 显示 `对照面板 / 计数 / 11 / 双倍 / 22 / 增加 对照面板11`，output 为 11。主 store `{count:6,label:'主面板'}`，对照 store `{count:11,label:'对照面板'}`；Query 的 success/idle、库存 8、refreshed=false 均保持不变。布局再次采集仍是上述 32px 横向间距，`truncated:false`。这证明当前可见 DOM 与状态结果，没有读取截图或声称像素级视觉质量。

Notes 操作前读取现有 editor 的 draft，并在 addResource 前再次确认 draft 未变。未创建第二份 Runtime/Notes，也未调用 library.create/open 或提交 Feedback。冻结内容包含本次完整 before/after、Runtime/HTML scope、目标/source、原始 capture 时间、布局 limitations、三种来源快照、调用 trace、实际可见 UI、非法和失效调用、最终 6/11 核对。关键调用在页面上下文执行如下：

```js
const bytes = new TextEncoder().encode(data); // data 是先前取得的冻结 JSON 字符串
const accepted = await api.notes.addResource({requestId:addRequestId,resource:{
  source:'file',name:'independent-exploration.json',mediaType:'application/json',
  base64:btoa(Array.from(bytes,b=>String.fromCharCode(b)).join('')),
  page:{url:location.href,title:document.title},capturedAt:new Date().toISOString(),
  gaps:['Public bounded JSON observation; not an atomic cross-source snapshot.'],
}});
const flushed = await api.notes.flush({requestId:flushRequestId});
const savedNotes = await api.notes.read({});
const addReceipt = await api.notes.lookupRequest({requestId:addRequestId});
const flushReceipt = await api.notes.lookupRequest({requestId:flushRequestId});
```

| 保存核对 | 实际结果 |
| --- | --- |
| 原 draft | `bc03ca0f-a4ac-40f4-bb94-fa9d65e1f62c`，操作前 revision=1，body 为空 |
| addResource requestId | `exploration-2ba27411-e4be-48ce-938d-c14c636bbb78` |
| addResource | `accepted`，同一 draft，revision=2；正文由原编辑器自动加入 `[#1]` |
| flush requestId | `exploration-039b8b64-149b-42bb-a335-250f29bd651b` |
| flush | `saved`，同一 draft，revision=2 |
| notes.read 保存状态 | persistence `{revision:1,dirty:false,pending:false,blocked:false}`；submission=`idle` |
| 资源 | 原 Notes resource id=1，`independent-exploration.json`，application/json，capturedAt=`2026-11-15T19:22:09.814Z` |
| 字节核对 | 从 notes.read 的资源 base64 解码得到 79,271 bytes，逐字节字符串与冻结输入相等 |
| SHA-256 | `2be6ddaa54161848487d3ce6ea337ac2b77b2f57198fb9acbeb2cb2b1d70687c` |
| request lookup | add 的 value.state=`accepted`，flush 的 value.state=`saved`；ownerId 均为 `page:e3f864ad-81e9-4946-803a-b7a43da90d67` |

`notes.lookupRequest` 自身 state=accepted 表示请求结果已知；flush 的真正保存结论来自其 `value.state:saved`，没有把外层 accepted 当成保存。Notes version.revision=2 和 persistence.revision=1 是返回的不同字段，没有强行比较成同一个版本计数。此次仅确认原 Notes 存储保存，不宣称 Feedback 提交成功。

## 独立发现的使用障碍和缺口

1. 首次 `describe()` 未请求 schemas，仍为 637391 UTF-8 bytes、135 operations、661 diagnostics；错误 dataSchema 和 schema warning 造成巨大输出。实际有一次输出被执行工具截断，随后改在浏览器外保留完整 JSON、只输出选择字段；没有据截断内容推断缺失能力。lili 后续调整后，本消费者重新观察为 105871 bytes、135 operations、0 diagnostics，errors 只剩 code，已明显减小；仍应在使用文档直接给出 `operations.map(...)` 的摘要提取样例。
2. 文档默认 `runtime.readStructure({depth:3})` 实际只返回 semantic=true 的 ExplorationApp，`truncated:false,gaps:[]`，虽然 childCount=3。结合 describe 发现 `technical:true` 并增加 depth 后才看到两个同名 CounterPanel 和 MetricTile；新消费者容易误把有界语义视图当完整组件树。建议入口说明过滤及 `technical:true` 的发现路径。
3. 搜索 inputSchema 的 text 只有 string，未表达空白/空串禁用；错误只能定位 params，缺少更具体的字段反馈。运行时拒绝正确，但 schema 不能单独预知此限制。
4. setValue descriptor 参数是 unknown，未暴露数值约束；本次因任务明确给出 6 而可继续。不能从此推断所有 setValue 均支持任意 JSON。
5. `html.readTarget` 对 output 推断 role=status，而同目标 `html.readAccessibility` 的 role=null。名称和文本一致；消费者应知道两种投影的 role 字段含义不同，不能当作同一完整 AX 结果。
6. Hook count 名称与值可读，但其他 Hook 为 unknown 且包含 circular/max-depth 标记；这些是序列化缺口，不解释为完整状态。relatedGlobalState 对两个实例都混入主 store，文档的非依赖证明限制至关重要。
7. operation trace 前后 visual 引用 ID 和 capturedAt 相同；本次不拿该引用证明渲染已更新，而使用重新观察 UI/Hook/store 佐证。
8. 外部共享 dist 构建会连带重建消费者页面，丢失在内存中的计数和当前 Notes draft；未重启端口也不等于浏览器观察范围稳定。已用真实 STALE_SCOPE 验证了文档的生命周期恢复路径。
9. notes.read 直接包含资源 base64，79KB JSON 附件即可产生明显超出常规上下文预算的输出。本次首次打印完整 notes.read 被执行工具截断，之后改在 Node 中解码比较并只输出收据、字节长度与 hash；保存本身没有失败。建议使用文档明确说明该返回体大小，以及附加资源后如何安全提取摘要。

探索器自身另有一次错误：自行假设 describe 顶层字段为 methods，执行 `.map` 抛出 TypeError；通过 Object.entries 检查实际 JSON 后改用 operations，未读实现修复。初始一个 Promise.all 因非法搜索整体拒绝，改为 Promise.allSettled 后逐项保留结果。这两项是消费者脚本问题，未计为产品缺陷。

整个探索无需读取实现源码才能继续。上述缺口通过文档、精确 describe、公开观察及生命周期重发现处理，未绕过公开接口。没有覆盖大规模分页/截断、跨来源原子一致性、未接入来源、未知结果重试、真实鼠标增加按钮、刷新后的 Notes 再打开或跨机器部署；不据本次结果扩大保证。已关闭本探索器创建的 Chrome/Node 会话，服务和其他实例保持运行，并向 lili 释放共享 dist 发布窗口。无需修改产品源码即可完成指定消费闭环。
