---
schema: document
description: 页面能力合同、组合、消费者路径与当前支持边界。
---

# 页面能力

依据[已接受提案](../../.controller/proposals/page-capabilities.md)，面板、页面脚本与浏览器 agent 现在可通过 `window.dancingai.page` 复用原领域能力。源码合同和生成描述拥有精确签名；本文记录当前归属、语义、支持范围和后续目标。调用示例见 [Page client](../../packages/page/docs/client.md)，完整清单见[生成方法表](../../packages/page/schema/page-capabilities.md)，探索和自动化入口见 [Agent 使用文档](../../packages/page/docs/agents/README.md)。

```mermaid
flowchart LR
  Native[各领域 oRPC + Zod 原生合同] --> Description[描述与 schema 投影]
  Native --> Client[类型化本地 client]
  Providers[原 provider / Runtime scope / Session owner] --> Client
  Providers --> Objects[统一对象来源 / 范围句柄 / 领域路由]
  Objects --> Client
  Client --> UI[现有面板]
  Client --> Window[window.dancingai]
  Window --> Agent[Playwright 页面上下文]
  Native --> Assets[根 generate 生成分发资产]
```

## 对象及不变量

| 对象 | owner / 含义 | 不变量 |
| --- | --- | --- |
| 页面范围 | Page，精确 Document/URL及代次 | 旧目标不能重定位到新页面；冻结材料可保留 |
| HTML/组件目标 | 原 provider / Runtime identity | 使用原 id、范围和版本，不传原 DOM/Fiber 作为 JSON |
| 观察及采集 | 相应领域 | 时间、依据、截断、缺口明确；采集与资源读取区分 |
| Notes | 原 Session owner / Composer / Ideas | 不另建草稿；编辑与原 UI 使用相同校验、版本和保存队列 |
| CSS preview | 调用方拥有的原 preview lease | 仅撤销仍由自己拥有的更改；结束释放，不能覆盖后来修改 |
| 资源引用 | 原领域资源 owner | 列表有界、按需读取，冻结材料不自动重采集或上传 |
| 方法描述 | 原生 procedure metadata 派生 | schema、调用入口、效果同源，无第二份 editable registry |
| 状态来源 | 应用显式接入的 adapter context | sourceId + context generation 选择具体 handle；不枚举任意全局或执行 action/fetcher |
| 布局关系 | 原 Visual collector / relation analyzer | 同次采集的 CSS viewport 几何；关系端点存在于本次 boxes；不推断 CSS 成因或点击命中 |
| 对象来源 / 句柄 | Page对象服务借用原provider、观察器、Canvas registry、状态context和资源owner | documentId/sourceId/scopeId/kind/id共同解释引用；不保存原对象或自动重定位，不授予额外访问权限 |

直接调用与 invoke 使用相同实现和输入/输出校验。已有 runtime/feedback 全局槽保留；无 provider 时描述给出 unavailable 原因。公开调用不授予安装/凭据/销毁 Runtime 权限。

同一 Document 内地址变化时，本地与 Runtime Studio 共用导航观察：旧 HTML 范围和 Page client 随之撤回，为当前地址重新发布 client。浮动工具、反馈草稿与原 Runtime 连接继续由原宿主持有。

## 当前支持

统一入口是 `window.dancingai.page`，根 namespace 提供 objects/html/css/notes/resources/panels/events 便捷引用。已有 `window.dancingai.runtime` 与 `.feedback` 的入口保留；新 Runtime API 位于 `page.runtime`。多个工具宿主共存时暴露最近挂载的宿主，释放后恢复前一个仍存活的宿主。

| 能力 | 原生方法数 | 当前实现与供给 |
| --- | --- | --- |
| Discovery | 3 | describe/getStatus/whenReady；根同步发现入口及动态 invoke 使用同一原生绑定 |
| Objects | 9 | 同源listSources/query/describe/read/capture/captureImage/getAtPoint/getOperations/invokeOperation；DOM、插桩/本地React、Canvas、状态来源与冻结资源使用统一范围句柄 |
| HTML | 8 | 原 HTML provider 的结构、查询、详情、坐标、几何、DOM 可访问性事实及元素/页面采集 |
| Runtime | 60 | 当前 scope 的 info/structure/capture；本地 React 观察 list/getAtPoint/readBox/read/capture；原 Inspection 合同 52 个页面可用 session procedure，含具名状态与布局查询 |
| CSS | 12 | 原页面变量/主题、目标分组样式与声明、冻结材料；原 preview/theme lease |
| Notes | 22 | 原 Composer 的读取/编辑/材料/format/flush、Ideas 库、提交/恢复，及 Session 请求核对/确认 |
| Resources | 6 | 冻结材料 list/stat/read/readBytes/import；复用原 Console reader 的 captureConsole |
| Panels | 8 | 原 Workspace 的列举、打开、收起、聚焦、选择、高亮与点选控制 |
| Events | 1 | cursor 有界读取；根 subscribe 提供页面内订阅 |
| Feedback | 17 | 直接组合原 Feedback Service 合同，借用当前已接入服务 client |

共 146 个原生方法。Review、Visual、Audit、Issues、网络/时间线和组件 operations 归入 `runtime.rpc`，保留原输入、权限、结果关联及可用性语义；Objects的组件操作仅映射句柄后调用这些原procedure，不复制策略。公开调用不授予项目账户、凭据或 Runtime 证明管理权限。

同源链路：原 oRPC + Zod → `createLocalContractClient`（原生 `implement`/`createProcedureClient` 输入输出校验）→ 类型化 client / invoke / describe。`generate-client.mjs` 从已编译合同派生 JSON schema 与完整 Markdown 清单；根 `pnpm generate --check` 检查一致性。公共 package export 为 `@dancingai/inspection-page/client`；原生 contract entry 不加载宿主或 Node 服务。

describe 默认只返回摘要，不带输入/输出及错误 dataSchema；精确 method 默认带 schema，显式 schemas:false 始终省略。批量 schemas:true 用于需要完整投影的消费者。摘要省略 schema 投影 warning，保留 errors；具体调用仍执行原生校验。结构默认是语义视图，technical:true 可观察有界技术层级；truncated:false 不意味着没有视图过滤。

## 条件供给与后续目标

| 条件或目标 | 当前边界及处理 |
| --- | --- |
| 独立全局状态、布局关系查询 | 已通过原生 get_state_sources/get_global_state/get_layout_relations 实现，标准 Vite 的 adapterContextEntry 接入真实来源；布局先支持原 EvidenceTarget component/region。HTML 独立关系查询、订阅/diff 尚未交付。 |
| 组件公开方法 | 复用原 object ref / operation provider 的发现、revision、参数、执行策略和 trace。通用 ref 只支持已定义方法协议，不能从 TypeScript 推断业务参数；unknown 必须结合应用公开说明，精确业务参数由领域 provider 提供。 |
| 未插桩本地 React | 实际浏览器 observer 可只读 props/state slots；id 属于当前 observer，不提供源码身份、Hook 名或操作执行。 |
| 插桩 Runtime / Feedback 服务 | 需要宿主已有的有效 scope 或连接。describe 明确返回 unavailable；每次调用继续验证原 session、scope、权限和结果关联。 |
| 独立 Composer / 旧共享 owner | 独立 Composer 可能无 Ideas 或提交/恢复 provider；原操作返回拒绝。旧 owner 不支持新 Notes procedure 时明确拒绝，不增建编辑器。 |
| 可访问性 / 视觉 / Console | 可访问性基于 DOM 属性，不是浏览器完整树。视觉由原采集链路返回实际内容或缺口。Console 仅能冻结原 reader 已收集的有界历史。 |
| 其他网络协议 / 独立语言 SDK | 本次交付是页面客户端、类型声明和机器 schema。HTTP/CLI/MCP 或其他语言代码生成仍需实际消费者及其传输/认证边界。 |

## 版本、结果与资源

编辑操作使用 `expected: {draftId,revision}`，包括未保存的 UI 编辑；库操作使用集合 `expectedRevision`，均与持久化版本区分。输入在异步排队前冻结；相同 requestId 不重派发，不同输入复用 id 拒绝。接纳、保存、提交分别返回原领域结果；写入超时只意味着未知，lookup 原请求后继续。Promise/DOM/函数/AbortSignal 不作为可跨 Playwright 的 JSON 结果。

资源读取保留 snapshot/structure/source/state/visual/summary 原 lanes。Console、CSS 和本地 React 采集返回可供 Notes 添加的冻结附件。二进制使用有界 base64 分块，返回 offset/nextOffset/totalBytes；列表不隐含传输所有字节。可订阅事件在页面上下文使用；外部 agent 通过 cursor 读取，保留窗口失效明确返回。

## 决定性用例

| 场景及起始状态 | 动作 | 预期与不变量 |
| --- | --- | --- |
| 本地无服务 Page | describe→HTML query/capture→notes add→read→flush→resources read | 可用原编辑器，真实冻结内容及保存结果；无网络依赖 |
| 原 Runtime Page | 发现→组件搜索/状态/采集→Notes | 原 identity/scope/Session；保留现有 components API |
| 多个同名组件 / 同类型 store | 结合状态、源码、locator/几何识别→按来源 ID 读取→发现并调用公开方法 | 不能取首项或用第一 store 代替；方法结果、trace 与 UI/状态分别核对 |
| 原 Runtime 重连/HMR/双页面 | 重新发现 session/对象/operation revision | 旧 scope、foreign session、stale discovery 拒绝；不把旧 ID 映射到新实例 |
| 浏览器插件先成为编辑器 owner | Page 添加或读取/修改笔记 | 路由唯一原 owner，不能第二份编辑器 |
| 编辑器正在输入 / API持旧版本 | expected 编辑版本修改 | 冲突拒绝，人的未保存输入保留 |
| 相同请求重放 / 同id异输入 | 添加资源或修改 | 同请求只生效一次，异输入拒绝 |
| 采集中导航/销毁 | 等待晚到结果 | 旧范围拒绝；冻结笔记不删除 |
| CSS目标后来被页面更新 | reset/release | 原 lease 的 preserved 结果保留后续修改 |
| 图片较大 / 资源已失效 | 分块读取 / 读取旧引用 | 有界数据及继续位置，明确失效不伪造空资源 |
| schema非法 / 输出非法 / 未支持方法 | invoke | 输入不派发、输出明确失败、描述与实际支持一致 |
| 原写入超时后晚到 | lookup | 原 requestId 核对，无自动重复提交 |

初次客户端交付证据由[原交付及 Tasks](../../.controller/page-capabilities/page-capabilities.delivery.md)维护；新增查询、真实 Runtime 与独立探索证据由[探索交付](../../.controller/page-agent-exploration/page-agent-exploration.delivery.md)维护；统一对象句柄、Canvas与原组件操作证据见[对象交付](../../.controller/page-objects/page-objects.delivery.md)。复现命令与各阶段范围见[验收说明](../../packages/page/docs/agents/verification.md)。

## 统一对象来源与句柄

用户要求各类主体可通过同一套机制取得句柄并使用。实现采用统一对象协议，领域client继续拥有专门能力；没有逐库发布window客户端，也没有暴露绘图库实例。完整使用机制见[对象文档](../../packages/page/docs/agents/object-handles.md)，原生声明见[objectContract](../../packages/page/src/client/objects/contract.ts)，交付见[统一对象任务](../../.controller/page-objects/page-objects.delivery.md)。

```mermaid
flowchart LR
  Sources[listSources: 原来源及生命周期] --> Query[query: 范围句柄与适用methods]
  Query --> Read[read / capture: 类型化观察与冻结材料]
  Query --> Discover[getOperations: 原操作revision和参数]
  Discover --> Invoke[invokeOperation: 原策略及trace]
  Read --> Notes[原Notes接纳 / 保存 / 资源读取]
  Native[原生oRPC + Zod] --> ObjectsClient[Objects typed client / describe / invoke / schema]
  ObjectsClient --> Sources
```

| 来源 / kind | scope与解析owner | 真实供给与方法差异 |
| --- | --- | --- |
| HTML / html | 原HTML provider.scopeId | DOM查询/Context读取、采集及原DOM命中；工具UI排除 |
| Runtime / component | 原已接纳Runtime.key/session | 技术组件清单、detail/state、原采集/命中；operation发现与执行保持revision/policy/trace |
| 本地观察器 / local-component | 当前Page观察器scope | 未插桩React props/state slots与JSON采集；不提供源码或operation |
| 注册场景 / canvas-object | 原Document注册scene.id | 四种库共用inventory/read/hitTest/screenshot；局部id不可跨scene解释；无业务operation协议 |
| 具名状态 / state-source | Runtime.key + 原context generation | 原get_state_sources/get_global_state；按选中的handle只读，不执行action或fetcher |
| 冻结材料 / resource | Page资源owner，材料id保留原draft | 元数据查询和读取；内容沿原resources.read/readBytes，不重采集 |

ObjectHandle共同字段为kind/documentId/sourceId/scopeId/id。documentId是该Document内Page宿主标识，不是持久页面定位符；两个宿主或frame不能相互解释句柄。来源可用不证明对象仍存在；查询、读取、异步采集结束均重新验证当前原范围和对象。跨域frame继续使用各自Document的client和原iframe机制；不增加跨frame隐式路由或访问权限。

对象描述中的methods只引用同一objectContract的方法ID；精确schema和效果继续由根describe派生，不建设第二份注册表。操作能力由原provider供给，不因统一句柄而凭空存在；非组件getOperations明确unsupported，invokeOperation拒绝。通用协议需要新增kind时同步更新Zod、类型化路由和consumer，未实现分支不能伪装成空成功。

读取保留原类型化value和领域状态，不抹平成万能属性表。组件detail/state及不同来源不承诺原子一致性。query采用有界原清单及过滤，每页最多200，offset是新观察而非稳定快照；底层预算截断时nextOffset=null也不代表完整。适用亲子关系仅限原来源，不推断DOM、React与Canvas的关联。getAtPoint由原命中实现，不能以二维投影外框替代Three射线或Pixi交互规则。

objects.capture返回原Notes资源输入，JSON统一包装为handle/capturedAt/observation；Canvas UI/API复用同一个captureCanvasResource，原UI材料格式保留，API增加通用句柄包装。截图后删除或注销拒绝晚到材料；缺图保留真实属性和gap。调用capture不写Notes；接纳、保存和提交继续由原owner处理。CSS lease、Notes编辑版本、网络请求身份等仍属于各自领域对象，不被粗略合并为可任意调用的业务对象。

objects.captureImage复用原HTML/增强React的selected视觉、原本地React后代DOM范围截图及Canvas整画布截图，返回source:file的原生图片资源，供原notes.addResource接纳/预览。媒体类型派生原ContextVisual，资源字段派生原Notes schema，不复制第二套图片协议。状态/冻结资源明确unsupported；无像素失败会拒绝，异步结束重新核对原scope和对象。JSON capture格式保持兼容，机制见[图片文档](../../packages/page/docs/agents/capturing-images.md)。本地React来源仅在原observer发现业务组件且无增强Runtime时公开，保留原工具根过滤与只读边界。

本地React定位复用同一observer：原runtime.local.getAtPoint将DOM原生命中映射为scope/id，readBox以原scope/id读后代DOM外框；list.snapshot.boxes与该次组件清单按componentId关联。统一objects的描述与命中同样复用它们。组件没有宿主时box可缺失，几何外框不代替命中；同名组件不能通过第二个observer/displayName重新关联。这两个原生方法同时供新增iframe检查消费者复用，iframe外层工作区交付状态仍由原任务拥有。

## 状态、布局与实际探索

原三项建议已在[探索交付](../../.controller/page-agent-exploration/page-agent-exploration.delivery.md)推进，沿 Inspection 原生 oRPC/Zod → 原服务 handler/Runtime producer → Page binding → describe/client/schema 一条链实现。

| 已实现路径 | 消费者价值 | 语义与证据 |
| --- | --- | --- |
| 真实 Runtime 端到端 | 证实读取、操作和保存能通过实际服务链完成，替换范围后不会串用身份 | 隔离 Vite/API/WS/React 页面，读取源码/状态、调用 ref 方法和真实按钮、Notes 保存及 reload 恢复、双页面身份、重连/HMR/导航；自动化验收已通过。同机 HTTP/WebSocket 证据不代替跨机器部署或生产认证验收。 |
| get_layout_relations | 以位置、对齐、间距、包含和重叠事实支持页面探索，并冻结为 Notes | 复用同一次 Visual collector 和 analyzer；默认 maxBoxes=64/maxRelations=128，最大128/256，root可额外增加一个box；scope、target、viewport、CSS pixel 坐标、时间和 truncation/limitations 全部保留。 |
| get_state_sources / get_global_state | 不依附单个组件，识别多个 store 和请求缓存并解释当前页面行为 | 显式注册、来源 ID 与 context generation；按选中的 handle 读取，默认32/最大64条目预算。结果是有界序列化快照，不执行 action/fetcher；前后重查generation，替换时拒绝晚到结果。不保证跨来源原子一致性。 |

实际供给：[原生查询](../../packages/inspection-contracts/src/protocol/state-layout.ts)、[Zustand adapter](../../packages/inspection/src/adapters/state/state-zustand-adapter.ts)、[React Query adapter](../../packages/inspection/src/adapters/state/state-react-query-adapter.ts)、[状态来源生命周期](../../packages/inspection/src/client/evidence/ecosystem-evidence-lifecycle.ts)、[Visual collector](../../packages/inspection/src/runtime/visual/capture/VisualContextCollector.ts)、[关系分析器](../../packages/inspection/src/runtime/visual/relation/LayoutRelationAnalyzer.ts)。使用及复现：[状态和布局](../../packages/page/docs/agents/state-and-layout.md)、[真实浏览器检查](../../packages/page/test/client.runtime.browser.test.mjs)。
