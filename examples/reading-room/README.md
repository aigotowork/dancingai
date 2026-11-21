> Current maintenance: [root workspace](../../README.md). Install/build/dev/check from the root; older independent setup instructions below are historical context.

# Reading Room

一个独立的小型 React 阅读站：搜索三篇原创短文、切换文章、标记已读并记录读书笔记。它作为多项目示例中的项目 B，具有自己的源码根、应用端口和项目数据位置。

页面没有业务后端。阅读进度和笔记保存在当前 React 页面内存；刷新恢复初始状态，切换文章丢弃尚未保存的笔记。工具的 Inspection/Feedback 持久记录由应用自身 `/dancingai/` 下的服务保存，不能和页面业务内存混为一谈。

## 开发

从[根 workspace](../../README.md)安装后执行 `pnpm dev:reading-room`。页面默认在 `http://127.0.0.1:5432/`，内嵌工作台在 `http://127.0.0.1:5432/dancingai/ui/`。局域网、端口、实例数据与认证边界统一见[开发指南](../../.docs/development.md)。本例没有独立安装、锁文件或初始化脚本。

## 实际接入代码

前端在 [`src/main.tsx`](src/main.tsx) 导入并渲染 `<DancingAI />`。Vite 配置为：

```js
plugins: [
  dancingAI({service: {projectId: 'reading-room', name: 'Reading Room',
    dataDirectory: '../.local/reading-room/dancingai'}, includeInBuild: true}),
  react(),
]
```

公共 Vite 插件内部使用 `createInspectionServiceBinding`，将 API、Context、local Runtime 和同版管理 UI 挂到 Vite 自身 HTTP listener。请求和 WebSocket 均由 5432 直接处理，不代理到 8823。服务创建、关闭和重启清理均已封装，本例无需 `server/dancingai.mjs`。四个 service 配置项均可省略，`service: true` 使用默认设置；此处保留显式名称和数据路径以沿用现有反馈。

本例明确选择以下配置：

| 配置 | 本例选择 |
| --- | --- |
| URL 前缀 | `/dancingai/` |
| 数据目录 | `examples/.local/reading-room/dancingai`，通过 dataDirectory 配置 |
| 存储 | `files`，原有 8823 数据不迁移、不覆盖 |
| 服务和反馈空间 | `reading-room` |
| Runtime | `inspection: {kind: 'local', projectId: 'reading-room'}` |
| 访问 | 私网公开，固定本例 actor，授权本例独立空间 |

local Runtime 的连接、实时状态在内存，反馈与 Context 文件持久保存。应用退出时清理 binding；无需另起反馈端口。`?dancingai=false` 可隐藏页内工具，后台服务仍在。

2026-11-16 已经由实际 5432 页面选取 ReadingRoom、读取 Props/Hook、提交一条标明验证的反馈；公共客户端独立回读包含原页面 URL 和组件材料，5432/dancingai/ui/ 打开同一条记录成功。

## 界面与源码

- `ReadingRoom`：文章列表、搜索、选择、已读集合和按文章 ID 保存的笔记。
- `ArticleReader`：真实文章、阅读状态动作、`draft` 与 `saved` 命名 React state。以文章 ID 为 key，切换时不把草稿带到另一篇文章。
- `src/styles.css`：纸色背景、墨绿语义色、serif 阅读正文与紧凑 list/detail 布局；无远程图片、字体或外部内容请求。窄屏保留文章选择和编辑。

代码、样例短文与样式为本任务原创，没有另外下载网站模板或嵌套 Git。React、Vite 等第三方依赖沿原包许可证，版本固定在 package/lock。该站不提供账号、云同步、推荐算法或真实出版内容。

## 页内反馈、检查与操作

圆圈是最小状态，点击只展开同一条 DancingAI 工具栏，不自动打开面板或开始选择。工具栏直接提供快速选择、想法、HTML、React / Runtime、CSS、收起；服务提供后台地址时，同一条工具栏显示反馈管理入口。快速选择优先使用当前 React Runtime，没有可用 Runtime 时使用 HTML 元素；选中后在对象附近编辑反馈。HTML、React 和 CSS 按钮直接展开对应面板，不再经过第二条工具栏或模式切换。想法面板始终完整展开，不再随工具栏进入精简呈现。收起会关闭面板并回到圆圈，保留草稿；再次展开仍只显示工具栏。

想法面板的提交回执对应工作台同一条记录；服务未连接时如实显示状态，业务页仍可使用。本例显式配置 `includeInBuild: true`，构建保留 Runtime；静态构建的宿主还需挂载同一路径服务。

### 发布构建的私有 Source Map

开发时保持原 Vite 接入，已记录的 React 组件源码位置会随选区发送。要验证同一个业务页面接入中央服务，在部署构建时设置 `DANCINGAI_EXAMPLE_BUILD_ID` 和 `DANCINGAI_EXAMPLE_ENDPOINT`。两个值会注入页面；发布模式使用 HTML 反馈，`#reading-note` 在它的业务源码处显式登记一个坐标。演示项目 ID 为 `reading-room`，服务须将它映射到可接收反馈的空间，并允许实际网页 Origin。

```sh
cd examples/reading-room
DANCINGAI_EXAMPLE_BUILD_ID=release-a DANCINGAI_EXAMPLE_ENDPOINT=https://feedback.example/dancingai/ pnpm exec vite build --base=/reading/
cd ../..
node scripts/publish-source-build.mjs https://feedback.example/dancingai/ reading-room release-a https://app.example/reading/ examples/reading-room/dist examples/reading-room
```

CI 从环境读取 `DANCINGAI_SOURCE_BUILD_TOKEN`。生产服务用 `INSPECTION_CENTRAL_SOURCE_BUILD_TOKEN` 启用该项目的发布权限，私有 map 存在数据卷中的 `source-builds/`。把公开的 JS/CSS/HTML 部署到清单中的地址时排除 `*.map`；同一次构建的 JS 和 map 必须来自同一份输出，构建 ID 不随回滚改变。打开该发布页面，点选笔记输入框发送反馈，Workbench 可显示文件行列并一起复制给 Agent。点选没有标记的 DOM 仍可提交反馈。

发布工具默认按 map 文件的位置解释 `sources`。如果构建已把 `sources` 统一改写为相对项目根目录（例如采用 DancingAI 的生产 map 路径策略），给发布工具设置 `DANCINGAI_SOURCE_PATHS=project-relative`。

根目录运行 `node examples/test/verify-source-builds.mjs` 可验证本地 Vite 组件选取及反馈回读，以及两个真实构建的 CI 上传、跨源反馈、补传后定位、Workbench 及剪贴板。验证使用临时数据，不写入正在运行的开发工作区。

普通私网 HTTP 支持 React 检查、工具栏与文字反馈；受浏览器安全上下文限制的系统剪贴板或屏幕捕获不能假定可用。截图只有成功采集并保存后才作为原图读取，旧缺失不会被当前画面替代。页面业务笔记仍只在当前 React 内存中，和服务反馈草稿不同。

### React 组件检查入口

在开发 URL `/` 打开页面，右下角 **React / Runtime** 可直接打开组件检查，精简、收起和标准模式均可进入。展开 `ReadingRoom`，选择 `ArticleReader`，在“资料”查看真实 `article`、`read`、`note` Props；向下滚动查看 `draft`、`saved` 命名 Hook 状态。**HTML Inspection** 检查 DOM 元素，和 React 组件树是独立工具。

在业务页面标记已读或保存笔记后，用属性/状态旁的刷新按钮读取新观察；状态快照带采集时间和缓存标记（Runtime 默认缓存 250ms），不会持续自动更新。刷新整页会按本例约定重置业务内存。函数属性只展示函数标记，内部 use-site 属性会脱敏，DOM 语义不是浏览器原生无障碍树。
