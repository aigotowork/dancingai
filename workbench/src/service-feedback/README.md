# 旧 ServiceShell 反馈区实现

本文件描述旧页面组合的实现，当前默认产品不再由 `ServiceWorkbench` 装配。它仅供[受控旧 ServiceShell 预览](../../feedback-preview/README.md)和关联回归使用；默认产品入口是 `workbench/src/product/application/App.tsx`。

`ServiceWorkbench` 将公开 `@dancingai/api/feedback` 的会话集合、会话成员与单条 Annotation 接到同一 WorkspaceLayout。默认会话队列来自 `listConversations`；`readConversation` 给出有序成员和成员状态进度。选择评论后仍由原 `FeedbackDetail` 读取该 Annotation，复用原回复、资源与 HandlingPanel。会话不保存独立处理状态，也不按标题、目标或 Runtime session 推测成员。

“全部独立评论”保留原摘要列表及状态筛选，包含旧单条 Annotation。它不声称列出“未归组评论”，因为有限会话读取不能证明某条评论没有成员关系。搜索与分页只作用于已载入集合，不改变已选评论或其草稿。

## 身份与返回

`#/feedback?space=…&conversation=…&feedback=…` 分别保存范围、会话 Review 地址和 Annotation 地址；旧 `feedback` 参数语义不变。会话入口未指定评论时选择本次成员中第一条有效 Annotation；显式指定但未确认的成员不会自动替换。Context 返回保留会话、原评论、集合、筛选和分页。Response 材料使用自己的 Response 地址读取；Context 返回仍指原 Annotation。

## 提交与恢复

`FeedbackCreate` 的同一草稿编辑器支持多会话、多评论和向显式 `conversationId` 追加。正文、可选目标、附件和保存的 Context 引用属于各评论。所有意见使用一次 `submitFeedback`，不合并正文、不把独立评论当 Response。请求中每会话与评论保留稳定 `clientId`；输入规则直接消费公开可执行 schema，不在消费者重复业务状态机。

草稿与冻结请求只保留在当前浏览器窗口，按准入 namespace、范围和追加目标分区；不承诺刷新后恢复。已派发输入不可编辑。`returned` 仍须读取原生 `result.ok`、receipt state 和逐项 effect；`result.ok:false` 没有无效果保证，按未知处理。partial / unknown 保留原请求，仅查 `lookupRequest`，不重发；恢复验证服务、范围和完整原输入（包括评论顺序、资源字节、追加身份）。已保存步骤链接到其原对象；恢复屏接入同一冻结草稿，不另建业务事实。

UI 保留 canonical UI tokens、WorkspaceLayout、SubjectLayout 和局部 Dialog。会话标题/进度/评论选择器位于原 detail 的 header，原评论正文和回复编辑器维持各自滚动。窄屏使用同一布局的队列/材料披露，不依宽度重建草稿。

## 定向检查

- `node workbench/test/service-feedback/run-unified.mjs`：批量原输入、资源归属、追加身份、原回执核对、特殊地址与原 legacy recovery。
- `node workbench/test/service-feedback/unified.browser.mjs`：使用真实 Workbench / API client 与原生 schema 验证的有限 transport fixture，覆盖会话选择、独立草稿、Response 资源、批量提交、unknown / partial 恢复和追加；不是真实 provider 业务验收。
- `pnpm exec tsc -p workbench/tsconfig.product.json --noEmit --pretty false`：默认产品应用的类型检查。公共 dist 尚旧时，用 `workbench/test/service-feedback/tsconfig.unified.json` 的源入口映射检查；不改生产导入或共享 dist。

测试自行清理临时目录、listener 和 Chrome；不连接用户实例，不写 `.local`。跨产品真实 files/SQLite 业务与根构建由整体交付负责。

## Feedback / Context 展示与窗口连续性

`feedback-view.contract.ts` 的四个纯展示输入由Subject、Reading（discussion slot）、Composer和ConversationHeader（append/select slot）实际消费。`useFeedbackDetailController` 保持真实读写与原回执编排；同源参考复用它，不能获得另一套业务效果。窗口记忆只存输入与展示偏好：原Annotation各自回复草稿，Context的侧面在rail与材料页共用、目录搜索/窄屏pane、各Annotation/Response所选材料；按准入namespace/client lifetime、generation、space/resource分区。`recovery/request-location.ts` 记原请求的返回路由，Recovery保留原会话、集合、筛选、分页，不给业务请求加字段。

完整独立受控/真实宿主与运行边界见[Feedback预览](../../feedback-preview/README.md)。真实自有provider的种子与实际UI持续写入证据分开；只读、unknown/partial始终通过原生结果和原lookup呈现。当前批次完成Feedback/Context主链，其他七入口保留原实现和实际provider能力边界。
