# 独立服务 + 前端

主包构建后，分别在根目录的两个终端运行：

```sh
node examples/standalone/service.mjs
```

```sh
pnpm exec vite examples/standalone
```

前端：http://127.0.0.1:5434/ ，服务／管理后台：http://127.0.0.1:8834/dancingai/ui/ 。这一个例子有意分为两个端口，对应独立部署。

`service.mjs` 使用同一 `createDancingAI()` 创建服务，显式允许前端 origin；`vite.config.mjs` 只配置远程 endpoint，不挂服务；`src/main.tsx` 渲染 `<DancingAI />`。

```js
dancingAI({endpoint: 'http://127.0.0.1:8834/dancingai/', includeInBuild: true})
```

服务端数据保存到本目录 `.local/dancingai`，实时 Runtime 默认内存。`EXAMPLE_HOST` 可统一切换具体私网 IP；`SERVICE_PORT`、`FRONTEND_ORIGINS`（逗号分隔）配置服务，`DANCINGAI_ENDPOINT` 配置前端。默认允许 5434、5436、5437；跨源的 HTTP 及 WebSocket 都需真实允许的页面 origin。

前端生产文件也可以连接该独立服务，但应按实际部署地址重新配置 endpoint 和允许的 origins。这个例子是私网公开 local 服务，未将它冒充公网认证部署。
