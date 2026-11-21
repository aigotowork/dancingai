# Sidebar 网页开发预览

在普通浏览器中操作真实 v2 Sidebar，并通过外层 Inspection 选择组件、读取源码和提交反馈。维护入口由 [self-feedback 体验宿主](../../../.tools/inspection-development/examples/self-feedback/)组合；从仓库根运行：

```sh
node .tools/inspection-development/examples/self-feedback/dev.mjs
```

默认地址为 `http://127.0.0.1:5440/?dancingai=true&surface=sidebar`。宿主负责原有依赖准备、Inspection 接线和真实文件反馈；这个入口不安装扩展，也不构建共享产物。端口与数据目录以宿主说明和启动输出为准。

## 公开开发合同

`@dancingai/extension/preview` 是刻意公开的 Vite TSX 源码入口，供本仓库开发宿主消费，不是 Chrome 发行入口。Vite 需要处理 TSX/CSS，并将 `react`、`react-dom` 去重到宿主的同一实例；无需 Chrome 全局对象或 `__INSPECTION__` 定义。

```ts
import {mountSidebarPreview} from '@dancingai/extension/preview';

const preview = mountSidebarPreview(container, {
  scenario: 'draft',
  pageUrl: location.href,
});
preview.setScenario('error');
// 页面退出时：
preview.dispose();
```

每个 document 同时挂载一个 Sidebar；父容器提供明确的高度和至少 280px 宽度。调整父容器宽度即可检查 320/384px 窄栏。入口使用 Light DOM，导入真实组件的类名样式，安装公共 UI style lease 和限定在 `.sidebar-preview` 内的 Inspection experience 样式。原 `html/body/:root` 重置仅由扩展入口的 `document.css` 加载，不会重置体验宿主。`dispose()` 可重复调用，释放 React、模型、对象 URL、定时器和自有 style lease；Vite 管理的 CSS 模块留在宿主内。

源码观察时，将仓库设为 Inspection `sourceRoot` 并包含 `apps/browser/src/v2/**/*.tsx`。宿主直接消费这个公开源入口，才能保留 `ReviewWorkspaceView`、`FileComposer`、`FileLocation`、`FileOpinions` 等真实源身份。

## 场景与边界

| 场景 | 操作与可见结果 |
| --- | --- |
| `disconnected` | 显示未连接；从设置进入模拟连接，再配置模拟目录 |
| `empty` | 显示明确标识的模拟目录；切换本页反馈，查看真实空列表、筛选和范围控件 |
| `draft`（默认） | 编辑内存草稿；切换反馈、列表、检查和设置，正文保留；可以操作图片/文件输入 |
| `error` | 反馈区显示模拟服务错误；本页反馈显示列表读取失败 |

`setScenario` 显式重置场景及草稿。所有场景始终显示预览说明。模拟连接不访问填写的服务地址；目录和回收资料都仅在内存中。采集、Runtime 检查和所有业务写入在 adapter 层拒绝，不能生成成功保存或截图。保存按钮没有真实采集时保持禁用；采集按钮会显示预览限制。

共享范围包括整个 Sidebar 导航/页面摘要/保存位置/草稿托盘，以及原文件 Composer、反馈集合、普通连接表单和真实 `InspectionUnavailable` 提示。已授权 Runtime 工具、组件采集、历史记录详情和高级 Chrome 认证生命周期不在本预览的模拟范围内；原扩展仍由 `shell.tsx` 组装其原有服务。需要对 Sidebar 提意见时，使用**外层 Inspection** 的真实选择、复制或保存路径；不要将模拟 Sidebar 中的“已连接”当作服务连接凭据。

## 维护检查

```sh
npm run typecheck --prefix apps/browser
npm test --prefix apps/browser -- src/v2/preview/preview.test.ts src/v2/files/controller.test.ts src/v2/files/lifetime.test.ts src/v2/files/client.test.ts src/v2/settings.test.ts
```

这些检查覆盖无 Chrome 的真实组件挂载、编辑与导航、场景重置、错误、拒绝副作用、释放以及原草稿/未知结果恢复规则。DOM 检查不代替实际浏览器像素或 MV3 生命周期验收；集成选择、源码、截图和反馈效果由 [self-feedback Task](../../../products/.controller/inspection-self-feedback/task.md)保存。

宿主启动后，可运行不保存反馈的实际 Chrome 检查：

```sh
node apps/browser/test/sidebar-preview/browser.mjs
```

通过 `SIDEBAR_PREVIEW_URL` 指定已有宿主，`SIDEBAR_PREVIEW_EVIDENCE` 指定新的证据目录，`PLAYWRIGHT_CHROME_EXECUTABLE` 指定 Chrome。默认检查 5440，使用独立临时 context，检查真实编辑/导航、320/384px 宽度、500/700px 内部滚动、外层源码选择和 Agent 复制；所有业务写入 RPC 都被拦截并使验收失败。它不重启宿主，结束会关闭自己的 Chrome。窄栏规则根据公共 Surface 的容器宽度生效，外层网页视口可以保持宽屏。
