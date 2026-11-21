---
schema: task
status: completed
agent: unified-feedback-workbench-vilome
description: Workbench 会话分组、多评论提交及逐条处理的真实消费者接通。
---

依据：[统一反馈模型](../../../.docs/designs/unified-feedback.md)、[交付](../unified-feedback.delivery.md)。拥有 `workbench/src/service-feedback`、对应 Workbench 测试与文档；不修改 Page、Feedback、API、共享 manifest，不子委派、不构建共享 dist。kanoza 接收集成；dizero 提供便携 API。

## 设计与合同

- 会话队列与有序评论成员来自 `listConversations` / `readConversation`；逐条评论复用 `FeedbackDetail`、原资源、讨论、HandlingPanel，不复制业务状态。旧 `feedback` 深链仍指 Annotation；新增 `conversation` 参数，跨 Context 返回保持两者与筛选。
- 单一编辑器保留多个会话，每会话多个独立评论；新建、批量和追加通过 `submitFeedback`。局部选择只控制呈现，正文与附件属于各评论草稿。
- 草稿与冻结原请求沿用窗口内存，按 admission namespace / space / append conversation 区分。pending / unknown / partial 不重派发；原请求核对检查精确输入和服务身份，已保存成员仍可打开。保留原单评论创建恢复 reader。
- 保留 canonical UI、WorkspaceLayout/SubjectLayout、局部披露和响应式组合。CBM 只有另一 checkout 的索引，当前结构依据 scoped 源码读取。

## 当前状态

`ServiceWorkbench` 已注册真实会话队列与 `ConversationWorkspace`，使用 dizero 的最终公开 types/schema 接通 list/read/submit。新建、批量与追加使用一个公开操作；每条评论材料与 Response 原材料各按自身 owner 读取。原 Annotation reader/HandlingPanel、legacy 单评论入口、未知/部分回执和窗口草稿保留。概览将 batch partial/unknown 纳入原请求核对入口。

附件读取中的 pending 计数保留在同一草稿内存，离开再返回不会绕过上传阻挡；读取完成后按原评论 ID 写回输入，避免冻结请求遗漏尚在读取的材料。没有消费者独立业务状态、自动重发或共享写入。

实现入口：[工作区说明](../../../workbench/src/service-feedback/README.md)。已完成本分工，可交 kanoza 根构建和真实 provider 集成；没有 Page、Feedback、API、manifest 或共享 dist 写入。

## 验证设计

| 场景 | 要保护的结果 |
| --- | --- |
| 两会话各多评论，一次提交 | 原请求保留每评论材料与稳定 clientId，不展平、不拆派发 |
| 追加既有会话 | 会话身份不变，新增评论独立可处理 |
| 切评论、筛选、Context 往返及窄屏披露 | 原 Annotation、回复草稿、队列偏好保持 |
| partial / unknown、错输入与错服务回执 | 冻结原请求；只查原回执，不自动重发；显示逐项事实 |
| 旧独立 Annotation / 自定义状态 | 保持可读、原处理合同和资源/回复可用 |

## 执行与交接

- `node workbench/test/service-feedback/run-unified.mjs`：8/8 通过，包含原 reply/status/handling/create recovery 与新增批量身份、材料、追加、完整回执和导航案例。
- `node workbench/test/service-feedback/unified.browser.mjs`：通过。真实 Workbench 组合与公开 API client，有限 transport fixture 经最终原生 schema 校验。覆盖有序成员选择、两个独立回复草稿、Response 自有附件、原 handling basis 读取、390px 无横向溢出、附件 pending 跨导航阻挡、2会话/3评论（包含纯材料评论）一次提交、unknown→恢复→partial 不重发、同 API 追加，以及旧 Annotation 直达。没有真实 provider 业务效果声明。
- `pnpm exec tsc -p workbench/test/service-feedback/tsconfig.unified.json --noEmit --pretty false`：完成一次 PASS。随后复查遇到并行 Inspection 源码缺口，仅 API `issues/request.ts`、`transport/live-storage.ts` 的 IssueStoragePort 缺少 `readAnnotation` / `handleAnnotation` / `replyAnnotation`；无 Workbench 诊断，已通知 nikaze/kanoza。
- 普通 `workbench/tsconfig.current.json` 初次检查受旧公开 API dist 阻挡（缺新增 submit/list/read 声明）；共享构建由 kanoza 执行，完成后需其复查普通应用 tsc。
- UI 设计检查读取 1440×900 与390×844实际截图；窄屏会话 label 改为保留可访问名称的视觉隐藏，让原要求、会话选择、处理/材料、回复草稿与保存动作同屏可用。宽屏维持队列/主体/材料三栏。截图 `/tmp/workbench-unified-feedback-vilome-review/{wide,narrow}.png`；短样本不构成长内容全覆盖。

测试临时目录、listener、Chrome 均清理；保留上述自有 UI review 截图。未运行根/共享 dist build，未触碰运行实例或 `.local`。真实 files/SQLite 产品链路、Context 实际材料返回、长内容及跨产品验收归 kanoza 整体交付；Context 身份往返已有纯合同案例。
