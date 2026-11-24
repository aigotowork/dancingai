# 原意图与历史资料读取

新反馈使用 `dancingai file`，不需要 Project 初始化。这里的命令读取已经保存的旧资料，不执行旧计划、不更新派发/结果 sidecar，也不把未知操作转换成当前反馈。

| 用户工作 | 命令 |
| --- | --- |
| 只检查原 Product 计划/派发/结果 | `dancingai local recover --config ORIGINAL_CONFIG --plan ORIGINAL_PLAN --plan-only` |
| 同时观察原 provider 一致闭合副本的收据 | `dancingai local recover --config ORIGINAL_CONFIG --plan ORIGINAL_PLAN --history-source CLOSED_COPY` |
| 原 Capture SQLite 意图/附件/交付状态 | `dancingai local recover capture --config ORIGINAL_CONFIG --session ORIGINAL_INIT --journal CLOSED_JOURNAL --reference ORIGINAL_ID --history-source CLOSED_PROVIDER` |
| 原项目、Review、Thread | `dancingai local project` / `dancingai local review get --review ID` / `dancingai local thread get --thread ID`，每项加 `--config C --session S [--history-source CLOSED_COPY]` |
| 原 Annotation head | `dancingai local annotation get --annotation ID --config C --session S [--history-source CLOSED_COPY]` |
| 原 Annotation 精确历史版本 | 上一项另加 `--version N --revision ORIGINAL_REVISION_ID`；不存在不回退 |
| 原列表 | `dancingai local list --config C --session S [--history-source CLOSED_COPY] [--review ID] [--resource ID] [--workflow STATE] [--page-size N]` |
| 原固定 Packet | `dancingai local packet read` / `dancingai local packet evidence` / `dancingai local packet export`；各用 `--config C --session S [--history-source CLOSED_COPY]` 和命令所需的标识，其原协议见 [用法](local-cli.md) |

所有配置、计划、session、journal、history-source 均是绝对路径。计划文件可以任意命名，父目录可以含其他文件；只读取指定 plan 及其原 sidecars。配置完整 Actor、backend、dataDir、source root 必须与原计划相同。原 source root 仍须存在，不能借更改原配置冒充原身份。`--history-source` 只指定读取副本，不替换原操作目标。省略它时读取 config.dataDir；不存在不创建。SQLite 必须已关闭并 checkpoint 的一致副本，reader 不修理、checkpoint 或打开写 provider。

原 metadata 查询 stdout 保留 `ok/value`，另有 `history.mode=retained-history` 与源/代次。默认读原 provider head，SQLite 按原 heads 指针，filesystem 按其原规则；这是所选副本中的 head。list 只列 head，先选择 head 再筛选，按 createdAt/annotationId 排序。默认每页50，最多200；下一页原样传输出 `snapshotId` 和 `nextCursor` 到 `--snapshot/--cursor`。新 cursor 绑定所选副本代次、完整 Actor 和 filter；旧 live 查询 snapshot/cursor 不适用，须明确开始一次新的历史列表。此过程不保存 query snapshot。

## 新工作选择

当前文件维护、回复、轮次、分享和处理命令见 [当前文件](current-files.md) 与 [评审/分享/处理](review-sharing.md)，可明确选择 `--workspace PATH`。native 批次采用 [当前批量导入](current-import.md)。路径与输入由调用方选择，旧ID不会转换为当前地址。

已删除的命令与未知命令统一退出1，在 stderr 报 `Unsupported command`，不读取配置或计划；它们的 `--help` 也失败。没有旧写命令注册表、替代报告或计划执行分派。原意图只通过上方 recover 检查，不重放或重新分配key。

Sources `inspect` 与 `import --dry-run` 保留只读 native/text 采集预览，明确拒绝 `--prepare/--apply-plan/--resume`（含等号形式与 help 组合）。借用 Client 的 `runBoundSourceCommand` 也只接预览。原JSON batch用下方 `recover import` 精确读取，Capture SQLite用 `recover capture`；不交叉解析。

## 输入与结果

`recover`/`recover capture` 采用默认 < ENV < CLI；不增加 config key。参数不可重复，不接受其他命令的选项。命令及 `--help` 不由 ENV 选择。

| CLI | ENV | 默认/限制 |
| --- | --- | --- |
| --config | ICOMMENT_CONFIG | 必填绝对文件 |
| --plan | ICOMMENT_RECOVERY_PLAN | recover 必填绝对文件 |
| --session | ICOMMENT_SESSION | recover capture 必填原初始化文件 |
| --journal | ICOMMENT_RECOVERY_JOURNAL | Capture 必填闭合SQLite目录 |
| --reference | ICOMMENT_RECOVERY_REFERENCE | Capture 必填原ID |
| --history-source | ICOMMENT_RECOVERY_HISTORY_SOURCE | config.dataDir；只读副本路径 |
| --plan-only / --no-plan-only | ICOMMENT_RECOVERY_PLAN_ONLY | false；ENV 仅 true/false，CLI可反转 |
| --max-bytes | ICOMMENT_RECOVERY_MAX_BYTES | 8388608 bytes；1..134217728，总读取预算，Product单文件最多64MiB |

stdout 的 `reportVersion=icomment.intent-inspection/1` 输出本机 record 和独立 provider 观察。`record` 中的 prepared/dispatched/unknown 不因读到收据被覆盖。provider recorded 表示在指定历史代次找到并验证了原完整key/signature；不存在、过期或不可读取不能证明未执行，也不能授权重试。plan-only 的0只表示本机检查完成。

退出码：0=检查完成/原记录或收据已知；1=参数、target、格式、完整性或预算拒绝；2=原记录缺失或收据未知/不可读取；3=检查完成但reader关闭失败（保留stdout结果，stderr给清理错误）；130=取消。无恢复sidecar或自动写入。不要只凭0推断原业务成功，须读取原outcome和provider字段。

## 原 Sources JSON batch

`dancingai local recover import --config ORIGINAL_CONFIG --session ORIGINAL_INIT --journal CLOSED_BATCH --item INDEX [--history-source CLOSED_PROVIDER | --plan-only]` 使用独立 Sources JSON reader。INDEX 是原零起始顺序，必须明确给出；ENV 为 `ICOMMENT_RECOVERY_ITEM`。config/session/journal/预算/plan-only同前表，item不读取文件名推导。

它完整核对原 `plan.json`、`delivery.json` 和冻结附件，拒绝 writer lock/未知条目或缺失/变坏字节；只输出所选 item 的核验字节（base64）及原manifest，不读已经变化或删除的原输入。原batch未编码backend/dataDir，因此结果明确 `targetEvidence=host-supplied`：完整target来自原config/init，不能声称JSON中有它没有保存的字段。sourceBinding/profile还须匹配原初始化。provider观察单列，不改delivery，不调用resume。
