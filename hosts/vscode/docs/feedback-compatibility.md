# VSCode 与统一 Feedback 的兼容范围

当前 VSCode 通过同一个 ReviewProvider 使用本地文件或远程 HTTP，二者共享原生 Annotation / Response / Resource 契约和读写投影。HTTP 使用公共 SDK 的 native project gateway；[配置方法](http-feedback.md)。Portable Feedback 的 server / space 投影保留独立的连接身份。

## 目前能做什么

| 功能 | 当前接入 |
| --- | --- |
| 对实际选中文字、文件和目录创建独立意见 | 共同 Annotation；本地文件或 HTTP 项目的存储 |
| 多次回复、回复指定消息 | 同一讨论中的 Response；与状态写入独立 |
| 阅读原正文、回复和状态，读取外部 Agent 的修改 | 共同原生 FeedbackClient；插件显式刷新 |
| 保存原始 buffer / Git 文本材料 | 共同 Resource；Response 材料挂在 outputs；HTTP 字节通过原生资源接口读写 |
| Markdown 文件内评论 | 共同 inline 模型与版本化编辑计划；由 VSCode TextDocument 保存 |
| 连接 HTTP 服务 | 已支持原生项目 gateway；只有 Portable 接口的服务不等于该入口 |
| 一次提交多个 Conversation、管理其成员 | HTTP / 原生领域具备能力；当前插件界面没有对应批量会话操作 |
| 基于 DecisionBasis 提交处理报告、审查确认 | 当前插件仍是普通回复与状态操作，不等同于完整 handling 工作流 |

新建一条本地意见并没有自动创建 Review 会话。当前完整身份仍包含载体及 fragment，例如 `docs/.icomments/comments.yaml#comments/c100`；不得把它替换成 HTTP conversation ID 或 Runtime session ID。

本机模式要求受信任的本地桌面窗口。独立文件 provider 使用 Node `>=24.21.0 <25`，可自动检测或由 User 设置指定；Markdown inline 不要求该外部进程。当前不承诺 Remote SSH / Web extension 支持。

源码入口：[实际 extension activation](../extension/extension.cjs)、[共同 ReviewSession](../src/file-feedback/experience/review-session.ts)、[本地 provider child](../src/file-feedback/child.ts)、[HTTP provider](../src/file-feedback/http-provider.ts)、[inline owner](../src/file-feedback/inline/documents.ts)。模型依据是[统一反馈模型](../../../.docs/designs/unified-feedback.md)，服务 Agent 的完整 HTTP 流程见 [curl 工作流](../../../docs/guides/feedback-workflow.md)。

## 本轮验证与修正

HTTP 接入验证：文件与 SQLite 服务端共用真实 mounted native gateway，插件映射到另一个本地源码根。新增 5 项 provider/真实消费者测试覆盖资源、回复 outputs、读取配方的真实 CLI 执行、拒绝与丢失回包、等待关闭、凭据/provider 切换和在途旧结果隔离；原有 15 项回归与公共/宿主配方 5 项通过。构建 `pnpm build:hosts vscode` 通过。

隔离真实 VSCode `1.145.2` / 内嵌 Node `24.22.1` 从临时包外候选运行：原生凭据输入框和 SecretStorage、dirty selection 保存到 HTTP、复制命令并由正式统一 CLI 读取、外部 Agent 回复、刷新、状态与目录意见四个 checkpoint 均通过。HTTP 场景没有启动本地 Feedback child，没有错误通知。证据：`/tmp/vscode-http-check.nUDf5Z/review-f2f4c818ab/acceptance.json`；其 `lifetime.json` 确认自有进程退出与临时 profile 清理。第一轮发现公共远程配方仍使用已失配的 `file get` 语法，修正生成器为原生合同命令后重跑通过，失败证据保留在同根 `review-2df09750bb`。运行使用独立依赖候选和临时 workspace，没有声称禁止访问仓库，也没有生成/安装 VSIX。

以下保留此前本地文件验收和竞态修正的证据：

2026-11-16 检查并修复了一个刷新竞态：状态操作触发的后台读取尚未结束时，外部编辑者修改评论，再显式刷新，原实现可能复用旧的在途正文或回复。显式刷新现在与后台读取分别共享在途结果，旧观察不能覆盖新显示；没有改变 Feedback 数据结构或写入规则。

- `pnpm build:hosts vscode` 通过。
- 文件 provider、inline、讨论读取和 session 范围的 15 项定向回归通过。其中两项新增用例分别覆盖旧正文读取和旧回复读取仍在途；它们在修正前的构建上均失败，修正后通过。
- 实际 VSCode `1.145.2`、内嵌 Node `24.22.1`、外部 Node `24.22.2`，从临时包外目录加载实际扩展入口和重新编译的 Editor，实现文件反馈完整场景。选区来自 dirty buffer，保存保持原磁盘材料不变；正式 CLI 读取/回复；原生刷新观察回复；显式更新状态；外部修改正文后刷新；目录意见保存及定位均通过。
- 实测发现竞态的第一次失败及修正后的成功记录分别保留；另一轮启动曾超过现有 10 秒 connect 时限，记录为启动失败，没有计入成功。最终成功场景没有错误通知；Code、extension host 和 provider child 退出，临时 profile / workspace 清理完成。

成功场景：`/tmp/vscode-feedback-check.gecb0v/review-9be443b55d/acceptance.json`，同目录包含四个 checkpoint、文件/CLI 结果和 `lifetime.json`。回归日志：`/tmp/vscode-feedback-check.gecb0v/regression-final.log`。这些是本机临时证据，不是发布资源。

原生场景复用了现有 review-experience runner；临时适配了 Linux Code 路径、当前 CLI 路径及包外入口。source/selection 和初始 start 是真实 VSCode API fixture，评论输入、保存、复制读取命令、刷新和状态选择使用实际 renderer。没有安装或替换用户扩展，没有写用户 workspace 或设置。

## 打包结论

源码构建通过、包外加载通过，与“正式 VSIX 安装验收通过”是不同结论。目前根 `pack:hosts` / `verify:hosts` 交付并核对的是 host **tarball**，没有自动生成或安装 VSCode VSIX。

本轮额外尝试了临时 pnpm deploy 候选上的 vsce `4.1.1` 打包；默认 npm 依赖探测因 workspace / pnpm / bundled vendor 依赖表示拒绝，未生成 VSIX。这是对该候选准备方式的观察，不表示已经验证某个现有安装包损坏，也不应宣称标准构建已经产出可安装插件。

发布新 VSIX 时仍需完成其独立依赖准备、内容核对和隔离安装验收；使用当前源码及本次修正重新构建。已有安装包不会随仓库源码自动更新。本轮没有发布 Marketplace、修改已安装插件或升级运行中的服务。
