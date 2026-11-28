# 用 curl 读取、处理和回复 Feedback

适用场景：用户在页面选择上下文并发送反馈后，Agent 通过 HTTP 读取会话、逐条处理评论、下载截图或文件、提交自己的材料与结果，再把评论推进到待审查。审查者可以继续确认关闭或重新打开。

本文使用 **Portable Feedback HTTP API（`feedback-service/v5`）**。请求是普通 JSON POST，可以直接用 curl；不需要浏览器、WebSocket 或 SDK。页面内尚未发送的 Notes 草稿，先按[页面采集与反馈指南](../../packages/page/docs/agents/capturing-images.md)保存并发送。仅有 Inspection Runtime `sessionId` 或旧 Issue ID 时，需要由原 Inspection 接口读取或完成持久化交接；不能将它们当作这里的 `conversationId` / `feedbackId`。

本文是操作配方。字段和操作的唯一可执行契约是 [Feedback service schema](../../packages/api/src/feedback-service/schema.ts)，完整机器定义见 [OpenAPI](../api/feedback.openapi.json) 和 [JSON Schema](../../packages/api/protocol/feedback-service-schema.json)。模型解释见[统一反馈模型](../../.docs/designs/unified-feedback.md)，宿主配置与授权见 [Feedback service](../../packages/api/docs/feedback-service.md)。

## 1. 对象、身份和操作选择

这里的独立评论叫 **Annotation**。一个主题会话可以包含多条 Annotation，每条都能独立处理；补充说明和 Agent 回答是 **Response**。

| 对象 | 读取后关注的字段 | 意义 |
| --- | --- | --- |
| Conversation / Review | `review.address`、`review.content`、`review.metadata.members` | 主题及有序成员；身份是 `conversationId`。`members` 是原生引用，实际读取用返回的成员证据 |
| Annotation | `record.address`、`record.content`、`record.metadata` | 独立意见；HTTP 参数 `feedbackId` 指向它，拥有自己的状态、目标和资源 |
| Response | `record.address`、`content`、`metadata.reply_to`、`thread`、`outputs` | 补充或回复；保存时返回 `responseId`。它的材料归它自己所有 |
| Resource | `resourceId`、`name`、`mediaType`、下载结果 `bytesBase64` | 截图、文件等材料；先通过 owner 的资源列表取得身份，再下载 |
| ContextReference | `resourceAddress`、`summary` | 保留的页面现场，按 lane 读取；链接上的 `markerId` 只在这条评论或回复内标识引用 |
| DecisionBasis | `feedback`、`processing?`、`materials`、`coverage` | 处理或审查所依据的原始观察；由服务返回，完整保留后回传 |
| Request / receipt | `requestId`、`originalRequest`、`state`、`steps` | 一次写操作及效果观察；用于核对超时、部分成功和重启后的原请求 |

| 任务 | 使用操作 |
| --- | --- |
| 发现服务、身份和权限 | `discovery` |
| 找到主题、读取有序评论 | `conversations` → `conversation` |
| 读一条评论或回复、讨论和材料目录 | `feedback`；仅材料目录用 `resources` |
| 下载某个 owner 的材料字节 | `attachments` |
| 读取保留现场 | `context`；发现同一 space 的保留现场用 `contexts` |
| 补充说明、进度或处理结果，携带新材料 | `reply` |
| 提交正式处理报告，尝试推进到待审查 | `observe-decision` → `report-handling` |
| 审查后确认或重新打开 | `observe-decision` → `decide-handling` |
| 只改状态 | `status`，不产生处理或审查事实 |
| 追加新的、需要独立处理的意见 | `submit`，传已有 `conversationId` |
| 不确定一次写请求是否成功 | `request`，查询原 `requestId` |

需要从页面或任务交接获得：**项目 endpoint、projectId，以及 conversationId 或 Annotation 的 feedbackId**。ID 必须属于同一服务和项目；缺少目标时先发现并列出供选择，不能猜测一个路径。`clientId`、Runtime `sessionId`、草稿 ID、`markerId` 都不是持久评论身份。

## 2. 准备 HTTP 调用并发现能力

从应用根目录运行。按[项目快速入门](project-quickstart.md#connection)准备共享的 `dancingai.connection.json`，并由宿主提供所需的 `DANCINGAI_TOKEN`。以下命令在同一个 **Bash** 会话依次执行，依赖 curl ≥ 7.76（支持 `--fail-with-body`）、jq ≥ 1.6、Python 3 和 `base64`。示例将请求、响应正文、响应头和 HTTP 状态分别保留在一个本次任务目录；写入前就保存完整请求，不配置自动重试。

```bash
set -euo pipefail
set +x
umask 077

DANCINGAI_ENDPOINT="$(jq -er '.endpoint' dancingai.connection.json)"
RUN_DIR="$(mktemp -d "${TMPDIR:-/tmp}/feedback-agent.XXXXXX")"
TASK_DIR="$RUN_DIR"
API="${DANCINGAI_ENDPOINT}api/v1/feedback-service"
auth_headers() {
  if [[ -n "${DANCINGAI_TOKEN:-}" ]]; then
    printf 'Authorization: Bearer %s\n' "$DANCINGAI_TOKEN"
  fi
}

curl --silent --show-error --fail-with-body \
  -H @<(auth_headers) -H 'Content-Type: application/json' \
  --data-binary '{}' \
  -D "$RUN_DIR/discovery.headers" -o "$RUN_DIR/discovery.json" \
  "$API/discovery"

jq -e --arg endpoint "$DANCINGAI_ENDPOINT" \
  '.protocol == "feedback-service/v5" and .endpoint == $endpoint' \
  "$RUN_DIR/discovery.json"
jq '{server, actor, spaces, profile, access, inspection}' "$RUN_DIR/discovery.json"

SERVER_ID="$(jq -er '.server.id' "$RUN_DIR/discovery.json")"
ACTOR_ID="$(jq -er '.actor.id' "$RUN_DIR/discovery.json")"

feedback_post() {
  local operation="$1" input_file="$2" output_name="$3"
  curl --silent --show-error --fail-with-body \
    -H @<(auth_headers) -H 'Content-Type: application/json' \
    -H "x-feedback-server-id: $SERVER_ID" \
    -H "x-feedback-actor-id: $ACTOR_ID" \
    --data-binary "@$input_file" \
    -D "$RUN_DIR/$output_name.headers" \
    -o "$RUN_DIR/$output_name.json" \
    --write-out '%{http_code}\n' \
    "$API/$operation" > "$RUN_DIR/$output_name.http-status"
}

new_request_id() {
  python3 -c 'import uuid; print(uuid.uuid4().hex)'
}
```

从 discovery 返回的 `spaces` 中选定任务所属 space，把实际交接信息保存为 JSON。下面是占位示例，执行前替换成真实值；有 `feedbackId`、没有会话身份时，可直接走第 3 节的单条读取分支。

```bash
cat > "$RUN_DIR/handoff.json" <<'JSON'
{
  "projectId": "product",
  "conversationId": "REPLACE_WITH_CONVERSATION_ID"
}
JSON

jq -e --slurpfile h "$RUN_DIR/handoff.json" \
  '.project.id == $h[0].projectId' "$RUN_DIR/discovery.json"
```

`endpoint` 是服务基址，**不是** `/api/v1/feedback-service` 本身。发现结果与目标 endpoint 或已知 `server.id` 不一致时停止使用原目标。`x-feedback-server-id` 在 discovery 以外的 POST 必填；`x-feedback-actor-id` 固定本次观察到的身份，变化会返回 409。两者都不代替认证。

写入前检查所选 space 的 `capabilities`：`reply` 控制回复，`setStatus` 控制状态，`handling` 控制完整处理/审查；批量提交需要 `create`，追加已有会话还需要 `reply`。本机、公开、token 或原生项目凭据的部署方式由宿主配置决定；不要把 WebSocket ticket 或 operator secret 当作 HTTP 凭据。curl 通常无需 `Origin`；宿主要求时只能携带它明确准入的 Origin。

所有 provider 地址都按**不透明字符串**传递，不能 trim、URL decode、Unicode normalize、截断或拼接为磁盘路径。本配方用 `jq --slurpfile` 直接从 JSON 传递对象 ID，避免 shell 分词和命令替换吞掉末尾换行。下面输出的 `address` 仅用于识别和展示。

## 3. 读取会话、每条评论和已有讨论

### 找到并打开会话

若交接尚无会话 ID，列出当前可见会话，保留来源覆盖信息，再选定实际目标写回 `handoff.json`：

```bash
jq '{limit: 100}' "$RUN_DIR/handoff.json" > "$RUN_DIR/conversations.request.json"
feedback_post conversations "$RUN_DIR/conversations.request.json" conversations
jq . "$RUN_DIR/conversations.json"
```

`conversations` 返回原生查询：成功有 `items`、`coverage`、`diagnostics`、`relations`；查询错误没有可消费的 `items`。`items[].address` 是会话身份，`title` 和 `preview` 只是摘要。`coverage.complete=false`、`truncated=true` 或 omissions 表示这不是完整列表；接口没有基于 offset 的完整历史分页承诺。旧的独立 Annotation 可以通过 `list`（输入 `{filter:{status:"open",limit:100}}`）找出，它不会自动拥有会话。

```bash
jq '{conversationId}' "$RUN_DIR/handoff.json" > "$RUN_DIR/conversation.request.json"
feedback_post conversation "$RUN_DIR/conversation.request.json" conversation
jq -e '.ok == true' "$RUN_DIR/conversation.json"
jq '.value | {review, progress, members, discussion}' "$RUN_DIR/conversation.json"
```

会话结果是 `{ok:true,value:{review,members,discussion,progress}}` 或 `{ok:false,error}`。`members.items[]` 保留 `position`、原引用 `ref`、解析证据 `relation`、读取结果 `read`；按 `position` 处理，不要用成员引用自己拼地址。

`read.state` 有三种：`valid` 提供 `record`；`invalid` 提供原始 `document`；`unavailable` 提供 `address` 和 `reason`。只对明确有效的 Annotation 执行工作。无效、不可用及 coverage 缺口必须记入交接结果，不能把它们当作“没有评论”。

下面选择其中一个有效成员。**对每一个成员分别执行后续步骤**，不能用会话 ID 一次关闭所有评论。每条评论分配新目录，保留它各自的原请求和处理依据；`TASK_DIR` 始终指向原交接目录。

```bash
MEMBER_POSITION=0
RUN_DIR="$(mktemp -d "$TASK_DIR/comment.XXXXXX")"
jq -e --argjson position "$MEMBER_POSITION" \
  --slurpfile h "$TASK_DIR/handoff.json" \
  '.value.members.items[] | select(.position == $position)
   | select(.read.state == "valid")
   | select(.read.record.metadata.schema == "feedback-annotation")
   | {feedbackId: .read.record.address}' \
  "$TASK_DIR/conversation.json" > "$RUN_DIR/feedback.request.json"

feedback_post feedback "$RUN_DIR/feedback.request.json" feedback
jq -e '.record.state == "valid" and
       .record.record.metadata.schema == "feedback-annotation"' "$RUN_DIR/feedback.json"
jq '{feedbackId, record, discussion, attachments}' "$RUN_DIR/feedback.json"
```

只有 Annotation ID 的分支：交接 JSON 使用 `{ "projectId": "实际项目 ID", "feedbackId": "原始ID" }`，跳过会话调用，通过 `jq '{feedbackId}' "$TASK_DIR/handoff.json" > "$RUN_DIR/feedback.request.json"` 生成同一个读请求，再执行上面 `feedback_post feedback ...`。

### 读懂返回对象

| 字段 | Agent 应如何使用 |
| --- | --- |
| `record.record.address` / `content` | 当前对象身份 / 正文。纯材料评论允许空正文 |
| `metadata.schema` | `feedback-annotation`、`feedback-response`、`feedback-resource`、`feedback-review` 区分原生类型 |
| Annotation `metadata.status` | `open` 待处理、`addressed` 已处理待审查、`resolved` 已关闭；外部自定义值按原样保留 |
| `title`、`description`、`author`、`role`、`created_at`、`tags` | 可选描述信息；`created_at` 是 UTC 时间。`author` 不证明认证身份 |
| Annotation `metadata.feedbackService.target` | 页面提交的 `{kind:"url"|"resource",ref}` 原目标。原生 `metadata.target` 是存储目标，可能只是 `{kind:"directory",ref:"."}` |
| Annotation `metadata.resources` / Response `metadata.outputs` | 原生 owner 相对引用。**不是**下载参数 `resourceId` |
| `metadata.feedbackService.contextRefs[]` | `{markerId,reference:{resourceAddress,summary}}`，原保留的类型化现场 |
| Response `metadata.reply_to`、`thread`、`sequence` | 原回复关系、线程与可选序号；处理报告不保证分配普通回复序号 |
| `discussion.responses.items[]` | `{address,read,replyTo}`；对每条有效回复读取正文，保留无效/不可用和关系证据 |
| `discussion.record` / `discussion.responses` | 各自是查询结果，各有 coverage、diagnostics 或查询错误；不能把空列表当作完整讨论 |
| `attachments` | 当前 owner 的材料目录，见下一节 |
| 会话 `progress` | `open`、`addressed`、`resolved`、`unclassified`、`unavailable` 的成员数；是派生进度，不是另一份可写状态 |

已有回复也可能绑定决定性材料。将 `discussion.responses.items[].address` 原样作为 `feedbackId` 调用 `feedback`，读取它自己的材料和 Context。回复的资源不能从原 Annotation 的 owner 下下载。

## 4. 下载截图、文件与原始 Context

### Resource 附件

`feedback.attachments` 与单独调用 `resources` 的结果相同：

```json
{
  "items": [
    {"ref":"原生相对引用", "resourceId":"完整provider身份", "name":"selected.png", "mediaType":"image/png"},
    {"ref":"无法解析的引用", "error":"具体原因"}
  ],
  "complete": false,
  "message": "可选的整体缺口说明"
}
```

通过 **当前 owner 的 `feedbackId` + 已解析的 `resourceId`** 下载。下面的函数可用于 Annotation 和 Response 的 `feedback` 读取结果；slot 是目录中的零起始位置。缺少 `resourceId` 时停止该项，不从 `ref` 猜测。

```bash
# 仅需要重新读取材料目录时，使用与 feedback 相同的 owner 请求。
feedback_post resources "$RUN_DIR/feedback.request.json" resources
jq . "$RUN_DIR/resources.json"

download_resource() {
  local owner_json="$1" slot="$2" output_name="$3" local_file="$4"
  jq -e --argjson slot "$slot" \
    '. as $owner | .attachments.items[$slot] as $item
     | select($item.resourceId | type == "string")
     | {feedbackId: $owner.feedbackId,
        resourceId: $item.resourceId}' \
    "$owner_json" > "$RUN_DIR/$output_name.request.json"
  feedback_post attachments "$RUN_DIR/$output_name.request.json" "$output_name"
  jq -je '.bytesBase64' "$RUN_DIR/$output_name.json" |
    python3 -c 'import base64,sys; sys.stdout.buffer.write(base64.b64decode(sys.stdin.read(), validate=True))' \
    > "$local_file"
}

# 仅在 slot 0 存在且已解析时执行；没有附件就跳过下载。
# 先查看 name/mediaType，再选本地文件名；不要直接把远端 name 当磁盘路径。
download_resource "$RUN_DIR/feedback.json" 0 input-material "$RUN_DIR/input-material.bin"
```

下载响应完整字段为 `{serverId,projectId,feedbackId,resourceId,name,mediaType,bytesBase64}`。重复上述步骤下载所有相关 slot。图片解码后要用自己的图片读取能力实际查看；文件要按真实媒体类型读取，不能仅凭名称判断内容。服务会检查资源关系与字节完整性，外部 URI 不会被这个接口自动抓取。`complete=false`、未解析材料或读取失败应作为处理限制保留。

原生 Resource 的 `metadata.schema` 是 `feedback-resource`，`location` 是 `{file}`、`{blob}` 或 `{uri}` 三者之一；可选 `name`、`mediaType`、`byteLength`、`digest`（`sha256:...`）和 `source` 描述原始材料。它们可能出现在 basis 的材料 `document` 中。`location` 是 provider 描述，不是让 HTTP 调用者自行读取服务器路径的授权；字节仍通过上述 owner 关系读取。

### 类型化 Context

先检查 `metadata.feedbackService.contextRefs`，仅在实际存在引用时执行下面的读取。`reference.summary` 包含 `kind:element|component`、`basis:dom-derived|runtime`、页面 `page:{url,title}`、`capturedAt`、`label`、可读 `lanes`。

```bash
MARKER_ID=1
jq -e --argjson marker "$MARKER_ID" \
  '. as $owner | .record.record.metadata.feedbackService.contextRefs[]
   | select(.markerId == $marker)
   | {resourceAddress: .reference.resourceAddress, lane: "summary"}' \
  "$RUN_DIR/feedback.json" > "$RUN_DIR/context.request.json"
feedback_post context "$RUN_DIR/context.request.json" context-summary
jq . "$RUN_DIR/context-summary.json"

# 在 summary.lanes 中确认存在后，读取原始快照。
jq '.lane = "snapshot"' "$RUN_DIR/context.request.json" > "$RUN_DIR/snapshot.request.json"
feedback_post context "$RUN_DIR/snapshot.request.json" context-snapshot
jq . "$RUN_DIR/context-snapshot.json"
```

| lane | `state:"available"` 时的 `value` |
| --- | --- |
| `summary` | 上述概要和实际可用 lanes |
| `snapshot` | element：元素文本、语义、子项、定位、viewport；component：组件、原 Runtime scope、可选 props/state/rendered；均保留 `gaps` 和采集时间 |
| `structure` | `{basis,capturedAt,nodes,gaps,...}` 的保留结构 |
| `source` | `{file,line,column?}` 源码位置，**不是**源码文件内容。需要正文时，接入方应在提交时读取同版本源码并作为独立 evidence Resource 保存；服务端不会根据路径猜测或打开调用方机器上的文件。 |
| `state` | 采集时保存的 JSON 状态 |
| `visual` | 图片数组，每项含 `mediaType`、`base64`、`basis`、`capturedAt`、可选 `role` |

返回 `{state:"available",resourceAddress,lane,value}`，或 `{state:"not-found"|"unavailable",resourceAddress,lane,message}`。对于 visual，把读取请求的 lane 改为 `visual`，再将每项 `value[i].base64` 按上面的 Python 方式解码。

部分页面采集以 `context-*.json` 等普通附件保存，使用前面的 Resource 下载流程；它们不会自动出现在 `contextRefs`。保留原始采集的 `basis`、时间、scope 和 gaps，不用最新现场替换原证据。

**存储范围限制：**便携 `context` 读取的是所选 space 配置的 Context 存储。若引用来自独立 Inspection retained store，需要交接方提供其原读取入口及授权，或使用宿主明确提供的适配器；接受该引用不代表这个 endpoint 一定能读取它。原 Context HTTP `readUrl` 的用法见 [Context API](../../packages/api/docs/context.md)，不要向任意外部链接转发当前 Bearer 凭据。

## 5. 执行工作并回复结果，附上自己的材料

确认已读正文、目标、已有讨论和必要证据后再处理。新发现如果是一条需要独立关闭的意见，按第 8 节追加 Annotation；进度、补充与结果使用 Response。

准备真实的结果正文和输出文件，例如 `./artifacts/result.md`（做了什么、验证方法和结果、剩余问题）及 `./artifacts/after.png`。先用项目凭据上传原文件；确认上传成功后，再提交含资源引用的回复。两次写入分别固定请求 ID。

```bash
RESULT_TEXT='./artifacts/result.md'
RESULT_FILE='./artifacts/after.png'
UPLOAD_ID="$(new_request_id)"
jq -n --arg requestId "$UPLOAD_ID" --argjson length "$(wc -c < "$RESULT_FILE")" \
  --arg sha256 "$(sha256sum "$RESULT_FILE" | cut -d ' ' -f 1)" \
  '{requestId: $requestId, name: "after.png", mediaType: "image/png",
    byteLength: $length, sha256: $sha256}' > "$RUN_DIR/upload.request.json"

curl --silent --show-error --fail-with-body \
  -H @<(auth_headers) -H 'Content-Type: application/octet-stream' \
  -H "x-feedback-server-id: $SERVER_ID" -H "x-feedback-actor-id: $ACTOR_ID" \
  -H "x-feedback-upload: $(jq -rc '@uri' "$RUN_DIR/upload.request.json")" \
  --data-binary "@$RESULT_FILE" -o "$RUN_DIR/upload.json" "$API/attachment-upload"
jq -e --arg id "$UPLOAD_ID" '.state == "saved" and .requestId == $id' "$RUN_DIR/upload.json"

jq -n --slurpfile source "$RUN_DIR/feedback.request.json" --slurpfile upload "$RUN_DIR/upload.json" \
  --arg requestId "$(new_request_id)" --rawfile body "$RESULT_TEXT" \
  '$source[0] + {requestId: $requestId, body: $body,
    attachmentRefs: [{resourceId: $upload[0].attachment.resourceId}]}' \
  > "$RUN_DIR/reply.request.json"

feedback_post reply "$RUN_DIR/reply.request.json" reply
jq -e --slurpfile original "$RUN_DIR/reply.request.json" --arg server "$SERVER_ID" \
  '.state == "saved" and .serverId == $server and
   .feedbackId == $original[0].feedbackId and
   (.responseId | type == "string")' "$RUN_DIR/reply.json"

# 读取新 Response，核对正文和它自己的材料。
jq '{feedbackId: .responseId}' "$RUN_DIR/reply.json" > "$RUN_DIR/response.request.json"
feedback_post feedback "$RUN_DIR/response.request.json" response
jq '{record, attachments}' "$RUN_DIR/response.json"
download_resource "$RUN_DIR/response.json" 0 output-material "$RUN_DIR/output-material.png"
```

只有正文时省略 `attachmentRefs`，跳过上传与下载；只有材料时 `body` 可为 `""`。如果上传响应丢失，携带相同认证与身份头，GET `attachment-upload?requestId=UPLOAD_ID` 核对；只从 `state:"found"` 且内部 `result.state:"saved"` 的结果取得引用。无法确认时保留原文件和上传 ID，暂停回复。`reply` 也接受可选 `contextRefs`，形状与原评论一致，引用必须确已保留并被服务准入；不能伪造 `resourceAddress`。处理途中可多次回复，每一次明确的新回复用新的 `requestId`，各自保存请求和结果；为额外回复使用不同文件名前缀，不能覆盖前一次的请求文件。

成功是 `{state:"saved",serverId,projectId,feedbackId,responseId}`。检查响应头 `x-feedback-request-id` 与保存的请求相同；`feedbackId` 仍是原评论，`responseId` 才是这次回复身份。**回复保存不会改变 Annotation 状态，也不代表审查通过。**

`reply` 还兼容可选的 `author` 输入，但当前会话适配器实际用认证 actor 的 `displayName` 或 `id` 填写回复作者；不要依赖传入任意作者名来改变身份。下一节 handling 的 `author` 则是必需的报告署名，服务仍按认证 actor 执行权限和请求归属检查。

## 6. 提交处理报告，推进到 addressed

推荐用完整 handling 流程留下“基于哪些内容处理”的事实。先重新读取原 Annotation 和讨论，核对工作仍满足当前意见；若内容在工作期间改变，应重新理解并补做处理，不能只换一份最新 basis 继续宣称完成。

然后取得处理依据。这里不传 `processing`，因为正在创建一份新的处理报告：

```bash
feedback_post feedback "$RUN_DIR/feedback.request.json" feedback-before-report
jq -n --slurpfile source "$RUN_DIR/feedback.request.json" \
  '{feedback: $source[0].feedbackId}' \
  > "$RUN_DIR/observe.request.json"
feedback_post observe-decision "$RUN_DIR/observe.request.json" basis
jq -e '.ok == true' "$RUN_DIR/basis.json"
jq '.value' "$RUN_DIR/basis.json" > "$RUN_DIR/basis.value.json"
```

`basis` 是服务观察的整体对象，字段如下。检查其中原意见、状态和材料后完整回传，不自己拼装或编辑：

| 字段 | 说明 |
| --- | --- |
| `schema` / `observedAt` | `feedback-decision-basis/1` / 观察时间 |
| `feedback` | `{address,metadata,content}` 原 Annotation |
| `processing?` | 审查时选择的处理报告 Response；报告阶段不能选择已有 processing |
| `selectedMaterials` | 显式额外选择的 Resource 身份；默认 `[]` |
| `materials[]` | `owner`、`ref`、可选 `address` / 原 `document`，以及 `content` 的读取证据 |
| `materials[].content` | `verified`：`digest`、`byteLength`、`file` 或 `key`；`external`：`uri`；`unavailable`：`error` |
| `coverage` | `records:"selected-and-declared-materials"`、`attachmentBytes:"not-retained"`、`atomic:false` |

`verified` 说明服务校验了字节，不表示 Agent 已看过内容；basis 保存摘要与原文描述，不保留附件字节，不提供事务快照。材料不可用时必须明确处理限制。

`observe-decision.materials?` 只允许选择已经属于所选 Annotation 或 processing 的资源，不能用它上传文件、传任意路径，或把普通回复的资源自动转移到处理报告。本配方第 5 节的新材料仍由普通 Response 拥有：处理报告正文引用其 `responseId`，审查者须另外读取它；这些材料不会自动纳入当前 basis 的字节比对。

可在提交前比较一次依据：

```bash
jq -n --slurpfile source "$RUN_DIR/feedback.request.json" \
  --slurpfile basis "$RUN_DIR/basis.value.json" \
  '{basis: $basis[0]}' > "$RUN_DIR/compare.request.json"
feedback_post compare-decision "$RUN_DIR/compare.request.json" comparison
jq -e '.ok == true and .value.unchanged == true' "$RUN_DIR/comparison.json"
```

变化时检查 `value.sources[]` 的 `state:unchanged|changed|unavailable`、可选 `change:status-only|content` 和 `value.materials[]`，重新审阅后才能形成新的明确动作。该比较不锁住数据；写入操作还会重新检查 basis。

准备处理说明。正文要包含真实改动、验证、剩余限制和上一步结果回复的身份：

```bash
jq -n --slurpfile source "$RUN_DIR/feedback.request.json" \
  --slurpfile basis "$RUN_DIR/basis.value.json" --slurpfile reply "$RUN_DIR/reply.json" \
  --arg requestId "$(new_request_id)" --arg author 'Agent' --rawfile explanation "$RESULT_TEXT" \
  '{requestId: $requestId, basis: $basis[0],
    author: $author, explanation: ($explanation + "\n结果回复 responseId（JSON）: " + ($reply[0].responseId | tojson))}' \
  > "$RUN_DIR/report.request.json"
feedback_post report-handling "$RUN_DIR/report.request.json" report

jq . "$RUN_DIR/report.json"
jq -e '.state == "returned" and .result.ok == true and
       (.result.steps | length == 2) and
       (.result.steps | all(.effect == "saved"))' "$RUN_DIR/report.json"
feedback_post feedback "$RUN_DIR/feedback.request.json" feedback-after-report
jq -e '.record.state == "valid" and
       .record.record.metadata.status == "addressed"' "$RUN_DIR/feedback-after-report.json"
```

正常结果为：

```json
{
  "state": "returned",
  "serverId": "实际服务ID",
  "projectId": "实际项目 ID",
  "originalRequest": {"requestId":"原请求ID", "basis":{}, "author":"Agent", "explanation":"实际正文"},
  "result": {
    "ok": true,
    "value": {"record":{"address":"处理报告Response身份", "metadata":{}, "content":"实际正文"}},
    "steps": [
      {"kind":"record", "address":"处理报告Response身份", "effect":"saved"},
      {"kind":"status", "address":"原Annotation身份", "effect":"saved"}
    ]
  }
}
```

以上响应是**结构节选**，`basis`、`metadata` 实际有完整内容，不可把空对象当请求发送。`value.record.metadata.handling` 保存 `schema:"feedback-handling/1"`、`kind:"processing"`、`statusIntent:"addressed"` 和原 basis。

`returned` 仅表示返回了领域结果。`result.ok=false` 时还有 `error`、`effect:none|partial|unknown` 和 `steps`；每个 step 的 `effect` 是 `not_attempted|saved|none|unknown`。报告记录可能已保存、状态没有改变，要保留其地址并按第 9 节核对，不能把一个错误当作整次无效果。

## 7. 审查后确认关闭或重新打开

由有审查职责的调用者执行。普通 Agent 提交 `addressed` 后即可交接，除非任务明确包含审查授权；传入 `author:"Reviewer"` 不会获得新权限，也不证明是另一位用户。

审查者先读取原 Annotation、完整讨论、第 5 节输出材料和处理报告，再选择**明确的 processing Response**。不能从 `status:"addressed"` 推断已有合格报告，也不能把普通回复当作 processing。下面用第 6 节成功结果取得报告 ID：

```bash
jq -n --slurpfile source "$RUN_DIR/feedback.request.json" --slurpfile report "$RUN_DIR/report.json" \
  '{address: $report[0].result.value.record.address}' \
  > "$RUN_DIR/handling.request.json"
feedback_post read-handling "$RUN_DIR/handling.request.json" handling
jq -e '.ok == true and .value.kind == "handling" and
       .value.record.metadata.handling.kind == "processing"' "$RUN_DIR/handling.json"

jq -n --slurpfile source "$RUN_DIR/feedback.request.json" --slurpfile handling "$RUN_DIR/handling.json" \
  '{feedback: $source[0].feedbackId,
    processing: $handling[0].value.record.address}' > "$RUN_DIR/review-observe.request.json"
feedback_post observe-decision "$RUN_DIR/review-observe.request.json" review-basis
jq -e '.ok == true' "$RUN_DIR/review-basis.json"
```

`read-handling` 还可能返回 `kind:"ordinary"`（普通正文）或 `kind:"invalid"`（不支持或无效的处理元数据，附 `reason`）；它们都不能当作已审查的处理报告。

审查者看过返回的完整 basis 和材料后，准备 `./artifacts/review.md` 写明审查内容、验证和结论，再提交：

```bash
jq -n --slurpfile source "$RUN_DIR/feedback.request.json" \
  --slurpfile basis "$RUN_DIR/review-basis.json" \
  --arg requestId "$(new_request_id)" --arg author 'Reviewer' \
  --rawfile explanation './artifacts/review.md' \
  '{requestId: $requestId, basis: $basis[0].value,
    author: $author, explanation: $explanation, choice: "confirm"}' \
  > "$RUN_DIR/decision.request.json"
feedback_post decide-handling "$RUN_DIR/decision.request.json" decision
jq -e '.state == "returned" and .result.ok == true and
       (.result.steps | all(.effect == "saved"))' "$RUN_DIR/decision.json"
feedback_post feedback "$RUN_DIR/feedback.request.json" feedback-after-decision
jq -e '.record.record.metadata.status == "resolved"' "$RUN_DIR/feedback-after-decision.json"
```

`confirm` 创建 verification Response 并尝试 `resolved`；必须携带该意见的 processing basis。`reopen` 创建 verification Response 并尝试 `open`，须基于重新观察的当前 basis，说明原因；不要求 processing。不要修改已经发送的 decision 请求后沿用其 ID。

| 当前状态 | handling 支持的动作 |
| --- | --- |
| `open` | `report-handling` |
| `addressed` | 再报告、`confirm`、`reopen` |
| `resolved` | `reopen` |
| 自定义状态 | 保留原值；当前 handling 不提供对应转换 |

如果任务只要求设置状态，可直接使用 `status`：

```bash
# 这是独立可选分支；根据实际任务选择状态，不在 confirm 之后照抄执行。
jq -n --slurpfile source "$RUN_DIR/feedback.request.json" --arg requestId "$(new_request_id)" \
  '$source[0] + {requestId: $requestId, status: "addressed"}' > "$RUN_DIR/status.request.json"
feedback_post status "$RUN_DIR/status.request.json" status
jq -e '.state == "saved"' "$RUN_DIR/status.json"
```

普通 `status` 没有 decision basis，不创建处理/审查记录。需要可追溯的处理和确认时使用 handling；不把简单状态写入解释成人工审查完成。

## 8. 新建或追加独立评论：一次传多个会话

Agent 通常处理已有评论。只有产生新的独立意见时才提交 Annotation；补充同一意见继续用 `reply`。

以下请求给当前会话追加一条独立评论。新主题省略 `conversationId` 并按需给 `title`、`target`；`conversations` 可以放多个主题，单条 comments 也走同一接口。

```bash
jq -n --slurpfile h "$TASK_DIR/handoff.json" --arg requestId "$(new_request_id)" \
  '{requestId: $requestId, conversations: [{
    clientId: "followup", conversationId: $h[0].conversationId,
    comments: [{clientId: "new-question", body: "这里填写新的独立意见与实际证据",
      contextRefs: []}]
  }]}' > "$RUN_DIR/submit.request.json"
# 先将示例正文替换为真实意见，再发送。
feedback_post submit "$RUN_DIR/submit.request.json" submission
jq . "$RUN_DIR/submission.json"
```

| 输入字段 | 约束和含义 |
| --- | --- |
| `conversations[]` | 每项可有 `clientId`、`conversationId`、`title`、`target`，必有非空 `comments` |
| `conversationId?` | 省略即新建；存在即追加到原 Review，不是重建 |
| `comments[]` | 每项有 `body`、`contextRefs`，可选 `attachmentRefs`、`clientId`、`title`、`target` |
| `target?` | `{kind:"url"|"resource",ref:string}`；comment 目标覆盖 conversation 目标 |
| `clientId?` | 请求内的关联键，同级唯一；省略时使用零起始十进制下标。不是服务分配的持久身份 |
| `contextRefs` / `attachmentRefs` | `contextRefs` 必填，可为 `[]`；`attachmentRefs` 可选，引用同项目已确认的上传。 |

正常批量结果为 `{state:"returned",serverId,projectId,originalRequest,result}`。先看 `result.ok`，再看 `result.value.state`：`pending|complete|partial|unknown|rejected`。回执还含 `requestId`、`address`、`signature`、可选 metadata 和有序 `steps`。step 保留 `kind`、`id`、稳定 `address`、`effect:none|saved|unknown`、可选 `error`。

`kind:"conversation"` 的 `address` 是会话 ID；`kind:"annotation"` 的 `address` 是新意见 ID。step 的 `id` 用于对应输入：会话键、`会话键/评论键`，附件继续加 `/attachment/下标`。只采用实际 `saved` 的身份，并保留全部回执；总成功要求 `complete` 且预期成员、评论等效果已保存。单条 Annotation 先保存、后续加入会话失败时，它依然是真实存在的独立意见。没有跨对象批量事务或自动补齐 partial 的保证。

## 9. 超时、拒绝和部分成功：核对原请求

所有写入都先保存完整 JSON。`requestId` 表示**一次明确意图**，同一 ID 不能改正文、目标、basis、方法或 actor。curl 非零退出、HTTP 成功但返回未知、响应解析失败，均不能直接重发。不要使用 `curl --retry`、换新 ID 盲目补发、自动续做半个批次或按当前状态倒推原请求失败。

例如第 5 节回复的响应丢失，使用它保存的请求查询：

```bash
ORIGINAL_REQUEST="$RUN_DIR/reply.request.json"
jq '{requestId}' "$ORIGINAL_REQUEST" > "$RUN_DIR/lookup.request.json"
feedback_post request "$RUN_DIR/lookup.request.json" lookup
jq . "$RUN_DIR/lookup.json"
```

始终使用原 endpoint、server、space 和**同一认证 actor**。保留的是调用者原始便携 `requestId`；批次回执中的原生 `requestId` 可能是服务派生 hash，不能拿来替换。

| 结果 | 含义及下一步 |
| --- | --- |
| reply/status `state:"saved"` | 该操作保存；核对身份、请求头回显并读回实际对象 |
| 写入 `state:"refused",effect:"none"` | 这次 dispatch 被拒绝；看 `message` / `originalRequest`。这不抹去同一 ID 更早的效果 |
| `state:"returned"` | 仅说明收到原生领域结果，继续检查 `result.ok`、回执状态与每一步效果 |
| `state:"unknown"` 或请求超时 / 断线 | 原效果未知，查询原请求；保留完整输入和目前已知的对象身份 |
| lookup `state:"found"` | `result` 是原写入完整结果，仍可能 partial/unknown；不能只看 found 就算完成 |
| lookup `state:"not-found"` | 没观察到原记录；不证明原效果从未发生，也不授权自动重派发 |
| lookup `state:"unknown"` / 查询失败 | 连核对结果也未知；保留原意图并交接，等待能够读取同一权威后继续核对 |

handling 的部分成功用 `result.steps` 区分已保存报告和状态效果。submit 的通用 `{ok:false,error}` 没有整体 effect 判别，**即使错误是 `invalid_input` 或 `already_exists` 也不能据此推断原请求无效果**。对未知或部分效果只查询和读取已知对象，服务当前不提供自动安全续写。

HTTP 层常见错误：400 `invalid-request`（检查 JSON、字段与大小），401 未认证，403 space/操作未准入，409 server/actor 身份改变，503 原操作不可用。写入中的权限撤回或最终响应失败可能发生在某些效果保存之后，因此 HTTP 错误也要结合原请求核对；不能仅靠状态码认定整次回滚。`--fail-with-body` 会保留错误正文，诊断时查看对应 `.json`、`.headers` 和 `.http-status`。

交接给用户或下一位 Agent 时，提供会话和 Annotation 身份、已查看/缺失的证据、实际工作和验证、输出 Response / processing / verification 身份、读回的当前状态，以及所有仍 partial/unknown 的原请求文件。任务资料按宿主规则保留；本配方只产生 `$RUN_DIR` 下的本地调用记录，不要求删除服务反馈或资源。

## 10. 字段限制与契约索引

| 字段 / 边界 | 当前限制 |
| --- | --- |
| `projectId` | 非空字符串，最多 64 字符，取 discovery 的 project.id（交接和响应；请求由 endpoint 决定） |
| `requestId` / `clientId` | `[A-Za-z0-9_-]`，1–128 字符 |
| `conversationId` / `feedbackId` / `resourceId` / handling `address` | 非空、完整 Unicode provider 身份，最多 16384 UTF-8 字节；语法与准入仍由 provider 检查 |
| 评论或回复 `body` | 必须是字符串，最多 262144 字符；空白正文必须有实际 attachmentRefs 或 contextRefs |
| `title` / `status` | 可选标题最多 200；状态必需非空白、最多 200。独立 create 标题按最多 200 Unicode code points 校验；精确差异见可执行契约 |
| `attachmentRefs` | 每条最多 16；每项 `{resourceId}`，取自同一项目、同一身份已确认的上传。单文件原字节上限 8 MiB，由上传接口单独执行 |
| `contextRefs` | 每条最多 200，`markerId` 为 1–1000000 的整数且不重复；reference 采用 canonical Context schema |
| handling `author` / `explanation` | author 非空白、最多 256；explanation 字符串最多 262144，审查决定须有非空白说明 |
| decision materials / basis | 最多 32 个材料，basis 还受原生约 1 Mi 字符的序列化限制；字节不随 basis 保留 |
| 批量 submit | 最多 100 个会话、所有会话合计最多 100 条评论；各会话至少一条 |
| HTTP JSON 请求体 | 整体上限依宿主配置。Cloudflare 与 Node 可采用不同 JSON 预算；二进制上传独立计量。不支持 Content-Encoding 解压 |

本操作文档不另建模型或第二份接口定义。需要精确结构时，按以下入口读取：

- [Portable HTTP 的可执行 schema](../../packages/api/src/feedback-service/schema.ts)：HTTP 方法/路径、所有输入输出、字段约束；[binding](../../packages/api/src/feedback-service/binding.ts) 定义请求头、传输和 HTTP 错误。
- [完整 OpenAPI](../api/feedback.openapi.json)、[机器 JSON Schema](../../packages/api/protocol/feedback-service-schema.json)：从上述 schema 派生，不包含认证配置的自动安装或授权。
- [原生记录](../../packages/feedback/src/contract/schemas/records.ts)、[查询与覆盖](../../packages/feedback/src/contract/schemas/queries.ts)、[会话与逐项回执](../../packages/feedback/src/contract/schemas/conversations.ts)、[处理依据与决定](../../packages/feedback/src/contract/schemas/decisions.ts)：原始业务对象和判别联合。
- [Context schema](../../packages/inspection-contracts/src/context/contract/schema.ts)：各 lane、summary、snapshot 和 reference 的完整对象字段。

[llms.txt](../llms.txt) 已按任务链接到本文：**用 HTTP/curl 处理页面反馈：读取会话和 Annotation、下载截图/文件/Context、带材料回复、提交处理报告、审查与原请求核对**。字段前先读 [HTTP API 说明](../api/feedback.md)及[操作索引](../api/feedback-operations.md)，按需加载完整机器合同。Workbench 在当前服务挂载下提供 llms.txt 和 docs，例如 `/dancingai/llms.txt` 与 `/dancingai/docs/guides/feedback-workflow.md`；业务授权不因文档公开而改变。

配方验证（2026-11-16）：提取本文 16 个 Bash 代码块，在临时 files 和 SQLite Feedback provider 的实际 HTTP binding 上执行，替换 endpoint、凭据、交接身份并提供测试材料；覆盖附件/Context 读取、带材料回复、处理/确认、追加评论和原请求核对。另行验证连接在写入后断开时的查询与重启恢复、重新打开、过期 basis 拒绝、错误 owner 下载拒绝。代码块语法、本文链接及机器契约生成一致性检查通过；验证没有使用用户运行实例。


### 开发源码随反馈保留

`dancingAI({service:true})` 在开发时自动提供同源只读项目来源。正式文件页可直接浏览并“反馈此文件”，将已读版本作为 JSON 附件固定。页面组件反馈提交前也会从组件 Context 或原生 inspection-panel/react-local-panel 材料的明确源码路径采集文件，无需用户维护额外 provider 配置。

`source-snapshot.json` 使用 `dancingai-source-snapshot/1`，记录当前磁盘内容、内容摘要、文件版本令牌、来源实例和采集时间；`buildMatch: unverified` 表示未证明其等于页面构建版本。附件与原反馈在同一个原请求中保存，结果不明时只查询原回执，不重新采集和重发。缺失文件和读取限制保留 gaps；跨源反馈不自动访问项目文件。`vite preview` 与生产服务不会默认开放磁盘；同版本历史源码需要受控构建归档另行供给。具体采集上限见 [Workbench](../../workbench/README.md)。
