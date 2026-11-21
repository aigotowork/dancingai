# 保留观察继续为当前反馈

`@dancingai/page-review` 负责读取明确选中的原 Inspection 观察，并提供原 page-review 操作的只读核对。当前仅公开 `/current` 和 `/current/node`；旧 root 写工作流、API `/page-review` SDK 和 `harness-page-review` CLI 已退出当前源码构建与正常测试。

用户先从保留目录选中原 session、Issue 和修订，查看原 archive、摘要与资料缺口，再明确选择当前保存目录。宿主通过 current 目录服务导入原 archive Resource 并创建 Annotation；Inspection 的原解决状态保留为历史事实。阅读不会采集当前页面，也不会授予当前 Document 权限。

## 应用接入

| 入口 | 职责 |
| --- | --- |
| `@dancingai/page-review/current` | 浏览器安全的材料、历史和原观察关联声明 |
| `@dancingai/page-review/current/node` | `prepareRetainedFeedback` 借原 Inspection reader 核对范围、修订、精确 UTF-8 字节与 digest；`openPageReviewHistory` 读取明确闭合的原 journal 副本 |
| `@dancingai/api/page-review/current` | `openRetainedFeedbackClient` 提供原目录、trace、按需原图和 prepare；`createRetainedContinuation` 在用户确认后执行一次 Resource→Annotation 保存；`openPageReviewHistoryClient` 读取原操作 |

精确参数、HTTP 与宿主配置见[当前接入合同](../../apps/api/docs/page-review-current.md)。领域材料声明由 [current/contracts.ts](src/current/contracts.ts) 维护，原操作读取声明由 [current/history.ts](src/current/history.ts) 维护。

继续保存前，宿主必须持久保留原材料、digest、目录 scope、request IDs 与已知步骤。取消等待、丢失回复或部分完成后，只能核对原结果；改选目录或重新打开页面不授予重放权限。原 journal 的 `list/inspect/observe` 不会调用旧 writer。闭合副本的路径与原 target 身份分别保留，不能用副本路径替换原 store 身份。

## 开发与证据

按[共同开发入口](../../.tools/common-development/README.md)准备依赖。本包保留独立 npm lock；Node 24 下 `npm test` 编译当前叶并在拒绝旧 producer 导入的条件下读取固定 committed/unknown 样本，核对 journal 与 provider 副本字节不变。构建成功后仅移除准确旧开发输出，不修改固定发行。

[当前真实交付](../../products/.controller/inspection-feedback-experience/evidence/browser-retirement/README.md)记录离线原资料→HTTP→当前文件、丢回复、checkpoint 失败、真实 Browser IDB 和原 journal 核对。[源码入口退出](../../products/.controller/inspection-feedback-experience/evidence/page-review-source-retirement/README.md)记录此次公共出口与发现闭包检查。

旧 Project 工作流的机制与固定发行背景保留在[历史设计](.docs/retained-observation.md)、[原 Task](../../.controller/tasks/v1-migration/page-review-workflow.md)和[原 API 使用记录](../../apps/api/docs/page-review.md)。这些历史资料不表示当前源码仍提供旧 prepare/execute/recover 写入口；原数据与固定发行保持原身份。
