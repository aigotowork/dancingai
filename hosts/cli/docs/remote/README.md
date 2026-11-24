# dancingai

通过共同 API Client 访问 Feedback、持久 Context 和在线 Runtime。命令、输入 schema 与帮助来自 `@dancingai/api/contract`，由 `@dancingai/cli`执行；`@dancingai/api/sdk/node` 按配置选择同进程 caller 或远端 Client。命令处理不启动服务或直读数据库。

## 安装与连接

统一应用由根 workspace 安装和构建，不再独立安装 remote-cli：

```sh
pnpm install --frozen-lockfile
pnpm build:hosts cli
pnpm cli --help
```

本地文件和原历史命令也由同一应用提供，见[统一入口](../../README.md)。`dancingai` 和 `dancingai service` 使用相同合同命令实现。连接使用显式地址、`DANCINGAI_ENDPOINT` / `DANCINGAI_ORIGIN` 或连接配置。凭据使用 `DANCINGAI_TOKEN`、连接配置或 `--token-env NAME`。旧 `FEEDBACK_ENDPOINT` / `FEEDBACK_TOKEN` 不再自动读取；若调用方仍用旧凭据变量名，可显式传 `--token-env FEEDBACK_TOKEN`。

## 当前反馈 watch

当 API 契约提供 `portable.feedback.observeCurrent` 时，`feedback watch` 按有限页重复读取当前待办，并将每页作为一行 JSON 写入 stdout。页的 `serverId`、`spaceId`、`binding`、`coverage`、`roundEnd` 和 continuation 保留原观察合同；等待 stdout 写入完成后才读取下一页。它只表示已输出，不表示本地持久接收或 Agent 已处理。

自有脚本、bot 或插件可直接消费这些页并按自己的规则派发给自己管理的 Agent。[外部 bot 示例](../../examples/feedback-watch-bot/README.md)提供 SDK 与 CLI JSONL 两个可执行入口、真实详情读取和调用方 HTTP dispatch port；不需要内部 Agents Host、Team 或 codex-exec。持久去重和未知派发的原 key 恢复由自己的派发系统负责。

```sh
dancingai --origin https://central.example --space review --input '{"selection":{"statuses":["open"]}}' feedback watch
```

`--interval-ms`（默认 2000）、`--backoff-max-ms`（默认 30000）和 `--jitter`（默认 0.2）也可由 `DANCINGAI_WATCH_INTERVAL_MS`、`DANCINGAI_WATCH_BACKOFF_MAX_MS`、`DANCINGAI_WATCH_JITTER` 设置。SIGINT 取消实际观察并等待连接关闭；管道关闭返回 141。reset 会从新轮次开始，权限/身份错误停止；重复、断线恢复和本地分派由显式 receiver 负责。

单次有界读取使用 `feedback current`，输入可包含 `selection`、`continuation` 和 `limits`。watch 初次包含已有当前待办，轮次内按页立即继续，整轮结束后等待空闲间隔；它会重复输出仍符合条件的记录，不自行去重。`roundEnd:true` 只表示本轮遍历结束；coverage 不完整时不能宣称已无待办。两次读取间创建又删除的记录、未观察到的退出后重新进入相同输入可能不可辨识；打印流不提供历史事件重放。

watch 控制参数采用默认值 < 对应 ENV < 显式 CLI 的顺序，不使用配置文件；业务选择和页预算来自原生观察输入。读取/输出错误为 1，主动中断为 130，闭管为 141，关闭失败为 3。SIGINT 等待已入队 stdout 写入完成；输出流必须最终排空或关闭。

当前观察需要宿主显式授予所选 Feedback owner 的完整 population 权限，包含 source 级 coverage、诊断和位置等证据；普通 space 访问或逐条记录权限不足以授权这些结果。授权 generation 改变会令旧 continuation reset；撤权后停止观察。

## Durable receiver

需要本地恢复、去重和 Agent 分派时使用显式 receiver。它需要一个单独的绝对状态目录、工作区、Feedback endpoint/space、状态选择和目标 Agent 身份；CLI 不从提示词推断这些值，也不自动选择 Agent。程序化宿主可通过 `runCli(argv,{openReceiver})` 注入 Agents Requests adapter，receiver 会在每个页和每次原操作前重新校验权限。

普通可执行入口按 `receiver.json` 的 `agent` 配置惰性打开公共 Agents Requests 适配器。所选 endpoint、dataIdentity、访问模式、target 与 workspace 必须明确；目标凭据通过配置指定的 ENV 变量读取。导入 CLI、帮助和 catalog 不加载该适配器或打开进度库。配置字段由[receiver 原生用法](src/receiver/README.md)维护。

将下例中的服务/actor/space、Agents 实例与已存在的 Team/role、工作区和状态目录替换为实际选择。普通命令首批支持可经公共配置证实 workspace 的 Team role；任意 Session 的工作区尚不能从原公共观察中确认，因此会明确拒绝。

```json
{
  "endpoint": "https://central.example/team/tools/inspect/",
  "serverId": "selected-feedback-instance",
  "actorId": "selected-feedback-actor",
  "spaceId": "review",
  "statuses": ["open"],
  "ruleId": "review-open",
  "author": "local-receiver",
  "workspace": "/absolute/selected-workspace",
  "stateDirectory": "/absolute/receiver-progress",
  "target": {"kind": "team-id", "teamId": "selected-team", "roleKey": "selected-role"},
  "agent": {
    "kind": "agents-requests",
    "endpoint": "http://127.0.0.1:6220",
    "dataIdentity": "selected-agents-data-identity",
    "access": {"mode": "operator-local"}
  }
}
```

```sh
dancingai --receiver-config @receiver.json feedback receive --once
```

receiver 配置不包含 token。`--once` 最多接收一个有限页；省略时持续短轮询。`--process` 每轮先处理持久工作，再拉取并处理新接纳的页。容量已满时 stderr 输出 `RECEIVER_FULL`，不确认未入库的页；持续模式按间隔继续处理和重试，单次模式返回 1。stdout 是 receiver 观察结果，真正的持久接收由独立状态库确认；dispatch、result、report 的 unknown 保留原请求身份，不能因超时自动重派。

开始处理时使用 `feedback receive --process`；省略 `--process` 仅持久接纳。轮询间隔由 `--interval-ms` 或 `DANCINGAI_RECEIVER_INTERVAL_MS` 指定，默认 2000ms，不持久写入连接配置。Agent 的 token 模式明确配置 `access:{"mode":"operator-token","tokenEnv":"SELECTED_AGENTS_TOKEN"}`；Feedback 凭据继续使用原 `--token-env` / `DANCINGAI_TOKEN`，两者相互独立。

## Feedback 与 Resources

每个输入可加 `spaceId`；它必须属于 discovery，且与 `--space` 一致。ID 可作为位置参数或同名 JSON 字段传入。

| 命令 | JSON 输入（除 spaceId） | 结果 |
| --- | --- | --- |
| `feedback list` | 可选 `filter:{status?,limit?}`，limit 1–500 | summaries 与 complete |
| `feedback read ID` | `feedbackId` | 原记录、discussion replies、attachments |
| `feedback create` | `requestId,body,contextRefs,attachments`；可选 `title,target,author` | saved/refused/unknown |
| `feedback reply ID` | `feedbackId,requestId,body`；可选 `attachments,author` | 原回复结果 |
| `feedback status ID` | `feedbackId,requestId,status` | 原状态写入结果 |
| `feedback resources ID` | `feedbackId` | 原 attachments manifest，保留 complete/error |
| `feedback attachment ID` | `feedbackId,resourceId` | name、mediaType、bytesBase64 |
| `feedback request ID` | `requestId` | 原请求回执 lookup |

```sh
dancingai --origin https://central.example --input @draft.json feedback create
dancingai --origin https://central.example --input '{"requestId":"reply-001","body":"已确认"}' feedback reply FEEDBACK_ID
dancingai --origin https://central.example --input '{"requestId":"status-001","status":"resolved"}' feedback status FEEDBACK_ID
dancingai --origin https://central.example feedback resources FEEDBACK_ID
dancingai --origin https://central.example --input '{"resourceId":"RESOURCE_ID"}' feedback attachment FEEDBACK_ID
```

`draft.json` 示例：

```json
{
  "requestId": "feedback-001",
  "body": "按钮文案需要说明",
  "contextRefs": [],
  "attachmentRefs": [{"resourceId":"UPLOADED_RESOURCE_ID"}]
}
```

Context 引用使用 `contextRefs:[{markerId:1,reference:CONTEXT_REFERENCE}]`；保留原 `reference` 的 resourceAddress 与 summary。附带材料时先通过[上传接口](../../../../docs/guides/feedback-workflow.md#5-执行工作并回复结果附上自己的材料)上传原文件，再在 `attachmentRefs` 传入已确认的资源 ID。附件下载使用 manifest 返回的 canonical `resourceId`，不要把文件式原始 `ref` 当作 ID。读取回复自身的资源时，使用 discussion 返回的原 response address 作为反馈 ID。[原 Feedback 合同](../api/docs/feedback-service.md)维护完整范围、预算与恢复语义。

## 持久 Context

Lane 为 `summary`（默认）、`snapshot`、`structure`、`source`、`state`、`visual`。读取已保留材料不会重新采集页面；source 是原 source-location 元数据。

| 命令 | JSON 输入 | 作用 |
| --- | --- | --- |
| `context list` | 可选 `spaceId,limit`，limit 1–100 | 指定 Feedback space 的已保存 Context references |
| `context read ADDRESS` | `resourceAddress`；可选 `spaceId,lane` | 经该 space 准入的 lane |
| `context retained-read ADDRESS` | `resourceAddress`；可选 `lane` | Context 服务的直接 lane 读取 |
| `context import` | `{capture:CONTEXT_CAPTURE}` | 原 Context import 与 readUrl |
| `context image ADDRESS INDEX` | 或 `{resourceAddress,index}` | 指定图片的 mediaType、bytesBase64；index 从 0 开始 |

```sh
dancingai --origin https://central.example context list
dancingai --origin https://central.example --input '{"lane":"state"}' context read RESOURCE_ADDRESS
dancingai --origin https://central.example --input @capture.json context import
dancingai --origin https://central.example context image RESOURCE_ADDRESS 0
```

capture 形状由公开 [Inspection Context](../../capabilities/inspection/context/README.md)维护；输入文件包含外层 `{capture:...}`。[原 Context API](../api/docs/context.md)维护 lane 与 import 语义。

## 在线 Runtime

所有操作使用当前 discovery 的 session；组件 ID 来自 snapshot/search。JSON 也可传 `sessionId` 与 `componentId`。其他字段直接消费 canonical Protocol guards，不接受任意 RPC 名。

| 命令 | 附加 JSON 字段 |
| --- | --- |
| `runtime sessions` | 无 |
| `runtime info SESSION` | 无 |
| `runtime snapshot SESSION` | 可选 `depth:1,limit,cursor` |
| `runtime search SESSION` | 可选 `text,hasState,hasOperations,hasVisualWarning,limit,cursor` |
| `runtime state SESSION COMPONENT` | 无 |
| `runtime operations SESSION COMPONENT` | 无 |
| `runtime traces SESSION [COMPONENT]` | 可选 `limit` |
| `runtime invoke SESSION COMPONENT` | 必需 `operationId,discoveryRevision,args,confirmed`；可选 `initiator` |

```sh
dancingai --origin https://central.example runtime sessions
dancingai --origin https://central.example runtime snapshot SESSION_ID
dancingai --origin https://central.example runtime state SESSION_ID COMPONENT_ID
dancingai --origin https://central.example runtime operations SESSION_ID COMPONENT_ID
dancingai --origin https://central.example --input @invocation.json runtime invoke SESSION_ID COMPONENT_ID
```

`invocation.json` 使用刚刚发现的 operation ID 和 revision：

```json
{"operationId":"OPERATION_ID","discoveryRevision":"DISCOVERED_REVISION","args":[],"confirmed":false}
```

Runtime 仍决定操作是否可用、是否需要确认及其效果。组件 state 可包含 canonical related global state；本 CLI 没有独立 `get_global_state` 命令。组件分页只传递 Protocol 的 cursor，不合并成另一份状态。

`runtime sessions` 保留 `RuntimeSession[]` JSON 数组输出。契约中的 `portable.runtime.listSessions` 拥有该命令，API 按明确连接与准入选择本地/认证会话；原生 Inspection 操作保留各自 wire method、结果 envelope 和生成命令，不改变其语义。

## 认证与未知结果

HTTP Feedback/Context token 与 native Inspection credential 独立。`access.mode:'public'` 无需 HTTP token；`access.mode:'token'` 使用服务 token。未配置独立 serviceAccess 的原生认证绑定仍要求项目 credential 作为 HTTP bearer；如同一 credential 获准两种访问，需显式分别配置两个变量。

Authenticated Runtime 支持 discovery v2 的 `durable-v1`，通过原 ticket/WS handshake 连接。必须提供单独获准的 native credential、准确非空 Origin，多个项目映射时还要 `--space`。该 Origin 必须已经由服务器批准；它不从 HTTP token 推导。查询需要 `runtime:inspect`，调用需要 `runtime:operate`；当前 editor/viewer preset 不含 operate，服务端仍执行权限与操作策略。CLI 不提供凭据、项目或 Origin 的管理/注册。

原公开 browser transport 不支持 native Origin-null ticket 模式，本 CLI 沿用这一限制。也未实现任意自定义 cookie、代理专用 WS 登录或其他认证握手。SDK 为 Node 入口，认证 socket 使用现有 `ws` 依赖发送明确批准的 Origin。

普通 loopback 开发宿主允许原策略下的 Feedback CLI 与 Context GET；Context POST 仍要求原页面 Origin，CLI 不伪造浏览器 Origin。具有独立 HTTP 服务授权的中央绑定可接受 Node Context import。

所有写入只发送一次。Feedback 丢失结果时返回 `{state:'unknown',originalRequest}`，用同一 server/space 的 `feedback request REQUEST_ID` 查询原回执；`not-found` 也不授权重发。Context 失败保留原输入，可能已有部分资源；不要重放。Runtime 调用丢失/超时或结果不可信时返回 unknown 与原 session/params，不能据此重发。

`catalog` 输出由共同 oRPC/Zod router 派生的 CLI descriptors，包括原生 Feedback 全部操作、Context、Inspection 和原 portable 命令，字段/帮助来自同一契约 metadata。原 Runtime 扁平 JSON 按 metadata 包装为 `{sessionId,params}`，位置参数保留原顺序。目录不授予权限；以 discovery、当前 session 与 operation advertisement 为准。

## 完整 Feedback 与本地接入

完整原生服务使用 `feedback records`、`annotations`、`discussion`、`reviews`、`directory`、`materials`、`resources`、`sharing`、`shareResponses`、`importing`、`decisions`、`paths` 命名空间。`COMMAND --help` 给出当前 schema 字段选项；原 portable `feedback create/read/list/reply/status/...` 保留 server/space/request 身份。

```sh
dancingai --connection local --connection-config @connection.json feedback records read --address notes/note.md
dancingai --connection remote --origin https://central.example --project PROJECT feedback records read --address notes/note.md
```

两条命令使用同一实现；`dancingai service` 复用相同命令宿主。`dancingai file` 的输入/文本适配也可选择 remote，详见[当前反馈命令](../current-files.md)。

## 检查

`pnpm build:hosts cli && pnpm --filter @dancingai/cli-host test:remote` 验证命令与离线输入。实际临时 File Feedback、Context、Inspection relay、TLS/WSS 和 CLI subprocess 集成在 [API remote tests](../../../../packages/api/test/remote.test.mjs)。这些测试不访问部署服务或用户数据。
