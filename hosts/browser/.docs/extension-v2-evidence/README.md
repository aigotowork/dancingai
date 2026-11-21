---
schema: document
description: DancingAI v2 实际 Chrome 验证、截图与适用范围
---

# DancingAI v2 验证记录

2026-10-06 的最终验证通过。以 [final/result.json](final/result.json) 为本次实际 Chrome 验收记录，包含 11 项场景检查、14 个构建文件的 SHA-256、消息摘要及资源清理结果。浏览器运行错误为空；交付前重新核对，当前 `apps/browser/dist-v2` 的全部记录哈希一致。

实现与迁移范围见 [Task](../../.controller/extension-v2/task.md)，构建与模块说明见 [v2 README](../../src/v2/README.md)。`run-01` 至 `run-13` 保留开发调试过程，最终通过结果以 `final` 为准。

## 实际场景与截图

测试加载真实 MV3 扩展，在独立 Chrome profile 中连接临时多项目 API、真实 React/Vite 页面及 Inspection Runtime。API 与 Runtime 使用专用项目、Actor、source 和存储。截图来自实际 Sidepanel 与页面；320px、384px 均检查了侧栏呈现。

| 场景 | 已核对行为 | 截图 |
| --- | --- | --- |
| 接入与工作区 | 原页面与项目上下文、三主场景、待处理托盘；320px 意见筛选无横向溢出 | [反馈 384px](final/feedback-384.png)、[检查 384px](final/inspect-384.png)、[意见 320px](final/opinions-320.png) |
| 普通反馈 | 真实预览、文字/视口证据；切换场景保留草稿；双击只保存一次 | [草稿](final/feedback-draft-320.png)、[保存结果](final/feedback-saved-320.png) |
| 意见与讨论 | 从真实 API 读回原反馈、提交讨论回复；区分原证据与当前讨论 | [详情及处理阶段](final/opinion-detail-320.png) |
| 组件读取 | 真实组件分支、显式命名状态与原组件身份 | [组件状态](final/component-state-320.png) |
| 视觉比较 | 显式采集前后快照，显示公共比较结果或明确的不兼容原因 | [比较](final/visual-comparison-320.png) |
| 组件操作 | 从真实表单发现操作；确认后原页面计数只增加一次 | [操作确认](final/operation-confirmation-320.png) |
| 整页检查 | 操作及后续 trace 读取完成后，运行真实整页检查并读回保留结果 | [整页检查](final/page-audit-320.png) |
| 未知提交恢复 | Runtime 实际创建成功后受控丢弃回复；冻结原草稿，只核对原回执，未再次创建 | [结果未知](final/runtime-unknown-320.png)、[核对成功](final/runtime-saved-320.png) |
| 现场意见处理 | 对当前原 Issue 按准确 revision 处理及重开；独立于 Feedback 处理阶段 | [已处理](final/issue-resolved-320.png) |
| 区域选择 | 在真实 content overlay 上拖动指针，返回原 Document 下的区域；无注入几何 | [页面框选](final/region-overlay.png)、[区域草稿](final/region-draft-320.png) |
| 普通网页与历史 | 切到没有 Runtime 的页面后保留原区域草稿；明确选择页面反馈后保存，并继续读取原项目 Inspection 历史 | [普通网页保存](final/plain-page-saved-320.png)、[无 Runtime 的历史](final/history-without-runtime-320.png) |

## 检查范围

最终源码运行 `npm test`：54 个文件、416 项测试通过，覆盖 v2 功能、原有 Browser 回归、有限 Worker 桥接、区域拾取和恢复语义。`npm run typecheck`、`npm run build:v2`、`npm run build:v2:feedback` 均通过。两种构建仍有 Vite 的大 chunk 提示。测试与构建日志保留在 [validation](validation/)；单项受控测试的边界记录在 Task 链接的功能任务中。

真实 Chrome 验证消费完整的 `dist-v2`。Feedback-only profile 已构建，但本轮没有另外执行该 profile 的完整真实 Chrome 场景。认证连接、Workbench、页面标记和 Journey 保留原适配器及入口；本记录不扩大为这些所有部署组合的重新验收。Journey 本轮未重新设计。

视觉比较使用真实快照与公共比较器，fixture 可能明确返回不兼容；本次结果不声称证明任意截图的像素差异计算。未知提交采用真实服务成功后的受控丢回复，不能等同于全部网络故障类型。受控单元测试不作为真实服务集成的替代证明。

测试结束已关闭自有 Chrome、API、Vite 和连接，删除临时 profile 与项目数据。没有更新用户的 Chrome 安装、现有业务数据或固定发行。

## 复现

先按 [Browser README](../../README.md) 准备依赖，然后在 `apps/browser` 执行：

```sh
npm run build:v2
BROWSER_V2_EVIDENCE=/absolute/new/evidence npm run test:v2:browser
```

证据目录必须是新的路径。默认读取 `dist-v2`，可用 `BROWSER_V2_ARTIFACT` 选择其他候选目录。执行需要本机 Google Chrome 及已有 API、Inspection/Vite 构建依赖。维护脚本为 [test/v2-browser.mjs](../../test/v2-browser.mjs)，本次实际执行版本另保留为 [final/driver.mjs](final/driver.mjs)；此后维护脚本仅整理了恒真分支和临时资源创建顺序。
