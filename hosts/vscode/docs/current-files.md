# 在原文旁阅读、评论和核对

本文记录本地文件 provider 的放置、扫描和 child 行为。远程 HTTP 复用相同原生 Feedback 契约及 UI，配置、源码映射和能力边界见 [HTTP Feedback](http-feedback.md)。

打开本地材料后，使用左侧 **iComment → 开始阅读与评论**。默认使用当前文件所属工作区；文件在工作区外时使用它的父目录。首次读取或独立保存会自动检测系统/PATH 中可用的独立 Node `>=24.21.0 <25`，无需先填写路径。只有检测不到时才提示安装或手动指定。启动扩展本身不会扫描材料、启动数据进程或打开欢迎页。无需历史 desktop policy、Actor 或项目登记。

## 写评论与长文

选中文字，使用右键 **添加评论**，或 iComment 侧栏的评论按钮。直接在原文旁的 Comments 输入正文，点 **保存评论**（原生输入也提供 `⌘Enter` / `Ctrl+Enter`）。保存后更新当前讨论与附近评论；已加载的全部列表显示“待刷新”，点击刷新意见后更新。保存不弹成功通知，也不打开记录文件。VSCode 自己的 Comments 面板是否随新意见展开，由原生 Comments 设置决定。

长意见可点 **展开编辑**，在未绑定文件路径的 Markdown 草稿中继续写。顶部 **保存评论** 把正文保存到原讨论；**返回原文讨论（保留草稿）** 回到材料，未保存的长文仍保留，之后再次展开即可继续。草稿里的 `Cmd/Ctrl+S` 会询问另存位置，只保存正文副本，不提交评论；另存或关闭后，回原评论再次展开可继续使用保留的正文。原文件的保存快捷键不变。

实际文件里未保存的文字可以评论：quote 来自开始评论时的真实选区与上下文，后来改原文不会重新采样。没有路径的 Untitled 原文需先另存为文件。保存反馈不会把原文的 dirty 改动写回磁盘。原文当前只有唯一、上下文一致的匹配时才定位；缺失或重复引用显示保留文字，不猜行号。

## 紧凑存储、作者与消息关系

默认自动格式把同一放置目录的短评论存入 `comments.yaml` 的 comments 映射，由共享文件能力从 `c100` 递增分配。根与子目录各自可以有 `c100`，完整身份包括载体路径，例如 `docs/.icomments/comments.yaml#comments/c100`。删除成员后保留的 `next_comment` 使编号不回退；不要删除或倒退这个计数来重新分配。短回复写进根评论的 replies：根评论是 Markdown 时，写入其 frontmatter。超过 500 个 Unicode 词边界单元才新建独立 Markdown；中文使用分词计数。已有评论不搬移，后续编辑不自动改变载体。

每条消息显示作者，可对任意消息点 **回复这条消息**，后续回复仍留在同一讨论。独立保存使用根讨论的递增 sequence 排列；时间作为附加信息，旧记录缺失作者显示“未知作者”。两种模式都写入默认署名，角色可选。

| 设置 | 默认 |
| --- | --- |
| `icomment.files.author` | 留空使用本机系统用户名；可以填写显示名 |
| `icomment.files.role` | 留空；可填写用户、Agent、评审者等标签 |
| `icomment.files.markdownThreshold` | 500，超过才改用独立 Markdown |

完整关系、跨文件顺序和失败空号规则见[讨论模型](../../../products/.docs/file-feedback.md)。Agent 可以直接写入自己的 author；短回复的 reply_to 缺省指向所属根，回复其他消息时填写完整记录地址。

## 回复、状态与范围

侧栏分为当前文件、范围意见和按需加载的全部意见。选中一条意见，在原文旁读正文和当前回复；Comments 的 **回复**、**更新状态**、**打开意见原文件** 分别完成对应动作。状态为待处理、已处理、已确认；回复不会自动确认意见。

Agent、CLI 或其他编辑器可直接修改普通记录。返回当前材料或窗口时会刷新当前上下文，也可点侧栏 **刷新意见**；已主动加载的全部列表可随手动刷新更新。没有全项目轮询。结果不完整、坏文件或截断会保留说明；全部意见的 **加载更多** 扩大读取上限。

Comments 讨论标题或侧栏意见行提供 **复制 Agent 读取命令**。复制先核对原记录仍可读，再使用正式 CLI 的公共配方；命令保留所选评审根目录和完整载体地址，不要求登记 Project，也不依赖原 Editor/Browser 会话在线。例如：

```sh
icomment file get --workspace '/absolute/review-root' --format text -- 'docs/.icomments/comments.yaml#comments/c100'
```

该命令使用正式 `icomment` CLI；源码开发可用 `node apps/feedback-cli/dist/local/cli.js` 加相同 `file ...` 参数运行。复制不会执行命令、回复或改状态。原文件已删除/损坏或评审范围已切换时拒绝复制；同号记录不会跨目录猜测。Agent 使用正式 `icomment file reply` 回复后，点 **刷新意见** 读取同一讨论；状态仍需单独更新。

**评论整个文件** 使用被点击的文件。Explorer 目录菜单 **评论此目录** 和命令面板 **评论整个项目** 创建范围意见，在单独的范围讨论文档中显示，不挂到材料的假行号。默认根目录取当前文件所在 workspace；独立文件使用其父目录，多根歧义才询问。侧栏菜单 **选择评审范围** 可以明确切换。旧范围的草稿保留，但不能写入新范围。

## 调整保存方式

侧栏齿轮 **设置** 直接打开 VSCode Settings，也可在 Settings 搜索 `@ext:icomment.icomment-desktop-local`。所有常用设置独立可改，不需要按顺序完成，也不依赖 Node 已配置或运行。

| Settings 配置项 | 默认行为 |
| --- | --- |
| `icomment.defaultCommentMode` | `separate`：Markdown 普通添加评论默认独立保存；可选 `inline`，评论框仍能逐条切换 |
| `icomment.files.reviewRoot` | 留空：当前文件所属工作区，工作区外文件取父目录；可填写绝对路径或相对当前工作区的目录 |
| `icomment.files.runtimeExecutable` | 留空自动检测；只在本机 User 设置填写路径才能覆盖自动检测，不自动回写检测结果 |
| `icomment.files.saveLocation` | `project` 沿用项目规则；无配置时目标旁 `.icomments`；另可选 `nearby`、`central`、`hidden` |
| `icomment.files.format` | `auto`：短评论合并 YAML，超过阈值用 Markdown；可显式选择 yaml/markdown |
| `icomment.files.saveDirectory` | 留空沿用保存方式；可自定义相对目录 |
| `icomment.files.filenamePrefix` | 留空沿用保存方式；隐藏文件默认 `.icomment-` |
| `icomment.files.scan.include` | 默认 `["."]`，读取整个评审范围 |
| `icomment.files.scan.exclude` | 默认 `[]`，没有额外排除路径 |
| `icomment.files.scan.ignore` | 默认 `standard`，应用标准忽略规则；可选 `none` |

除 Node 仅采用 User 配置外，其余设置支持 User、Workspace 和文件夹范围。显式原生配置优先于项目 `.icomment.yaml`，未设置的值继续沿用项目规则及默认值；显式设置任一扫描选项会覆盖整组项目 scan 规则。修改不搬迁已有记录，也不会新建或重写 `.icomment.yaml`。保存位置/格式对下一条评论生效；修改 Node 或评审根目录会释放原会话，下次操作使用新配置。旧范围草稿保留并拒绝写入新范围。

自动 Node 检测先检查最多 256 个系统/PATH 位置是否存在可执行文件，再探测最多 12 个不同的实际程序；不存在的路径不占用程序探测名额。项目内程序及其软链接别名不会执行，也不递归查找或下载。若所需安装位置超出此有限检测范围，可以在 User Settings 中明确指定路径。

侧栏菜单 **选择评审范围 → 当前路径（默认）** 可临时选择当前窗口的评审目录；这一步只选择目录，不检测或启动 Node。多根工作区没有当前文件时才询问范围。子目录 `rules`、额外发现位置 `discovery.locations` 仍可用共享 [`.icomment.yaml` 配置](../../../capabilities/feedback/storage/README.md)；不需要这些高级规则时无需创建文件。损坏的项目配置需修复原文件，插件不覆盖它。

inline 的短引用阈值（80 个 Unicode 码点）、首尾长度（各 24）和首次短意见的空回复模板仍为固定规则。它们与独立文件的 YAML 格式设置无关。Settings 中的 `icomment.desktop.policy` 仅用于历史桌面流程，普通评论不需要填写。

记录路径就是身份，改名后是新记录。保存失败保留正文；派发结果不明确时显示原目标，禁止重复发送，请先读取原文件判断。编号和保存是同一次公共调用；如果连接断开前没有收到分配地址，界面保留原范围、放置目录或原讨论，并明确“分配地址未收到”，不会猜编号或创建替代记录。关闭或切换评审范围会停止接收新操作，取消原读取，等待已派发写入和实际 Node 子进程退出；不会因等待未回答的选择框而挂住。重载窗口可重新使用。

## 源码验证

依赖由各 owner 构建，不安装包或重建兄弟输出。Editor 的适用检查：

```sh
npm run build --prefix apps/vscode
node --test apps/vscode/test/review-experience/*.test.mjs apps/vscode/test/file-feedback/session.test.mjs
node --test apps/vscode/test/file-feedback/refresh-child.test.mjs
npm run test:current-files --prefix apps/vscode
node --test apps/vscode/test/file-feedback/file-native.test.mjs
node apps/vscode/test/review-experience/acceptance.mjs --scenes=files
```

新的 [真实 Code runner](../test/review-experience/acceptance.mjs) 使用短路径临时 workspace、User profile、空扩展目录及原扩展身份，保存自己 renderer 的截图、控件/命令日志、实际文件和 PID 生命周期。原文 fixture/选区通过真实 Editor API 提供，操作使用该 renderer 的原生 UI；这些受控输入不代表人类可用性研究。它不改变已安装扩展、用户设置或历史发行。

当前证据由[原生体验 Task](../../../products/.controller/editor-review-experience/tasks/session-comments.md)记录；[此前文件能力 Task](../../../products/.controller/file-feedback/tasks/editor.md)保留先前宿主的历史证据。不要运行旧 native campaigns 或改写 immutable Editor r5。

## 读取、缓存与运行日志

Editor child 通过唯一的异步 `createFeedback({...input, storage: {kind: 'files'}})` 持有文件服务。已知记录地址、同载体回复及正向引用直接读取 Storage，始终遵守有效 scan 与 ignore；不会枚举附近目录、建立索引或等待正在进行的索引查询。打开讨论先显示正文和本文件内回复，再独立查询其他文件中的回复；查询失败仍保留已读正文和内嵌回复，并明确外部回复未完成。精确重读读取当前文件，不要求先刷新索引。

按 target 查询当前文件意见、全部列表及外部回复由 xschema 延迟建立索引。当前文件意见可能存放在 scan 内其他目录，因此按完整配置范围发现，不能把“附近文件”当作完整讨论。查询选择 `sourceCache: 'auto'`，缓存位于评审根的 `.xschema-cache/index.sqlite`；直接读取不使用长期正文缓存。关闭 child 释放原 owner；只有配置变化才重新 bind，无当前文件时不自动查询。

命令面板执行 **iComment: 打开运行日志**，或在「输出」选择 **iComment**。日志包含根目录、实际读取范围、进程 PID、请求/查询耗时、查询来源与进度、错误和退出原因；常规事件不记录评论正文。进程异常退出并确认终止后，显式刷新可重新打开读取会话，旧草稿不会自动重放写入。首次全范围查询仍可能需要建立缓存；索引查询（含当前文件与外部回复）等待上限 120 秒，直接读取及普通请求为 10 秒。

child 显式选择五分钟请求刷新窗口（`refresh: {intervalMs: 300000}`）：首次查询建立观察，窗口内复用；到期后的首次实际查询核对相应范围。空闲时没有定时器或源读取，普通查询不会延后窗口。**刷新意见** 随时完整核对所选范围，随后查询不会仅因窗口重复核对；已知保存路径和应用写入仍及时核对，不等五分钟。

“查看全部”重复点击复用已载入列表，不一定发出后端请求；**加载更多** 扩大结果上限，实际查询适用上述窗口。保存评论、改状态、侧栏重新出现和返回原文不会顺带重扫整个仓库。保存、相关设置变化或窗口重新获得焦点后，已加载列表会显示 **待刷新**，保留的内容是上次观察；外部修改可通过显式刷新或窗口到期后的实际查询读取，并未启用后台全仓监听。

连续自动刷新会合并；同范围、同文件和同失效版本的重叠读取共享在途请求，运行日志以 `read.shared` 记录。每个并发请求保留自己的 ID、进度与完成结果；直接读不会排在列表或回复索引等待后。`query.result` 保留该次查询的原观察与回执；回执 work 是接纳代建立时的工作，不能重复累加为本次工作。明确核对另记 `query.maintenance`。关闭先排空已派发写入，再取消读取并关闭原 owner；未知写入不重放。

### 运行观测开关

| 宿主启动child前选择的环境变量 | 观察内容 |
| --- | --- |
| 都不设置 | 不创建观测runtime |
| `ICOMMENT_WORK_PROFILE=1` | xschema阶段工作量metrics |
| `ICOMMENT_WORK_PATHS=1` | 业务调用路径聚合，不要求保留原始span |
| `ICOMMENT_WORK_TRACE=1` | 有界粗时间线 |
| 同时设置 | 同时选择对应视图；计数是同一工作不同归属，不能重复相加 |

变量由原Editor宿主传给它拥有的外部Node child，其他值不启用；它们不是可运行中切换的VSCode设置，需重新启动该child生效。应用内直接接入runtime及pull读取见[xschema使用说明](../../../capabilities/xschema/USAGE.md#观察一次操作实际做了多少工作)；新业务的装饰器/包装接入见[SDK入门](../../../tools/local-trace/README.md)。

Editor child把诊断开关绑定到xschema的`WorkRuntime`：未选择任何开关时不创建观测运行时，选中后按独立metrics/path/timeline策略接纳并在有界内存留存，stderr只是另一个显式输出渠道。运行时不拥有查询、取消或关闭的业务寿命；窗口由原child关闭。

开发排查可在启动所拥有的Editor子进程前设置 `ICOMMENT_WORK_PROFILE=1`，开启默认关闭的xschema操作计数。child在stderr输出带请求ID的 `query.work.profile` 分帧记录及 `query.work.end` 终结/丢弃计数；这不是一个新的VSCode设置，也不自动上传日志。原始分帧需完整重组后交给公共 `summarizeWork`，不能把每帧或历史观察当作新工作。缺帧、强制终止、晚到共享维护和计数缺口必须保留；终结记录不表示查询成功。指标口径及API用法见[xschema工作量观测](../../../capabilities/xschema/USAGE.md#观察一次操作实际做了多少工作)。

需要因果时间线时，可在同一受控子进程选择 `ICOMMENT_WORK_TRACE=1`，与计数开关分别启用。详情由 `query.work.causal` 分帧承载，与基础 profile 共用有限传输预算；详情丢失仍保留已收到的基础计数。现有 [诊断 runner](../../../capabilities/xschema/.docs/file-data-system/.controller/independent/consumer-campaign-handoff.md) 的 `--trace` 导出标准 Chrome Trace/Perfetto JSON 和不含业务正文的归因摘要，并另存`reading.json`（毫秒3位、比率2位的人读视图）。原始报告和Chrome Trace仍保留原精度。宿主等待和子进程阶段分别使用本进程的单调时钟，墙钟锚点只帮助排列显示；不能相减推断 IPC 延迟。阶段未归因部分可能包含等待、未测工作及丢弃区间，不等于 CPU 或空闲时间。

当前窗口已复用一个 Node 子进程和配置身份一致的 Context；当前文件、全部、更多及外部回复可复用查询观察代；正文独立读取当前载体。切换范围、运行时或关闭窗口会释放这段生命周期，重新启动后需按需求建立新观察。独立常驻服务可以延长或共享保留状态，但仍需明确来源权限、策略身份、容量淘汰、变化核对和重启恢复；仅延长进程寿命不会消除首次准备成本，也不保证外部文件始终最新。

`query.progress` 单独记录实际收到的有界尝试进度，包括原请求、Context/epoch/attempt、阶段位置和已测计数；阶段 entry 只证明进入，不表示完成。每帧最多 4 KiB，每个请求每滚动秒最多 4 帧、总计最多 512 帧；背压会合并或丢弃，计数随后续帧保留。超时日志的 `attemptedWork` 保存最后实际收到的一帧及接收时间，未收到则为 unavailable；`lastObservedAcceptedReceipt` 单独保留此前已观察的接纳代，进度不能证明接纳或回滚。进度不会延长 120 秒/10 秒的请求时限。异常读断开会尽早请求底层停止并收尾；同步长段仍可能需要原 10 秒宽限及强制退出兜底，已派发写入保持未知结果与禁止重放规则。

共享 owner 的长驻查询固定使用 `required-facts`：按 Feedback schema 选择保留来源，解释候选元信息并保留无法确定的候选及诊断；索引列表从已接纳的资料生成摘要，不为命中项额外加载正文。选择意见后，直接读取才校验当前完整载体及版本。普通目标文件只确认安全存在、类型和位置，无关代码/CSV/媒体正文不因“查看全部”而自动读取。范围与忽略规则不变，候选元信息、策略和实际关系所需内容仍受预算限制。原 `bounded-nontext` 接纳策略继续保留在需要内容的路径上，不把存在信息当作全文或指纹。

界面分别显示「本次查询所需资料已读取」或资料缺口，以及「未请求无关文件正文」等全文覆盖状态。它们不改变原有截断、正文不可用、关系诊断和待刷新状态。查询结果的 `observations[].evidence` 记录本次查询的范围/需求与资料计数，`receipt` 记录建立观察代时的历史维护；两者范围可以不同。来源选择与遍历、候选、保留、关系端点和输入字节数独立保留；提示中的发现工作是最近接纳的发现记录，不表示重复读取又执行了一次扫描。预算失败保留精确文件/片段身份及可用的 capability、limit、logical/physical 计数；未提供的计数表示未测量。遇到扫描规则变化会提示「刷新意见」，由显式刷新核对，读请求不自动循环重试。

侧栏的 **读取来源 · N 项 · 查看详情** 显示本次查询的来源数；尚不能确定总数时显示「数量未知」。点击后按需读取原观察的来源页，每页最多 50 项、64 KiB，并显示页内范围与总数；只有点击 **下一页来源** 才继续。当前讨论的外部回复保留查询来源；直接正文及内嵌回复只有实际读取路径，不生成索引来源回执。这是查询输入来源，不是逐条意见的对应关系；列表、错误提示和讨论摘要不会自动拉取完整来源目录。来源观察已过期、范围已切换或会话已关闭时会明确说明，需手动刷新意见才能取得新结果。

共享 owner 固定选择引用证据与 `partition-payload-v1` 记账；Editor 在 query 配置中选择有限容量与刷新策略。已知保存路径及窗口返回时的更新采用核心的 Git 候选/已知变化核对，仍保留待刷新状态与原观察身份；不能据此断言整个目录刚刚重新检查过。**刷新意见** 保留完整所选范围核对。评论正文继续校验完整文件指纹，来源引用不允许把新正文拼接到旧元数据，也不是写入凭据。

进程内读取仍有有限预算：最多 10 万个源、256 MiB 源/候选与派生索引预算、256 个查询组合、64 MiB 保留完整答案预算；单次 SQL 回应另有 36 MiB 上限。预算不足会保留错误或截断说明，可缩小扫描范围；查询组合用尽时需重新选择范围或重载以关闭旧上下文。它们与最终显示的 1 MiB 预算不同，不代表已验证巨大仓库或无限期会话。

当前文件、项目与全部列表调用公共 `summaries`，传输显式 `kind: summary`，没有 `CurrentRead` 或完整正文。Markdown 索引摘要没有 preview 时显示 description 或完整地址；缺预览不标成“无正文”或“附件意见”。已知 resourceCount 单独说明声明的引用数，不证明附件可读；model 与 omittedFields 保留模型缺陷和省略提示。选择意见后再独立直接读取完整详情与查询外部回复。长消息会标明 **仅显示预览**，每条消息的 **打开消息原文件** 按钮可查看当前完整载体（内嵌回复也打开所属文件）；预览不会修改原文，也不会作为正文写回。原文入口显示的是文件当前内容，不是历史版本。

读取呈现采用独立预算：公共摘要预览最多 160 个 Unicode 字符，侧栏行显示最多 64 个字符；描述最多 512 个字符、状态/作者/角色最多 256 个字符（超限省略，不伪造短值）；讨论正文通常最多 64 KiB，最终整个读取响应最多 1 MiB；必要时进一步缩短预览或减少显示条目。提示、来源和未覆盖事项保留总数、有限样本与省略说明；“部分显示”不代表原文件缺失，也不改变原查询的完整性和新鲜度。显示预算用尽会提示缩小评审范围；仅因证据摘要被省略不会出现“加载更多评论”。这些限制仅作用于显示，保存行为和完整公共读取保持原有语义。

长驻查询显式选择七种 Feedback 关系，保留整个评审范围的回复环检查和目标校验；不为评论列表准备无关 Markdown 链接关系。查询证据另外保留关系成员、检查范围、是否退回完整图及检查状态，各有界摘要最多 4 KiB，裁剪明确标记为 preview。此证据不表示其他关系不存在，也不提升未读取正文的完整性。具体范围和当前交付边界见[性能专题](../../../products/.docs/file-feedback-query-performance.md#精确-feedback-关系消费接合)。

## 原 buffer / Untitled / Git

独立保存现保留完整原 buffer，支持 Untitled Resource 目标与明确的 Git 双侧/hunk。使用方法、预算和未知结果见 [原材料说明](editor-originals.md)。

## 复制上下文

使用编辑器右键“复制所选上下文”或评论小窗口“复制评论上下文”，直接把文件位置、文本与评论身份粘贴给 Agent。完整行为见 [复制上下文](copy-context.md)。
