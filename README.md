# DancingAI

页内检查 React / HTML、提交反馈，并在工作台查看与处理记录。

## 连接已有的反馈项目

从项目设置复制一份 `dancingai.connection.json` 到应用根目录。React 应用在根布局挂载 [官方组件](docs/guides/project-quickstart.md#react)。React 接入包可从项目设置下载；使用其他框架时，按指南加载[托管脚本](docs/guides/project-quickstart.md#script)。页面与[官方 CLI](docs/guides/project-quickstart.md#cli)共用这份文件的项目地址。页面使用 submit 提交，Agent 使用 manage 读取和处理；令牌都在使用时提供。

完整步骤见[项目快速入门](docs/guides/project-quickstart.md)。需要在页面点选时看到源码文件和行号，按[页面源码定位](docs/guides/project-quickstart.md#inspect-source)加 `objectSources`。连接已有项目无需另启本地服务。

## 本地检查与内嵌服务

仅需本地 React／HTML 检查时，在 React 页面渲染：

```tsx
import {DancingAI} from '@dancingai/inspection-page/react';

<DancingAI />
```

需要完整 Runtime 和内嵌服务时，Vite 加入一个插件，**API、Runtime 和管理 UI 都挂在应用自身的 `/dancingai/` 路径，共用原端口**：

```ts
import {dancingAI} from '@dancingai/vite-plugin';

plugins: [dancingAI({service: true, includeInBuild: true}), react()]
```

接入插件后会默认生成标准 linked Source Map，源码位置不需要再单独配置 `build.sourcemap`。Source Map 只负责把生成代码位置还原到源码文件和行列；使用 `dancingAI({service:true})` 时，开发服务器会自动提供只读项目 Source provider，无需额外配置。组件反馈提交时自动附带所引用文件的磁盘快照、摘要与采集时间；快照与运行中构建是否一致会明确标为未核对。服务端不会因为收到 `file` 路径就读取或暴露调用方文件系统。

无需另起服务或配置代理。默认数据保存到应用根目录 `.local/dancingai`，管理后台地址为 `/dancingai/ui/`；插件处理 HTTP、WebSocket、服务创建及关闭。`service: true` 是私网公开 local 模式，适用于本机／局域网开发；`includeInBuild` 显式让构建后的前端保留检查能力，服务挂载由 Vite dev / preview 提供。生产 Node 后端按[后端嵌入文档](.docs/embedding.md)接入。

六种完整实接代码见 [examples](examples/README.md)：Vite 内嵌、已有 Node routes、Next.js、独立服务、script 直引、浏览器插件／油猴注入。已有服务时省略 `service`，使用 `endpoint` 指向它；认证 Runtime 沿用可信宿主接入。

不走构建配置的页面，只需加载服务提供的脚本：

```html
<script src="https://service.example.com/dancingai/dancingai.js"
        data-endpoint="https://service.example.com/dancingai/"></script>
```

脚本使用相同的反馈服务；没有框架插桩时可检查 HTML，并尝试只读获取 React 组件树、props 和状态槽位；插桩补充源码位置、Hook 变量名和完整 Runtime。跨源服务需允许页面 origin。[脚本示例](examples/script-tag/README.md) · [油猴示例](examples/userscript/README.md) · [浏览器扩展示例](examples/browser-extension/README.md)

**iframe 页面**：面板与想法固定在可协作的最外层，切换 iframe 只改变检查目标；同源自动接入，跨域双方接入并允许对应 origin 后协作。[场景、配置与限制](examples/iframes/README.md)。

**只想在浏览器本地使用**：React 渲染 `<DancingAI service={false} />`，无需 Vite 插件；脚本用 `<script src="./dancingai.js" data-service="false"></script>`。想法和材料留在当前站点的浏览器存储，可复制给 AI 或导出，不访问 DancingAI 服务。[本地模式示例与流程](examples/local-only/README.md)

**React 项目未配置我们的 Vite 插件**：直接渲染 `<DancingAI />` 也能进入本地检查，无需服务端。组件树、props、状态槽位可读时直接展示；无法确认的源码和 Hook 名称保持缺失。[React 无插件示例](examples/react-browser/README.md)

在 **React / Runtime Inspection** 里，从组件树或页面上选中组件就会直接显示 Props 和可用状态。对象和数组可以在原处展开；原始 JSON 仍可单独查看。内嵌 Vite Runtime 在检查器打开时会随组件数据更新快照；没有更新通知的宿主可以点刷新重新取样。

## 运行本仓库

需要 Node **24.21+（小于 25）**、pnpm **10.33.0**。在根目录执行：

```sh
pnpm install --frozen-lockfile
pnpm dev
```

启动会自动构建所需主包与新 Workbench，然后启动 [Runtime Playground](playground/README.md) 的 **5432** 端口。管理后台 `/dancingai/ui/` 默认提供九入口产品工作台；页面检查使用当前 Inspection Studio（v2）：

- Runtime Playground：`http://<局域网IP>:5432/`
- API／Runtime：`http://<局域网IP>:5432/dancingai/`
- 新 Workbench：`http://<局域网IP>:5432/dancingai/ui/`

默认监听 `0.0.0.0`，启动日志显示实际局域网访问地址。多网卡时可用 `DANCINGAI_DEV_ORIGIN=http://192.168.2.178:5432 pnpm dev` 指定访问地址。Ctrl+C 关闭本次实例，不删除数据。

`pnpm check:playground` 在同一个开发应用上运行浏览器场景；`pnpm dev:reading-room` 显式启动 Reading Room 接入样例。

[Agent 文档与 llms.txt](docs/llms.txt) · [页面探索与自动化](packages/page/docs/agents/README.md) · [开发与局域网接入](.docs/development.md) · [后端嵌入接入](.docs/embedding.md) · [维护地图与检查](.docs/maintenance.md) · [可选平台宿主](hosts/README.md) · [本地文件工作台](workbench/README.md) · [部署指南](deploy/README.md)
