# 让线上反馈定位到发布版本的源码

本指南处理已经捕获到的生成脚本坐标。如果你的目标是开发时点选组件或元素就能看到原始位置，先看[页面源码定位](project-quickstart.md#inspect-source)。

Docker / Node 和 Cloudflare Worker 都支持私有 Source Map。网页用 **submit** 提交反馈，CI 用同一项目的 **manage** 发布构建。项目所有者可在项目设置中获取或签发凭据。

| 页面能提供的证据 | 反馈能定位到哪里 |
| --- | --- |
| 页面内存中的原始位置 | 选中对象已有源码文件和行列时，反馈直接使用这些位置。DancingAI 工作台可记录具名 React 组件的定义位置和 HTML 元素的 JSX 位置。 |
| 生成脚本 URL、行列和构建 ID | CI 上传同版私有 map 后，服务端在同一项目中按完整脚本 URL 和行列还原源码位置。浏览器不会下载或解析这份 map。 |
| 普通 React 或 HTML | 可以提交元素、可发现的组件信息和现场材料。只有选中对象提供原始位置或可匹配的生成坐标时才会显示源码路径；否则保留现场并提示缺少位置。 |

托管工作台内置的 React 面板使用只读观察。工具可以展示构建提供的组件定义位置；Hook 变量名和跨会话的稳定组件定位需要增强 Runtime。选中的对象如果没有原始位置，也没有采集到生成坐标，已发布的 Source Map 无法补出这个位置。仍可将现场、截图和说明加入反馈，提交使用项目的 submit 授权。

## 构建页面与映射

在应用的 CI 中一次确定项目 ID、构建 ID 和静态文件部署地址。DancingAI 地址读取[应用根目录的共享配置](project-quickstart.md#connection)。示例使用项目 `acme`，Vite 将 HTML 中的 `%VITE_...%` 替换为本次构建值。其他构建器使用等价的模板替换。每份不同输出使用唯一 ID（字母、数字、下划线或短横线，最多 128 位）；回滚使用原产物和原 ID。

```bash
export VITE_PROJECT_ID=acme
export VITE_BUILD_ID="release-123"   # 换成此次 CI 的唯一构建号
export ASSETS_BASE=https://app.example.com/shop/
VITE_DANCINGAI_ENDPOINT="$(jq -er '.endpoint' dancingai.connection.json)" &&
  export VITE_DANCINGAI_ENDPOINT
```

在业务应用的 Vite HTML 入口中，将脚本放在 `<body>` 内、业务入口模块之前，让工具先登记页面版本。地址由共享配置填入。[React 接入包](project-quickstart.md#react)的组件和浏览器 mount 接口同样支持 `sourceBuild: {projectId, buildId}`。

```html
<script src="%VITE_DANCINGAI_ENDPOINT%dancingai.js"
        data-endpoint="%VITE_DANCINGAI_ENDPOINT%"
        data-project-id="%VITE_PROJECT_ID%" data-build-id="%VITE_BUILD_ID%"></script>
```

反馈还需要选中对象的源码位置。已有组件或对象的原始位置可以直接保存。对没有位置的 HTML 元素，在业务代码创建或挂载元素的位置调用 `window.DancingAI.markFeedbackSource(element, new Error())`，让反馈记录该处的脚本 URL 和行列。仅注入工具栏和版本号无法推导任意 DOM 的创建位置。

## 在 CI 发布同一份构建

在 Vite 配置中设置 `build.sourcemap: 'hidden'`。从应用根目录构建一次，保留同次生成的 JS 与相邻的 `.js.map`。示例假设产物目录为 `dist`，部署时其内容挂在 `ASSETS_BASE` 下（含子路径和末尾斜线）。使用 CDN 时填写浏览器实际加载业务 JS 的地址。

```bash
pnpm exec vite build --base="$ASSETS_BASE" && (
  tmp="$(mktemp -d ./.dancingai-source-map.XXXXXX)" || exit 1
  trap 'rm -rf -- "$tmp"' EXIT
  status="$(env -u DANCINGAI_TOKEN curl --disable --globoff --fail --silent --show-error \
    --output "$tmp/dancingai-v5.mjs" --write-out '%{http_code}' -- "${DANCINGAI_ENDPOINT}tools/dancingai-v5.mjs")" &&
  { [ "$status" = 200 ] || { printf 'SDK download returned HTTP %s\n' "$status" >&2; exit 1; }; } &&
  mv -f -- "$tmp/dancingai-v5.mjs" ./dancingai-v5.mjs
)
```

这个步骤从下载文件导入 Source Map 发布 SDK。使用 Node.js 24.21.0 至 24.x，将同一项目的 **manage** 令牌注入 CI 私有变量 `DANCINGAI_TOKEN`，在应用根目录执行以下代码。普通 Vite map 默认按 map 文件目录解析路径。如果使用 DancingAI Vite 插件生产构建，其 map 中的路径已经相对项目根目录，请先设置 `export DANCINGAI_SOURCE_PATHS=project-relative`。日常查看及提交反馈使用 [`dancingai` 命令](project-quickstart.md#cli)。

```bash
node --input-type=module <<'JS'
import {collectSourceBuild, publishSourceBuild} from './dancingai-v5.mjs';
const env = process.env;
const publication = await collectSourceBuild({
  projectId: env.VITE_PROJECT_ID, buildId: env.VITE_BUILD_ID,
  assetsBase: env.ASSETS_BASE, output: 'dist', sourceRoot: '.',
  sourcePaths: env.DANCINGAI_SOURCE_PATHS,
});
console.log(await publishSourceBuild({
  endpoint: env.VITE_DANCINGAI_ENDPOINT, token: env.DANCINGAI_TOKEN, publication,
}));
JS
```

回执应显示同一项目、构建 ID、脚本数量和 `published` 或 `unchanged`。同一 ID 上传不同内容会返回 409。请私下保留同次构建的 JS 和 map，以便补传；公开部署只包含页面资源。上传内容含映射与脚本摘要，不含源码正文。Cloudflare 将构建保存在既有私有 R2 桶，重启不影响已发布的版本。发布接口仅接受 CI 的项目凭据，不接受网页请求或账号会话。

## 从反馈验证

在工作台「源码版本」查到本次构建，再在实际部署页面用 submit 连接，选取一个已标记的元素提交测试反馈。用 manage 打开这条反馈，核对项目、版本、源码路径与行列。如果原始位置来自 map，其依据为 `source-map`。版本列表本身不能证明页面加载了该构建。

也可用已下载的 SDK 从 CI 或 Agent 验证。沿用同一份项目配置和 manage 令牌，设置 `FEEDBACK_ID` 为实际反馈地址，运行：

```bash
node --input-type=module <<'JS'
import {openProjectClient} from './dancingai-v5.mjs';
const client = await openProjectClient({connectionConfig: '@./dancingai.connection.json'});
console.log(await client.readSourceBuilds({buildId: process.env.VITE_BUILD_ID}));
console.log(await client.readFeedbackSourcePositions({feedbackId: process.env.FEEDBACK_ID}));
JS
```

| 反馈结果 | 要核对的配置 |
| --- | --- |
| `no-position` | 选中对象是否记录了原始或生成坐标 |
| `no-build` | 实际部署 HTML 的两个 data 属性或 mount 的 sourceBuild |
| `missing-build` | CI 回执中的项目和构建 ID 是否与反馈一致；补传原构建后重新读取 |
| `unknown-script` | 对比记录中的脚本完整 URL 与上传清单，包括 CDN、路径和查询串 |
| `unmapped` | 该生成行列是否有映射，sources 路径模式是否与构建工具一致 |
| `unregistered-project` 或版本列表 `unconfigured` | 宿主是否配置映射存储，页面项目 ID 是否正确 |
| `unavailable` | 当前版本的私有存储是否可读；保留反馈并重开核对 |
