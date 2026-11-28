# 接入方式

所有示例共用根 workspace：在根目录执行 `pnpm install --frozen-lockfile`，首次使用先 `pnpm build`；Next 额外构建不在主包构建内。不要在示例里另装依赖。已有活动实例时先阅读维护指南，避免覆盖其构建输出。

| 模式 | 示例 | 前端接入 | 服务端接入 | 默认地址 |
| --- | --- | --- | --- | --- |
| 纯前端 Vite 项目，内嵌前后端 | [reading-room](reading-room/README.md) | `<DancingAI />` | `dancingAI({service: true})` 自动挂当前 Vite listener | 页面 5432，后台 5432/dancingai/ui/ |
| 已有 JS routes 的 Node 服务 | [node-routes](node-routes/README.md) | `<DancingAI />` + Vite 插桩 | 导出的 HTTP / upgrade handler，由业务 listener 分发 | 页面与后台共用 5433 |
| Next.js 应用 | [nextjs](nextjs/README.md) | `<DancingAI />` + `withDancingAI` | Next custom Node server 挂相同 handlers | 页面与后台共用 5435 |
| 独立服务，前端远程接入 | [standalone](standalone/README.md) | `<DancingAI />` + `endpoint` | 独立 Node 服务，显式允许前端 origin | 前端 5434，服务／后台 8834 |
| HTML script 直引 | [script-tag](script-tag/README.md) | 一个 `<script>`，不需要构建 | 使用独立或已有挂载的服务 | 页面 5436，服务 8834 |
| 油猴／浏览器插件注入 | [userscript](userscript/README.md)、[browser-extension](browser-extension/README.md) | 向页面注入同一个脚本 | 使用独立或已有挂载的服务 | 页面 5437，服务 8834 |
| 纯浏览器本地使用 | [local-only](local-only/README.md) | `data-service="false"` 或 `<DancingAI service={false} />` | 无需 DancingAI 服务端 | 静态页面 5438 |
| iframe 同源自动接入／跨域协作 | [iframes](iframes/README.md) | 原组件或 script，按 origin 配置跨域协作 | 无服务或各文档原 endpoint | 5446、5447 用于模拟不同 origin |
| React 基础检查与源码定位 | [react-browser](react-browser/README.md) | `<DancingAI />`，可选 `objectSources` | 无需服务端，可显式指定 endpoint | 页面 5439 |
| 第三方对象适配（原生 Canvas 2D / Cocos Creator 3.x） | [adapter-extension](adapter-extension/README.md) | 通用 ObjectInspectionProvider + registerObjectInspectionProvider | 无服务，使用正式对象面板 | 页面 5463 |
| Konva / Fabric / Pixi / Three 画布开发调试 | [canvas](canvas/README.md) | `<DancingAI />` + 画布实例注册 | 无服务示例，复用原反馈存储 | 页面 5460 |
| 统一对象洞察独立实验 | [object-inspection](object-inspection/README.md) | 复用已有Konva适配器，桥接对象/关系/可选能力；含无视觉地图数据 | 无服务，与原runtime隔离 | 页面 5462 |

纯浏览器使用是独立于加载方式的存储选择：脚本直引、插件注入、React 组件均可关闭服务。本地模式不要求构建期插桩，保留 HTML 检查、想法、复制和导出；不开启远程 Runtime。

这些例子使用专用文件存储、私网公开 local Runtime。API、Context、Runtime、管理 UI 都复用同一实现。生产认证宿主沿用原 binding 的权限和认证合同；这些公开例子不宣称支持公网上的认证隔离。

脚本可用于普通 HTML 或 React 页面；没有框架插桩时提供 HTML 检查及只读 React 组件树、props 和状态槽位，不提供源码位置或 Hook 变量名。已有同 endpoint 的早期框架 Runtime 时自动复用完整 Runtime。远程服务必须允许页面 origin；HTTPS 页面也需要 HTTPS 服务。

Vite 和 Next 的配置不能互换：Next 示例当前使用 **Next 16.4.6、Webpack、自定义 Node server**，不适用于 Turbopack、Edge 或只允许无状态 Route Handler 的部署。完整 Runtime 需要长期 WebSocket，不能把 HTTP Route Handler 当成全部接入。

运行各示例后，可在根执行 `node examples/test/verify-running.mjs vite node standalone next`，验证真实计数 Hook、UI 提交、独立 SDK 回读及同记录后台。该脚本会创建带 verification 标记的示例反馈；局域网 Reading Room 可用 `READING_ROOM_ORIGIN=http://192.168.2.178:5432` 指定。需要系统 Chrome 或设置 `CHROME_EXECUTABLE`。

在根执行 `node examples/test/verify-source-builds.mjs`，可在临时数据目录验证 Reading Room 的本地 Vite 定位、中央服务的两个发布版本、补传映射，以及 Workbench 向 Agent 复制坐标。接入方式见 [Reading Room 发布配方](reading-room/README.md#发布构建的私有-source-map)。

要在正在运行的 Playground 和 Workbench 中实操上传，使用[最小发布示例](source-build-demo/README.md)。它构建真实制品并复用现有服务。

运行独立服务及 script-tag、userscript 的示例 server 后，执行 `node examples/test/verify-browser.mjs`，验证脚本直引和页面环境注入后的实际发送、SDK 回读及页面地址保留。油猴平台 API 在自动化中映射为 DOM 注入；油猴安装、扩展安装和扩展按钮点击需手动验证。
