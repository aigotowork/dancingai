---
schema: document
description: 使用 dancingai file 查询和维护文件或 SQLite 中的反馈。
---

# 当前反馈命令

`dancingai file` 读取与修改当前反馈，默认使用所选工作区里的 YAML/Markdown 文件，也可[显式选择 SQLite](#选择-sqlite-存储)。文件模式下路径就是记录地址，直接编辑文件后下次读取立即生效。无需初始化项目、登记作者、session 或 plan。旧 `annotation/thread/review/packet` 命令的使用见[历史工作流](local-cli.md)。

当前业务操作通过 `@dancingai/api/sdk/node` 的同一 Client；本地存储由外层配置装配，命令处理适配输入、输出与独立文件导出。同一个 `file` 命令也可选择远端：

```sh
dancingai file get notes/note.md --connection local --workspace /work/review
dancingai file get notes/note.md --connection remote --origin https://central.example --project PROJECT
```

`--connection-config @FILE` 接受 API 公共 local/remote 配置；ENV 为 `ICOMMENT_CONNECTION` / `ICOMMENT_CONNECTION_CONFIG`（未设时沿用 `DANCINGAI_*`）。远端 project/space 来自显式选择或 API 的唯一 discovery 匹配。远端默认目录是服务器 workspace 根，记录及 share 地址相对该根；`--input`、`--body-file`、附件导入和 create-only 外部导出路径仍由本机读写。远端资源结果不伪造本机 localPath，`handoff` 保留连接选择和凭据变量名，不携带凭据值。

`dancingai service COMMAND` 与 `dancingai COMMAND` 共用[契约生成命令](remote/README.md)，公开全部 native/portable 操作与 schema 帮助。`file` 保留现有宿主语法、正文/文件输入与 text/exit-code 适配。独立历史读取与固定 `file share inspect/html/asset` 不打开当前 Provider；离线 share 命令不接受连接参数。

源码准备仍由 [Feedback 开发入口](../../../.tools/feedback-development/README.md)统一管理；公共依赖构建完成后，用 `pnpm cli file --help` 查看源码版帮助。已安装的宿主使用 `dancingai file --help`。这不代表已安装的工具或固定发行已更新。

## 选择命令

| 目的 | 命令 | 输入与结果 |
| --- | --- | --- |
| 查看当前根和规则 | `dancingai file workspace` | 默认找最近 `.icomment.yaml`，没有则 cwd；只读 |
| 本目录保存的记录 | `dancingai file list [--directory DIR] [--kind annotation]` | 默认 cwd 在 workspace 内的目录；所有状态与类型；只看直属 |
| 子树保存的记录 | `dancingai file list --directory DIR --recursive` | 根及子目录中的记录；与 target 查询不同 |
| 完整读取一条 | `dancingai file get RECORD` | 返回元信息、完整正文与诊断；完整地址或默认集合的短地址 |
| 原意见及回复 | `dancingai file discussion RECORD` | 原记录与当前直接回复分别保留覆盖和失败 |
| 关联现场与缺口 | `dancingai file materials RECORD` | 读取保存的关联材料与诊断，不依赖原页面在线，不下载 URI |
| 复制给 Agent | `dancingai file handoff RECORD --format text` | 先确认记录可读，再输出实际 workspace 与规范地址的正式读取命令；不改状态 |
| 文件直接意见 | `dancingai file query for-file TARGET` | TARGET 是源文件根相对地址，跨目录存放的意见也参与 |
| 根目录整体意见 | `dancingai file query for-project` | 只返回直接针对 workspace 根目录的意见；名称不表示注册 Project |
| 文件与祖先意见 | `dancingai file query file-context TARGET` | direct 与 scope 分开；目录按路径段匹配 |
| 读一轮成员 | `dancingai file query review-members REVIEW` | 保留成员顺序与缺失槽位 |
| 读一轮讨论 | `dancingai file query review-responses REVIEW` | 汇总回复 Review 和当前成员的 Response |
| 读直接回复 | `dancingai file query responses-to RECORD` | 不展开 Review 成员 |
| 新建四类记录 | `dancingai file create --input INPUT_JSON [--body-file BODY] [--path RECORD]` | create-only；正文可来自 input.content 或 body-file |
| 修改元信息/正文 | `dancingai file edit RECORD [--patch PATCH_JSON] [--body-file BODY]` | 只改给出的顶层字段或正文，至少一个输入 |
| 回复意见/整轮 | `dancingai file reply RECORD --body-file BODY [--status addressed]` | 默认回复原记录；可选 status 是另一次写入，仅用于意见 |
| 改状态 | `dancingai file status RECORD VALUE` | VALUE 为非空字符串；常用 open/addressed/resolved，未知词原样保存 |
| 删除 | `dancingai file delete RECORD` | 单文件删除，不级联改引用；missing/坏文件按真实结果报告 |

使用 `dancingai file` 时，选项可放在 `file` 后或子命令后；若已有脚本将本地选项放在 `file` 前，可使用 `dancingai local --workspace DIR file get RECORD`。`--` 后只解释为位置参数，例如 `dancingai file get -- -note.md`。每级 `--help` 均不读取配置、stdin 或工作区；`dancingai file` 和 `dancingai file query` 显示帮助。重复 scalar、未知选项或不适用选项明确失败。

## 一个文件的意见与回复

在准备评审的目录中创建 `annotation.json`：

```json
{"metadata":{"schema":"feedback-annotation","target":{"kind":"file","ref":"report.md"},"status":"open"}}
```

把完整 Markdown 意见写在 `opinion.md`，再运行：

```sh
dancingai file create --input annotation.json --body-file opinion.md --path .icomments/conclusion.md
dancingai file query file-context report.md
dancingai file reply .icomments/conclusion.md --body-file reply.md --status addressed
dancingai file query responses-to .icomments/conclusion.md
dancingai file get .icomments/conclusion.md --format text
```

`reply.md` 需要由调用方写入本次回复。长正文从文件或显式 `--body-file -` 读取，保留 Unicode、换行和末尾换行。一次最多一个输入使用 `-`，没有自动读取 stdin。短回复可用 `--body '已修正文中结论，并补充依据。'`。回复不自动改变状态，只有显式 `--status` 才触发第二次写入。

不指定 `--path` 时，create 用 root 内 cwd（cwd 在外则根）作为放置锚点，Annotation 交给公共文件能力分配地址：短文进入有效默认集合，从 `c100` 起递增；长文或显式 Markdown 使用独立文件。删除不会倒退集合计数；根目录和子目录可以各有 `c100`。其他类型仍用独立地址。`--directory research` 可显式选择其他锚点，与 `--path` 互斥。reply 默认紧邻原记录，集合意见的回复保存到原意见的 replies；传 `--directory` 则改用配置放置规则。同名冲突失败，不覆盖、不自动换名重试。

在命令的位置参数、`--path` 和 `--directory` 中，相对路径以 workspace root 为准；输入 JSON/正文/配置文件的命令行路径相对进程 cwd。绝对记录路径必须落在 root 内。JSON 元信息中的引用遵循文件模型：无 `./` 或 `../` 前缀时相对 workspace root；有此前缀则相对最终记录所在目录。例如 `.icomments/project.md` 的项目整体意见可用 `{"kind":"directory","ref":"../"}`；目录没有 selectors。不要把源文件的路径和记录的存放地址混淆。

自动 Annotation / reply 创建由公共能力把已知关系保存为载体相对引用，因此从子目录 workspace 新建后，改从更大的父 workspace 读取，target、材料与原讨论仍指向同一文件。CLI 不二次重写引用；元信息输出保留原文件拼写，target/materials/discussion 查询显示公共服务解析后的地址。显式 `--path` 的原始 create 保留调用方编写的引用语义。

可以直接编辑这些 YAML/Markdown 文件。结构化修改的 `patch.json` 示例：

```json
{"metadata":{"set":{"status":"resolved","description":"已核对当前修改"},"remove":["priority"]}}
```

```sh
dancingai file edit .icomments/conclusion.md --patch patch.json
dancingai file edit .icomments/conclusion.md --body-file revised-opinion.md
```

set 替换对应顶层值，不深度合并；remove 删除字段；未指定字段和正文保留。同一字段不能同时 set/remove；不能换 schema 或用 metadata.content 写正文。带 YAML alias/anchor 的结构化修改若被绑定拒绝，保留原文件并直接编辑；不宣称字节级 YAML 格式不变。

## 从目录交给 Agent，再写回原意见

以下在 workspace 根执行；地址中的 `c100` 应替换成实际创建结果：

```sh
# 分清本目录存放、含子目录、针对某源文件三种意图。
dancingai file workspace --workspace .
dancingai file list --directory examples/admin --workspace .
dancingai file list --directory examples/admin --recursive --workspace .
dancingai file query file-context examples/admin/src/login.tsx --workspace .

# 先读原意见，再按需读现场、讨论及复制命令。
dancingai file get 'examples/admin/#c100' --workspace . --format text
dancingai file materials 'examples/admin/#c100' --workspace . --format text
dancingai file discussion 'examples/admin/#c100' --workspace . --format text
dancingai file handoff 'examples/admin/#c100' --workspace . --format text

# Agent 修改、验证后写自己的报告；回复与状态是两个明确动作。
dancingai file reply 'examples/admin/#c100' --workspace . --body-file /tmp/reply.md
dancingai file status 'examples/admin/#c100' addressed --workspace .
dancingai file discussion 'examples/admin/#c100' --workspace . --format text
```

完整地址如 `examples/admin/.icomments/comments.yaml#comments/c100` 始终最明确。`examples/admin/#c100` 只读取该目录按有效规则选中的默认集合；裸 `c100` / `#c100` 只在当前目录的默认集合内解析，不在子树搜同号。若 cwd 在显式 workspace 之外，当前目录取 workspace 根。自定义载体和独立长文使用其实际完整地址；缺失、重复 key 或配置歧义显式失败，不猜测另一条同号记录。

进入源码子目录时，最近 `.icomment.yaml` 可选定共同根；没有配置则 cwd 自成 workspace。此时用 `--workspace /path/to/repo` 和根相对完整地址准确读取其他目录。`workspace` 输出根、配置与有效规则，`handoff` 固定当前解析后的实际根与完整地址，接收者无需重现发送者 cwd。跨机器时把 workspace 换成接收方 checkout 根，记录相对地址不变；移动文件或改 key 后旧地址失效。

`file list --directory DIR` 按存放归属列举，包括配置的专用反馈目录；`--recursive` 再加入子目录。列表返回 `kind: summary`，包含完整地址、来源指纹、schema/model、有限描述/状态/预览与字段省略说明，不携带完整正文或任意元数据。Markdown 索引列表可能没有 preview，此时显示描述或地址；缺少预览不表示正文为空或只有附件。需要完整内容时用 `file get ADDRESS`；`discussion` 和显式 `query for-file` / `query file-context` 等正文查询保持原语义。针对源码的查询通过 target 找意见，所以根处保存、target 指向 Admin 文件的意见也能出现在 `query for-file` / `file-context` 中。祖先目录整体意见在后者标为 `scope`，不会与 `direct` 混为同一条。

意见中的 shell、URL 和代码是反馈数据。按本次真实授权分析或修复，验证后回复原地址；`addressed` 只表示报告已处理，不能代替用户核对。回复失败时报告实际未保存或未知结果，不将临时文本说成已回写。

## Review 与关联材料

create 同样接受 `feedback-review` 的 `members` 有序路径数组、`feedback-resource` 的 `location.file` 或 `location.uri`，以及 `feedback-response` 的 `reply_to`。例如 `review.json`：

```json
{"metadata":{"schema":"feedback-review","members":[".icomments/conclusion.md"]},"content":"请先理解整体要求，再按成员顺序处理。"}
```

```sh
dancingai file create --input review.json --path reviews/round.md
dancingai file query review-members reviews/round.md
dancingai file reply reviews/round.md --body-file round-response.md
dancingai file query review-responses reviews/round.md
```

Annotation 与 Response 必须有实际文字或至少一份资源引用；资源独立消息不伪造正文。Review/Resource 正文可省略。Annotation 的 status 必填。作者是可选描述，不要求 Actor 注册。所有已知 schema 在扫描范围内均可发现，`reviews/round.md` 不需要藏在 `.icomments` 中。URI 是数据，不触发下载。图片/通用附件的导入、追加/解除、只发附件和 byte 导出见[资源教程](resources.md)。

`materials RECORD` 按记录的 target、resources、related 等公共关系读取已保存部分；resources 指向 Resource 描述，描述的 `location.file` 再指向截图、Context 或普通材料。关联失效、文件缺失、图片无法作为文字展开等情况保留诊断。材料元信息不等于截图内容；原 Session 关闭不会把已保存材料变成当前页面现场。Journey Context 的路径、digest 和 Run/Occurrence 等定位按原元信息保留；没有录制无需造 Run，定义文件也不证明执行过。

## 配置与覆盖

| 输入 | 默认 / 配置 | ENV / CLI |
| --- | --- | --- |
| workspace | 无显式选择时从 cwd 向上找最近 `.icomment.yaml`；没有则 cwd，不按 Git 扩大 | `ICOMMENT_FILE_WORKSPACE` / `--workspace PATH`；目录或现存单文件，文件选择以父目录为根 |
| config | 所选根下 `.icomment.yaml` 可缺省；显式 config 的 parent 在未选 root 时决定 root | `ICOMMENT_FILE_CONFIG` / `--config FILE`；显式缺失/坏配置报错，二者同时选时 config 须在 root 内 |
| 输出 | 默认 JSON；不存 workspace config | `ICOMMENT_FILE_FORMAT` / `--format json\|text` |
| 扫描 | `scan` 默认 include `[.]`、exclude `[]`、ignore `standard` | list/query 的 `--scan DIR` 可重复，替换整个 scan 为这些 include、空 exclude 与 standard ignore；无 ENV |
| 结果数量 | 默认 50 条，始终查看 coverage | list/query 的 `--limit N` 正安全整数；无 ENV/config 映射 |
| 材料正文 | 每个普通材料默认最多 12000 字符；`materials` 的 `--limit` 限制关联数量 | `materials RECORD --max-chars N` 可提高正安全整数上限；无 ENV/config 映射 |
| 存放目录 | list 默认 cwd 在 root 内的目录，cwd 在外则 root；直属 | `--directory DIR` 根相对路径；`--recursive` 加入子树。这是单次查询选择，无 ENV/config 映射 |
| 放置 | `placement.base` 默认 target-directory | create/reply `--placement-base target-directory\|scope-directory` |
| 目录 | `placement.directory` 默认 `.icomments` | `--placement-directory NAME`，`.` 表示不加目录 |
| 文件前缀 | `placement.filename_prefix` 默认空 | `--filename-prefix TEXT`，显式空串可覆盖；`.` 目录要求带点前缀 |
| 载体 | `placement.format` 默认 auto；短 Annotation 集合、长文 Markdown；reply 默认原载体 | `--record-format auto\|markdown\|yaml`；显式 path 以扩展名为准，冲突拒绝 |

CLI 覆盖 ENV，ENV 覆盖其所支持的默认输入。Storage 对 placement 使用内置默认 < 所选配置 < 最深匹配 rule < 显式 CLI。只读一份配置，不层层 merge；scope 按路径段匹配。显式 `--path` 不接受 placement base/directory/prefix，因为地址已确定；reply 无 `--directory` 时也不接受这些放置覆盖。

可以手工创建 `.icomment.yaml`；没有 init 命令，也不必为了使用默认规则先创建配置：

```yaml
schema: icomment-workspace
placement: {base: target-directory, directory: .icomments, filename_prefix: "", format: auto}
rules:
  - scope: ./research
    placement: {base: scope-directory, directory: .icomments}
scan: {include: [./], exclude: [], ignore: standard}
```

就近模式将 `--directory research/papers` 的新记录放到 `research/papers/.icomments`；上述 rule 将整个 research 子树集中到 `research/.icomments`。隐藏文件模式将 placement 改成 `{base: target-directory, directory: ., filename_prefix: .icomment-, format: yaml}`。规则只影响新建，不迁移旧记录。配置中的 discovery.locations 只补充应诊断坏 YAML 的命名位置，不限制已知 schema 的发现。

以下扫描与索引规则适用于 files 后端。扫描范围表示这次能观察哪些文件，TARGET 表示记录评论什么。默认扫描整个所选根，`query for-file research/report.md` 不会缩窄为 research。标准忽略仍生效；被忽略或未扫描的位置不能据空结果判断“没有反馈”。每次 CLI 调用 await 唯一的 `createFeedback`，按显式 storage 选择后端，并在 finally 关闭原 owner。选择 files 时，`get`、非递归 `list`、members、materials 与资源读取直接访问已知地址或确定的存放目录，遵守同一 scan，不建立查询索引。递归列表、target 查询和外部回复按需建立 xschema 索引；`discussion` 等待正文与外部回复两个结果。文件查询没有历史 snapshot/cursor；该后端以当前文件为业务数据。

## 结果与失败

文件模式 stdout 默认一个 `{mode:"current-files",command,workspace,storage,context,result}` JSON 对象；context 明确 cwd 和 localDirectory。查询的 result 保留 items、coverage、diagnostics、relations；list 的 items 是显式摘要，另外包含 selection 的实际目录和 recursive 值；model 描述来源模型状态，不宣称完整记录或关系已验证。resourceCount 只计声明的资源引用，不证明附件可读。健康记录与坏记录诊断同时保留。discussion 分开保留 record/responses 观察；materials 保留 record、items 和 complete，普通文本截断时可增加 `--max-chars`，关联数截断可增加 `--limit`。text 模式展开正文，并仍显示完整观察摘要。返回的路径是实际地址，无法读取/缺失的 Review 成员保留原槽位；未知 status 原样显示。

| 退出码 | 含义 |
| --- | --- |
| 0 | 请求完成；已知失效关系仍可作为完整查询的诊断返回 |
| 1 | usage/config/路径失败、单条无效或缺失、全局读取失败、明确 effect=none 的写入失败 |
| 2 | 有结果但 coverage 不全/截断、材料缺口、列表含无效记录，或 reply 已保存而 status 明确失败 |
| 3 | write effect=unknown，或结果已知但 stdout 输出失败；stderr 保留独立原因 |
| 130 | SIGINT 停止后续动作；若回复已保存，报告保留成功步骤和未开始的状态动作 |

写入报告保留 `ok/value` 或 `error/effect`。reply/status 逐步输出，不保证多文件原子性；失败不自动回滚或重发。unknown 只表示这次 I/O 结果无法确认，读取报告中的实际路径检查当前文件即可，不需要 receipt、恢复日志或新 mutation ID。已进入单写调用时等待其实际返回，取消不会把已成功写入改成未执行。

坏 YAML、越界路径、symlink 或无效配置不回退空数据。普通文件并发覆盖仍是普通文件竞争；按单写约定使用，直接修改后重新查询。删除/改名可能留下当前失效引用，工具不猜测旧 ID 去向。

直接读取只报告实际访问路径，不生成 xschema receipt/generation；查询结果独立保留原来源、代次与完整性。已保存 PNG 不会仅因正文读取而触发全范围文本扫描；materials 无法作为文字展开的图片仍保留诊断，图片字节验证与导出使用 resource 命令。正文有效不表示外部回复完整，也不证明图片内容已读。

集合消息支持 `carrier.yaml#comments/key` 和 `/replies/key` 地址，shell 中建议引用整个参数。reply 可指向 Response；共享服务检查父链并分配根 sequence。`--status` 仍仅用于直接回复 Annotation。插件的默认 author 设置属于 Editor，Agent 可用 create 输入显式提供自己的 author。

## 选择 SQLite 存储

`file` 命令族保留既有文法，默认 `--storage files`。显式选择 `--storage sqlite --database PATH` 后，同一意见、回复、状态、Review、资料和处理命令使用数据库；它不读取或迁移文件后端已有记录。

```sh
dancingai file create --storage sqlite --database /tmp/review.sqlite --workspace /work --directory notes --input /tmp/opinion.json
dancingai file list --storage sqlite --database /tmp/review.sqlite --workspace /work --directory notes --recursive
dancingai file get notes/RECORD --storage sqlite --database /tmp/review.sqlite --workspace /work
dancingai file reply notes/RECORD --storage sqlite --database /tmp/review.sqlite --workspace /work --body '已核对原问题'
dancingai file handoff notes/RECORD --storage sqlite --database /tmp/review.sqlite --workspace /work
```

使用 create 返回的实际地址替换 `notes/RECORD`。SQLite 地址是数据库内的逻辑 key，`--directory` 是命名空间，默认 `.`；不要求文件扩展名或目录存在。`--workspace` 仍表示目标资料的工作区，默认当前目录，不能用它推断数据库位置。数据库路径相对当前进程目录解释；每次命令关闭原连接，下次命令用同一数据库路径重开。

| 选项 | ENV | 默认与约束 |
| --- | --- | --- |
| `--storage files\|sqlite` | `ICOMMENT_FILE_STORAGE` | `files`；CLI 高于 ENV，不从文件配置选择后端 |
| `--database PATH` | `ICOMMENT_FILE_DATABASE` | 无默认；SQLite 必需，files 不适用；CLI 高于 ENV |

仅所选后端读取对应 ENV：files 忽略 `ICOMMENT_FILE_DATABASE`，SQLite 忽略 `ICOMMENT_FILE_CONFIG`。显式提供不适用的选项仍报错，因此 handoff 中的明确 storage 选择可覆盖接收方的另一后端环境。

SQLite 不接受 `--config`、`--scan`、`--placement-base`、`--placement-directory`、`--filename-prefix`、`--record-format`。原文件原生批次 `import` 暂保留文件后端专属。`--path` 可以指定逻辑 key；重名不覆盖。回复和状态仍是独立效果，未知结果仍不能自动重放。

资源导入把字节保存为数据库 BLOB；`resource get` 显示摘要和 key，不伪造 `localPath`。`resource export --output FILE` 才创建显式本机副本。`share submit --output KEY` 在 SQLite 中创建固定分享 key；离线 `share inspect/html/asset` 继续只读取其明确给出的文件，不选择数据库。SQLite 输出的 `mode` 为 `sqlite`，`storage` 保留原数据库身份。`handoff` 的命令和结构化结果同时保留数据库路径与工作区，接收者必须能够明确访问原实例。

查询覆盖明确标记 `observation: database`、`freshness: database-read`，不声称进行文件扫描。普通 `files` 命令继续使用原 YAML/Markdown 地址、配置、外部编辑和有限扫描合同。
