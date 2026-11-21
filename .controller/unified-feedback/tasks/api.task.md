---
schema: task
status: done
description: 统一便携反馈的会话、批量提交和逐项恢复 API。
---

贡献于[交付](../unified-feedback.delivery.md)，依据[模型](../../../.docs/designs/unified-feedback.md)。负责 packages/api/src/feedback-service、对应合同投影/文档和定向测试；消费 Feedback 公共领域供给，不另建业务存储。提供会话创建/读取/追加和一次多会话提交、每项稳定身份/结果、回复 ID 和 Context、纯附件消息。保留原端点身份、actor/space 准入和原请求核对。与 Inspection 作者不重叠 API inspection 写范围。

执行者：`unified-feedback-api-dizero`。当前合同链为 `feedback-service/schema.ts` → contract-derived client/HTTP binding → `scripts/generate-feedback-service.mjs`。消费者包括 Page context-composer、Workbench service-feedback、统一 CLI。现有 create/reply/status 和 request lookup 保留；新批量操作委托 native conversations，避免另建业务存储。

方法/验证切片：多会话多独立 Annotation；追加原 Review；附件/Context 独立保留；Response identity；同 request 不同内容拒绝、丢失响应核对、不重派 unknown；每个 native write 重新准入。仅执行源码定向类型检查/临时产物测试，不构建共享 dist。已消费 hinu 的 native conversations/admit/accepts 合同，Page、Workbench 和 kanoza 已收到精确输入、结果和 step ID 映射。


## 交付结果

- `packages/api/src/feedback-service/schema.ts` 为便携合同源：新增 `submitFeedback`、`readConversation`、`listConversations`，组合 native delivery/read/list schemas；`contract.ts` 导出派生公共类型，client/HTTP 自动注册。
- `conversations.ts#PortableConversations` 将原始 request 与 server/space/actor 绑定；新批量和 reply 只委托 native journal/bytes/Resource/Annotation/Review/Response 效果，不写第二份业务状态。旧 create/status 和历史 journal lookup 保留。
- 一次提交最多 100 个会话、总共 100 个独立评论；每项 body/附件/Context 独立；原 Review address 可追加。稳定身份采用 native step.address，comment step.id 为 `conversationKey/commentKey`，资源为 `commentKey/attachment/index`，membership 独立报告效果。
- reply 接受 `contextRefs`，saved 保持原 `feedbackId` 并增加 `responseId`。纯附件 create/comment/reply 允许空正文。Response 自己的资源必须使用 Response owner 读取。
- 每个 native 边界重查 actor/space/capability，Review/成员沿服务器 marker 准入；保留自定义状态、覆盖缺口、partial/unknown 和原请求恢复，不承诺跨文件原子性。
- `packages/api/docs/feedback-service.md` 更新调用/恢复/权限/限制及源码验证命令；`packages/api/scripts/generate-feedback-service.mjs --source` 支持隔离生成，两个 protocol JSON 已重生成并通过 `--check`。

## 验证证据

`node --experimental-transform-types --import ./packages/api/test/feedback-source-loader.mjs --test packages/api/test/feedback-conversations.test.mjs packages/api/test/feedback-service.test.mjs`：13/13 通过（新增 6，兼容 7）。真实文件和 SQLite HTTP 覆盖多会话、多独立评论、纯附件、追加、Context/Response identity、原请求重启核对、响应丢失、批量中撤销权限、unknown 不重派、foreign Review/成员/server/space 拒绝及 Response 资源 owner。

协议源码生成和重现性检查通过。未进行根或共享 dist 构建；真实 Page/Workbench/CLI 组合检查由 kanoza 集成。


严格 API 定向类型检查通过：临时目录生成 Feedback/Inspection contracts 声明（只作依赖投影，native 源码由各 owner 验证），API 保持项目 `strict`、`exactOptionalPropertyTypes`，以 `/tmp/portable-api-declarations-5U8nma/api.json` 执行 `tsc --noEmit`，exit 0。最初直接把 Feedback 源码纳入 API 的 exact-optional 配置会混入包配置差异；隔离声明后验证真实公共边界，无屏蔽 API 诊断。

移交 kanoza 完成共享构建和 Page/Workbench/CLI 消费集成；公开合同已直接交付 Page service `sezire` 和 Workbench `vilome`。本 Task 的 API 来源和集成供给边界完成，未修改 Feedback、Inspection 或任何 package manifest，未触碰运行实例或 `.local`。

Page 集成补充（sezire #22549）：公共 `client.ts` 直接重导出 canonical `feedbackSchemas`，使 Page 从 `@dancingai/api/feedback` 派生运行时 receipt 校验，无复制 schema。源码 public import 身份检查通过。

恢复语义补充（sezire #22793）：公开 native `CurrentResult` 的 `{ok:false,error}` 不带效果保证，Page/Workbench 保守保留 unknown 并只核对原请求，不按错误码推断 none 或回滚；文档明确。若 native owner 未来增加显式效果 discriminator，API 再直接投影；本轮无未声明的增强保证。
