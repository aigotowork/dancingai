# 开发与接入

根目录执行 `pnpm dev` 会准备主包和新 Workbench，然后启动 [Runtime Playground](../playground/README.md)。`/dancingai/ui/` 默认提供九入口产品工作台；页面检查工具默认使用当前 v2 Inspection Studio。页面、API、Runtime 和管理 UI 共用 **5432**，不再启动 8822/8823 独立服务或 6296 HMR 后台。无需先手工构建；完整维护构建仍为 `pnpm build`。

默认监听 `0.0.0.0:5432`。启动日志中的 `/` 是 Runtime Playground，`/dancingai/ui/` 是新 Workbench；页面检查工具可检查 Playground 或其他已接入页面。`DANCINGAI_DEV_PORT` 可调整开发端口，`pnpm check:playground` 使用同一个应用运行浏览器检查。

`pnpm dev` 现在同时拥有依赖准备、持续监听和开发服务；不需要每轮调试或交付后手工构建。`pnpm dev:reading-room` 使用同一机制。首次启动建立增量缓存，之后只准备变化的包及其消费者，并检查上次发布的文件是否完整。

| 修改内容 | 自动处理 | 如何看到结果 |
| --- | --- | --- |
| 包源码、资源、package.json 导出、tsconfig.json | 合并连续编辑，按依赖顺序增量编译、检查公开导出并发布到 dist | 出现 `[dev] Ready` 后手动刷新 |
| Playground、Workbench 前端源码 | 由原 Vite 源码链路处理；Reading Room 的 Workbench 使用重新构建的资源 | 手动刷新 |
| 开发 Node 进程实际加载的包模块 | 本批全部编译成功后，以新 Node 进程重启服务，清除 ESM 缓存 | 等待地址重新打印后刷新 |
| Vite 配置及 Vite 识别的配置依赖 | 自动重启开发子进程 | 等待地址重新打印后刷新 |
| 根 package.json、锁文件 | 重查依赖包并重启；新增依赖仍先运行 pnpm install | 等待 Ready 后刷新 |
| 开发工具脚本本身 | 重新运行 pnpm dev 以载入监听器的新实现 | 等待 Ready 后刷新 |

Playground 和 Reading Room 默认关闭 HMR；已打开的页面不会被编译器强制刷新，因此选择和输入可继续保留。手动刷新会清除 Vite 服务端转换缓存，再读取当前产物。需要 HMR 时显式设置 `DANCINGAI_DEV_HMR=1`。浏览器页面是否在手动刷新后恢复未提交内容，仍由产品自身持久化规则决定。

增量编译暂存、TypeScript build info、输入状态和已发布文件清单位于 `node_modules/.cache/dancingai-dev`，均为可重建缓存。编译不会先删除运行中的 dist；每个文件通过临时文件 rename 替换，本批下游编译失败会恢复之前的字节；发布日志会在构建子进程中断后或下次启动时恢复未提交的替换。编译期间开发 HTTP 请求等候当前批次完成，失败后保留上一版产物和原服务，终端显示诊断并继续等待修改。编译中再编辑会排入下一批，不会启动竞争构建。

同一 checkout 只允许一个 `pnpm dev` 监听器写产物，重复启动会提示原进程 PID，不会终止它。根构建命令使用同一把锁，活动监听器运行时会拒绝并发构建，避免清空它正在使用的 dist。普通正式构建/打包仍是独立交付路径。需要交付构建时先停止监听器，再执行正式构建与对应检查。内核监听资源不足时自动降级为 500ms 轮询，也可通过 `CHOKIDAR_USEPOLLING=1 pnpm dev` 显式启用。

相关实现：[构建与发布](../scripts/dev-build.mjs)、[监听与子进程](../scripts/dev.mjs)、[Vite 服务](../scripts/dev-server.mjs)。`pnpm check:dev` 在临时工作区与独立端口验证依赖传播、编译失败回滚及修复、连续编辑、新增/删除导出、丢失产物恢复、页面输入保持、后端/配置重启、数据保留及退出清理；交付仍使用 `pnpm build` 和受影响模块的检查。

## 组件与服务接入

React 接入 `<DancingAI />` 使用当前 Inspection Studio，和其他 Page 入口共用工作区及反馈面板。

```ts
import {dancingAI} from '@dancingai/vite-plugin';
plugins: [dancingAI({service: true, includeInBuild: true}), react()]
```

`service: true` 创建本例专用的私网公开服务，默认挂到当前端口 `/dancingai/`，数据位于 Vite root 下 `.local/dancingai`。HTTP／WebSocket、中间件顺序、关闭和 Vite 重启清理由公共插件负责。支持 Vite dev 与 preview；静态文件发布不会启动服务。需要指定配置时：

```ts
dancingAI({
  service: {
    basePath: '/dancingai/',
    dataDirectory: '.local/dancingai',
    projectId: 'my-app',
    name: 'My App',
  },
  includeInBuild: true,
})
```

四个字段均可省略。dataDirectory 相对 Vite root；projectId 同时作为此专用服务和反馈空间的稳定身份。Reading Room 显式设置项目名称和原数据路径，以保留已保存反馈。实际业务侧只有 [`src/main.tsx`](../examples/reading-room/src/main.tsx) 的组件与 [`vite.config.mjs`](../examples/reading-room/vite.config.mjs) 的插件配置，无自定义服务装配文件。

已有服务可省略 `service`，用 `dancingAI({endpoint: '/existing-service/', includeInBuild: true})`。插件在 React renderer 启动前安装 Runtime、组件定义、Hook 源码映射和样式提示；组件连接服务并挂载现有反馈工作区。包括 React 组件树、Props/Hook、组件和 HTML 选取、Context 与反馈提交。浮层在独立 Shadow DOM 中，业务界面可正常选取。普通插件构建默认移除开发插桩，`includeInBuild` 是显式保留开关。

## 局域网

```sh
pnpm dev
```

Playground 默认监听所有 IPv4 网卡，并选择本机外部私网 IPv4 作为访问地址。多网卡可使用 `DANCINGAI_DEV_ORIGIN=http://192.168.2.178:5432` 明确选择地址；`DANCINGAI_DEV_HOST` 覆盖监听地址。Playground 使用 `DANCINGAI_DEV_PORT` 调整应用端口，Reading Room 使用 `EXAMPLE_READING_PORT`。普通接入的 Vite 插件在监听 `0.0.0.0`、`::` 或 `host: true` 时，应通过 `service.publicOrigin` 指定实际 HTTP 访问 origin。服务仍校验 WebSocket Host/Origin，并使用固定端口。此简易模式是专用公开工作区，不提供认证租户边界。普通 HTTP 的系统剪贴板、屏幕捕获受浏览器能力限制。

Playground 的样例状态与内部开发草稿在内存中；反馈、Context 及附件由文件存储保存到根 `.local/playground/dancingai`。`DANCINGAI_PLAYGROUND_DATA` 可显式选择独立开发/测试目录。Reading Room 使用 `pnpm dev:reading-room` 启动，原笔记仍只在内存中，原反馈数据路径保留。local Runtime 实时状态默认在内存。Playground 始终挂载开发对象及外层检查工具。

## 原有独立服务

`service/` 仍保留独立服务部署能力，但根开发命令不再调用它。旧 `.local/lan-http` 数据及 private receipt 保留在磁盘，未迁移进 Reading Room，未删除。已有认证实例必须使用原 private receipt；恢复和迁移遵循[生产服务文档](../service/README.md)。认证 Runtime 的简易组件入口尚未打通，沿用可信宿主合同。

保留 `.local`、私有恢复文件和活动产物。构建只更新明确拥有的输出；停止仅限本次启动的实例。
