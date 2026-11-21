---
schema: document
status: active
description: 统一反馈领域、当前迁移范围和消费者合同入口。
---

# 统一反馈模型

依据[已接受提案](../../.controller/proposals/unified-feedback.md)实施；本文记录当前源码的共同模型和边界，构建及消费者验收以[交付](../../.controller/unified-feedback/unified-feedback.delivery.md)为准。

页面检查与材料收集的当前呈现见 [Inspection Studio](inspection-studio.md)：复用原 Notes/Ideas/提交 owner，材料按正在观察的面板和范围保存。

## 对象和一致性

用户补充的工程约束：采用基于契约与面向对象的领域设计。对象拥有有效构造、不变量和有意义的操作；会话管理成员关系，意见管理处理生命周期，资源 owner 管理材料关系和字节。原生 Zod/oRPC 是唯一可执行契约事实源，SDK/API/CLI/页面从它派生或显式映射。页面草稿、业务实体、持久记录和旧协议投影的责任不同，转换必须集中且明确。上层场景只组合共同能力，不分别实现状态规则或资源存储；类须有实际领域责任，避免装饰性包装和任意 setter。

一次提交是操作，可以包含多个会话。会话围绕主题组织有序 Annotation；Annotation 是可独立处理的意见，拥有正文、目标、资源与处理状态；Response 是指向原意见或回复的补充/回答，拥有自己的资源；Resource 保存材料描述与字节关系，Context 保留 Inspection 的类型化现场和缺口。原 Review 可保留评审集合语义并为会话提供有序成员载体。

```mermaid
flowchart TD
  Submit[批量提交操作] --> Conversation[多个会话 / Review]
  Conversation --> Annotation[独立可处理的 Annotation]
  Annotation --> Response[补充与 Agent 回复 Response]
  Annotation --> Resource[Resource / 类型化 Context]
  Response --> Resource
```

能独立关闭的评论建模为 Annotation；普通补充建模为 Response。会话状态是成员处理进度的投影，不复制成员状态。Runtime session 是采集范围，不能作为反馈会话身份。一个业务反馈仅有一份权威状态；旧 Issue 是兼容表示或历史证据。

处理流程沿用 open（待处理）、addressed（待审查）、resolved（已关闭）及重新打开。保留外部记录的合法自定义状态；统一工作流仅对明确支持的状态给出动作。处理记录保存所据内容；并发修改不得静默关闭已变化的意见。

## 页面反馈草稿与已发送

新提交可随每条评论保存显式材料的顶层页面与原生DOM ID锚点；公共Page「本页反馈」按精确URL及当前服务空间有界查询，在唯一ID命中时显示原Annotation状态与回看入口。[原页面反馈设计](page-feedback.md)拥有采集、聚合、生命周期与不匹配规则。

页面对用户只表达“反馈”：编辑区整理一份会话草稿，多条评论仍拥有各自材料；唯一反馈记录入口在“草稿 / 已发送”之间切换。本地集合由原CAS/Notes owner管理，已发送借用当前服务空间的只读Feedback列表、正文与管理深链，不合并两份权威。原Idea/IdeaLibrary与存储key保留为兼容实现名称，不新增想法业务实体。

嵌入面板只有一个反馈标题栏，外层拥有标题与空间，内部编辑器借出原新建/记录按钮，与专注/关闭共同呈现；不因组件嵌套重复显示反馈标题。独立窗口继续拥有自身标题。

成功回执后仅消费与发送版本相同的本地草稿；失败、partial/unknown或后续修改继续保留。无可靠发送映射的旧条目保留可读，不根据服务列表猜测删除。关闭记录返回同一编辑器/材料与入口焦点。源码与操作规则见 [草稿集合](../../packages/page/src/feedback-ui/ideas/README.md)、[只读reader](../../packages/page/src/feedback-ui/context-composer/history.tsx) 与 [服务边界](../../packages/page/src/service-feedback/history.ts)。

## 提交和恢复

独立资源及评论保留稳定身份，提交返回新建对象身份和逐项结果。相同请求与内容可核对，相同 ID 不同内容拒绝；unknown 不自动重派发。文件存储不承诺跨记录事务，返回 partial/unknown 与已保存对象；SQLite 不应向共同接口伪造文件绑定没有的保证。纯资源评论允许无正文，但必须有实际材料。

`FeedbackSubmission` 与原生持久请求记录共同管理分配身份、写前未知标记和逐项效果；上层适配器不再建立另一套业务批次日志。Page 原有 journal 只保留客户端原稿、目的地和原请求观察。单条发送也走相同批量路径。目前支持 lookup/read 核对原效果，不提供 partial 的自动续写或安全重派发；界面保留完整回执并锁住原发送。一次失败的读取或通用 `ok:false` 不能证明此前超时的原请求未发生效果。

## 迁移责任

| 责任 | 原生入口及实际消费者 | 当前实现 |
| --- | --- | --- |
| Feedback 领域/会话 | [领域与原生操作](../../packages/feedback/docs/conversations.md)；files/SQLite facade | Annotation 状态、Review 有序成员、Response 自有资源、原请求逐项效果由共同领域负责 |
| 便携接口 | [Feedback service](../../packages/api/docs/feedback-service.md)；合同派生 SDK/CLI/Page client | 一次提交多个会话、追加、读取、回复与原请求核对 |
| 本机文件接口 | [Local feedback](../../packages/api/docs/local-feedback.md)；Page 文件面板 | 原目录 grant 和实例边界内调用同一原生操作，不伪造 server/space 身份 |
| VSCode | [本地/HTTP provider](../../hosts/vscode/docs/http-feedback.md)；共同 ReviewSession / native Comments | 本地 IPC 与公共 SDK 的 HTTP native project client 复用原生 Feedback 契约及单一读写投影；源码根显式映射，文件控制为可选能力；当前 UI 仍是独立 Annotation/Response，非批量会话界面 |
| Inspection | [共同 Annotation 权威](../../packages/inspection/docs/runtime/core/issue-timeline.md#common-annotation-authority)；Runtime、retained memory/file/SQLite 与原生协议 | Canonical Annotation/Response 是事实；Issue 只作旧协议和历史投影，Context 保留类型化采集现场 |
| 页面/工作台 | [Notes 合同](../../packages/page/docs/client.md)、原 Ideas owner、[Workbench](../../workbench/src/service-feedback/README.md) | 同一草稿保留多评论、Ideas 批量发送、会话成员选择与逐评论处理/回复 |

`FeedbackAnnotationState` 拥有有效构造和带修订基准的处理命令；`FeedbackConversation` 拥有成员追加与进度投影；`FeedbackSubmission` 拥有有序效果和终态不重派发规则。Inspection 的 `InspectionAnnotationAggregate` 组合共同状态与原采集身份、回复、资源。页面 `ConversationDraft` 只拥有本地有序编辑，不把草稿修订号当业务处理修订号。Zod/oRPC 声明提供公共输入输出，文件、HTTP、SDK/CLI 和 UI 投影从这些声明复用或派生。

实例适配器保留自己的授权、读写队列与生命周期。Inspection 原生读、处理和回复通过所属 Runtime/retained scope 执行，通用 Feedback 文件 facade 不会自动解析 Runtime 地址。采集移交 retained 权威时，Runtime 原记录冻结为可重读证据，即使移交结果未知也不会恢复第二个处理 writer；冻结本身不证明服务已保存成功。

保留文件与 SQLite 的实例和位置语义；旧 feedbackId 当前表示 Annotation，不得静默重解释为新会话 ID。固定分享与历史收据继续读取原事实。迁移不删除原资料、不重写原请求结果、不改运行实例。

已有独立 Annotation 保持可读，不猜测主题或自动编造会话归属。旧 Inspection 记录在读取时投影为共同对象，读取不改字节；后续成功写入采用 canonical envelope，支持新旧行并存，历史请求回执保留原表示。新表示的读程序须先于写程序交付，旧二进制不能读取新 envelope。本轮实现及验证使用临时实例，没有对用户运行数据库执行升级。
