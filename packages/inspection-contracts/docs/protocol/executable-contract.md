# Executable Inspection contract

`@dancingai/protocol` 的 `inspectionContract` 是现行公开 RPC 的可执行契约。它包含所有 Runtime 查询、操作、视觉、Review、Issue、Network、持久历史以及认证/管理/资产操作；不是单个 snapshot 示例。`src/schema/` 原生 Zod 定义值，`src/contract/wire.ts` 定义原生 JSON/预算/错误/请求/响应/事件 envelope，原公开类型从 schema 推导；`RpcMethodContractMap`、`RpcMethodParams<M>`、`RpcMethodResult<M>` 和官方 `InspectionClient` 从 router 推导。

`RPC_METHODS` 保留唯一 wire identity 与公共属性名；契约使用这些身份作为计算键。`INSPECTION_CONTRACT_METHODS` 从 router 得出已实现集合。`get_global_state`、`get_layout_relations` 是原有保留身份，列于 `INSPECTION_RESERVED_METHODS`；catalog 收录不代表实现、授权或 Runtime advertisement。

`get_component_inventory_observation` 是独立选用的v1时间观察入口，输入为 `{sessionId, params: {observationId, technical?}}`；结果以同observationId相关，并保留完整 `association-before-geometry/v1` envelope。它嵌用原inventory而不替换 `get_component_exploration`。provider/Client/dispatch/schema/显式consumer全部就绪才能广告 `component-inventory-observation-v1`；工具暴露或schema投影本身不代表运行可用。候选坐标不授权current高亮、Hook、operation或截图。精确有限字段、时钟、outcome和coverage见[wire合同](wire-contracts.md#inventory-candidate-observation-v1)。

## 调用和授权

Runtime 目标操作接收 `{sessionId, params}`。Server/auth 操作接收 `{params}`，不接受伪造的目标 session。`server.ping` / `server.list_sessions` 接收 `{}`；`get_runtime_info` 接收 `{sessionId}`。这三项的原始 wire 请求始终省略 `params`，公开 schema 不包含不可投影的 `undefined` JSON 字段。

专业 Runtime、原 WS relay 和宿主入场授权继续执行原职责。`@dancingai/inspection-client-transport` 提供：

```ts
import {createInspectionClient, createInspectionCaller} from '@dancingai/inspection-client-transport';
const wsClient = createInspectionClient(transport, {
  resultContext: request => ({projectId: admittedProjectId}),
});
const localClient = createInspectionCaller(admittedProvider, {
  resultContext: request => ({projectId: admittedProjectId}),
});
await wsClient.get_page_snapshot({sessionId, params: {limit: 50}});
await localClient['server.list_sessions']({});
```

以上两种 caller 借用原有请求端口，不开 listener、不拥有底层资源、不自动重放写入。宿主必须先授予实际 project/session 权限。Native authenticated WS 从请求前的可信 connection snapshot 捕获 binding；本地/旧 loopback 宿主经 `resultContext` 注入已选定 project。资产读取还要求此前授权读取的 `asset` 描述。Context 不得由结果反推，否则 scope 校验失去意义。

`createInspectionCaller` 使用官方 `implement/createRouterClient`，WS 调用使用官方 `createORPCClient` 的薄 ClientLink。两者都在返回前执行结构与原始 request-specific correlation。错误响应保留明确拒绝；中断或无效 receipt 发生于可能有副作用的请求时抛 `OUTCOME_UNKNOWN`，包含 `data.originalRequest`，不重放。认证请求的 ticket 不复制到 unknown 的公开数据。

## 校验与事件

`is*` 公共值 guards 是 native schema 投影；原有限范围、唯一性、规范 ID、策略一致性等保留为 schema refinements 的 `check*Constraints`。描述符先验检查在 schema 复制对象前拒绝 getters/隐藏属性。结果与请求、可信 project/session、operation trace、原资产的关联是单独的可执行约束，由对应操作声明并由 caller 调用；它不能完整表示成 JSON Schema。每个操作的 `projectionNotes` 明确这些约束，元信息不授予权限。

`inspectionEventSchemas` / `inspectionEventSchema` 覆盖 `runtime.presence`、`runtime.cancel_request`、`component_selected`、`review_selection`。`subscribeInspectionEvents` 产生派生的 `InspectionEvent`；原 transport 仍拥有 authenticated target、队列界限、request ID、取消和终止清理。未知事件继续是原 transport 的开放 envelope；不会伪装成上述 typed event。

## 工具投影

共享 `@dancingai/service-contract` 从 router 派生操作/JSON Schema/CLI。Runtime 既有 info/snapshot/search/state/operations/traces/invoke 命令名与 session/component 位置参数直接写在操作 metadata；跨 authenticated/loopback profile 的 `runtime sessions` 数组投影由 API 的 `portable.runtime.listSessions` 保留，两个 native session list 操作保持其原 envelope 和默认命令；`inputField: params` 保留既有 flat JSON 输入。Native literal-dot 键是完整 path segment，如 `['inspection', 'server.list_sessions']`，不能再以 `.` 拆分。握手/注册操作的 CLI 暴露显式关闭；其契约仍存在。

固定历史资料与原服务 wire 没有换身份。本次契约升级不改变 protocol version，不增加并行旧/新写运行时。集中执行证据与待执行回归归[实施 Task](../../../../products/.controller/inspection-contract-upgrade/tasks/inspection.md)，不以静态通过代替真实运行验证。

## Scoped inventory reads

`get_cancellable_component_inventory` and `cancel_component_inventory` are
Server-owned read operations with required target session and `runtime:inspect`
permission. They are additive; they do not replace an existing method or advertise
a Runtime capability. The [wire contract](wire-contracts.md#caller-scoped-inventory-cancellation)
owns exact bounds, same-caller correlation, mixed-version refusal and the
intent/settlement distinction. Consumers may call these native operations directly
with their own never-reused request key; the official browser port instead accepts
`DevtoolsRequestOptions.signal` on an original strict inventory request and owns
that correlation. Automatic retries, fallback and operation cancellation are absent.
