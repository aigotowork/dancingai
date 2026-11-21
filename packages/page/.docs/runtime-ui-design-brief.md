---
schema: document
description: DancingAI 页内 Runtime UI 重新设计的产品、能力、数据与通信交接材料，不规定界面结构。
links: [./runtime-ui-capability-gaps.md, ./runtime-ui-source-audit.json]
---

> 2026-10-30 当前范围更新：本文录制/Journey 部分保留为原调查依据，相关 Page 功能和 mount 合同已移除。当前直接上下文路径见 [页面体验](inspection-feedback-experience.md)，不需要保存或 CLI。

# DancingAI 页内 Runtime UI：设计背景与能力契约

本文交给负责重新设计 DancingAI 页内工具的 UI/UX 设计师，以及配合落地的前端工程师。设计对象是运行在被检查业务页面内的工具体验。本文提供产品背景、用户目标、可组合能力、数据含义和接口；不描述已有界面的布局、控件、操作路径、视觉风格，也不要求沿用已有呈现结构。

阅读顺序：设计师先读第 1–5 节和第 10–12 节；需要安排具体功能、准备原型数据或与工程师对接时，查阅第 6–9 节。技术名称用于对接，不要求成为产品文案。

资料依据是 2026-10-06 检查的工作区源码，包含尚未提交及并发更新的内容。文中“已有接口”表示有可追溯的合同或调用路径，不表示每个项目都已装配、每种浏览器都已验证。源文件身份及检查时点见[源码核对记录](runtime-ui-source-audit.json)，明确的能力断点见[独立缺口清单](runtime-ui-capability-gaps.md)。本次交付是设计输入，不包含 UI 方案或产品实现。

## 1. 产品为什么存在

人通常先在页面上发现问题，例如“这段文案需要修改”“点提交后没有等待反馈”“这个区域被遮住”“这一组控件不符合预期”。单独的一段描述或截图，往往不足以让开发者或 AI 判断：问题属于哪一个组件、当时是什么状态、涉及哪些源码、发生前后有什么线索。

DancingAI 在开发中的页面里建立这些联系，让一个页面现象可以成为可定位、可调查、可交接的问题。页内工具的价值，是让使用者在实际业务情境中完成观察、表达和必要的验证，并把有意义的现场保留下来。

主要使用者及其目标：

| 使用者 | 需要完成的事 | 不应成为使用前提的知识 |
| --- | --- | --- |
| 产品、设计、测试或业务评审者 | 指明关注对象，表达问题或建议，补充预期，提交可理解的反馈 | React 组件 ID、服务端会话、协议名称 |
| 前端开发者 | 从可见对象定位实现，读取状态与视觉事实，调查和验证问题 | 事先知道组件在源码中的位置 |
| 与人协作的 AI/开发工具 | 获得对象、源码线索、观察结果、原始反馈及缺失说明 | 凭截图猜测准确组件或把历史事实当作当前状态 |

这些是设计所服务的角色与任务，不是经过用户研究验证的使用频率。本文没有预设某一角色必须占据怎样的视觉权重。

## 2. 本轮范围与系统分工

本轮覆盖业务页面内、由开发期 Runtime 支撑的体验。系统使用 Vite 接入与 React 运行时识别；开发页拥有自己的业务 DOM、路由、状态和生命周期。工具应允许使用者继续完成原本的业务操作，并在需要时观察、采集或介入。

| 部分 | 提供什么 | 与页内工具的关系 |
| --- | --- | --- |
| 业务页面 | 用户正在使用的真实业务情境 | 工具与它共存，不接管业务应用 |
| Runtime | 当前组件身份、源码位置、状态、公开操作、视觉及浏览器现场 | 按需回答观察请求；执行已批准的操作 |
| 页面宿主 / Client | 当前页面与 Runtime 会话绑定、能力装配、交互控制和清理 | 提供工具可以合法使用的连接、对象与生命周期 |
| Server | 会话路由、请求转发、Issue 留存；配置允许时提供持久化 | 让页内工具与其他消费者使用同一套事实 |
| 浏览器扩展或截图宿主 | 某些浏览器特权、原始截图和精确页面绑定 | 可选增强；有独立接入和授权条件 |
| Workbench / 外部开发工具 | 跨页面、跨时间的调查、协作、历史阅读 | 可以承接原对象与证据，入口由宿主提供 |
| Journey | 有边界的操作过程记录，以及其他宿主提供的场景能力 | 可选接入；录制、执行和结果阅读各有自己的权限 |
| Feedback | 跨参与者讨论、提交、接受、人工验证等业务 | 与 Inspection Issue 有明确交接，不因 Issue 创建而自动完成 |

页内体验需要考虑进一步调查或交接的出口；本轮不要求设计独立 Workbench、扩展、项目管理、服务部署或账号管理的界面。页面内执行一个已公开组件操作，也不等于开放任意 JavaScript、修改任意 Hook、读写任意文件或自动修复源码。

## 3. 需要理解的对象

| 对象 | 产品含义 | 设计时需要保留的区别 |
| --- | --- | --- |
| Project | 当前开发项目及其数据范围 | 同一浏览器可打开不同项目，不能混用数据 |
| Document | 当前实际装载的浏览器文档 | 相同 URL 或刷新后的页面不等于同一现场 |
| Runtime session | 一次 Runtime 连接的身份 | 重连可能产生新的身份；原操作不能自动转移 |
| Component instance | 当前已挂载的 React 组件实例 | 同一个源码位置可以出现多个实例 |
| Source location / use-site | 组件使用位置对应的文件、行列和构建标识 | 是定位线索，不自动包含源码全文或编辑权限 |
| Target | 用户关注的组件、页面区域或整个页面 | 页面反馈无需强行关联某个组件 |
| Observation / snapshot | 某个时间、范围和条件下采集的事实 | 不代表持续同步；可能缺失、过期或被截断 |
| Issue | 有原始反馈、对象和证据的已保存问题 | 保存成功、证据完整、问题已处理是不同事实 |
| Audit finding | 某次显式检查得到的发现 | 自动发现不是人工结论，也不是自动创建的 Issue |
| Operation | 组件或适配器明确公开、可发现的动作 | 发现操作、批准执行、取得结果与取得证据各有结果 |
| Recording / Run | 一次操作过程记录及其保存结果 | 不是视频，也不自动构成可重放脚本 |
| Reference image | 用户提供的期望、示例或设计参考图 | 不能标记为 Runtime 当时实际采集的画面 |

`sessionId`、`componentId`、`issueId`、采集时间与版本号用于准确关联数据。设计可以用更易懂的名称表达对象，但不能让用户误把另一个页面、历史组件或旧快照当作当前对象。

## 4. 希望实现的能力

下表是设计覆盖范围，不是页面分区建议，也不等于所有能力都要求同时显露。“核心”构成完整的页内反馈闭环；“扩展”提供进一步调查手段；“条件接入”需要宿主或独立服务提供能力。此分类是本次交接的工作组织，不是新的发布优先级承诺。

| 能力 | 用户需要达到的结果 | 数据或条件 | 范围 |
| --- | --- | --- | --- |
| 理解当前工作对象 | 知道针对哪个页面、项目或组件，工具是否可以工作 | 当前绑定、连接与组件就绪状态 | 核心 |
| 从页面定位组件 | 把可见对象对应到真实挂载组件，确认所选对象 | 点位命中、组件摘要、源码线索、高亮；需要组件映射 | 核心 |
| 表达页面反馈 | 针对组件、区域或整页描述问题、建议或疑问 | 目标、反馈文本、类别 | 核心 |
| 了解将附带什么 | 提交前理解计划采集的证据，知道哪些条件缺失 | 采集计划；计划不是采集成功保证 | 核心 |
| 保存并确认反馈 | 获得原始 Issue 身份，理解实际保存的内容 | 创建回执、证据状态、原始范围 | 核心 |
| 阅读并交接现场 | 读取已经保存的反馈、摘要、时间线与图片，并继续调查 | 按 Issue 读取；外部目的地由宿主提供 | 核心 |
| 搜索与探索组件 | 在复杂页面中找到相关组件、上下级和同名实例 | 有界索引、搜索与下钻 | 扩展 |
| 检查状态 | 读取此刻相关 Hook 和接入的 Store 状态，知道时间与限制 | 状态采集器、命名映射、适配器 | 扩展 |
| 理解视觉现象 | 读取几何、样式、可证实的来源、视觉异常及前后差异 | 视觉提供者、快照；不承诺全量 CSS 归因或像素差异 | 扩展 |
| 调用公开操作 | 发现可执行动作，理解参数和影响，明确执行并阅读结果 | 当前操作目录版本、参数合同与策略 | 扩展 |
| 显式检查页面质量 | 对整页或指定组件运行检查，阅读发现并决定是否转为 Issue | 审计提供者、原始 run/finding | 扩展 |
| 跟踪 Issue 处理 | 理解 open/resolved，明确解决或重新打开 | 原始 Issue、当前 revision、写入资格 | 扩展 |
| 附加参考图片 | 传达期望效果，并与实际采集的画面区分 | 原始图片字节、元数据与完整存储/读取链路 | 条件接入；并发实现需核对 |
| 记录复现过程 | 显式开始、暂停、继续、标记与结束，保留已观察的过程 | Journey 服务、当前 Document 许可、可选证据采集 | 条件接入 |
| 使用已有场景任务 | 理解宿主提供的场景、当前任务和结果，并在原权限下继续 | 原场景拥有者提供执行能力 | 条件接入；不由录制接口代替 |

不能因为当前项目没有某个 provider，就把所有能力都判为不可用。例如截图失败可以与文字反馈保存成功同时成立；组件未映射时仍应考虑页面范围的反馈，但不能伪造组件身份。

## 5. 代表性场景与完成标准

以下是用户意图与业务结果，不指定点击顺序、页面数量或交互控件。

| 场景 | 输入与意图 | 应取得的结果 | 必须覆盖的分支 |
| --- | --- | --- | --- |
| A. 提出一个局部问题 | 评审者指出某个控件，说明“这里不符合预期” | 原目标、文本及实际可得证据被保存为 Issue，能再次阅读 | 对象消失、无组件映射、可选截图失败 |
| B. 表达整页意见 | 用户评价内容、布局或整体体验，不想绑定某个组件 | 真实 page target，保留页面上下文及反馈 | 页面范围不意味着自动取得整张滚动长图 |
| C. 调查行为问题 | 开发者定位表单或按钮，读取状态并检查可用操作 | 看清观察时间、可执行动作、执行结果和相关线索 | 空操作目录、参数无效、需确认、拒绝执行、结果未知 |
| D. 核实视觉改变 | 用户明确指定改变前后的两个观察结果 | 阅读兼容范围内的结构化差异及限制 | 原快照过期、不兼容、无位图或来源无法归因 |
| E. 从检查发现建立问题 | 用户明确发起检查，阅读某个发现并选择保留 | Issue 保留原检查和 finding 的来源 | 无发现、结果截断、原来源已过期、不可归属组件 |
| F. 记录复现过程 | 用户明确记录操作，在关键时刻标记并按需附证据 | 可阅读的原 Run、记录边界、暂停间隙、终止结果 | 写入未知、队列达到上限、页面变化、保存部分完成 |
| G. 提交时连接中断 | 用户已经提交，但没有收到可靠回执 | 清楚区分“未成功发出”“已确认结果”“可能已生效” | 不自动再次创建；精确查询原结果仍有接口缺口 |
| H. 回看与继续工作 | 用户读到历史 Issue，再回到当前页面调查 | 原证据保持原时间与身份；当前对象重新确认 | 历史组件不存在、页面重载、外部入口未配置 |

核心闭环的成功标准是：另一位开发者可以理解“针对什么、发生了什么、希望怎样、有哪些事实、缺少什么”，且反馈者知道这份结果是否真的保存。自动通知 AI、AI 已阅读或 AI 已修复不在 Issue 回执的证明范围内。

## 6. 通信机制与调用边界

### 6.1 数据流

```mermaid
flowchart LR
  UI[页面内工具] <-->|本地身份及交互控制| Host[页面宿主 / Client]
  UI <-->|Client WebSocket RPC| Server[Server]
  Server <-->|Runtime WebSocket RPC| Runtime[同一业务页面的 Runtime]
  Runtime -->|按需读取或执行| App[组件及浏览器现场]
  Server -->|按配置留存| Store[Issue 与证据存储]
  Host -.->|可选截图提供者| Runtime
  UI -.->|宿主提供的独立服务| Journey[Journey 记录及结果]
```

这是能力与通信关系图，不是 UI 结构图。工具和 Runtime 即使处于同一页面，公共查询仍可经 Server 关联到原会话；界面不应直接读取 React 内部对象或自行推断服务权限。

本地独立 Server 的常见端点是 Runtime 的 `ws://localhost:5177/runtime` 和消费者的 `ws://localhost:5177/client`，只是配置示例。多项目宿主提供原项目、实例对应的 `inspectionClientUrl`，必须原样使用，不能截去路径改成匿名 `/client`。连接成功与当前页面已获准、组件索引已就绪是三个不同条件。

页内应用的本地桥由宿主提供，相关公开声明在 [page-control contracts](../../../capabilities/inspection/page-control/src/contracts.ts)：

```ts
interface PageInspectionHostSnapshot {
  readonly status: "waiting" | "ready" | "disposed";
  readonly sessionEpoch: number;
  readonly sessionId?: string;
}
interface PageInspectionHostBridge {
  getSnapshot(): PageInspectionHostSnapshot;
  subscribe(listener: (snapshot: PageInspectionHostSnapshot) => void): () => void;
  acquireInteractionControl(clientMutationId: string): SetInteractionControlResult;
  releaseInteractionControl(leaseId: string): SetInteractionControlResult;
}
```

这个桥不提供项目鉴权凭据，也不是任意页面扫描入口。拾取、区域选择等会占用页面交互控制，需要原租约；其他消费者可能已经占用控制。释放工具拥有的租约不应中断业务 Runtime。

### 6.2 请求、响应与事件

当前公共实时协议为 v5，使用 JSON WebSocket 消息，**不是 JSON-RPC 2.0，也不是一组 REST 路径**。下列为[原始信封](../../../capabilities/inspection/protocol/src/transport/envelope.ts)的字段节选：

```ts
interface RpcRequest<TParams> {
  id: string;
  type: "request";
  method: string;
  params?: TParams;
  sessionId?: string;
  budget?: { timeoutMs: number; expiresAt: number };
}
type RpcResponse<TResult> =
  | { id: string; type: "response"; ok: true; result?: TResult }
  | { id: string; type: "response"; ok: false; error: RpcError };
interface RpcEvent<TPayload> {
  type: "event";
  event: string;
  payload?: TPayload;
  sessionId?: string;
}
```

`id` 关联一次传输请求；`clientMutationId` 关联一次业务提交；二者不能互换。Runtime 请求在信封上携带 `sessionId`，通常不在 params 中重复。Server 根据会话决定 Project 范围，页面不能通过添加 `projectId` 参数自行取得权限。

公共传输包为 `@dancingai/inspection-client-transport`，主要签名见[传输合同](../../../capabilities/inspection/client-transport/src/contracts.ts)：

```ts
interface DevtoolsTransport {
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  getConnectionSnapshot(): DevtoolsConnectionSnapshot;
  request<M extends RpcContractMethod>(
    request: DevtoolsTransportRequest<M>
  ): Promise<unknown>;
  subscribeConnection(listener: (value: DevtoolsConnectionSnapshot) => void): () => void;
  subscribeEvents(listener: (event: RpcEvent) => void): () => void;
}
```

`createBrowserDevtoolsTransport(options)` 创建的浏览器实现还提供 `dispose()`。请求入参由 `RpcMethodParams<M>` 约束，返回值仍是 `unknown`；消费者需要使用对应 `is…Result` guard 校验形状、原请求及作用范围，不能只强制转换成 TypeScript 类型。

以下示例说明调用形式；`sessionId` 与 `componentId` 必须来自当前已确认的宿主和组件读取：

```ts
import { isGetComponentStateResult } from "@dancingai/protocol";
const params = { componentId };
const result = await transport.request({
  method: "get_component_state", sessionId, params,
});
if (!isGetComponentStateResult(result, params)) throw new Error("Invalid state result");
// 还需确认等待期间 session、Document 与当前选择未被替换，再展示 result。
```

进入能力调用前读取 `get_runtime_info`；订阅选择事件前使用 `server.set_event_association` 将专用连接关联到原会话。它的 params 是 `{action:"set",sessionId}` 或 `{action:"clear"}`，信封不携带 `sessionId`。

主要事件：

| 事件 | payload | 含义与限制 |
| --- | --- | --- |
| `component_selected` | `{componentId:string}` | 当前会话的组件选择结果，需重新核对原范围 |
| `review_selection` | `ReviewSelectionEventPayload` | 组件或区域选择事实；不是提交命令 |
| `runtime.presence` | `RuntimePresence` | Runtime 向 Server 提供轻量页面元数据；不是状态快照订阅或 Document 证明 |
| `runtime.cancel_request` | `{requestId:string}` | Server→Runtime 的内部请求取消控制，不是页面可广播的业务撤销接口 |

capability 名称并不统一等于 RPC method，例如 `component-index` 对应组件查询族、`component-at-point` 对应点位查询；部分能力直接采用方法名。不能用“所有 method 都在 capabilities 中同名存在”进行统一判断。能力声明也不保证本次目标仍存在或图片 provider 一定成功。

### 6.3 期限、取消与错误

Server→Runtime 转发请求带 `budget`；排队和执行均消耗期限。`expiresAt` 与 Inspection 采集时间使用 Unix 毫秒。超时或断线不等于业务操作没有发生；取消等待也不等于回滚业务副作用。传输层不自动重放 mutation。

典型错误为 `METHOD_NOT_FOUND`、`COMPONENT_NOT_FOUND`、`COMPONENT_INDEX_NOT_READY`、`COMPONENT_INDEX_UNAVAILABLE`、`SESSION_NOT_FOUND`、`REQUEST_TIMEOUT`、`CONNECTION_CLOSED`、`AUTHORIZATION_DENIED`、`RESOURCE_LIMIT`、`OUTCOME_UNKNOWN`。具体请求还会用正常结果中的 `status` 表达 unavailable、not-found、conflict 等，不能仅凭信封 `ok:true` 显示“任务完成”。

只有原合同明确证明 `data.execution:"not-started"` 时，才能据此判定尚未执行；其余未知结果需要保留原请求事实。错误应转译成用户能理解的原因和可做的下一步，原始技术信息可供诊断。

## 7. 可组合的公共接口目录

下列签名均采用 `method(params) → result` 记法；运行时调用实际经 `transport.request({method,params,sessionId})`。所有准确类型通过 `@dancingai/protocol` 导出，[RpcMethodContractMap](../../../capabilities/inspection/protocol/src/contracts.ts)是方法与类型的真源。表内的参数缩写仅供阅读，完整可选项及校验规则以链接为准。

### 7.1 当前会话、组件定位与页面目标

| method | params | result / 可用于设计的信息 |
| --- | --- | --- |
| `get_runtime_info` | 无，省略 params | `RuntimeInfo`：协议、应用名、可选 route/url、组件数量、capabilities |
| `get_page_snapshot` | `{depth?:1,limit?:number,cursor?:string|null}` | `GetPageSnapshotResult`：当前顶层组件摘要、采集时间、截断、可选 nextCursor；不是整棵树一次返回 |
| `dive_into_component` | `{componentId,limit?,cursor?:string|null}` | `DiveIntoComponentResult`：该组件的子组件、截断与可选 nextCursor |
| `search_components` | `{text?,hasState?,hasOperations?,hasVisualWarning?,limit?,cursor?:string|null}` | `SearchComponentsResult`：匹配组件摘要、截断与可选 nextCursor |
| `get_component_exploration` | `{kind:"inventory",technical?:boolean}` 或 `{kind:"summary",componentId}` | `ComponentExplorationResult`：有界组件清单与几何，或指定组件的状态/事件文字摘要；需 `component-exploration` 能力 |
| `get_component_at_point` | `{x:number,y:number}` | `{x,y,componentId:string|null}`；坐标为 viewport CSS 像素 |
| `get_component_summary` | `{componentId}` | `{component:ComponentSummary}` |
| `get_component_source` | `{componentId}` | `{componentId,source:ComponentSourceLocation|null}`；仅源码位置 |
| `overlay.highlight_component` | `{componentId}` | `{componentId}`；显示目标定位，不修改业务状态 |
| `overlay.set_inspect_mode` | `{enabled,interactionLeaseId?}` | `SetInspectModeResult`，选择结果走事件 |
| `overlay.set_review_mode` | `{enabled,selectionMode?,interactionLeaseId?}` | `SetReviewModeResult`；selectionMode 为 `component` / `region` / `component-or-region` |
| `overlay.set_interaction_control` | `{action:"acquire",clientMutationId,ttlMs?}` 或 `{action:"release",leaseId}` | `SetInteractionControlResult`：acquired / controlled-elsewhere / released / lease-lost；页内宿主使用本地 bridge 维护自身租约 |

合同：[查询与摘要](../../../capabilities/inspection/protocol/src/component/query.ts)、[点位](../../../capabilities/inspection/protocol/src/component/point.ts)、[选择事件](../../../capabilities/inspection/protocol/src/component/overlay.ts)、[租约](../../../capabilities/inspection/protocol/src/component/interaction-control.ts)。

组件分页与[探索读接口](../../../capabilities/inspection/protocol/src/component/exploration.ts)是在最终核对期间加入的源码合同，调用方需确认所选版本已包含它们。`cursor:null` 开始与组件索引代次绑定的分页；省略 cursor 保留原非分页合同，后续使用返回的游标，索引变化后不能拼接成同一棵树。探索 inventory 返回 `{kind,components,boxes:[{componentId,box}],truncated}`，summary 返回 `{kind,componentId,state:string[],events:string[]}`；文字摘要不是完整 Hook 数据或完整时间线。参数 technical 是既有投影条件，不规定设计师采用何种 UI 表达。

### 7.2 状态与公开操作

| method | params | result / 语义 |
| --- | --- | --- |
| `get_component_state` | `{componentId}` | `GetComponentStateResult`：found / not-found / unavailable / error；found 带 snapshot、cacheStatus、adapterErrors |
| `get_component_operations` | `{componentId}` | `GetComponentOperationsResult`：操作目录、revision、providerErrors、截断；可能为空或不可用 |
| `invoke_component_operation` | `{componentId,operationId,discoveryRevision,args,confirmed,initiator?}` | `InvokeComponentOperationResult`：succeeded / rejected / error，附 traceId、invocationId、policy 与 trace |
| `get_recent_operation_traces` | `{componentId?,limit?}` | `GetRecentOperationTracesResult`：有界的近期轨迹；不是任意丢失请求的精确回执查询 |
| `get_adapter_health` | `{kind?,adapterIds?,limit?}` | `GetAdapterHealthResult`：适配器健康、兼容性与失败线索 |

合同：[状态](../../../capabilities/inspection/protocol/src/component/state.ts)、[操作发现](../../../capabilities/inspection/protocol/src/operation/discovery.ts)、[操作执行](../../../capabilities/inspection/protocol/src/operation/invocation.ts)、[轨迹](../../../capabilities/inspection/protocol/src/operation/trace.ts)、[适配器](../../../capabilities/inspection/protocol/src/component/adapter-health.ts)。

独立 `get_global_state` 尚不能作为可调用 RPC 使用。已接入的相关 Store 数据可以随 `get_component_state` 的 `relatedGlobalState` 返回；具体断点见缺口 G01。

### 7.3 视觉事实与比较

| method | params | result / 语义 |
| --- | --- | --- |
| `get_component_box` | `{componentId}` | `GetComponentBoxResult`：几何、可见性与采集时间 |
| `capture_visual_context` | `{componentId,includeChildren?,includeDom?,includeComputedStyle?,includeStyleSources?,maxBoxes?,maxCssProperties?}` | `CaptureVisualContextResult`：viewport、组件/子节点几何、可选 CSS 与来源、snapshotId、时间 |
| `get_computed_style` | `{componentId,properties?,includeCustomProperties?,maxProperties?}` | `GetComputedStyleResult`：有界样式键值 |
| `get_style_sources` | `{componentId,properties?,maxSources?}` | `GetStyleSourcesResult`：inline / class / stylesheet / unknown |
| `get_style_attribution` | `{componentId,properties?,maxSources?}` | `GetStyleAttributionResult`：运行时声明、构建提示、适配器来源及冲突/未解析项 |
| `detect_visual_anomalies` | `{target,detectors?,maxAnomalies?}` | `DetectVisualAnomaliesResult`：异常、置信度、测量、时间与限制 |
| `create_visual_snapshot` | `{target,label?,includeComputedStyle?,includeRelations?,includeAnomalies?,maxBoxes?,maxCssProperties?,maxAnomalies?}` | `CreateVisualSnapshotResult`：可供后续比较的 snapshot 描述，不返回完整内部快照 |
| `compare_visual_snapshot` | `{beforeSnapshotId,afterSnapshotId,maxChanges?}` | `CompareVisualSnapshotsResult`：compared / not-found / incompatible；变化项、计数及限制 |

合同：[组件视觉](../../../capabilities/inspection/protocol/src/visual/component.ts)、[来源归因](../../../capabilities/inspection/protocol/src/visual/style-attribution.ts)、[异常](../../../capabilities/inspection/protocol/src/visual/anomaly.ts)、[快照](../../../capabilities/inspection/protocol/src/visual/snapshot.ts)、[比较](../../../capabilities/inspection/protocol/src/visual/diff.ts)。

视觉 target 目前是 component 或 region；不能把 page target 原样传入所有视觉方法。结构化视觉结果不等于 PNG、完整 DOM 或浏览器录像。来源中的 unknown/unresolved 是有意义的结果，不能补成猜测的文件名。`get_layout_relations` 的独立 RPC 仍缺少调用链，见 G02。

### 7.4 反馈、证据与 Issue

| method | params | result / 语义 |
| --- | --- | --- |
| `get_review_issue_capture_plan` | `{selection,includeScreenshot?}` | `GetReviewIssueCapturePlanResult`：available + plan，或 unavailable；不发起正式采集 |
| `create_review_issue` | `CreateReviewIssueParams` | `CreateReviewIssueResult`：created / existing + Issue，或 not-found / unavailable |
| `get_issues` | `{componentId?,status?,severity?,cursor?,limit?}` | `GetIssuesResult`：摘要列表、可选 nextCursor、截断；不能按 clientMutationId 精确查询 |
| `get_issue_trace` | `{issueId,limit?}` | `GetIssueTraceResult`：Issue、已保存事件、partial、truncated、limitations |
| `get_review_context` | `{issueId}` | `GetReviewContextResult`：面向阅读/交接的投影或不可用原因 |
| `get_issue_screenshot` | `{issueId,referenceId}` | `GetIssueScreenshotResult`：原图片字节及范围，或 not-found / unavailable |
| `get_recent_timeline` | `{componentId?,types?,before?,limit?}` | `GetRecentTimelineResult`：有界浏览器/操作/证据事件；不是全量日志 |
| `resolve_issue` | `{issueId,clientMutationId,expectedRevision,action:"resolve"|"reopen",note?,author?}` | `ResolveIssueResult`：updated / unchanged / not-found / conflict / unavailable |

合同：[创建与处理](../../../capabilities/inspection/protocol/src/issue/commands.ts)、[查询](../../../capabilities/inspection/protocol/src/issue/queries.ts)、[采集计划](../../../capabilities/inspection/protocol/src/review/capture-plan.ts)、[阅读投影](../../../capabilities/inspection/protocol/src/review/context.ts)、[截图](../../../capabilities/inspection/protocol/src/issue/screenshot.ts)、[时间线](../../../capabilities/inspection/protocol/src/issue/timeline.ts)。

创建 Issue 应调用 Server 所组合的 `create_review_issue`；`create_review_issue_capture`、`promote_issue_capture` 是 Server 与 Runtime 间的捕获收据机制。直接取得 Runtime 的捕获结果，不能据此向用户宣称 Server 已留存。

截图 provider 由宿主安装。实际采集可能是浏览器提供的像素，也可能是 DOM 渲染结果，二者质量与限制不同。用户请求整页反馈时的截图可能只有当前可见 viewport；组件截图可能只有组件与 viewport 的交集。图片引用存在、字节可读、持久保存成功也要分别判断。

`referenceImages` 和 `get_issue_reference_image({issueId,referenceId,expectedRevision})` 已在本次核对期间进入公共合同与部分实现；它属于用户参考图，不是 `get_issue_screenshot` 的别名。最终页面调用、Server 留存与重启后读取的接通情况单列在 Q01，设计不能把接口新增直接等同于完整可用。

### 7.5 显式审计与发现提升

| method | params | result / 语义 |
| --- | --- | --- |
| `run_component_audit` | `{componentId,requestId,explicit:true,maxFindings?}` | `RunComponentAuditResult`：completed / existing / conflict / not-found / expired / unavailable |
| `run_page_audit` | `{requestId,explicit:true,maxFindings?}` | `RunPageAuditResult`：页面审计，不虚构组件归属 |
| `get_audit_run` | `{runId,limit?}` | `GetAuditRunResult`：原 run 和有界 findings；读取不重新执行审计 |
| `detect_review_anomalies` | `{componentId,limit?}` | `DetectReviewAnomaliesResult`：可供评审的异常与限制 |
| `promote_issue` | `PromoteIssueParams` | `PromoteIssueResult`：created / existing / not-found / unavailable，保留原 promotion |

合同：[组件审计](../../../capabilities/inspection/protocol/src/review/audit.ts)、[页面审计](../../../capabilities/inspection/protocol/src/review/page-audit.ts)、[发现提升](../../../capabilities/inspection/protocol/src/review/promotion.ts)。提升请求包含 `requestId`、`origin`、`findingId`、可选 `runId`、`taxonomy`、`issueType`、`explicit:true` 和 `requestedAt`；其 scope 由当前调用范围提供，不能伪造原 finding。

组件审计的范围由实际 provider 决定；不能单凭方法名承诺隔离扫描某个组件子树或检查所有设计问题。审计规则严重性 `critical/serious/moderate/minor` 与人工反馈类别 `bug/suggestion/question` 是不同维度。

### 7.6 历史及外部接续

本地保留历史另有 `get_persistent_issue_scopes`、`get_persistent_issues`、`get_persistent_issue_trace`，其 selector 使用 `{retainedSessionId}`；读取资格与原记录 scope 分别返回。见[历史合同](../../../capabilities/inspection/protocol/src/issue/recovery.ts)。它们不是跨任意项目读取接口，也不等于认证服务的持久 Review API。

页内宿主可提供语义导航回调：`onNavigate(intent: PageInspectionNavigationIntent): void`，intent 含 `sessionId`、可选 `componentId`、`issueId` 和 `view:"component"|"review"|"issue"`。目的地重新核对身份；没有回调时不能凭空拼接一个可靠的外部工作台地址。

## 8. 关键数据结构与表达含义

以下为已有类型的选读节选，不是另建一份协议。未展开的类型可以通过链接或公共导出读取；`?` 表示字段可能不存在，`null` 是合同明确提供的“无值”。实际实现不得补充原合同未接受的任意字段。

### 8.1 组件与状态

```ts
interface ComponentSummary {
  id: string;
  locator?: ComponentLocator;
  useSiteId: string;
  displayName: string;
  parentId?: string;
  childCount: number;
  meta?: { name?: string; role?: string; domain?: string; tags?: string[] };
  source?: { file: string; line: number; column?: number };
  flags: ComponentFlags;
  lastSeenAt: number;
}
interface ComponentStateSnapshot {
  componentId: ComponentInstanceId;
  hooks?: NamedHookState[];
  relatedGlobalState?: StateAdapterSnapshot[];
  capturedAt: number;
}
interface NamedHookState {
  index: number;
  name?: string;
  kind?: "useState" | "useReducer" | "useMemo" | "useRef" | "unknown";
  value: SerializedValue;
  source?: SourceLocation;
}
```

`flags` 是可选的 hasState / hasOperations / hasError 等提示，不能代替实际查询结果。`locator` 是跨观察定位线索，仍需在当前快照中唯一匹配，不能直接授予新组件操作权限。没有 Hook 名称时不能按位置猜名称。

`SerializedValue` 可包含普通 JSON 值，也可包含 `{$type:"redacted"}`、`{$type:"circular"}`、`{$type:"undefined"}`、`{$type:"max-depth"}`、`{$type:"truncated",value:"…"}` 等标记。脱敏、不可读取、超出容量和真正的空值需要区分。原声明：[状态](../../../capabilities/inspection/shared/src/contracts/state.ts)、[序列化值](../../../capabilities/inspection/shared/src/contracts/serialized-value.ts)、[locator](../../../capabilities/inspection/shared/src/component-locator.ts)。

### 8.2 目标、反馈与创建回执

```ts
type EvidenceTarget =
  | { type: "component"; componentId: string }
  | { type: "region"; rect: EvidenceRect; componentId?: string };
interface EvidenceRect { x: number; y: number; width: number; height: number }
interface ReviewSelectionEventPayload {
  selectionId: string;
  target: EvidenceTarget | { type: "page"; anchor: string; componentId?: never };
  selectedAt: number;
}
interface IssueAnnotation {
  content: string;
  severity: "bug" | "suggestion" | "question";
  author?: string;
}
interface CreateReviewIssueParams {
  clientMutationId: string;
  selection: ReviewSelectionEventPayload;
  annotation: IssueAnnotation;
  includeScreenshot?: boolean;
  referenceImages?: readonly ReferenceImageDraft[];
}
type CreateReviewIssueResult =
  | { status: "created"; issue: IssueRecord }
  | { status: "existing"; issue: IssueRecord }
  | ({ status: "not-found"; componentId: string } & EvidenceScope)
  | IssueServiceUnavailableResult;
```

文本 `content` 最大 4,096 字符；`author` 最大 256。它表达一份反馈的正文；并没有独立的 Issue 标题输入、富文本结构、@提及或附件 URL 字段。若新设计需要这些能力，应明确提出合同扩展，不能把它们当作既有后端字段。

page anchor 是上下文标记，不是 Project/Document 许可。区域矩形需要保留采集时的坐标条件，滚动或页面变化后不能直接视为当前区域。`existing` 表示识别到原业务提交，而不是建议重新生成 mutation ID 再提交。

### 8.3 证据计划与实际结果

```ts
type IssueEvidenceLane =
  | "state" | "visual" | "screenshot" | "operation"
  | "browser" | "anomaly" | "diff" | "timeline";
interface IssueEvidenceLanePlan {
  intent: "requested" | "not-requested";
  readiness: "ready" | "unavailable" | "unknown";
  semantics: "snapshot" | "recent-terminal-history" | "causal-history" | "derived-history";
  reason?: string;
}
type EvidenceAvailability =
  | {
      status: "captured";
      capturedAt: number;
      references: CapturedEvidenceReference[];
      partial: boolean;
      truncated: boolean;
      limitations: EvidenceLimitation[];
    }
  | { status: "unavailable"; reason: string }
  | { status: "error"; code: string; message: string }
  | { status: "not-requested" };
```

采集计划还有 policyRevision、evaluatedAt、目标信息和有界历史条件。它说明“打算收集什么、现在是否具备条件”；实际结果由 Issue 的 evidence manifest 给出。调用方不能任意设置每个 lane：现有创建参数明确提供的采集选项是 `includeScreenshot`，其余由采集策略决定。设计若需要逐项自定义采集或承诺实时进度百分比，需要额外合同支持。

`captured` 下仍可能 partial/truncated，证据引用也不保证其字节永远可读取。缺少画面应表达为缺少画面；不能用页面缩略占位图代替事实。

### 8.4 Issue、交接摘要与图像

`IssueRecord` 主要包含 `id`、`revision`、`scope`、`type`、`target`、可选 `component` / `annotation` / `auditSource` / `referenceImages`、`evidence`、`resolution`、`createdAt`。resolution 为 open，或 resolved + resolvedAt / resolvedBy? / note?。Issue 的 scope 保留原 projectId/sessionId 和可选 route/url；这些不会随着当前页面变化而改写。

`ReviewContextProjection` 包含 `version:1`、`scope`、`issueId`、`title`、可选 summary/source/taxonomy、`sections:[{key,title,content,truncated?}]`、limitations、generatedAt 和 truncated。这个阅读标题是投影结果，不意味着创建接口另有可编辑的标题字段。读取/复制这份摘要不能声称已经读取未加载的证据。

截图成功返回 `mimeType:"image/png"|"image/webp"`、`base64`、width/height、capturedAt、原 issueId/referenceId/projectId/sessionId，以及可能的 `sampling`。`sampling.kind:"component-viewport-intersection"` 时包含原 componentRect、实际采样 rect 和 viewport；它解释图片只覆盖了组件的哪一部分。

参考图片数据独立定义为：

```ts
interface ReferenceImage {
  readonly id: string;
  readonly role: "user-reference";
  readonly name: string;
  readonly mediaType: "image/png" | "image/jpeg" | "image/webp";
  readonly byteLength: number;
  readonly width: number;
  readonly height: number;
}
interface ReferenceImageDraft extends ReferenceImage { readonly base64: string }
```

核对时的限制是最多 4 张、单张 2 MiB、合计 6 MiB、单边不超过 8,192 像素且每张不超过 16 Mi 像素；使用时取[原始常量](../../../capabilities/inspection/shared/src/contracts/reference-images.ts)。列表和 Issue 保存元数据，字节按需读取。数量限制被定义不意味着所有链路已验证，仍需看 Q01。

### 8.5 操作目录与策略

```ts
interface ComponentOperation {
  id: string;
  componentId: ComponentInstanceId;
  name: string;
  source: "ref" | "class-instance" | "controlled-props" | "adapter" | "ui";
  safety: "read" | "local-state" | "network-read" | "mutation" | "dangerous";
  description?: string;
  parameters?: OperationParameterSchema[];
  sourceLocation?: SourceLocation;
}
interface OperationParameterSchema {
  name: string;
  type: "string" | "number" | "boolean" | "object" | "array" | "unknown";
  required?: boolean;
  description?: string;
}
interface InvokeComponentOperationParams {
  componentId: string;
  operationId: string;
  discoveryRevision: string;
  args: SerializedValue[];
  confirmed: boolean;
  initiator?: "human" | "ai" | "replay";
}
```

参数描述不是完整 JSON Schema，不自带任意深度表单校验或枚举选项。`args` 是位置数组，需要与操作声明对应。`discoveryRevision` 必须来自刚才取得的原目录；目录失效后需重新发现。

| safety | 当前运行时策略 | 用户需要理解的事 |
| --- | --- | --- |
| `read`、`local-state` | 默认允许 | 仍有一个明确的执行动作；local-state 会改变页面状态 |
| `network-read`、`mutation` | 需要明确 confirmed | 调用可能访问网络或产生业务修改 |
| `dangerous`、未分类 | 拒绝 | 不能通过一个通用确认动作绕过 |

执行结果和后续取证分别表达。业务执行成功但 after evidence 失败，不能整体说“没有执行”；丢失回复不能自动重复操作。`initiator:"replay"` 只是归因值，不提供一套录制回放引擎。

## 9. 可选的过程录制与场景接入

2026-10-11 J55更新：本节保留2026-10-06设计调查时点，下面旧服务形状不是当前Page挂载合同。当前Page借用显式`PageRecordingSession`，固定反馈依据用`prepareSubmission`，见[新会话与迁移说明](recording-session.md)；新宿主真实接受由J55独立Task负责。

页内工具可由宿主提供 `connectRecording(): Promise<PageRecordingConnection>`。连接含 `recording:NaturalRecordingService`、`isCurrent():boolean`、可选 `close():void`；`isCurrent` 核对原 Document、参与者与服务代次。只有获得此连接才有记录权限。`captureMarker(signal)` 可提供一次显式标记的原始证据。

服务的准确声明见 [NaturalRecordingService](../../../capabilities/journey/src/contracts/natural-recording.ts)，主要方法如下：

| 方法 | 输入 | 输出与含义 |
| --- | --- | --- |
| `begin` | `NaturalRecordingBegin`：requestId、observedAt、title、actor、scope、limitations | `Promise<Result<NaturalRecordingStart>>`，区分 Run 创建、首条 receipt 与 liveWriter |
| `observe` | `NaturalRecordingInput` + kind:action/navigation、title、detail、evidence? | `Promise<Result<RecordingReceipt>>`，记录观察；不执行业务操作 |
| `mark` | 原 input + title、detail、evidence? | 一个人工标记的 receipt |
| `pause` / `resume` | 原 input + reason | 记录采集边界；暂停期间没有观察保证 |
| `finish` | 原 input + disposition:sealed/interrupted、reason | `NaturalRecordingFinish`，receipt 与 seal 分别反映保存情况 |
| `beginReceipt` | `{requestId}` | 查询原开始结果 |
| `receipt` | `{recording,sequence}` | 查询原记录，不重发观察 |
| `finishReceipt` | `{recording,sequence,requestId}` | 查询原结束的两个保存阶段 |
| `read` | `{recording,revision?}` | 通过原 RunReader 阅读保留结果 |

`NaturalRecordingHandle` 为 `{run,producerId,streamId,executionId,attemptId}`；后续输入都携带原 handle、requestId、连续 sequence 和 ISO 格式 observedAt。`NaturalRecordingEvidence` 含 key、type/typeVersion、mediaType、title、at、可选 capture 来源/开始结束时间/scope，以及 text、base64 或明确 unavailable 的内容。

可选 API 宿主已定义独立 HTTP `POST /page-tools/v1/journey/recording`，协议为 `journey.page-recording/v1`。它不是 Inspection WebSocket method：

```ts
// 开启有范围、有期限的记录连接；全部身份与 credential 由可信宿主提供。
{
  protocol: "journey.page-recording/v1", op: "open", requestId,
  association: {
    projectId, instanceId, runtimeSessionId, documentId, documentGeneration,
    participantId, participantGeneration
  },
  credential, mode: "record" // 或独立的 "read" 权限
}
// 后续请求携带原记录连接身份。
{ protocol: "journey.page-recording/v1", session: { sessionId, generation }, op, input }
```

字段与准入规则见 [Page Recording HTTP 合同](../../api/src/journey/recording/contracts.ts)及[客户端](../../api/src/journey/recording/client.ts)。其客户端选择原 `http://127.0.0.1:<port>` 服务；mode、Origin、有效期、输入大小和当前绑定均受限。设计师不需要让用户填写内部身份或凭据。

录制需要明确区分“正在观察”“已经停止观察但仍在保存”“部分保留”“结果未知”。默认事件摘要不收集输入值、图片或完整 DOM；显式附图可能包含页面可见内容。停止采集不等于已完成保存；暂停后失去原现场不能无条件继续。记录中的操作描述也不证明业务执行成功。

已有场景的执行是另一条能力链。宿主可以供应场景任务、持续状态与结果地址；本文件没有把这些呈现值假装成统一的场景执行 API。要在页内新增选择场景、运行、停止、继续或重跑能力，需要与原执行拥有者分别对接，不能复用 record 凭据执行任务。

## 10. 设计必须能表达的状态和边界

| 情况 | 必须表达的事实 | 可以继续的方向 |
| --- | --- | --- |
| 尚未建立连接 | 暂时没有可调用的服务连接 | 保留可保留的用户输入，等待或显式重新连接 |
| 连接存在但组件未就绪 | 后端可达不等于组件可读 | 区分 starting、unsupported、failed 与已就绪但为空 |
| 当前能力未安装 | 某个 provider 或方法缺失 | 解释影响范围；其他独立能力仍可使用 |
| 交互控制被占用 | 当前不能接管页面选择 | 不抢占他人控制，不把占用当成组件不存在 |
| 对象已变化或卸载 | 原目标不再是有效的当前对象 | 重新确认；旧证据继续作为历史事实 |
| 无匹配结果 | 查询确实完成且为空 | 调整查询或目标；不显示成故障 |
| 证据部分缺失 | 文字或 Issue 可成功，证据可能不全 | 阅读已保存部分及明确缺失原因 |
| 提交或操作结果未知 | 可能已经产生效果 | 保存原输入/身份，查询原结果；不自动重发 |
| Issue 已保存但阅读失败 | 保存与后续阅读是独立结果 | 重试合法读取；不重新创建 Issue |
| revision 冲突 | 他人或另一个动作已更新原对象 | 重新读当前记录，由用户决定下一次动作 |
| 原页面/权限被撤回 | 旧选择、连接与操作资格失效 | 停止依赖原资格的工作，不把迟到结果写入新页面 |
| 录制中断或部分保存 | 仅已观察、已确认保留的前缀可被信任 | 展示中断区间与原结果；不补造未记录过程 |

界面呈现的可达性、键盘操作、焦点归还、读屏语义、触控与小 viewport 可用性都需要纳入设计。工具可能覆盖真实业务内容，因此应让用户能够观察被检查对象、退出工具占用的交互，并继续业务任务。具体空间位置、层级、动效、布局、导航方式和控件形式由设计师决定。

暂时不看工具、停止某项采集、撤销尚未提交的输入、取消等待、退出工具是不同含义。设计应明确各自对用户输入、后台工作和页面交互的影响；不能把“隐藏了工具”自动解释为业务操作已撤销或记录已保存。

## 11. 设计材料应覆盖什么

希望设计师交付能解释以下结果的方案，而不只是一张静态成功态：

1. 用户如何理解工具能做什么、当前针对什么对象，并在业务任务与工具任务间继续工作。
2. 场景 A/B 的完整反馈闭环，以及场景 G 的提交不确定状态。
3. 技术调查能力如何帮助用户回答问题，同时让不需要技术细节的评审者仍可完成反馈。
4. 可选能力接入和未接入时的体验，特别是截图、参考图、审计与录制。
5. 加载、空结果、对象变化、部分证据、拒绝、冲突、未知及恢复的语义。
6. 从页内结果继续阅读或交接时，如何保留对象与证据上下文。

上述内容可以用设计说明、状态示例和原型表达，材料形式由设计师选择。可以重新命名产品概念的用户文案、重新组合信息和动作；工程类型名与 method 名只用于准确对接。

用于设计的示例应包含：重复出现的同名组件、没有源码映射的目标、长反馈、多条截断结果、无截图的已保存 Issue、被拒绝的操作、断线后的未知提交，以及带暂停区间的录制。示例数据应注明是模拟值，不能当作真实运行证据。

## 12. 能力差异与后续协作

设计过程中可以提出能力需求；请把“用户为什么需要、需要哪些输入、希望得到什么结果、失败时应如何理解”说清楚。工程侧再决定复用已有能力、补宿主装配还是扩展公共合同。

特别是独立全局状态读取、独立布局关系读取、精确查询未知提交、参考图端到端留存、截图预览、源码全文、认证页内接入等，不宜仅凭名字推定可用。已发现的问题及边界集中在[能力缺口与问题定位](runtime-ui-capability-gaps.md)，那里记录原因、源码证据、替代路径及关闭问题所需的验证。本文件只将经核对的可用语义交给设计，不以现有 UI 限制新的设计方案。
