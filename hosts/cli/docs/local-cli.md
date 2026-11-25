---
schema: document
description: 本机 CLI 的当前文件、契约命令、来源预览与独立历史读取。
---

# 本机 CLI

`dancingai file` 用于当前文件反馈；`dancingai local` 使用原本地参数布局读取已保存的历史。开发准备见 [应用入口](../README.md)；也可在仓库根用 `pnpm cli` 代替 `dancingai`。原本地命令与参数由 [实际入口](../src/local/cli.ts) 定义。

| 工作 | 入口 | 输入与效果 |
| --- | --- | --- |
| 当前文件、回复与资源 | `file` | [文件命令](current-files.md)、[附件](resources.md)；显式工作区，默认 files，也可选择 SQLite |
| 当前轮次、分享与处理 | `file review/share/handling` | [评审与处理](review-sharing.md)；保留每一步实际写入和 unknown |
| 当前 native 批次 | `file import preview/submit` | [批量导入](current-import.md)；明确输入和确认版本 |
| 共同服务操作 | `service COMMAND` | `dancingai service COMMAND` 与顶层服务命令共用契约目录、参数和官方 Client；[服务命令](remote/README.md) |
| 来源采集预览 | `dancingai local inspect` / `dancingai local import --dry-run` | 只读 native/text 采集，零领域写 |
| 原项目与记录 | `dancingai local project` / `dancingai local list` / `dancingai local review get` / `dancingai local annotation get` / `dancingai local thread get` | 原 config/session 与可选闭合 history-source；[历史读取](intent-history.md) |
| 原固定 Packet | `dancingai local packet read` / `dancingai local packet evidence` / `dancingai local packet export` | 原身份、固定槽位与证据，独立历史 reader |
| 离线固定包 | `dancingai local packet inspect` / `dancingai local packet review` | 核验本地包或生成新 HTML；[离线页面](packet-review.md) |
| 原计划与收据 | `dancingai local recover` / `dancingai local recover capture` / `dancingai local recover import` | [只读核对](intent-history.md)；不执行计划或更新 sidecar |

命令来自显式 argv。`dancingai local` 和 `dancingai local --help` 显示本地命令；已删除或未知命令（包括其 `--help`）退出1并报告 `Unsupported command`，在读取配置或计划前失败。`--request`、`--prepare-only`、`--expected-thread-version` 不再是根参数。当前命令各自验证重复和不适用选项。

## 当前文件与服务

```sh
dancingai file get note.md --workspace /work/review --format text
dancingai file reply note.md --workspace /work/review --body 'Reviewed against the current file'
dancingai file review --help
dancingai file share --help
dancingai service --help
```

当前文件无需 Project 初始化或历史 session。同一服务命令可通过 `--connection local|remote`、`--connection-config @FILE` 选择接入，公共 schema 与调用结果保持一致。退出码和输入格式分别见对应模块用法；未知写入效果不授权自动重放。

## 历史配置与目标

历史读取和 Sources 预览使用 `schemaVersion: "icomment.local/1"` 配置，未知字段拒绝。`--config` 与原 `--session` 要求绝对路径。配置保留原目标身份，不保存 token/密钥，也不创建项目。

| 字段 | 要求 |
| --- | --- |
| `dataDir` | 原存储的绝对目录；读取副本由 `--history-source` 独立指定 |
| `actor` | 完整原 Core ActorRef，不只比较 actorId |
| `project` | 原 name、members；description 可选，每个 member 含 actor/role |
| `source` | 原 label、externalIdentity、已存在的绝对 rootDirectory；可选正整数 maxFileBytes |
| `reviewTitle` | 原初始化标题 |
| `capturePolicy` | 可选 context=`full` 或 `selection` 与正整数 maxInlineBytes/maxCaptureBytes；省略用 Sources 的预览策略 |
| `storage.backend` | `sqlite` 或 `filesystem`；未编码 backend 的原配置按 SQLite 解释 |
| `storage` 其余字段 | 原 receiptRetentionMs、querySnapshotRetentionMs、busyTimeoutMs，及已有 stageRetentionMs；均为不超过 2,147,483,647 的正整数毫秒 |

完整配置合同见 [configuration.ts](../src/configuration.ts)。读取保留原 actor、backend、dataDir、source root 与 session 的一致性；`--history-source` 只改读路径，不改原操作目标。SQLite 历史源必须是已关闭并 checkpoint 的一致副本，reader 不初始化、修理或 checkpoint 数据。目录/YAML 的历史代次仍保留原身份，不提供跨后端转换。

## Sources 预览

```sh
dancingai local import --config /original/config.json --dry-run --format native --input /source/native.json
dancingai local inspect --config /original/config.json --format native --input /source/native.json
```

只调用 Capture 的公开 `runSourcePreview`，不进入 import delivery runner。`import` 必须明确 `--dry-run`；`inspect` 仅接 native。`--prepare`、`--apply-plan`、`--resume`（包括等号形式及与 help 组合）一律拒绝。借用 Client 的 `runBoundSourceCommand` 保留同一预览边界，借用资源不由它关闭。

Product 只提取 `--config/--session`，其它预览参数交 Sources 原 parser。参数与格式见 [预览用法](../../../capabilities/capture/cli/.docs/local-preview-usage.md) 和 [native 格式](../../../capabilities/capture/cli/.docs/native-input.md)。`--session` 可选，仅核对原目标；执行入口不打开旧写 provider。无 Client 的预览保留应用检查未执行这一事实，不能证明重复身份不存在或未来保存会成功。`--report FILE` 可创建独立预览报告，不覆盖已有文件。

预览退出0表示本机采集完成，1表示输入/报告拒绝，2表示缺口或检查不完整，130表示取消；报告 `domainWrites=0`。原 Sources JSON 批次只通过 `recover import` 检查，Capture SQLite 只通过 `recover capture` 检查。

## 固定 Packet 读取

```sh
dancingai local packet read --config /original/config.json --session /original/init.plan.json --packet PACKET_ID --page-size 2 --all
dancingai local packet evidence --config /original/config.json --session /original/init.plan.json --packet PACKET_ID --item ITEM_ID --evidence EVIDENCE_ID --revision REVISION_ID
```

ID 来自原固定 Packet 与槽位。默认每页50，page-size 为正安全整数。单页可传原 `--cursor`；`--all` 从首槽位开始，不能与 cursor 同用。分页保留中间缺口，失败时输出 partialPages。证据 bytes 以 base64 与 `byteEncoding: "base64"` 输出，缺失/过期/不可用状态保留原义。后来的正文或线程变化不会改写固定 Packet。

原 metadata 查询、head 选择、history-source 与列表 cursor 规则见 [历史读取](intent-history.md)。这些只读接口不依赖被删除的命令或写注册表。

## 固定包导出与离线页面

```sh
dancingai local packet export --config /original/config.json --session /original/init.plan.json --packet PACKET_ID --output /copies/new-bundle
dancingai local packet export --config /original/config.json --session /original/init.plan.json --packet PACKET_ID --output /copies/new-partial --allow-partial
dancingai local packet inspect --bundle /copies/new-partial
dancingai local packet review --bundle /copies/new-partial --output /copies/review.html
```

export 只读取原固定 Packet 并创建新绝对目录，默认拒绝缺口；明确 `--allow-partial` 才保存合法 partial。目录必须不存在，不覆盖或追加。inspect 仅核验指定绝对包目录；review 在核验后创建新 HTML，目标不能已存在且必须位于 bundle 外。离线命令不读取 config/session，显式传入这些选项会拒绝；online ENV 不影响离线目标。原资料及附件不被修改，也不自动下载外部 URI。

bundle 参数采用 `默认 < ENV < CLI`，没有新增配置字段；重复参数、非法值与正反 boolean 双写拒绝。

| 作用域 | 参数 | 默认/ENV |
| --- | --- | --- |
| export | `--config FILE` / `--session FILE` | 必填；ICOMMENT_CONFIG / ICOMMENT_SESSION |
| export | `--history-source DIR` | config.dataDir；ICOMMENT_RECOVERY_HISTORY_SOURCE |
| export | `--packet ID` / `--output DIR` | 必填；ICOMMENT_PACKET / ICOMMENT_EXPORT_OUTPUT |
| export | `--allow-partial` / `--no-allow-partial` | false；ICOMMENT_EXPORT_ALLOW_PARTIAL=true/false |
| export | `--page-size N` | 50，整数1–500；ICOMMENT_EXPORT_PAGE_SIZE |
| inspect/review | `--bundle DIR` | 必填；ICOMMENT_PACKET_BUNDLE |
| review | `--output FILE` | 必填新绝对文件；ICOMMENT_REVIEW_OUTPUT |
| 三项 | `--max-bytes N` | 67108864，整数1–67108864；ICOMMENT_PACKET_MAX_BYTES |

export/inspect 的 JSON 保留 publication/integrity、缺口、字节数与 `domainWrites: 0`。0=完整且核验通过；2=核验通过的 partial；1=参数/完整性/读取/发布拒绝或 publication-unconfirmed；130=已证明的取消。reader 关闭在结果0后失败时退出3，stdout 原结果保留，stderr 另报 cleanupError。

publication-unconfirmed 的目录保留并先离线 inspect，不自动删除或重试同一目录。该包是固定 read-view，不是完整项目备份；格式、外部 URI 与硬上限见 [Sources 包用法](../../../capabilities/capture/cli/.docs/packet-bundle-usage.md)。HTML 输入、输出与可见缺口见 [离线审阅](packet-review.md)。

## 原计划核对

`recover`、`recover capture`、`recover import` 的参数、ENV 与精确结果见 [intent/history](intent-history.md)。它们分别读取 Product 计划、Capture SQLite 和 Sources JSON 批次，不交叉解析或恢复写入。未知/缺失收据不能证明未执行，也不能授权重放。独立清理失败不抹掉已知原结果。
