# Next.js 项目

根 workspace 安装、构建主包后，在根运行：

```sh
node examples/nextjs/server.mjs
```

页面：http://127.0.0.1:5435/ ，后台：http://127.0.0.1:5435/dancingai/ui/ 。首次请求 Next 编译会稍慢。无需 Vite、代理或另一个服务端口。

需要接入三个位置：

- `app/page.jsx`：client component 中渲染 `<DancingAI />`；layout 仍为普通 Server Component。
- `next.config.mjs`：`withDancingAI(config, {includeInBuild: true})`，在 Next 的浏览器 renderer 前安装 Runtime，并复用已有 JSX、Hook 和样式插桩。浏览器编译和对应 SSR 副本使用一致标记，不对 RSC 生成浏览器组件身份。
- `server.mjs`：`createDancingAI()` 导出的 HTTP / upgrade handlers，先处理 `/dancingai/`，剩余请求交 Next 原 handlers。复用 Next 的应用端口，关闭时释放原资源。

当前适配支持 **Next 16.4.6 + Webpack + Node custom server**。示例显式 `webpack: true`。构建后的运行方式：

```sh
pnpm exec next build examples/nextjs --webpack
NODE_ENV=production node examples/nextjs/server.mjs
```

不宣称支持 Turbopack、Edge、serverless Route Handler 或 Next standalone output；这些部署不能直接套用这个 custom server。浏览器 Runtime 检查针对 Client Components，不能把 RSC 当成浏览器 Fiber。生产构建需 `includeInBuild: true` 才保留插桩。

`EXAMPLE_HOST`、`EXAMPLE_PORT` 可覆盖默认值。反馈数据在本目录 `.local/dancingai`。本例是私网公开 local 模式，认证应用仍走原服务认证合同。官方 custom server 说明：https://nextjs.org/docs/app/guides/custom-server 。

已验证 Next 16.4.6 开发模式：点击计数后读取命名 Hook count=1，经 UI 提交、公共 SDK 独立回读并在同端口后台打开同条记录；SSR 透传标记未产生 hydration 报错。生产 Webpack 构建已通过。
