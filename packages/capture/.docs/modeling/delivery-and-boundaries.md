---
schema: document
description: Capture 原意图交付、不同宿主的恢复政策和跨域责任
---

# 交付与跨域

“已经取得截图”“已放入本机队列”“服务端已提交”“本机已记下回执”是四件事。网络回复丢失时，本机不知道结果，不代表服务端没有保存。Capture delivery 保留原请求和原字节；Feedback 负责权威提交与原 mutation receipt；宿主负责取得当前仍被授权的 provider、Project、完整 Actor 与 Source。

## 原交付意图

`CaptureIntent` 固定 id、target、command key、request、attachments。`CaptureTarget` 包括 backend、dataDir、projectId、完整 actor；key 包括 operation、projectId、actorId、clientMutationId。target 与当前会话必须完全对应，不能只比较 actorId。`CaptureDeliveryStore.compare` 必须将 revision 检查和状态转换原子持久化；它返回成功意味着写入已耐久，纯 TypeScript 接口本身不能兑现这个保证。

```mermaid
stateDiagram-v2
  [*] --> prepared: 固定请求与字节已持久记录
  prepared --> dispatching: CAS admission 成功
  dispatching --> dispatching: stage 原字节并保留每个 receipt
  dispatching --> committed: 原 submit receipt 已核验且本机记录成功
  dispatching --> rejected: 本次明确拒绝已记录
  dispatching --> unknown: 回复丢失、取消或入场后失败
  unknown --> committed: 查询并核验原 receipt
  unknown --> unknown: not-found / expired / unavailable
```

这张图只描述共享 `/delivery`，不把 CLI/Editor 的其他恢复政策套入。`dispatchCapture` 仅对 `prepared` 做 CAS admission；并发输家返回 `not-dispatched`。已入场后即使 stage 失败或取消，也保留 dispatching/unknown，后续不重新上传或提交。每次 stage 校验原 key、capture/evidence key、project 和精确 manifest，submit 后通过借入的 verifier 校验原 request。若权威 commit 已确认但本机记录失败，结果仍是 `committed`，另带 `localRecord:failed`，不能显示“未保存”。

`recoverCapture` 对已派发意图查询原 receipt；找不到/过期/不可用时可读 stage 状态帮助解释，但不会换 key、重采、重 stage 或再次 submit。已存 committed receipt 仍要核验；外部身份命中不等于找到了原 receipt。来源：D [ports/states/outcomes](../../delivery/contracts.ts#L6)，I [dispatch](../../delivery/coordinator.ts#L33)、[recover](../../delivery/coordinator.ts#L72)。

## 本机存储与恢复不是一种政策

| 通道 | 保留与并发边界 | 恢复及释放 |
| --- | --- | --- |
| 共享 Node journal | `capture-journal.sqlite`；固定完整 target/预算；prepare 校验请求、字节摘要、空 stages；原 reference 等于 clientMutationId；execute 核对显示过的 digest | 共享无重放 coordinator；不自动淘汰；close 拒绝新调用并等待已接纳操作，关闭自有 DB，不关闭借入 provider |
| Browser intent store | extension-origin IndexedDB，facts/attachments/request 原子保留，revision CAS；strict 是耐久提示，persisted/quota 另外呈现 | 消费同一共享 coordinator；dispatching/unknown 不可删除；worker 重启不恢复旧 Document/连接权限 |
| CLI 固定 import plan | 固定批次、逐项 key/请求/字节和 delivery journal；显式 prepare/apply/resume | 未知先查原 receipt；仅权威 not-found 且未过期 `replaySafeUntil` 才允许原计划继续；外部记录命中只提示语义核对 |
| Editor 本机队列 | `capture-queue/v1` 原字节/正文/target，独占跨窗口写；local-unbound 与项目 delivery 分开 | recover 模式只查；明确 execute 重试还须权威 replay-safe 窗口、原 Source/preview/资源选择复核；未知不能按未派发副本删除 |

I 来源：[Node journal](../../delivery/node.ts#L31)、[IndexedDB](../../browser/src/pending-intent.ts#L94)、[Browser schema 适配](../../browser/src/submission.ts#L1)、[CLI 未知恢复](../../cli/src/import-control.ts#L207)、[Editor deliver](../../vscode/src/delivery.ts#L393)。这些差异是现有消费者的政策，不是建议统一成隐式自动重试。

Node journal 默认没有隐式容量。调用者指定 1–4096 entries、1–256 MiB 逻辑 UTF-8 保留预算；JSON/base64/delivery 计量，SQLite 页开销另计。目录/数据库文件需满足显式绝对路径及文件约束，创建时固定 policy。相同 reference 只接受同一固定内容；预算不足不逐出旧未知记录。本机记录失败和业务未知必须分开报告。

## 关键公开接口

| 接口 | 用户目的 | 必要输入与输出边界 |
| --- | --- | --- |
| `SourceAdapter.profile/capture`，Browser `captureScreenshot` | 知道能力条件并取得允许的文字/图像 | host Selection、真实 artifact/permission、policy；返回 CaptureFacts 或 SourceFailure，不保存 |
| `bindCaptureFacts` | 把事实交给明确业务来源 | SourceBinding；产生 CaptureGraph 或 invalid-input，不分配 ID、不提交 |
| `resolve/open/selectObservedCandidate` | 从原目标观察并明确去一个当前落点 | 原 target/revision、完整 observation/selection、当前 host validity；打开/呈现/过期各有结果 |
| `readEditorTextQuote` | 为当前文件意见取得准确引文 | 原 selection/version；bounded quote，不创建历史图 |
| `createVscodeGitComparison/captureGitSelection` | 明确比较并引用旧/新侧 | 仓库/两侧/side/hunk 与原 controller；取得多 revision facts |
| `register/createWebIdentityPublisher/decodeWebIdentitySnapshot` | 发布/读取可选页面身份提示 | 当前 document/node handles 与有限 policy；available/incomplete/unavailable，不认证 |
| `dispatchCapture/recoverCapture` | 交付一次固定意图并核对原结果 | durable CAS store、完整 session 与 verifier；committed/rejected/unknown/not-dispatched |
| `openCaptureJournal` | 持久保留可明确批准的 Node 意图 | directory/target/budgets；prepare/inspect/execute/recover/close |
| `runSourceCli` | 文件/native preview 与固定计划 apply/resume | IO、source、可选明确应用上下文；结构化 report/exitCode，不拥有进程退出 |
| `exportPacketBundle/inspectPacketBundle` | 交接及离线核验已有固定 Packet | 借入只读 Client 或本机 bundle 目录；complete/partial/损坏/发布未知分开 |

精确签名与定位统一见 [system-index](system-index.json) 的 interfaces/sourceIds；表格是阅读解释，不是另一份 API 声明。

## 与 DancingAI 其他部分的边界

**Feedback 历史项目。** Capture 提供源事实、精确附件和原交付意图；Feedback 提供 SourceConnection、资源匹配、规范图提交、stage/receipt 及业务状态。保存批注、加入草稿 Review、提交 Review、形成 Packet、人工验收是不同操作；capture receipt 不证明后几项完成。完整语义复用[原模型](../../../feedback/.sketches/reverse-modeling/README.md)。

**Feedback 当前文件。** 当前 Editor 普通选中文字可借 `readEditorTextQuote`，随后使用当前文件意见的路径身份和可变文件权威；不强加历史 Source/Revision/receipt。inline composer 也可能直接消费原 document/selection。Capture 没有因此成为当前文件持久化 owner。

**Inspection 与 page-review。** Inspection 管 Runtime、Document、Issue、保留观察和专业证据；Capture 不运行组件 Audit，也不把 URL/Web SDK 描述解释成 live Document proof。[page-review](../../../../workflows/page-review/src/.archive/workflow.ts#L24) 显式读取原 retained session/Issue/revision，由 workflow 的 [captureObservation](../../../../workflows/page-review/src/.archive/mapping.ts#L29) 校验原 archive 字节摘要并映射到普通 Feedback request，再借 Capture Node journal。archive JSON 完整不等于截图/state body 等专业 payload 完整；只保留 reference 的内容形成 missing evidence，需明确接受缺口。Inspection resolved 不转成 Feedback accepted/verified。复用[Inspection 原模型](../../../inspection/.docs/.archive/modeling/README.md)。

**应用与 native。** Browser/Editor/CLI/native app 绑定资源、凭据、provider、Actor、Source、命令入口和退出顺序；capability 的 import/类型不启动它们。当前 Browser native action 的 Document admission 与 Inspection target registry 是宿主责任，不能从通用 source descriptor 推导。Chrome native messaging 的 framing/ACK 与业务 receipt 分属不同层。

**Agents、Events、治理。** 本轮核读的 Capture 公共图没有自动启动 Agent、自动修复或自动验收接口；“可供 Agent 阅读的 Packet”只描述数据用途。未来自动消费需另外绑定调用者/权限/回执和用户动作，状态为未在本域验证。Task 与历史 controller 记录是开发协作证据，不是产品运行实体。

[返回入口](README.md) · [正常与失败场景](scenarios.md)
