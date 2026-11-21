# 已有 Node routes 的项目

从根 workspace 安装并构建主包后，在根运行：

```sh
pnpm exec vite build examples/node-routes
node examples/node-routes/server.mjs
```

页面：http://127.0.0.1:5433/ ，管理后台：http://127.0.0.1:5433/dancingai/ui/ 。`/api/health` 是原业务路由。前端是普通 React 计数器，`src/main.tsx` 渲染 `<DancingAI />`；`vite.config.mjs` 只插桩，不启动后端。

服务端接入在 `server.mjs`：

```js
import {createDancingAI} from '@dancingai/api/binding';
const dancingai = await createDancingAI({publicOrigin: 'http://127.0.0.1:5433'});

// 原业务请求处理器中，先交给 DancingAI；不属于挂载范围就继续业务 routes
if (await dancingai.handleRequest(request, response)) return;

// 原 listener 的 upgrade 路由
if (dancingai.handleUpgrade(request, socket, head)) return;

// 原宿主关闭流程
await dancingai.close();
```

默认挂载 `/dancingai/`，不另开端口。本例另显式配置 `projectId`、名称及 `.local/dancingai` 数据目录，避免与别的例子混用。必须在 body parser 和 SPA fallback 之前交给 handler，传完整原始 URL；Express 不要先剥掉前缀。`EXAMPLE_HOST`、`EXAMPLE_PORT` 可改监听地址。
