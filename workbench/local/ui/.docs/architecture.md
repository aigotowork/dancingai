---
schema: document
description: Current focused browser host and bounded development consumers.
---

# Focused 浏览器组合

正常入口 `src/app/main.tsx` 组合 `app/focused/FocusedWorkbench`，同源 focused session 明确 current/history/recovery 是否可用。当前反馈、评审与固定交接消费 `@dancingai/inspection-page/feedback-ui/current-files`，原资料消费 `/history-reading`，两者通过 `@dancingai/api` 的公开 browser client 读写。原操作核对借只读 intent 合同和 focused HTTP，原浏览器输入的有界读取/导出由 host 持有。缺服务保留原 URL 并提供启动说明，不加载旧 bootstrap。

host 持有路由、source/snapshot 选择、完整旧 locator、React mount/unmount 与请求生命周期。公共 feature 持有领域呈现；provider、原路径/字节准入与持久化都在 Node owner。界面不推导另一套历史或当前模型。精确合同与实际业务证据见 [维护地图](../../../../.docs/maintenance.md) 和 [宿主配置](../../docs/focused-history.md)。

## 有限开发预览

DEV 且 `preview=controlled` 时，入口动态加载 `current-preview/CurrentFeedbackPreview`。它使用真正的 `FeedbackCollection`、`RecordContent`，样例直接采用 canonical CurrentQueryResult/CurrentRead 类型。搜索、队列和分页由公共组件解释，harness 只持有过滤值、页码、选择与焦点返回；它不模拟 provider 或写服务。`FoundationPreview` 采用 `@dancingai/ui` 的 Surface/Field/Select/Button/Dialog/AsyncResult，保留内存输入并展示键盘关闭、主题/密度和结果状态。所有样例有可见的模拟标签。

Storybook 配置只精确选择两个当前 stories 文件，得到五个反馈状态与一个共享控件故事。普通生产构建不包含任一 preview。`preview/preview-boundary.test.mjs` 检查实际生产 chunks 的模块与数据标记；有限 Chrome recipe 同时检查实际 DEV 图无旧 Pages/preview/bootstrap，静态 Storybook 的发现结果、渲染、交互和服务请求为零。

## 源码和验证范围

`tsconfig.json` 只选择 main、focused、current-preview，`tsconfig.node.json` 检查 Vite/Storybook 配置。`boundaries.test.mjs` 使用相同 compiler 配置检查完整相对导入（包括动态导入）、文件无环及 preview/host 方向；不能导入遗漏编译的 TS、`.archive` 或领域私有源码。正常五项还检查原深链字段保留与生产隔离。

旧 `app` 实现、`pages`、`features` 故事、旧四个 preview 实现和旧浏览器 recipe 均无当前选择，精确归档清单在 [handoff](../../../../products/.controller/inspection-feedback-experience/handoffs/history-adoption.md)。通用 `@dancingai/ui`、仍消费的 Feedback tokens、生产隔离测试、当前 source/tests/fixtures 保留；不能移动整个 app 或 preview 目录。原 [体验文档](experience.md) 及旧迁移 Task 保存原版本证据，不是现在的执行入口。

## 构建归属

`ui/` 是父 host 内部目录，不再具有独立包身份或锁。父 `package.json` 提供 `build:ui`、`typecheck:ui`、`dev:ui`、`test:ui` 和 Storybook 命令；根 workspace 统一安装。旧体验记录中的独立安装和原仓路径只保留历史语义。
