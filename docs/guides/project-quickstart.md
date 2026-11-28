# 项目快速入门

在 Workbench 创建项目后，从「项目接入信息」分别复制并妥善保存 **submit** 和 **manage** 令牌。若项目设置提供「查看提交令牌」，项目所有者可再次查看已保存的 submit 令牌；manage 仍只在签发时显示。关闭后，打开项目的「设置 → 项目接入」，仍可复制完整项目地址和网页脚本、复制安装命令、查看 SDK / curl 示例或复制 Agent 指令。保留项目地址的挂载路径和末尾的 `/`；项目下的 `llms.txt` 可匿名读取。

- [网页反馈](#submit)：在页面的「反馈连接」输入 **submit**，用于发送反馈并核对自己的原请求。它不能列出已保存的反馈。
- [CLI](#cli) / [Node SDK](#sdk) / [curl](#http)：CLI 用连接文件保存完整项目地址，并由宿主私下提供 `DANCINGAI_TOKEN`。读取和处理已保存的反馈使用 **manage**。

网页脚本和「交给 Agent」的默认指令都不包含令牌值。把令牌单独交给获得相应权限的人或进程；不要把它写入网页源码、公开配置、URL 或日志。

在「设置 → 项目接入 → 交给 Agent」复制指令。默认的 **manage** 任务可以留空目标网页，首次运行会安装 `dancingai`、验证身份和读取权限，再列出反馈。接入网页时切换到 **submit**，填入实际部署的网页 URL。测试和生产分别使用各自的项目地址与令牌。

<a id="cli"></a>
## CLI：安装并连接项目

本指南的安装命令适用于 **Linux、Bash、curl 和 Node.js 24.21.0 至 24.x**。在任务目录保存 `dancingai.connection.json`，把地址和 ID 换成 Workbench 中的项目值。读反馈使用 `"manage"`，提交使用 `"submit"`，环境变量名按宿主约定填写。

```json
{
  "endpoint": "https://feedback.example.com/team/projects/acme/",
  "projectId": "acme",
  "expectedRole": "manage",
  "tokenEnv": "DANCINGAI_TOKEN"
}
```

在「设置 → 项目接入 → 安装 dancingai 命令」复制并运行安装命令，或在同一目录用下列命令从配置读取下载地址。安装无需项目令牌、npm 包或仓库。

```bash
PROJECT_URL="$(env -u DANCINGAI_TOKEN node -e '
  const config = JSON.parse(require("node:fs").readFileSync("dancingai.connection.json", "utf8"));
  const url = new URL(config.endpoint);
  if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || url.search || url.hash || !url.pathname.endsWith("/"))
    throw new Error("Copy the full project URL with its trailing slash from Workbench.");
  console.log(url.href);
')" &&
DANCINGAI_CLI_BIN="${DANCINGAI_CLI_BIN:-$PWD/.dancingai/bin}" &&
bash -eu -s -- "${PROJECT_URL}tools/dancingai-v5.mjs" "$DANCINGAI_CLI_BIN" <<'DANCINGAI_INSTALL' &&
url=$1 bin=$2
case "$bin" in *:*) echo "DANCINGAI_CLI_BIN cannot contain a colon." >&2; exit 1;;
  /*) ;; *) echo "Set DANCINGAI_CLI_BIN to an absolute path." >&2; exit 1;; esac
if ! command -v node >/dev/null || ! env -u DANCINGAI_TOKEN node -e 'const [major, minor] = process.versions.node.split(".").map(Number); process.exit(major === 24 && minor >= 21 ? 0 : 1)'; then
  echo "Install Node.js 24.21.0 through 24.x and add it to PATH." >&2
  exit 1
fi
filename=dancingai-v5.mjs
command_path="$bin/dancingai" bundle="$bin/$filename"
umask 077
mkdir -p -- "$bin"
owns_link() { [ -L "$command_path" ] && [ "$(readlink -- "$command_path")" = "$filename" ]; }
if { [ -e "$command_path" ] || [ -L "$command_path" ] || [ -e "$bundle" ]; } && ! owns_link ||
   [ -L "$bundle" ] || { [ -e "$bundle" ] && [ ! -f "$bundle" ]; }; then
  printf "Choose a different DANCINGAI_CLI_BIN. Existing files in %s were kept.\n" "$bin" >&2
  exit 1
fi
tmp="$(mktemp -d -- "$bin/.install.XXXXXX")"
trap 'rm -rf -- "$tmp"' EXIT
status="$(env -u DANCINGAI_TOKEN curl --disable --globoff --proto '=http,https' --fail --silent --show-error \
  --output "$tmp/$filename" --write-out '%{http_code}' -- "$url")"
[ "$status" = 200 ] || { printf "CLI download returned HTTP %s. Check the project URL.\n" "$status" >&2; exit 1; }
if ! read -r shebang < "$tmp/$filename" || [ "$shebang" != '#!/usr/bin/env node' ]; then
  echo "Expected a DancingAI Node executable." >&2; exit 1
fi
env -u DANCINGAI_TOKEN node --check "$tmp/$filename"
chmod 755 -- "$tmp/$filename"
if ! owns_link; then ln -sT -- "$filename" "$command_path"; fi
mv -fT -- "$tmp/$filename" "$bundle"
DANCINGAI_INSTALL
export PATH="$DANCINGAI_CLI_BIN:$PATH"
```

命令默认安装到任务目录的 `.dancingai/bin` 并加入当前 shell 的 `PATH`。在新终端或 CI 后续步骤重新加入该目录，或在安装前用 `export DANCINGAI_CLI_BIN="$HOME/.local/lib/dancingai/bin"` 选择一个专用目录，再将它加入终端启动配置或 CI 的 PATH。重新运行同一安装命令即可更新。安装失败时可继续用原版本，遇到同名文件可另选目录。

让宿主为后续 CLI 进程私下注入配置指定的令牌变量。个人终端可执行 Bash 的 `read -rs DANCINGAI_TOKEN` 隐藏输入，再执行 `export DANCINGAI_TOKEN`。在同一任务 shell 中选择配置，确认命令与身份：

```bash
unset DANCINGAI_ENDPOINT DANCINGAI_ORIGIN DANCINGAI_PROJECT DANCINGAI_CONNECTION
export DANCINGAI_CONNECTION_CONFIG="$PWD/dancingai.connection.json"
dancingai --help
dancingai discover
```

确认 discovery 的 `protocol` 为 `feedback-service/v5`，`endpoint` 和 `project.id` 与 Workbench 一致，并检查 `actor` 与 `project.capabilities`。目标不符时从 Workbench 重新获取项目地址和 ID；缺令牌或返回 401 时，检查宿主注入的角色、项目及轮换状态。

- **manage**，`read` 为 true 时运行 `dancingai feedback list`。新项目可返回空列表。选定反馈后把其原始地址设为 `FEEDBACK_ID`，运行 `dancingai feedback read -- "$FEEDBACK_ID"`。报告处理结果还需要 [handling 权限](#manage)。
- **submit**，`create` 为 true 且 `read` 为 false 时可提交并查自己的原请求，也可继续[网页接入](#submit)。

如果要临时切项目，可用 `dancingai --connection-config ./dancingai.connection.json discover` 显式选文件，`@FILE` 写法仍可用。地址优先级依次为显式 `--endpoint`、显式配置文件、地址环境变量、`DANCINGAI_CONNECTION_CONFIG` 选择的配置。相对路径按当前目录解析。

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

把脚本与下载的 `dancingai-v5.mjs` 放在同一目录。导入不会执行 CLI；`openProjectClient()` 读取同一组环境变量，执行 discovery，返回 FeedbackClient。也可显式传入 `{connectionConfig: "./dancingai.connection.json"}`。通过 `client.discovery` 检查身份，用 `client.listFeedback({})` 等方法操作。

```js
import {openProjectClient} from './dancingai-v5.mjs';

const client = await openProjectClient();
const {endpoint, protocol, server, actor, project} = client.discovery;
console.log({endpoint, protocol, server, actor, project});
// 仅在核对上面的身份和权限后列出反馈：
// const list = await client.listFeedback({});
```

已经拿到独立 `@dancingai/sdk` 安装包时，也可以直接导入 Feedback / Context 客户端，安装不需要 DancingAI 服务端包。工作区和使用同版 API 包的现有项目可继续从 `@dancingai/api/feedback` 导入同一个 `openFeedbackClient`。包入口显式接收连接参数；如果采用上述环境变量约定：

```js
import {openFeedbackClient} from '@dancingai/sdk';

const {DANCINGAI_ENDPOINT: endpoint, DANCINGAI_TOKEN: token} = process.env;
if (!endpoint || !token) throw new Error('Set DANCINGAI_ENDPOINT and DANCINGAI_TOKEN');
const client = await openFeedbackClient({
  endpoint,
  headers: {authorization: `Bearer ${token}`},
});
console.log(client.discovery);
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

完成排障后用 `unset DANCINGAI_ENDPOINT` 恢复 CLI 仅使用连接文件的设置。

继续阅读 [curl 工作流](feedback-workflow.md)，其中包含身份头、会话及评论读取、下载材料、回复和审查。精确字段见 [HTTP 参考](../api/feedback.md)、[操作索引](../api/feedback-operations.md)及 [OpenAPI](../api/feedback.openapi.json)。

<a id="submit"></a>
## Submit：把反馈入口接到网页

只接网页反馈时，用下面的网页脚本即可。安装和检查入口无需安装 CLI、SDK 或 Node.js，也无需提供令牌。

1. 跨源接入时，填入目标网页后可点「允许此网页来源」，或在项目设置的「允许的网页来源」手动加入实际 origin（协议、主机及端口，不含路径，例如 `https://app.example.com` 或 `http://localhost:5173`）。页面的 CSP 如有限制，需允许从项目服务加载脚本（`script-src`）和连接 API（`connect-src`）。来源仍需配合令牌使用。
2. 从「项目接入」复制「网页脚本」，放在目标页面的 `<body>` 内、业务入口脚本之前。单页应用在共享布局放一次；已使用 React 集成（`@dancingai/inspection-page/react` 的 `<DancingAI />`）或 `mount()` 的页面，在原入口设置 `endpoint` 即可。手动配置脚本时，将 `src` 和 `data-endpoint` 换成自己的项目地址：

```html
<script src="https://feedback.example.com/team/projects/acme/dancingai.js"
        data-endpoint="https://feedback.example.com/team/projects/acme/"></script>
```

3. 在工作台「项目接入」填写实际部署的网页 URL，点击「检查接入」打开该页，等待本项目入口回报。页面地址或项目不匹配时，核对最终部署地址；未回报可能是脚本未加载、CSP、旧脚本或浏览器窗口隔离。也可直接打开目标网页，展开 Inspection 工具栏，在「反馈 → 反馈连接」确认服务地址指向本环境的项目。在「反馈连接」点「检查接入」会从该网页发起只读 discovery；没有令牌也可检查 API 是否可达。走到这里即通过**入口检查**；如果没有令牌，可以先停在这里。
4. 输入 **submit** 令牌，点击「连接 / 重连」。看到「断开连接」表示**认证已连接**。普通连接在刷新后需要重新输入令牌。账户模式项目可勾选「在本标签页保持连接 30 分钟」：服务签发单独的短期 submit 凭据，原始令牌不写入存储。刷新后只为原项目和网页来源重连；断开、过期或轮换 submit 令牌后需重新授权。旧服务或清单模式请选择普通连接。
5. 如需验证写入且已获得许可，选取元素并发送一条标有「接入验证」的测试反馈，在「反馈记录」核对原请求回执。确认已保存才算**提交验证通过**。可用同一项目的 manage CLI 按回执中的已保存反馈地址读取，并核对正文。结果不明时先核对原请求，勿另发一条。

| 卡在哪一步 | 先检查 |
| --- | --- |
| 没有工具栏 | 在实际页面的浏览器网络面板确认 `dancingai.js` 加载成功；若被 CSP 拒绝，允许项目服务的 `script-src`。 |
| 工具栏出现，连接失败 | 确认项目地址和令牌来自同一环境。跨源时核对浏览器实际 origin 是否已在项目中允许，以及 CSP `connect-src` 是否允许项目服务。 |
| 已连接，发送结果不明 | 到「反馈记录」核对原请求，保留原草稿和回执。 |

需要用生成坐标还原源码行列时，按[源码定位接入](source-maps.md)操作。无论反馈服务运行在 Docker / Node 还是 Cloudflare Worker，外部应用都要在 CI 中用同一项目的 **manage** 凭据，私有发布与已部署 JS 同次构建的 Source Map。只有官方 Workbench 自身的映射由它的发布 CI 处理。

这是浏览器 Page 入口，可用于本地检查、Notes 和普通项目反馈。Native Runtime 是独立能力：需要已开通 Native 的项目、已插桩的 Runtime，以及由可信宿主向服务获取的短期连接票据。普通 `submit` / `manage` 令牌不能用于 Native 连接。

浏览器工作另见 [对象探索](global-inspection.md)和 [图片与 Notes](../../packages/page/docs/agents/capturing-images.md)。

<a id="reconnect"></a>
## 丢失令牌或轮换后重连

在项目设置中轮换所需角色。旧令牌立即失效，其他角色不受影响；项目地址和网页脚本无需修改。网页用户在「反馈连接」输入新 **submit** 并点击「连接 / 重连」。CLI、SDK 和 Agent 的使用方用同角色新令牌更新私有 `DANCINGAI_TOKEN`，重新运行 discovery 核对项目、身份和权限。

遇到 401，检查项目地址和凭据是否匹配、是否已轮换；跨源连接失败时也检查实际 origin 和页面 CSP。重连后，用原请求 ID 查看未确认的提交，勿因断线或令牌失效而重复发送。

<a id="manage"></a>
## Manage：观察、报告并核对原请求

下例使用已配置连接的 `dancingai`、Bash 和 jq 1.6+。保存 discovery、列表、原评论和 basis。先确认 discovery 的项目和 actor 正确，并从列表选定一条实际需要处理的 Annotation。若任务只要求读取，在报告步骤前停止。

```bash
umask 077
RUN_DIR="$(mktemp -d)"
printf 'Evidence: %s\n' "$RUN_DIR"
EXPECTED_ENDPOINT="$(jq -er '.endpoint' "${DANCINGAI_CONNECTION_CONFIG#@}")" &&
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

如果还要从反馈定位到源码，参阅[源码位置与私有 Source Map](source-maps.md)：有原始位置时可直接显示；只有生成坐标时，用同项目的 manage 令牌发布同版 map。普通 React / HTML 页面即使没有坐标，也可以提交现场材料。
