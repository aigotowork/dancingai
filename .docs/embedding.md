# 将 DancingAI 挂到已有后端

应用可以在同一个域名、端口和进程中提供自己的业务、DancingAI API 与管理 UI。公共入口是 `@dancingai/api/binding` 的 `createInspectionServiceBinding`，它不新建 listener，也不接管进程信号。

这里的“目录”指 URL 前缀，例如 `/dancingai/`。反馈数据另存放在应用选择的磁盘目录或 SQLite 数据库；管理 UI 的同版静态资产已随 API 包提供，无需另复制一套前端构建。动态 API 和 Runtime WebSocket 也由 binding 处理，不能只把静态文件夹交给 Web 服务器。

## Vite 应用：使用已封装入口

```ts
import {dancingAI} from '@dancingai/vite-plugin';
plugins: [dancingAI({service: true, includeInBuild: true}), react()]
```

这会直接在 Vite dev / preview 的原 listener 挂载 `/dancingai/`，内部处理存储、local Runtime、管理 UI、HTTP/upgrade 分发及关闭，不另开端口。默认数据为 Vite root 下 `.local/dancingai`。可用 `service: {basePath, dataDirectory, projectId, name}` 覆盖默认值。这是显式私网公开模式；生产认证服务使用下面的原生 binding。`vite build` 只构建页面，不创建后端。

嵌入服务会直接提供一个默认项目（ID 为 `local`），不用注册或输入令牌。省略 `service` 时只启用插桩。多个项目共用的服务使用[独立项目部署](../service/docs/projects.md)，客户端需要明确项目地址。

## 已有 Node routes：直接导入 handler

```js
import {createDancingAI} from '@dancingai/api/binding';
const dancingai = await createDancingAI({publicOrigin: 'http://127.0.0.1:5433'});
// 业务请求分发中
if (await dancingai.handleRequest(request, response)) return;
// listener 的 upgrade 分发中
if (dancingai.handleUpgrade(request, socket, head)) return;
// 宿主停止时
await dancingai.close();
```

这是和 Vite 使用的同一简易服务 factory，不启动 listener，默认挂 `/dancingai/`。可选 `dataDirectory`、`basePath`、`projectId`、`name` 和 `allowedOrigins`，默认 `.local/dancingai`、`/dancingai/`、`local`、`DancingAI`。此入口显式选择专用私网公开模式；自有认证权限使用下一节低层 binding。

## Next.js

客户端 `withDancingAI` 从 `@dancingai/vite-plugin/next` 导出，服务端 `createDancingAI` 从 `@dancingai/api/binding` 导出。Next custom Node server 转交 HTTP 和 upgrade，前端渲染 `<DancingAI />`。同一进程、同一端口，不借用 Vite。

当前支持 Next 16.4.6 的 Webpack 路线。完整示例见 [nextjs](../examples/nextjs/README.md)；App Router 的单个 HTTP Route Handler 无法承接长连接 WebSocket，不能宣称仅导出 GET/POST 就完成 Runtime。Turbopack、Edge 和 serverless 不在当前支持范围。

## HTML 与插件注入

### 无服务端的本地模式

`DancingAI.mount({service: false})`、`<DancingAI service={false} />` 或脚本标签 `data-service="false"` 会关闭服务发现、上传和 Runtime 借用；不能同时设置 endpoint 或要求 runtime 模式。可本地检查 HTML、记录想法、复制文本和导出含附件字节的上下文 JSON。加载自包含脚本后可断网使用；离线刷新仍由宿主提供页面和脚本缓存。完整流程与存储边界见 [local-only](../examples/local-only/README.md)。

### 连接服务

服务部署好后，普通 HTML 或任何未使用构建插件的页面可直接引入：

```html
<script src="https://service.example.com/dancingai/dancingai.js"
        data-endpoint="https://service.example.com/dancingai/"></script>
```

`data-endpoint` 指向服务根路径，跨源时服务必须允许页面的 origin。也可不设置此属性，仅加载 `window.DancingAI`，再调用 `DancingAI.mount({endpoint})`；返回句柄包含 `ready`、`mode`、`open()`、`dispose()`。配置支持 `mode: 'auto' | 'html' | 'runtime'`；默认自动复用完整插桩 Runtime，否则使用本地 HTML 及只读 React 检查。`html` 显式关闭 React 观察；`runtime` 要求已安装完整 Runtime。返回的 mode 为 `local`（本地 HTML／React）、`html`（显式只用 HTML）或 `runtime`（完整插桩宿主）；是否连接反馈服务由 service／endpoint 独立决定。没有插桩时不提供组件源码位置或 Hook 变量名，状态按槽位展示。能力和真实验收环境见 [React 无插件示例](../examples/react-browser/README.md)。

油猴可注入相同脚本，见 [userscript](../examples/userscript/README.md)。浏览器扩展需要在页面的 MAIN world 执行；Chrome MV3 扩展须将脚本打包到扩展中，不能远程执行代码。注入仍受页面 CSP、跨源访问和 HTTPS 混合内容限制。

六种模式的可运行对照见 [examples](../examples/README.md)。

## 接到已有 Node listener

下面展示组合位置，`appAccess` 是宿主已有的身份/权限适配，`appInspection` 是下一节说明的 Runtime 服务配置；业务路由与错误处理保留在宿主中。

```js
import {createInspectionServiceBinding} from '@dancingai/api/binding';

const dancingai = await createInspectionServiceBinding({
  mount: {publicOrigin: 'https://app.example.com', basePath: '/dancingai/'},
  server: {id: 'my-app-feedback', name: 'My App Feedback'},
  feedback: {
    kind: 'owned',
    input: {
      cwd: dataDirectory, workspaceRoot: dataDirectory,
      configFile: false, storage: {kind: 'files'},
    },
    space: {
      id: 'review', name: 'Review',
      directory: 'annotations', contextDirectory: 'contexts',
    },
  },
  access: appAccess,
  inspection: appInspection,
  // workbench 默认使用 API 包内置的同版管理 UI
});
```

在现有请求处理器中，先尝试 DancingAI，再进入业务路由：

```js
// 在现有 async 请求处理器内；放在 JSON body parser 和 SPA fallback 之前
if (await dancingai.handleRequest(request, response)) return;
// 继续原来的业务路由
```

完整 Runtime 还需要现有 HTTP server 转交升级请求：

```js
server.on('upgrade', (request, socket, head) => {
  if (dancingai.handleUpgrade(request, socket, head)) return;
  // 交给宿主已有的其他 WebSocket 路由
});

// 宿主自己的停止流程中
await dancingai.close();
```

传入原始、完整的 `request.url`，例如 `/dancingai/api/v1/feedback-service/discovery`；不要先去掉挂载前缀。Express 等会改写 `req.url` 的 router 应在改写前转交，或由宿主恢复完整外部路径。请求不属于此挂载时，`handleRequest` 返回 false，并保持请求体和响应未消费。

对应入口为：

| 地址 | 用途 |
| --- | --- |
| `/dancingai/ui/` | 内置反馈管理后台 |
| `/dancingai/service.json` | 服务描述 |
| `/dancingai/api/v1/feedback-service/…` | 反馈公共 API |
| `/dancingai/runtime`、`/dancingai/client` | 配置 Inspection 后的 Runtime / Client WebSocket |

前端插件指向同一个服务根路径：

```ts
dancingAI({endpoint: 'https://app.example.com/dancingai/', includeInBuild: true})
```

## 服务配置与当前边界

`access` 复用宿主身份与授权，方法是 `authenticate(request)` 返回 `{id, displayName?}`，`authorize(request, principal, spaceId)` 返回 `{read, create, reply, setStatus}` 或拒绝。后台当前记录观察还需显式的 `observation` 授权，含真实数据范围及 generation；完整类型以公共 `ServiceAccessAdapter` / `ServiceGrant` 声明为准。[现有嵌入配方](../service/recipes/embedded.mjs)演示专用公开工作区的完整授权、数据存储和退出处理；该配方仅配置 Feedback/Context，没有安装 Runtime。

`inspection` 用于接入完整 Runtime，可由 binding 创建并关闭（`kind: 'owned'`），也可借用宿主已有 binding（`kind: 'borrowed'`，生命周期仍由宿主负责）。已有认证 Runtime 的组合形状为：

```js
const appInspection = {
  kind: 'owned',
  projectId, // 已在原生服务中创建的项目
  options: {
    mode: 'hosted', profile: 'durable-v1',
    foundation: {repositories, operatorSecret},
  },
};
```

`repositories` 是已初始化的原生 SQLite repositories，`operatorSecret` 使用同一实例的原凭据。项目、允许的页面 origins、凭据和认证接入沿用原生服务合同；Feedback 的登录适配不会自动替代 Runtime 的认证。省略 `inspection` 得到 Feedback/Context/管理服务，无法提供 React Runtime 连接。

**目前 `<DancingAI />` 加 `dancingAI()` 的最简组合已验证 local Runtime。认证 Runtime 的一组件接入尚未打通，仍需现有可信宿主配置；不能把上面的认证后端与最简组件直接配对就宣称完整接入成功。** `connectionMode: 'local'` 只声明已有 binding 的连接模式，不会把认证 binding 转换成无认证 Runtime。现在也可以直接让公共 binding 创建 local Runtime：

```js
inspection: {kind: 'local', projectId: 'reading-room'}
```

该模式仅用于显式 public 的私网服务，binding 创建、打开并关闭 local Runtime；WebSocket 校验精确 Host/Origin。实时 Runtime 状态默认在内存，Feedback/Context 使用配置的持久存储。实接样例见 [Reading Room](../examples/reading-room/README.md)：页面、API、Runtime 与管理 UI 全部由 5432 自身 listener 提供，前端使用 `/dancingai/` 相对 endpoint，无需 8823。这些中间件、upgrade 和清理已收进公共 Vite 插件，Reading Room 只配置 `service`。
