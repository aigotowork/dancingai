# 项目快速入门

在 Workbench 创建项目后，从「项目接入信息」分别复制并妥善保存 **submit** 和 **manage** 令牌。若项目设置提供「查看提交令牌」，项目所有者可再次查看已保存的 submit 令牌；manage 仍只在签发时显示。关闭后，打开项目的「设置 → 项目接入」，仍可复制完整项目地址和网页脚本、复制安装命令、查看 SDK / curl 示例或复制 Agent 指令。保留项目地址的挂载路径和末尾的 `/`；项目下的 `llms.txt` 可匿名读取。

- [网页反馈](#submit)：在页面的「反馈连接」输入 **submit**，用于发送反馈并核对自己的原请求。它不能列出已保存的反馈。
- [CLI](#cli) / [Node SDK](#sdk) / [curl](#http)：CLI 用连接文件保存完整项目地址，并由宿主私下提供 `DANCINGAI_TOKEN`。读取和处理已保存的反馈使用 **manage**。

网页脚本和「交给 Agent」的默认指令都不包含令牌值。把令牌单独交给获得相应权限的人或进程；不要把它写入网页源码、公开配置、URL 或日志。

在「设置 → 项目接入 → 交给 Agent」复制指令。默认的 **manage** 任务可以留空目标网页，首次运行会安装 `dancingai`、验证身份和读取权限，再列出反馈。接入网页时切换到 **submit**，填入实际部署的网页 URL。测试和生产分别使用各自的项目地址与令牌。

<a id="connection"></a>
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

如果要临时切项目，可用 `dancingai --connection-config ./dancingai.connection.json discover` 显式选文件，`@FILE` 写法仍可用。选择了项目配置后，CLI 使用该配置的地址；继承的地址变量不会替换它。要改用 `--endpoint`，先取消 `DANCINGAI_CONNECTION_CONFIG`，且不要传入 `--connection-config`。相对路径按当前目录解析。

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

| 你的应用 | 应选入口 |
| --- | --- |
| React 应用 | [下载接入包，挂载 React 组件](#react)。在共享入口挂一次；需要源码位置时再打开同包的 Vite 插件。 |
| 其他框架／静态 HTML，或无法使用组件文件 | [托管脚本](#script)。从已有项目加载，所需地址可从工作台直接复制。 |

两种方式共享同一个反馈服务、连接面板与验收步骤。已经安装入口时，更新它的 `endpoint` 即可。跨源接入时，在项目设置中允许实际页面 origin（协议、主机及端口，不含路径，例如 `https://app.example.com` 或 `http://localhost:5173`）。`localhost` 与 `127.0.0.1` 是不同来源。页面有 CSP 时，`connect-src` 要允许项目 API；托管脚本还需在 `script-src` 放行实际脚本 URL。

<a id="react"></a>
### React：在共享根布局挂一次

在项目「设置 → 项目接入 → 网页反馈接入」点击 **下载 React / Vite 接入包**。将 ZIP 里的整个 `dancingai/` 目录解压到应用中，例如 `src/dancingai/`。目录已包含官方 React 组件、可选 Vite 源码插件、辅助模块和类型声明；继续用应用自己的 React / React DOM。更新时整体替换该目录。无需安装 DancingAI 服务或私有 npm 包。

也可以从项目配置指定的地址下载同一份交付物：

```bash
endpoint="$(jq -er '.endpoint' dancingai.connection.json)" &&
  curl -fsS -o dancingai-react-vite.zip "${endpoint}tools/dancingai-react-vite.zip" &&
  unzip dancingai-react-vite.zip -d src
```

下例假定根布局文件位于 `src/`、项目配置位于仓库根目录。已有同版 workspace 包或维护者提供的私有依赖时，可以继续从 `@dancingai/inspection-page/react` 导入同一个组件。旧版服务未提供 ZIP 时，先用[托管脚本](#script)，或请维护者从已构建的同版源码运行 `pnpm build:react-vite` 交付对应目录。

```tsx
import {DancingAI} from './dancingai/DancingAI.mjs';
import connection from '../dancingai.connection.json';

export function AppRoot({children}: {children: React.ReactNode}) {
  return (
    <>
      {children}
      <DancingAI endpoint={connection.endpoint} />
    </>
  );
}
```

按根布局文件的位置调整 JSON 的相对路径。在 React SPA 放到 App 根入口；SSR 框架放到共享根布局的客户端组件树中，例如 Next.js 在 `'use client'` 组件中导入，再由根布局渲染。传入完整项目地址，保留末尾的 `/`。只收集反馈时，保留现有托管项目即可。若还要点选 React 组件或 HTML 元素时显示源码位置，继续看[页面源码定位](#inspect-source)。单独的 `<DancingAI />` 或 `service={false}` 可用于本地检查，但不会将反馈写到这个远端项目。不要把令牌传给页面源码或打包环境。

<a id="script"></a>
### 托管脚本：不用安装组件包

在 HTML 模板中从项目配置填入 `data-endpoint` 和相对该地址的 `dancingai.js`；纯静态页可从「项目接入」复制已填好的脚本。将它放在 `<body>` 内、业务入口脚本之前；共享布局只放一次：

```html
<script src="https://feedback.example.com/team/projects/acme/dancingai.js"
        data-endpoint="https://feedback.example.com/team/projects/acme/"></script>
```

<a id="inspect-source"></a>
### 点选时显示源码文件和行号

先确定需要哪种信息：

| 想看到什么 | 怎么接 |
| --- | --- |
| 组件名、树、Props、能读取的状态 | 挂载网页入口后打开「React / Runtime Inspection」→「选择 Runtime 组件」。未做额外配置时，面板从浏览器里已渲染的 React 树探测，Hook 值按槽位显示。 |
| 点选组件或元素时看到源文件和行列 | Vite 应用加下方的 `objectSources`。它在源码转换时记录组件的**定义位置**和 HTML 元素的 **JSX 位置**。 |
| 线上反馈只有生成脚本坐标，需要还原源码 | 确认反馈采到了脚本 URL、行列和构建 ID，再按[私有 Source Map 指南](source-maps.md)发布同版映射。 |
| Hook 变量名或跨会话稳定定位 | 使用独立的增强 Runtime。网页的项目令牌不授权 Runtime；下方的 `objectSources` 也不提供这两项能力。 |

Vite dev 的 Source Map 能把**已有的脚本坐标**映射回源码。页面上点到一个元素时，浏览器不一定提供对应的组件定义坐标；开启 dev 本身不能替代这一步。

从[同一个接入包](#react)导入 Vite 插件。在现有 `vite.config.ts` 的 `plugins` 数组中加上官方插件，放在 JSX 转换插件之前，保留其余配置。已有同版包时可从 `@dancingai/vite-plugin/object-sources` 导入：

```ts
import { objectSources } from './src/dancingai/object-sources.mjs'

// Add to the existing plugins array, before the JSX transform.
objectSources({ reactComponents: true, htmlElements: true })
```

`reactComponents` 覆盖支持的具名顶层 React 定义；`htmlElements` 记录应用中原生 JSX 标签的位置。包中的组件或无法静态识别的定义可能没有位置。插件默认仅在 Vite 开发服务启用；只有明确需要部署可检查的页面时才考虑 `includeInBuild: true`，它会把源码路径和行列保留在产物中。使用 TanStack Start 时，按 `tanstackStart()` → `objectSources(…)` → React JSX 转换的顺序放置插件。这样先拆分路由模块，再为剩余的声明写入标记，并沿 TanStack 的映射还原到原文件。建议在真实的内页点选验收，不能只测首页。若要明确限制处理范围，可提供 `include: (file) => file.startsWith("src/")`，其路径相对于 Vite 根目录。保留既有 `<DancingAI endpoint={connection.endpoint} />` 或脚本：这一配置不添加第二个工具栏、不启动 API，也不改变反馈项目或凭据。

可在[可运行的 React 示例](../../examples/react-browser/README.md)中比较启用前后的效果。重启 Vite 并刷新目标页。在 React 面板点选应用自己定义的组件，查看「概览 → 对象概况」里的 `source`，对照编辑器中的文件和行列；再用「选择 HTML 元素」检查 JSX 位置。两个位置可以不同。只看到组件名或者只看到工具栏，都不能证明这一步通过。「未取得 renderer 版本证据」表示面板走了 Fiber 结构探测；即使这一提示仍在，也可独立核对 `source`。若要在反馈里保留组件位置，从选中的 React 面板加入组件信息，再检查反馈材料。

### 从入口检查走到端到端验收

1. 在工作台「项目接入」填写实际部署的网页 URL，点击「检查接入」打开该页，等待本项目入口回报。也可在实际页面展开 Inspection 工具栏，打开「反馈 → 反馈连接」，核对完整项目地址，再点「检查接入」发起只读 discovery。无令牌时可以检查 API 是否可达；要求认证的项目返回 401，只证明请求已到达服务，不能证明身份或权限。
2. 在网页的「反馈连接」输入 **submit** 令牌，点击「连接 / 重连」。看到「断开连接」表示**认证已连接**。普通连接在刷新后需要重新输入令牌。账户模式项目可勾选「在本标签页保持连接 30 分钟」：服务签发单独的短期 submit 凭据，原始令牌不写入存储。刷新后只为原项目和网页来源重连；断开、过期或轮换 submit 令牌后需重新授权。旧服务或清单模式请选择普通连接。
3. 已获测试写入授权时，选取页面元素，发送一条带唯一标记的「接入验证」反馈，在「反馈记录」核对原请求回执。确认已保存才算**提交验证通过**；结果不明时先核对原请求，勿另发一条。
4. 在本地 Agent／CLI 私有环境注入同项目的 **manage**，按[连接流程](#cli)运行 discovery，核对项目、身份及读权限，再列出 `open` 待办：

   ```bash
   dancingai --input '{"filter":{"status":"open","limit":100}}' feedback list
   ```

   以标记或原地址找到刚提交的 Annotation，用 `feedback read` 读回原文和材料；列表 `complete: false` 表示覆盖不全。确实完成并验证工作后，按[处理报告流程](#manage)观察依据、写入报告并读回 `addressed`。网页已连接、CLI 已列出待办、处理报告已保存是三个可独立核验的结果；不要把前一步当作后一步的证据。

| 卡在哪一步 | 先检查 |
| --- | --- |
| 没有工具栏 | React：确认实际路由经过共享根布局，查看控制台中的组件加载错误。脚本：确认 `dancingai.js` 加载成功、`script-src` 允许脚本。 |
| 工具栏出现，连接失败 | 确认令牌是配置中的项目签发的。跨源时核对浏览器实际 origin 是否已在项目中允许，以及 CSP `connect-src` 是否允许项目服务。 |
| 已连接，发送结果不明 | 到「反馈记录」核对原请求，保留原草稿和回执。 |

如果要求反馈带源码，先按[页面源码定位](#inspect-source)验收，再在回执对应的反馈里核对位置证据。仅在需要用生成坐标还原源码行列时，按[私有 Source Map](source-maps.md)操作。无论反馈服务运行在 Docker / Node 还是 Cloudflare Worker，外部应用都要在 CI 中用同一项目的 **manage** 凭据，私有发布与已部署 JS 同次构建的 Source Map。只有官方 Workbench 自身的映射由它的发布 CI 处理。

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
