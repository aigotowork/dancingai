---
schema: "document"
description: "CLI-C02：确认固定计划并恢复。"
---

# CLI-C02：确认固定计划并恢复

公开入口仍是 `@icomment/sources/cli` 的 `runSourceCli(argv, context)`；实现与实际证据在[任务](../.controller/apply-and-resume.md)。Product 拥有 executable、项目初始化、session/config、Review/Packet 和 provider 生命周期。Sources runner 拥有导入计划与交付日志，不创建 Client，也不调用 process.exit。

## 三个明确动作

以下是交给 runner 的完整 argv；Product 顶层先取走自己的 `--config` / `--session`，再原样传余下参数。用户需先显式初始化项目和来源。

```text
import --prepare --input /allowed/bundle/manifest.json \
  --plan /local/imports/new-plan --resource-choice create-new

import --apply-plan /local/imports/new-plan --confirm sha256:<prepare返回的完整digest>

import --resume /local/imports/new-plan
```

| 动作 | 用户确认与效果 |
| --- | --- |
| `--prepare` | 按[native/text 输入](local-preview-usage.md)捕获一次；确认已有 project/source，执行只读应用 preview；将原命令、mutation key、descriptor、选择和真实允许字节持久化至**不存在的绝对目录**。无 stage/submit。返回固定 planDigest，初始 approved=false。 |
| `--apply-plan … --confirm DIGEST` | 核对原始 scope、格式、图、byte manifests 与 digest，重新验证应用前提，再原子持久化批准。stage 必需 bytes 后提交。任何确认失败都不发送写入。 |
| `--resume …` | 只允许已持久批准的原计划。直接读取冻结字节和原命令，不读原 input、不调用 profile/capture。先解决 unknown，再按原顺序处理 ready 项。 |

Prepare 报告列出 project/完整 ActorRef/sourceBinding、原 descriptor、mappingVersion、逐项正文、Target、资源选择、接受的 gaps/missing keys、attachment 文件及 manifest。完整 Revision/Selector/Evidence 图、external facts 和原 mutation key 在 `plan.json.value.items[].request`；用户检查这些内容后提交报告中的 digest。`--confirm` 必须与该完整 plan digest 一致。

准备不等于批准；仅 prepare 后调用 resume 返回 confirmation-required。apply/resume 不接受输入、resource/gap/body/review 或离线参数；它们不能用新参数改原意图。`--dry-run` 是独立零写入预览，不能与 prepare 混用。没有 TTY 提示或默认 cwd/plan 目录。

### Resource、Revision 与 gap 选择

- 新资源：prepare 显式 `--resource-choice create-new`。批量项目均采用此选择；每个 row 的 external resource key 必须来自输入，不能从 path/digest 猜身份。外部重复记录是否 reused 由 Product 原子裁决。
- 同一 Resource 的第二个 Revision：单记录输入，prepare 显式 `--resource-id CANONICAL_ID`。若注入 `sourceBinding.knownResourceId`，它必须与参数相同；不能同时 create-new。graph.resourceHint 保留该规范 ID，不生成 alias claim/version。后续 apply/resume 注入与计划完全相同的 sourceBinding。
- `--review-id REVIEW_ID` 是可选的原始 Review 意图，写入固定请求；Review 必须已由 Product 显式创建。此 runner 不改变 Review 身份或完成提交。
- `--accept-gaps` 接受该次固定图及应用 preview 中全部非 blocking、canContinue=true 的 gaps；阻塞 gap 始终拒绝。`--accept-missing` **另行**接受图中真实 capture-time missing evidence keys。实际 selection-only policy 会产生 full-revision-unavailable gap 与 missing full evidence，因此需两项 flag。报告显示具体接受集合，最终 digest 绑定它们。
- stage 超时、错误 manifest、上传失败或过期不改变 acquired 事实，不能靠上述 flags 把它降为 missing。新发现的应用 gap 不自动添加至旧请求。

```text
import --prepare --input /allowed/one-new-revision.json \
  --plan /local/imports/second-revision --resource-id resource-canonical-42 \
  --review-id review-draft-7 --accept-gaps --accept-missing
```

`context.policy={context:'selection',maxInlineBytes:262144,maxCaptureBytes:16777216}` 由 Product 显式配置。whole-resource 行仍由实际 Source 按其动作捕获，不合成修改事实。一个多资源 native bundle 不支持逐项不同的 resource-choice；需要既有资源的不同映射时，拆成用户明确的单记录计划。

## 注入实际 Client 与唯一 Product verifier

```ts
import { createCliSource, runSourceCli } from '@icomment/sources/cli';
import { verifyCaptureReceipt } from '@icomment/product';

// client 已由 Product 组合真实 provider，并绑定已初始化的 scope。
const scope = { projectId: client.projectId, actor: client.actor };
const context = {
  source: createCliSource(host),
  input: { rootDirectory: host.rootDirectory },
  client,
  sourceBinding: { sourceId }, // 第二个 Revision 时可另给 knownResourceId
  verifyCaptureReceipt: (request, receipt) =>
    verifyCaptureReceipt(scope, request, receipt),
};
const report = await runSourceCli(sourceArgv, context);
```

[可编译消费例](../test/import-consumer.typecheck.ts)引用真实 Product/Clients/Sources 公开包；Sources 运行时没有 Product import。`CaptureReceiptVerifier` 返回 `Core.DomainResult<void>`；成功为 `{ok:true,value:undefined}`。缺少回调在写前拒绝；错误、抛出或不兼容结果保留 unknown，不能仅凭“找到 receipt”声称保存。

公开 `CliImportClient` 要求 projectId/actor/getProject/previewCapture/lookupExternalRecord/stageAttachment/getAttachmentStage/submitCapture/lookupReceipt。完整 ProjectClient 可直接传入；C01 本地 dry-run/inspect 仍可没有 Client，在线预览仍兼容窄只读 Client。`SourceCliReport` 以 reportVersion 区分旧 `icomment.cli-preview/1` 和新 `icomment.cli-import-report/1`；消费方先收窄类型。output/stdin/signal 用法与 C01 一致。

## 交付状态与恢复

```mermaid
stateDiagram-v2
    [*] --> Prepared: freeze plan and bytes
    Prepared --> Ready: persist exact digest approval
    Ready --> Dispatching: verify stages / persist staged request
    Dispatching --> Committed: valid receipt / durable local confirmation
    Dispatching --> Rejected: definite initial rejection
    Dispatching --> Unknown: loss / cancellation / invalid receipt / persistence failure
    Unknown --> Committed: original receipt + Product verification + durable confirmation
    Unknown --> Dispatching: authoritative replaySafeUntil still valid
    Unknown --> Unknown: absent / expired / unavailable / external match alone
```

| 状态 / 事件 | 可见行为 |
| --- | --- |
| ready | 从未提交或已知尚未开始。stage 可能已执行；恢复先查相同 stageKey，再传同一冻结 bytes。 |
| dispatching | 完整 staged request 已落盘，随后才调用 submit。进程重开一律视为 unknown，即使实际崩溃在网络调用之前。 |
| committed | Clients 已验完整 key/receipt/value shape，Product 已验原请求签名，且完整 receipt/canonical bindings 已持久落盘。 |
| rejected | 初次发送得到明确拒绝，保留原原因/key/request。后续行可继续；同一计划不重试该行。 |
| unknown | 停止启动后续行；保留全部原意图与 bytes。重开先 lookupReceipt；匹配后可继续下一行。 |
| not-found/expired/unavailable | 不证明回滚。仅权威 not-found 携带仍有效 replaySafeUntil 才能按原 key 重放；stage 完成和真正 dispatch 前再次检查窗口。 |
| external identity found | 仅诊断“需要 Product 语义核对”；没有将 durable binding 转成已保存的通用 public reconciliation 方法，本片保持 unknown，不生成新 ID。 |
| 取消 | dispatch 前无 submit；dispatch 后等待取消保留 unknown，晚到结果不直接宣布成功。借用的 provider 不由 runner 关闭。 |

重放可刷新阶段 handle/expiry，不能改 graph、body、选择、gap、source/actor/project 或 mutationId。整个 batch 不是全局事务：前面已 confirmed 的项目继续有效。准备一个新计划也不能被当成消除旧 unknown 的手段。

退出码：`0`=prepare 完成，或 apply/resume 全部 confirmed；`1`=本机/参数/作用域/前提错误；`2`=有 rejected 或未完成 ready 项；`3`=至少一项 unknown（优先于其他错误/取消）；`130`=已取消且没有 unknown。`domainWrites` 是本次 stage+submit **尝试数**，不等于已保存对象数，也不代表 provider 最终效果。

## 本机文件、锁及限制

| 文件 | 作用 |
| --- | --- |
| `plan.json` | 不变的 `icomment.cli-import/1` envelope；digest 只验证本机数据完整性，不是 Product command signature/fingerprint。 |
| `bytes-N-M.bin` | 实際冻结的 acquired bytes；每次发送前按原 manifest 核验 SHA-256/length。 |
| `delivery.json` | `icomment.cli-delivery/1`，绑定 planDigest、approved 与有序 delivery items。以私有临时文件 + file sync + rename + directory sync 更新。 |
| `writer.lock` | O_EXCL 本机单 writer，保存 PID 和随机 ownership token；退出时只删除自己的 lock。 |

计划文件/bytes 创建后执行 file sync、目录及父目录 sync；目录权限 0700，文件 0600。文件读取拒绝 symlink/nonregular entry，apply/resume 也拒绝 plan 目录本身为 symlink。每个 JSON envelope 上限 128 MiB；冻结附件单文件恢复上限 64 MiB，常规输入仍遵循[native 限额](native-input.md)。计划是私有本机资料，不能放在共享不可信目录；digest 不是防止恶意修改者重算摘要的认证机制。

支持本机 Node 24 以及 O_EXCL、同目录 atomic rename、file/directory sync 能力；实际测试宿主是 macOS arm64。没有验证 Windows、网络共享文件系统或硬件断电。目录/JSON/bytes 损坏、格式不支持或 scope 冲突均停止，保留原 key，不修补为新意图。没有迁移旧 journal 的隐式逻辑，也没有自动跨版本重采样。

SIGKILL 可留下 writer.lock：先核实并停止原 writer（PID 可能被复用，不能仅按时间猜），保全整个计划，再由操作者明确移除**该 plan 的**死 owner lock，随后 resume。runner 不偷锁、不自动清未知 temporaries，也不删除任何已上传/已绑定/可能已提交的 attachment。响应后本机确认写失败仍输出 unknown，下一次从原 receipt 恢复。正常函数退出会清理本次未发布的 delivery 临时文件并释放自有锁；进程被杀无法执行 finally。

## 验证边界与具体缺口

实际执行命令、结果及缺口只在[CLI-C02 任务](../.controller/apply-and-resume.md#completion-evidence--2026-09-22)维护。测试从公开包入口运行真实文件、digest、锁、子进程、SIGKILL 和重开；Client/receipt/provider 效果为明示的受控 double，不证明服务端保存或 external 去重。类型消费例使用实际 Product public verifier 类型；真实两 Resource/两 Revision/重复导入与 provider receipt 恢复由 [Product P4](../../../../v1/icomment/modules/product/.controller/tasks/local-file-loop.md)验收。

未交付：external binding 的权威语义 reconciliation 命令、自动死锁接管、跨主机队列、逐记录混合 resource-choice 编辑、用户资料迁移、离线 apply 成功承诺、export/daemon/服务。它们不能从本片 0 exit 或 mocked receipt 推导出来。
