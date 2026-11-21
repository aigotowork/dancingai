---
schema: task
status: completed
description: 统一 Feedback 领域模型、会话操作及 files/SQLite 原生供给。
---

贡献于[交付](../unified-feedback.delivery.md)，依据[模型](../../../.docs/designs/unified-feedback.md)。负责 packages/feedback 的共同模型、schema、服务、原生合同、facade 和有意义测试；由领域实现者维护精确领域决定。API/产品消费其公共接口。完成时交付同主题多独立意见、原资源/讨论/状态复用、会话读写，保留旧记录和请求效果边界。先发布可消费的合同，再集中实现及验证。

## 实施记录

领域与精确合同已先行发布给 kanoza、API 和 Inspection 实现者；只修改本 Task 和
`packages/feedback`。共同模型继续使用 Review 有序 Annotation 成员、独立 Annotation
状态/资源与 Response 原始回复链。旧 Annotation address/feedbackId 含义、历史与固定
分享未改。当前完整语义和恢复边界见[会话说明](../../../packages/feedback/docs/conversations.md)。

- 原生声明：[Zod schemas](../../../packages/feedback/src/contract/schemas/conversations.ts)、
  [service](../../../packages/feedback/src/services/conversation-contracts.ts)、
  [oRPC contract](../../../packages/feedback/src/contract/contract.ts)。
- 实质领域对象：`FeedbackAnnotationState`（有效构造、独立状态与 revision guard）、
  `FeedbackConversation`（有序追加及成员状态投影）、`FeedbackSubmission`（claim、逐项
  write-ahead uncertainty、已知效果与终态）；均由 browser-safe `/model` 导出。
- [共同实现](../../../packages/feedback/src/services/conversations.ts) 装配到既有 files 和
  SQLite facade、原写队列和生命周期；资源字节/描述符、Annotation、Review membership、
  Response sequence/body 的每项效果都在原生 Resource journal 中保留。新 submit/reply
  不需要 API 另建业务状态。先保存 claim，再逐项写入；相同 ID 不同内容拒绝，任何既存
  claim 均不自动再次派发。
- 每个 comment/reply 返回稳定 address；Annotation/Response 的额外 JSON contextRefs、
  Inspection typed context 和 provenance 不丢失。领域对象的 logical identity policy 支持旧
  Inspection colon ID；默认文件校验与存储准入未放宽。
- 文件追加/sequence reservation 在写前重新核对原 basis；未承诺跨进程 CAS 或跨记录事务。
  status 的 reviewed-basis 操作继续复用原 decisions。文件 rebind 在异步 admission 返回后
  再核对 epoch，阻止旧 facade 写入；close 排空已准入操作。

已完成 Feedback 源码无输出类型检查、21/21 scoped real-provider/contract/decisions 测试；
最后的 Review title 列表投影修正后，9/9 新会话场景再次通过。API 实现者已报告真实 files/SQLite HTTP 13/13 通过（批量、多会话、纯附件、
追加、Context、新 reply ID、重启查原请求、未知效果、撤权与跨 space 拒绝），原生接口无
不匹配。未运行根构建，未写 shared dist，未修改运行数据。kanoza 负责最后 build/generate
和上层整合。


## 完成与交接

- `pnpm exec tsc -p packages/feedback/tsconfig.json --noEmit --incremental false` 通过。
- `node --experimental-transform-types --import ./packages/feedback/test/sqlite-query-source-loader.mjs --test packages/feedback/test/unified-conversations.test.mjs packages/feedback/test/contract-provider.test.mjs packages/feedback/test/current-decisions/owner.test.mjs`：21/21 通过。
- 最后 Review title 列表投影及 native object/source 整合后，会话测试 9/9 通过；
  browser-safe canonical model、native contract 和两种实际 provider 均有覆盖。
- 已验证：两种真实后端、oRPC caller、同主题独立意见/纯附件、字节核验、成员/回复保序、
  reply-to-reply、status 自定义词、重启核对、冲突拒绝、lost-body、partial 资源、逐项撤权、
  文件 rebind 拒绝及 close，旧 fixed-share/decisions 回归。
- API owner 报告 portable HTTP integration 13/13 通过且无领域合同不匹配；已经完成工作
  provider 交接。kanoza 接收 source 并拥有 root generation/build 与产品最终验证。
- 明确失败知识边界：native mutation `ok:false` 只保证本次调用没有新业务派发，不能证明
  之前同 original request 无效果；读取/查原请求失败不能清除旧 unknown。任何成功/未知 claim
  后的业务效果均由 `ok:true` receipt 的 steps/state 显式保留。Page/API/local-files 已收到
  同一决定，不根据错误码推断 rollback。
- 本域实现完成，无 schema/data migration；没有运行根构建、写 shared dist、清理旧资料或
  更改运行实例。跨记录事务、跨进程 CAS 与真实 UI 最终验收不在此次领域证据内。

Inspection 后续公共消费补充：`/model` 复用导出既有 browser-safe `canonicalJson`，其输入 `JsonValue` 已在同入口导出；未复制比较器或变更原签名。
