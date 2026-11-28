# 用 CLI、SDK 或 HTTP 连接项目

这份指南用于在终端和应用代码中查询、提交或处理项目反馈。只想把反馈入口加到网页时，见[网页接入快速入门](project-quickstart.md#submit)。

在 Workbench 的「设置 → 项目接入」复制完整项目地址。网页、CLI 和 SDK 共用项目令牌。令牌由终端或 Agent 的私有环境提供，不写进网页代码、连接文件或日志。项目地址保留末尾的 `/`。

<a id="cli"></a>
## CLI：安装一次，再连接项目

在 Linux 上用 Bash、curl 和 Node.js 24.21.0 至 24.x。把 `PROJECT_URL` 换成交接信息中的完整项目地址：

```bash
PROJECT_URL='https://feedback.example.com/projects/acme/'
installer="$(curl -fsS "${PROJECT_URL}tools/install-dancingai.sh")" &&
  bash -c "$installer" -- "$PROJECT_URL"
```

默认安装到 `~/.local/bin/dancingai`。重复运行即可更新；安装无需令牌，也不改当前目录或终端启动文件。

让运行环境私下提供 `DANCINGAI_TOKEN`，使用交接项目的令牌。先核对 discovery 中的项目、身份和权限，再执行下一步：

```bash
"$HOME/.local/bin/dancingai" --endpoint "$PROJECT_URL" --token-env DANCINGAI_TOKEN discover
"$HOME/.local/bin/dancingai" --endpoint "$PROJECT_URL" --token-env DANCINGAI_TOKEN feedback list
```

`feedback list` 需要读权限，新项目可返回空列表。选中反馈后，将其原始地址设为 `FEEDBACK_ID`，用 `feedback read -- "$FEEDBACK_ID"` 读取。若返回 401 或项目不一致，请核对项目地址及凭据。若当前终端选择了别的连接文件，请在干净的终端运行以上命令。

下面的进阶示例用 `dancingai` 简写命令（如果 PATH 没有 `~/.local/bin`，用完整路径），并假定已把 `DANCINGAI_ENDPOINT` 设为 `$PROJECT_URL`。

<a id="connection"></a>
### 可选：保存常用项目地址

按项目保存一个连接文件，使用 `dancingai --connection-config ./dancingai.connection.json discover` 明确选择。文件只存地址、ID 和令牌变量名：

```json
{"endpoint":"https://feedback.example.com/projects/acme/","projectId":"acme","tokenEnv":"DANCINGAI_TOKEN"}
```

如需在同一终端重复使用，设 `DANCINGAI_CONNECTION_CONFIG` 为文件路径。已选连接文件时，使用文件的地址；要改用 `--endpoint`，先取消这个变量。

### 提交一次并查询回执

确认项目与提交权限并获得测试写入许可后，设置 `BODY` 并预存原请求，再执行一次提交：

```bash
REQUEST_ID="$(node -p 'crypto.randomUUID()')" &&
node -e 'const [requestId, body] = process.argv.slice(1); console.log(JSON.stringify({requestId, body, contextRefs: []}))' \
  "$REQUEST_ID" "$BODY" > "${REQUEST_ID}.request.json" &&
{
  if ! dancingai feedback create --request-id "$REQUEST_ID" --body="$BODY"; then
    printf 'Submission failed or could not be confirmed. Looking up the original request.\n' >&2
  fi
  dancingai feedback request -- "$REQUEST_ID"
}
```

`feedback create` 省略 Context 引用时默认使用空数组，也可用 `--input "@${REQUEST_ID}.request.json"` 提交保存的原输入。查得 `found` 且原结果为 `saved` 时，在同一项目的 Workbench「反馈 → 独立评论」打开该条，核对正文和「复制反馈链接」里的反馈地址是否与回执的 `feedbackId` 一致。结果不明时用同一请求 ID 查询。

<a id="sdk"></a>
## SDK：在 Node 脚本内调用

Node 应用只安装客户端依赖 `@dancingai/sdk`，连到已有项目。该包尚未在 npm 公共注册表发布。试用时，将 `PROJECT_URL` 设为交接信息中的完整项目地址，在应用目录执行：

```bash
curl -fsS -o dancingai-sdk-preview.tgz "${PROJECT_URL}tools/dancingai-sdk-preview.tgz" &&
  npm install ./dancingai-sdk-preview.tgz
```

保留同一个安装包供重装。应用从包名导入，令牌从私有环境读取：

```js
import {openProjectClient} from '@dancingai/sdk';

const client = await openProjectClient({
  endpoint: 'https://feedback.example.com/projects/acme/',
  token: process.env.DANCINGAI_TOKEN,
});
console.log(await client.listFeedback({}));
```

处理报告使用 `client.observeDecision({feedback: feedbackId})` 读取原始依据；检查 `ok`、保留整个 `value`，按 [处理报告流程](#manage) 保存包含原 `requestId` 和 `basis` 的请求。只选一个客户端发送该请求：SDK 用 `client.reportHandling(reportRequest)`，核对用 `client.lookupRequest({requestId: reportRequest.requestId})`。处理步骤、部分效果与恢复规则在各入口相同。

<a id="http"></a>
## HTTP / curl：连接排障

将 `DANCINGAI_ENDPOINT` 设为 Workbench 中的完整项目地址，用同一项目的令牌运行：

```bash
export DANCINGAI_ENDPOINT='https://feedback.example.com/team/projects/acme/'
printf 'Authorization: Bearer %s\n' "$DANCINGAI_TOKEN" | \
  curl --fail-with-body --silent --show-error -H @- \
  -H 'Content-Type: application/json' --data-binary '{}' \
  "${DANCINGAI_ENDPOINT}api/v1/feedback-service/discovery"
```



继续阅读 [curl 工作流](feedback-workflow.md)，其中包含身份头、会话及评论读取、下载材料、回复和审查。精确字段见 [HTTP 参考](../api/feedback.md)、[操作索引](../api/feedback-operations.md)及 [OpenAPI](../api/feedback.openapi.json)。

<a id="reconnect"></a>
## 丢失令牌或轮换后重连

在项目设置中轮换项目令牌。旧令牌和浏览器会话失效，项目地址和网页入口保留。网页用户在「反馈连接」用新令牌重连；CLI、SDK、Agent 及源码发布 CI 更新私有 `DANCINGAI_TOKEN`。

遇到 401，检查项目地址和凭据是否匹配、是否已轮换；跨源连接失败时也检查实际 origin 和页面 CSP。重连后，用原请求 ID 查看未确认的提交，勿因断线或令牌失效而重复发送。

<a id="manage"></a>
## 处理报告：观察依据并核对原请求

下例使用已配置连接的 `dancingai`、Bash 和 jq 1.6+。保存 discovery、列表、原评论和 basis。先确认 discovery 的项目和 actor 正确，并从列表选定一条实际需要处理的 Annotation。若任务只要求读取，在报告步骤前停止。

```bash
umask 077
RUN_DIR="$(mktemp -d)"
printf 'Evidence: %s\n' "$RUN_DIR"
EXPECTED_ENDPOINT="${DANCINGAI_ENDPOINT:?Set the full project URL}" &&
dancingai discover > "$RUN_DIR/discovery.json" &&
jq -e --arg endpoint "$EXPECTED_ENDPOINT" \
  '.protocol == "feedback-service/v5" and .endpoint == $endpoint
   and .project.capabilities.read and .project.capabilities.handling' \
  "$RUN_DIR/discovery.json" &&
jq '{server, actor, project}' "$RUN_DIR/discovery.json" &&
dancingai feedback list > "$RUN_DIR/list.json" &&
jq '{complete, items: [.items[] | {address, schema, status, title}]}' "$RUN_DIR/list.json"
```

确认列表及目标后，设置 `ITEM` 为列表中所选 Annotation 的零起始下标。如果已持有准确 ID，也可以用 `dancingai feedback observe --feedback "$FEEDBACK_ID"`。下例通过 JSON 文件传递原地址，以保留空白等字符。

```bash
ITEM=0  # 修改为已确认条目的下标
jq -e --argjson item "$ITEM" \
  '.items[$item] | select(.schema == "feedback-annotation") | {feedbackId: .address}' \
  "$RUN_DIR/list.json" > "$RUN_DIR/read.request.json" &&
dancingai --input "@$RUN_DIR/read.request.json" feedback read > "$RUN_DIR/feedback.json" &&
jq '{feedbackId, record, discussion, attachments}' "$RUN_DIR/feedback.json" &&
jq '{feedback: .feedbackId}' "$RUN_DIR/read.request.json" > "$RUN_DIR/observe.request.json" &&
dancingai --input "@$RUN_DIR/observe.request.json" feedback observe > "$RUN_DIR/observe.json" &&
jq -e '.ok == true' "$RUN_DIR/observe.json" &&
jq '.value' "$RUN_DIR/observe.json"
```

仔细阅读原评论、讨论和实际材料。用 [curl 工作流](feedback-workflow.md) 获取截图、文件、Context 或保留的源码证据；记录不可用材料与覆盖缺口。Basis 包含服务观察到的原意见和材料证据；它不携带附件字节。完成和验证实际工作后，若原意见或证据已变化，先重新阅读和观察。把真实改动、验证结果、证据引用和限制写入 `$RUN_DIR/report.md`。

```bash
test ! -e "$RUN_DIR/report.request.json" &&
REQUEST_ID="$(node -p 'crypto.randomUUID()')" &&
jq -e --arg requestId "$REQUEST_ID" --rawfile explanation "$RUN_DIR/report.md" \
  'select(.ok == true) | {requestId: $requestId, basis: .value,
    author: "Agent", explanation: $explanation}' \
  "$RUN_DIR/observe.json" > "$RUN_DIR/report.request.json" &&
dancingai --input "@$RUN_DIR/report.request.json" feedback report \
  > "$RUN_DIR/report.json" 2> "$RUN_DIR/report.stderr"
```

保留这些文件。报告与状态是两个独立效果。写入返回后，核对两项效果并读回原评论：

```bash
jq -e '.state == "returned" and .result.ok == true
  and (.result.steps | length == 2 and all(.effect == "saved"))' "$RUN_DIR/report.json" &&
dancingai --input "@$RUN_DIR/read.request.json" feedback read > "$RUN_DIR/feedback-after.json" &&
jq -e '.record.state == "valid" and .record.record.metadata.status == "addressed"' "$RUN_DIR/feedback-after.json"
```

`addressed` 表示已处理待审查。只保存报告或状态效果不明时，将实际结果留在交接中。

写入成功或结果不明时，都可以用原 `requestId` 查询。同一个项目、服务和认证 actor 才能核对这次写入：

```bash
REQUEST_ID="$(jq -er '.requestId' "$RUN_DIR/report.request.json")"
dancingai feedback request -- "$REQUEST_ID" > "$RUN_DIR/lookup.json"
jq . "$RUN_DIR/lookup.json"
```

若 `state: "found"`，检查 `result` 中记录的各步效果。`not-found`、`unknown` 或部分结果都不授权重发。交接时保留原评论身份、未改动的依据、原请求 JSON、回执及已确认/未知效果。

如果还要从反馈定位到源码，参阅[源码位置与私有 Source Map](source-maps.md)：有原始位置时可直接显示；只有生成坐标时，用同项目的令牌发布同版 map。普通 React / HTML 页面即使没有坐标，也可以提交现场材料。
