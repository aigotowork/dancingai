# 组织一轮、固定交接与人的核对

用 `dancingai file` 处理当前 YAML/Markdown 反馈，用固定资料命令交付同一份原文、回复、附件和可见缺口。无需旧 Project、Actor、初始化或历史计划。

## 按目标选择命令

| 场景 | 命令模板 | 结果 / 效果 |
| --- | --- | --- |
| 组织一轮有序反馈 | `dancingai file review create ROUND --member RECORD --title TEXT` | 新建可编辑 Review，重复成员和顺序保留 |
| 改变成员或顺序 | `dancingai file review members ROUND --member RECORD --member RECORD` | 明确替换完整列表；清空用 `--clear-members` |
| 读当前一轮 | `dancingai file review get ROUND` | 原文、成员顺序与查询覆盖 |
| 看准备交付什么 | `dancingai file share preview --review ROUND` | 当前成员、回复、资料、缺项和 `version`；无写入 |
| 固定交付 | `dancingai file share submit --review ROUND --output FILE --title TEXT [--expected-version VERSION]` | 独立附件先保存，最后创建固定清单；返回每步效果 |
| 直接固定一组记录 | `dancingai file share submit --member RECORD --member RECORD --output FILE --title TEXT` | 同一服务，不强制建立 Review |
| 核验离线资料 | `dancingai file share inspect FILE [--digest DIGEST]` | 核验清单和所声明附件；报告缺字节，不读取原workspace |
| 生成独立阅读页 | `dancingai file share html FILE --output NEW_HTML` | 单文件 HTML，内嵌已核验附件、全文/资源/缺口过滤；不需要服务器 |
| 导出固定附件 | `dancingai file share asset FILE --asset ID --output NEW_FILE` | 按固定清单身份核验后创建字节副本 |
| 保存处理/核对依据 | `dancingai file handling observe RECORD --output BASIS [--processing RESPONSE] [--material RESOURCE]` | 只读当前依据并新建本机 JSON 文件供阅读 |
| 报告已处理 | `dancingai file handling report --basis BASIS --path RESPONSE --author NAME --body TEXT` | 保存处理声明，随后独立更新 status；两步效果分开 |
| 人明确核对 | `dancingai file handling decide --basis BASIS --path RESPONSE --author NAME --body TEXT --choice confirm` | 按原依据保存人的结论；重开用 `--choice reopen` |
| 重读原处理事实 | `dancingai file handling read RESPONSE` | 区分普通回复、合法处理记录、损坏扩展 |
| 对照当前资料 | `dancingai file handling compare --basis BASIS` | 列出改变、缺失、status-only 与原材料差异，无写入 |

`ROUND`、`RECORD`、`RESPONSE`、`RESOURCE` 使用现有 workspace 相对地址 / shorthand。`--path` 为新记录地址。`FILE`、`NEW_HTML`、`NEW_FILE`、`BASIS` 是相对当前进程目录的本机文件；固定提交输出必须在选定 workspace 内，离线读取/导出不要求原workspace存在。所有新建文件都不覆盖原文件。

## 一条完整交接

```sh
dancingai file review create round.yaml --member notes/problem.md --title '第一轮'
dancingai file share preview --review round.yaml
dancingai file share submit --review round.yaml --output ./share.json --title '第一轮固定资料'
dancingai file share inspect ./share.json
dancingai file share html ./share.json --output ./review.html
```

需要保证预览后未变化时，从 preview 的 `result.value.version` 取值传入 submit 的 `--expected-version`。submit 总会重新观察，preview 不生成授权计划。原 Review/记录可继续编辑；固定内容保持原值。

分享清单时同时复制公开存储约定的同名 `.assets` 目录；不要手改内部 JSON 或只复制清单就声称附件已交付。`html` 将成功读出的原附件复制入页面；缺失、外部 URI、限额与损坏会显示为缺口。文本作为文本显示，不执行源 HTML/脚本、不自动打开目标/外部 URI。保存的目标引用不表示目标文件内容已固定。

## 处理与核对

```sh
dancingai file handling observe notes/problem.md --output ./processing-basis.json
# 阅读 processing-basis.json，再明确记录处理结果
dancingai file handling report --basis ./processing-basis.json --path notes/processing.md --author Sam --body '修改并检查了原问题'
dancingai file handling observe notes/problem.md --processing notes/processing.md --output ./human-basis.json
# 人阅读原问题、处理声明与材料，再明确核对
dancingai file handling decide --basis ./human-basis.json --path notes/confirmed.md --author Lee --body '按原要求核对通过' --choice confirm
```

`author` 是显式描述，不是认证。普通 reply/status、测试通过或 Inspection 处理都不会自动变成人的确认。basis 是公开有限观察值，附件只保存当时的摘要/可用性，不保存字节；固定分享另有字节副本。修改 basis 文件不是恢复协议。原资料发生变化时，服务在写入前拒绝过时依据；在步骤之间变化可能保留部分结果。

## 输入、默认值和配置

每层 `--help` 在配置、输入文件和 provider 之前返回。根/分组无子命令显示帮助。全局选项可放命令前后；共享 workspace/config/format 语义仍见 [当前文件用法](current-files.md)。`share inspect/html/asset` 忽略 workspace/config ENV，并拒绝显式 `--workspace/--config`，以给定固定文件为唯一读取范围。

新增设置按 `默认值 < ENV < CLI`，不新增 config 文件键。ENV 为 `ICOMMENT_FILE_<大写选项名>`，连字符变下划线。例如 `ICOMMENT_FILE_TITLE`、`ICOMMENT_FILE_EXPECTED_VERSION`。CLI 的重复 `--member`/`--material` 列表替换整个 ENV JSON 数组，保留重复与顺序。`--clear-members` 是当次动作，无 ENV。既有命令不因扩展而新增 ENV 行为。

| 范围 | 输入 | 类型 / 默认 | ENV 后缀 |
| --- | --- | --- | --- |
| 新命令 | `--format` | `json`（默认）或 `text` | `FORMAT` |
| Review/create, share | `--member` | 重复记录地址；默认空列表；share 必须选 member 或 review | `MEMBER`（JSON 数组） |
| share preview/submit | `--review` | 单一 Review 地址；默认未设置；与 member 互斥 | `REVIEW` |
| Review/create, submit | `--title` | 文本；Review 可省略，submit 必填 | `TITLE` |
| submit, handling 写操作 | `--author` | 文本；submit 可省略，handling 必填 | `AUTHOR` |
| Review/create, handling 写操作 | `--body` | Review 默认空，handling 必须非空 | `BODY` |
| submit | `--expected-version` | preview 原版本；默认无版本前提 | `EXPECTED_VERSION` |
| 离线读取 | `--digest` | 固定清单 digest；默认从当前文件建立身份 | `DIGEST` |
| html/asset/submit/observe | `--output` | 必填新本机文件，非 stdout | `OUTPUT` |
| share asset | `--asset` | `resources[].content.asset` 中的精确 ID；必填 | `ASSET` |
| inspect/html/asset | `--max-bytes` | 每附件正整数 bytes，默认 8388608；HTML/核验总计 33554432 | `MAX_BYTES` |
| handling report/decide/compare | `--basis` | 必填 observe 保存的本机 JSON 文件，非 stdin | `BASIS` |
| handling report/decide | `--path` | 必填新 standalone YAML/Markdown 记录地址 | `PATH` |
| handling observe | `--processing` | 可选原处理声明地址 | `PROCESSING` |
| handling observe | `--material` | 重复资源地址；默认无额外资料 | `MATERIAL`（JSON 数组） |
| handling decide | `--choice` | `confirm` / `reopen`，必填无默认 | `CHOICE` |
| review get | `--limit` | 正整数结果上限；默认领域50 | `LIMIT` |

例如 `ICOMMENT_FILE_MEMBER='["a.md","b.md"]' dancingai file share preview`，或显式 `--member c.md` 替换为单条。位置参数总是显式输入，不从 ENV 推断文件/记录。

## 输出、退出与恢复

JSON stdout 使用原 `mode/command/result` 外壳，`--format text` 保留完整领域结果的可读打印；stderr 用于调用/输出错误。默认不打印附件 bytes/base64。

- `0`：操作已完成；读取/导出覆盖完整。
- `1`：输入/读取拒绝，或写入明确未发生。
- `2`：查询/固定内容/附件不完整，或领域报告部分写入；保留结果和原地址。
- `3`：写入结果未知或已完成后的输出错误；先读原地址，不能重发或换地址自动重试。
- `130`：在调用前收到 SIGINT；已开始的领域调用会等待返回，并保留其真实结果。

固定 submit 的 `steps` 与 handling 的 record/status `steps` 是不同效果，不将其中一个成功当成整体成功。离线 HTML 即使存在缺口仍可创建并 exit 2。应用不会下载外部 URI、不采集新的证据、不替用户安装其他客户端。

历史 Packet 文件使用 [原命令入口](local-cli.md)；原 Packet 读取/export 经公开 history-packet 适配独立 history reader，不把旧数据按新格式解释。

## 外部答复回流

外部工具或人可按公开 [答复 codec 与合同](../../../capabilities/feedback/core/src/current/sharing/responses/index.ts) 生成答复 JSON。它只携带固定 digest、原成员位置/地址、文本与原资源索引，不携带作者、写路径、status 或执行动作。

```sh
dancingai file share responses-preview ./share.json --input ./responses.json --author Reviewer --destination notes/imported-response.md
# 阅读 result.value.entries 的原资料、当前差异、缺口及写入目标，取 result.value.version
dancingai file share responses-import ./share.json --input ./responses.json --author Reviewer --destination notes/imported-response.md --expected-version sha256:PREVIEW_DIGEST
```

每条 reply 对应一个显式 `--destination`，顺序与外部输入一致；多个目标重复传该选项。`ICOMMENT_FILE_DESTINATION` 是 JSON 地址数组；CLI 列表替换整个 ENV 列表。`--input`（ENV `ICOMMENT_FILE_INPUT`）必须为普通文件，无 stdin；raw UTF-8 输入最多公开 codec 的1MiB。作者、目标和预览版本来自用户本次输入；所有参数仍按默认 < ENV < CLI，无新增 config 键。

preview 仅读取，不保存计划或回复。import 必须携带原 preview 版本，重新核对同一固定digest、输入、当前记录和显式目标；变化拒绝，连续写入中断保留每条 saved/none/unknown/not_attempted。新回复保存原 basis，外部文件/清单随后消失仍能解释来历。回流不修改状态、序列、处理声明或人的决定，不抓取外部资源、不执行文本建议。部分/未知按退出2/3报告，不能自动重发。
