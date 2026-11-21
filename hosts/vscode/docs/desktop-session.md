> 当前扩展已改用[新文件模式](current-files.md)与[只读原工作恢复](original-work.md)。本文描述显式 `dist/desktop/index.js`（仅历史测试） 和固定历史发行；旧 policy 不开启当前写运行。

---
schema: document
description: Editor 桌面会话的真实获取、显式配置、关闭与原始意图恢复边界。
---

# 桌面 Project 会话

## 本地开发宿主：配置与启动

[extension/package.json](../extension/package.json) 与 [extension.cjs](../extension/extension.cjs) 是可以直接加载的仓库本地 VSCode 扩展入口。它调用真正的 `@dancingai/editor`，使用实际 VSCode API/ExtensionContext。首次执行一个可用的 iComment 命令时读取配置并注册 Sources 原生命令；单纯加载入口不会打开项目、启动 Editor child、登记来源或恢复操作。此路径用于本地开发，尚未交付安装包、Marketplace 扩展或分发方案。

前置条件：已有本机 VSCode **1.139.1**（本轮实际验证版本，manifest 接受 `^1.137.0`）、明确选定的独立 Node **>=24.21.0 <25**，以及已经安装并交付公共构建的本仓库工作区。需要能解析 `@dancingai/editor`、`@icomment/sources/vscode` 及它们的公开依赖；本入口不另行安装或构建。如果构建尚未交付，先按 [本机 CLI 前置条件](../../feedback-cli/docs/local-cli.md#已可运行的首次路径) 由相应构建 owner 处理。不要同时加载 Sources 的开发扩展，它与本入口提供同名原生命令。

选一个长期保留、由自己控制的绝对 `PROFILE` 目录。它存放 VSCode 用户配置、扩展私有待确认记录和本机来源关联，**不能使用会自动清理的临时目录作为日常恢复资料**。配置保存在这个宿主的 `PROFILE/User/settings.json`。在新 profile 中，可以先复制 [settings.example.json](../extension/settings.example.json)，替换 Node 的绝对路径，并逐项确认保留期与预算；已有 settings 文件应合并该键，不覆盖其他配置。示例数字只是有界本地演示输入，不会被自动读取，也不是生产默认值。

```sh
# 在仓库根目录执行；先把三个路径改成自己明确选择的绝对路径。
VSCODE='/Applications/Visual Studio Code.app/Contents/MacOS/Code'
PROFILE='/absolute/private/icomment-desktop-profile'
SOURCE_ROOT='/absolute/existing/source-folder'

# 首次使用一个全新 profile 时创建 User/settings.json；已有文件请手工合并。
mkdir -p "$PROFILE/User"
cp -n apps/vscode/extension/settings.example.json "$PROFILE/User/settings.json"
# 现在编辑该 settings.json，替换 runtimeExecutable 并确认全部预算，然后启动：
"$VSCODE" --new-window --disable-extensions \
  --user-data-dir "$PROFILE" --extensions-dir "$PROFILE/extensions" \
  --extensionDevelopmentPath="$PWD/apps/vscode/extension" "$SOURCE_ROOT"
```

`VSCODE` 是用户明确选择的现有应用 executable（上例为已验证的 macOS 安装路径），不是由仓库、PATH 或自动下载选出的运行时；外部 Node 单独由 `runtimeExecutable` 指定。VSCode 使用原生 development-host 参数，本项目不提供另一套 launcher 或 shell-command 执行器。首次打开请按实际内容决定是否信任工作区。本例不关闭信任保护；`--disable-extensions` 让该开发窗口不加载其他已安装扩展，开发中的这个入口仍会加载。以后使用**相同 profile、原 source folder 与原目标**运行相同命令，即可找回本机记录。修改配置后先安全关闭会话，再重载窗口。

## 配置来源与生效边界

本文的历史桌面功能使用 `icomment.desktop.policy`；独立普通文件功能见[当前文件入口](current-files.md)。它在 manifest 中为 application scope，读取的是 VSCode `inspect(...).globalValue`；未设置时为 `null`，不激活历史功能；当前文件命令仍可登记。工作区 `.vscode/settings.json`、文件夹设置、环境变量或 PATH 都不能覆盖这个 executable/policy。入口不解释相对路径、shell string、命令替换或 runtime flags。它先校验全部字段及 executable 的实际文件/执行权限，再调用 Editor；Node 版本仍由 Editor 在用户明确获取项目时有界探测。配置不含认证信息。

| 用户配置 | 意义与校验 |
| --- | --- |
| `runtimeExecutable` | 用户批准的绝对 Node executable 路径，不能写成 `node --flag`。 |
| `storage.receiptRetentionMs` / `querySnapshotRetentionMs` / `stageRetentionMs` | 明确正安全整数毫秒；选择足够覆盖自己恢复/查询需求的策略，不把超时当作回滚。 |
| `storage.busyTimeoutMs` | 明确正整数毫秒，至多 2,147,483,647。 |
| `limits.maxMetadataBytes` / `maxBinaryBytes` / `maxInFlight` | 明确正安全整数；分别约束 metadata、二进制与并发调用。 |
| `limits.requestTimeoutMs` / `closeTimeoutMs` | 明确正整数毫秒，至多 2,147,483,647。 |
| `capturePolicy` | 显式 Editor capture/bridge 预算兼容声明；`context` 为 `full` 或 `selection`，`0 <= maxInlineBytes <= maxCaptureBytes <= maxBinaryBytes`，inline 也不超过 metadata budget。Sources 原生采集仍遵循其已发布的 [本机采集限制](../../../capabilities/capture/vscode/README.md#明确保存到本机)，此设置不会改写 Sources 内部策略。 |
| `actions.maxEntries` | 每个 target 下每类 Editor journal 的物理 entry bound，必须为正安全整数；没有静默清理/驱逐。 |

backend、dataDir、projectId、完整 user actor 和 source **不在 activation policy 中**：由下述 Sources 原生关联/连接动作明确输入。它们不能通过 runtime 或预算设置被悄悄替换。`actions.directory` 也不接受用户或工作区注入：入口从真实 ExtensionContext 的公开本地 `globalStoragePath` 派生 `product-actions/v1`。这个适配与 Sources 的 `file` / `vscode-userdata`、空 authority 和实际本地路径边界一致；Sources 首次持久写入还验证 Node/URI 字节一致性。

## 从已有项目开始操作

已有项目与有效领域用户来自 [本机 CLI](../../feedback-cli/docs/local-cli.md)；需要初始化时遵循该 CLI 的显式原计划流程，本桌面入口不会创建一个替代项目。CLI 导入的来源和 VSCode 来源是两个独立 SourceConnection：同一 project 可以容纳两者，不能为了接入桌面而重用 CLI 来源 ID。

1. 执行 **iComment: 记录本机关联（待核验）**，选择原工作区文件夹、`sqlite` 或 `filesystem`、原数据目录、已有项目 ID 与 user actor ID。已有 VSCode source ID 可输入；尚未登记则留空。此时只记录本机关联，项目和来源尚未核验。
2. 执行 **iComment: 核验或登记项目来源**。首次连接补充原完整 actor 的 displayName（原 actor 无此字段则留空），从真实返回中明确选已有兼容 VSCode 来源，或确认新来源及原操作引用后登记。普通 CLI 来源不能当作 VSCode 来源。保持 backend 与 dataDir 对应；没有打开失败后的后端切换。
3. 在原文件或 dirty/untitled buffer 中明确选择文字，执行 **iComment: 捕获选区并编辑本机批注**；查看冻结内容，在 Comments 中输入正文并使用 **更新正文** / **确认本机保存**。确认资源与可选 Review 后，“仅保存到本机”把原始文字/附件与意图固定在本机队列。它不执行编辑器 Save，不保证源文件落盘，也不表示项目已保存。
4. 执行 **iComment: 保存或恢复原捕获计划**，核对原 backend/dataDir/project/source、正文、附件、缺口与 Review 后明确保存。只有权威 `committed` 回执才表示项目已接收；本机记录失败或后续 close failure 单独展示，不撤销既有 committed。此保存不会提交 Review。
5. 来源绑定后执行 **iComment: 打开原生 Review** 并输入已有 Review ID。列表按资源身份区分意见；线程菜单支持精确历史、正文编辑和人工回复。**确认 Review 成员** 可以选同一项目中已保存的跨来源意见；它不包含尚未写入项目的本机 pending。确认完整成员与观察到的版本后，单独执行 **提交当前 Review**；成功后 **开始下一轮 Review** 创建明确确认的新空 draft/v1。版本冲突应重新阅读再决定，不静默使用最新版本代替原意图。

完整命令及其参数/确认语义以 [Sources 本机/项目保存](../../../capabilities/capture/vscode/README.md#明确保存到项目)、[原生 Review](../../../capabilities/capture/vscode/README.md#原生-review)、[来源登记](../../../v1/icomment/modules/product/.docs/source-registration.md) 和 [Review/历史](../../../v1/icomment/modules/product/.docs/review-history.md) 为准。上述路径使用真实原生 UI；本入口没有增加另一套项目或 Review 命令。

## 历史、当前内容与受限窗口

**打开精确历史** 读取当时固定的 `annotationId/version/targetRevisionId` 与证据，保持原缺口和完整性；Comments 的当前 Thread 单独读取。当前文件的文字不是历史证据。当前资源导航只是打开已明确关联的文档，不宣称已经定位；候选定位还须明确选择当前 observation 下的候选，编辑/关闭后旧选择可能失效。带参数的三个导航命令不显示为无上下文命令面板动作；此入口没有添加从路径猜资源的绑定。调用边界与当前限制见 [Sources 精确历史与当前候选](../../../capabilities/capture/vscode/README.md#c03-精确历史与当前候选)。

**明确关联当前资源文档** 是独立的命令面板动作，仅在项目已绑定时启用。使用已发布的 Sources 公共构建，先打开要选择的受信任本机文件或 untitled 文档，再执行 **iComment: 明确关联当前资源文档**：从当前会话读取的已保存批注中明确选择一条，核验其项目、来源与资源后，明确选择已经打开的目标文档。传入完整冻结批注 basis 只省去批注选择，仍须选择文档；路径、名称或摘要不会自动建立资源身份。此动作只建立本次会话的本机导航关联，不保存正文、不改精确历史，也不推进 Review 状态。

关闭文档、替换项目/来源或重启会话后，应重新打开目标文档并再次执行该显式关联；取消或选择无效目标不会替换已有有效关联。修改文档或重新关联后，旧候选可能已失效，应重新获取当前观察并明确选择。完整交互与约束以 [Sources 的关联和候选说明](../../../capabilities/capture/vscode/README.md#c03-精确历史与当前候选)为准。该命令现已接入 Sources 公共构建，见[实际发布回执](../../../capabilities/capture/.controller/controller.md#current-resource-association-parent-publication)。已完成的两后端 Editor 集成与其证据边界见 [P8 最终验收](../../../v1/icomment/modules/product/.controller/tasks/desktop-review-acceptance.md#controller-final-product-acceptance)；范围限记录中的本机开发宿主，不包含安装或分发。

受限工作区只允许用户明确选中文字的临时预览；不能持久关联、采集队列或写入项目。预览不承诺退出后的恢复。完整路径要求受信任的本机桌面及本地 file 文件夹，不支持 Remote、Web 或虚拟工作区；不要通过取消信任保护绕过实际来源判断。

## 安全关闭与重启恢复

关闭前执行 **iComment: 关闭桌面会话并等待退出**。命令等待同一个 Editor controller 的幂等 `close()`：停止新动作，等待 Sources 视图和 Editor child/provider 收尾，再显示成功或单独的关闭错误。随后可以关闭或重载窗口；扩展 `deactivate()` 也等待该结果。VSCode 强制结束、操作系统退出或杀进程不能保证所有异步工作完成，遇到未知结果必须保留记录。关闭不会删除 journal、队列、数据目录或重置项目。

重启使用原 `PROFILE`，恢复原 folder/backend/dataDir/project/**完整 actor** 和 source 关联，再按记录的原意图选择动作：

| 保留的状态 | 明确恢复动作与结果边界 |
| --- | --- |
| 仅保存在本机、尚无项目派发记录的 capture | **查看本机待确认** 读取原计划/附件，再执行 **保存或恢复原捕获计划**。核对原目标、正文、Review 与附件后，首次明确选择 **保存此原始捕获到项目**；此时没有“仅查询原回执”选项，取消确认不会派发项目写入。 |
| 已确认项目保存、已有恢复记录的 capture（可能尚未派发或结果 unknown） | **保存或恢复原捕获计划 → 仅查询原回执**，按原记录核验结果；尚未派发时只保留原状态，不执行项目写入。需要派发时明确选择 **明确重试原计划 → 重试原计划**。保持原计划、字节与 mutation ID，未知结果的重试仍受原 replay-safe 窗口检查，不能重新捕获或创建替代操作。 |
| 来源登记 unknown | **核验或登记项目来源 → 恢复原登记**；查询原 reference，不能拿当前来源列表冒充旧回执，也不能创建替代 source/mutation。 |
| Review/正文/回复/成员/提交 unknown | 先绑定原目标，然后 **查询原 Review 动作结果**；只查询原引用，不自动重新派发。未派发或超过确认窗口时可继续 unresolved。 |
| 另一窗口占用或崩溃锁 | 先关闭实际持有者；**检查并恢复已退出进程的队列锁** 只处理已证明退出的同机进程。未知、损坏、PID 重用或仍存活的锁均停止，不按时间抢占。 |
| target mismatch、损坏或未知版本记录 | 停止操作并核对原配置/资料。不要把计划搬到新 backend/dataDir，不手改 journal 来绕过核对。保留精确错误与原记录供排查。 |

在所选 profile 的 `User/globalStorage/icomment.icomment-desktop-local/` 下，Sources 使用 `capture-queue/v1`；Editor 使用独立的 `product-actions/v1` 保存 target-bound 登记/Review/native journals。实际路径由宿主 ExtensionContext 决定，项目的权威数据另外保存在用户所选 dataDir。首次从其他测试扩展/另一 profile 迁移不会自动导入旧私有队列。不要删除 profile、`.pending-*`、队列锁、action journal 或权威目录来“修复”unknown；这些资料保存唯一原始意图，删除会失去恢复依据。保留期过期也不证明操作没执行；恢复结果可以诚实保持 unknown/unresolved。

## 程序化公共会话

`@dancingai/editor` 已发布真实 `openDesktopProjectSession(options, callOptions?)`。它返回 `Promise<QueryResult<DesktopProjectSession>>`，使用 Editor 固定的 `dist/desktop/child.js`、调用方明确选择的独立 Node executable，以及 Clients 的真实配对桥。完整类型以 [desktop contracts](../src/desktop/.archive/contracts.ts) 和 [Clients bridge](../../../capabilities/feedback/clients/src/bridge/index.ts) 为准。

## 配置与获取

调用方从可信用户选择或部署配置提供完整 `DesktopSessionOptions`，不能让工作区内容决定执行哪个二进制，也不能把 shell command 当成 executable。实现不会安装、下载、通过 PATH 选替代 runtime 或自动切换 backend。

| 必填配置 | 约束 |
| --- | --- |
| `runtimeExecutable` | 明确的绝对 executable 路径；独立 Node `>=24.21.0 <25`；获取前执行有界、可取消的实际 probe。 |
| `storage` | 明确的 `sqlite` 或 `filesystem`、绝对 dataDir，以及 receipt/querySnapshot/stage retention 和 busy timeout；没有隐式生产 TTL。 |
| `scope` | 原 projectId 与完整 actor；缺项目明确失败，不自动初始化。 |
| `limits` | Clients 的全部五个正整数预算，metadata/binary/in-flight/request/close 均显式提供；Node timer 必须处于可表达范围。 |

预算语义遵循 [Clients 配对会话](../../../capabilities/feedback/clients/README.md#配对-client-会话)。metadata/binary 限制同时适用于请求和响应，超出明确失败，不截断。in-flight 限制同时执行的调用，不产生无界队列。request/close timeout 只限制等待，不证明回滚、未执行或 receipt 过期。`createDesktopHostComposition` 另外要求 caller 明确提供 Sources `capturePolicy`; 它验证 capture byte limit 不超过 `limits.maxBinaryBytes`，inline byte limit 不超过 `limits.maxMetadataBytes`。这不把测试数字变成生产默认值。

获取顺序为 `校验/快照 → probe → 固定 child → 真桥握手 → 读取已有项目 → 返回完整 Client`。stdio 只用于诊断，typed bytes 通过应用私有、有界且无歧义的 JSON 字节载体走 Node IPC；不依赖两端 V8 序列化版本相同。获取失败或取消会先收尾该次创建的资源，再返回错误；未启动 child 前的取消不打开 provider。

## 会话与关闭

返回值包含不可变的 `target`、完整 `client`、`invalidated: AbortSignal`、绑定原 scope 的 `verifyCaptureReceipt` 和 `close()`。调用方按窗口保管一个明确 target 的会话并在该窗口内共享；切换项目时关闭旧会话，原计划及迟到结果仍属于原 target。不要用新的当前选择替换原 backend/dataDir/project/actor。

`invalidated` 在停止接纳、终止通道或致命协议错误时同步终止一次；它不代表 provider/child 已经退出。必须等待幂等的 `close()`。Clients 的 close budget 最多一半用于实际 handler drain，剩余用于 Editor `afterDrain` 关闭 provider 和发送 acknowledgement。Editor 另确认实际 child exit；其关闭等待超限时只终止自有 child，并用一个额外有限 close budget 等待退出，返回单独的 close error。

单次调用取消不会取消其他调用或关闭整个会话。进入发送后的取消、EOF、超时或丢响应可能已经产生效果，命令保持原 key 的 unknown。已经确认 committed 的结果不会因后续本地记录失败或 close error 改为 unknown。没有静默重连、自动重发或 replacement mutation ID。

## 原计划与业务动作

同一 package 提供真实 `prepareReviewPlan` / `executeReviewPlan` 和来源登记的 prepare/read/execute helpers；均使用唯一 Editor journal。先验证原计划 target，再获取对应会话；helper 继续验证 project/actor 并恢复原 receipt。来源登记的 target-only reader 可在重启时恢复完整 source，见 [来源登记](../../../v1/icomment/modules/product/.docs/source-registration.md)。

除 `openDesktopProjectSession` 外，`@dancingai/editor` 还导出真实 `createDesktopHostComposition(options)`。每个 VSCode 窗口创建一个 owner；返回的 `acquire(target)` 选择/共享该窗口的完整 Client，`bindActions(target)` 返回结构兼容 Sources 的 `{registration, review, native}`，`close()` 等待 Editor child/provider 关闭。明确配置 runtime executable、Sources `capturePolicy`、全部 Storage retention、全部 BridgeLimits，以及 `{actions:{directory,maxEntries}}`；Editor 检查 capture byte limit 不超过 bridge binary budget，也检查 inline byte limit 不超过 metadata budget。`maxEntries` 按每个目标下的 registration/review/native journal 分别计数。Extension 应把 action directory 选为私有 global storage 下与 `capture-queue/v1` 分离的目录，不把路径交给 Sources。不要为 action 创建每命令 child。

生产宿主入口 `activateDesktopVscodeHost(api, context, options)` 直接调用 Sources 公共 `activateVscodeHost`，并传入 Editor composition。Editor 拥有明确的部署选项和组合后的 awaitable close；Sources 拥有原生 UI 及采集/恢复。Sources 收到明确用户动作前，此入口不会获取项目会话。

Binding 与 `prepare`/`listPending` 不获取 Provider、Client 或 child。目标要先由 host 明确 `acquire` 才能执行/恢复；原始 target 匹配后，execute/recover 借用窗口 session，晚到结果仍绑定原 target。Close 会使共享 lifetime 失效并等待实际退出；窗口 disposal 同时 await Sources controller close 与 Editor composition close。Review 的新轮次仍由独立 `review.prepare({title})` 固定事实并经过现有 P7 journal。Sources 不读取 Editor 私有计划路径；Editor 不读取或重放 Sources 私有 capture queue。

## 验证范围

这个具体仓库入口的 [三项真实宿主证据](../../../v1/icomment/modules/product/.controller/tasks/desktop-host-entry-activation-evidence.json) 覆盖当时的历史入口：缺失 User policy 时即便存在 workspace policy 也拒绝（现有独立当前文件命令不受此旧入口结论控制）；无效用户预算在公共 activation 前拒绝；有效用户配置不能被 workspace executable 覆盖，并通过真实命令加载 Editor/Sources、显示 untitled 选区预览、保持 close-only 导出及等待幂等关闭。检查使用 VSCode 1.137.0 / embedded Node 24.18.1，明确配置现有外部 Node 24.21.0；没有获取项目、启动 Editor child 或创建 action journal/capture queue，因此不声称活跃 provider 的关闭或完整业务闭环。该检查没有代答 picker/modal，所有实际 Code/Extension Host 进程均退出，隔离资料已清理。完整工作流仍以 P8 的独立结论为准。

[P6 Task](../../../v1/icomment/modules/product/.controller/tasks/desktop-project-session.md#c04-runtime-integration)记录真实 Node parent/child、SQLite/filesystem、精确大字节/历史读取、同时访问的 CLI、关闭、故障与原始回执恢复证据。故障测试改变真实帧或在实际 commit 后终止测试自有 child；不以伪造完整 Client 或 provider 替代集成。

Editor 的真实 Extension Host witness 调用了 `activateDesktopVscodeHost`，验证 native commands/preview 注册及 Sources+Editor 的幂等 awaited close；该次 witness 没有获取项目。C02 的独立真实宿主 evidence 在其明确列出的双 provider save/history 与 forced-recovery 场景中验证 VSCode embedded Node 24.18.1 到外部 Node 24.21.0。两者不声称同一次运行包含 Editor acquisition。公开 wrapper、活跃项目、真实 native review 流程和组合 close 在 SQLite 与 filesystem 上的同一 owner 端到端证据归 [P8](../../../v1/icomment/modules/product/.controller/tasks/desktop-review-acceptance.md#current-readiness)；dirty-buffer 有效性及 observed-candidate 导航仍由 Sources 负责。Node-parent、provider 或 typecheck 都不替代这些真实宿主边界，具体 evidence 限制见 [P6 Task](../../../v1/icomment/modules/product/.controller/tasks/desktop-project-session.md#remaining-integration-prerequisites)。


## 显式人工处理、验收与原回复恢复

`createDesktopHostComposition(options).bindActions(target)` 现在为当前完整 `user` actor 返回可选 `workflow`。其[Editor offered 声明](../src/desktop/.archive/contracts.ts)与[Sources canonical required 声明](../../../capabilities/capture/vscode/src/workflow-contract.ts)结构兼容；`activateDesktopVscodeHost` 通过原有 composition 注入它。非 user target 或未注入该能力的旧宿主明确 unavailable，不能回退为完整 Client 的直接 workflow 写入。既有四项 native actions、人工 comment 限制、registration 与 Review 操作不变。

先由可信 UI 显式选择原始 A response plan，再调用 `workflow.selectResponse({originalPlanPath})`。只有 Editor 读取该单一文件：复用 A reader 核对原 project、完整 user、backend、物理 dataDir 和保存的可选 sourceRoot，以原 plan 生成唯一 appendMessage key，并核对当前用户实际可读的 receipt、不可变回复与固定 Packet item。返回的 `response` 包含准确 Packet/item/FrozenAnnotation/message/receiptKey，另有原 target、消息、receipt、gap 和 opaque reference。Message ID、当前 annotation 状态或另一 actor 的 receipt 都不是替代依据；缺失、过期、不可访问或不匹配的原 receipt 会阻止新验收。

`transitionAnnotation` 只接受 start-processing、processing-succeeded、processing-failed；`recordResolution` 只接受 verified/reopened、人工 summary/evidence、所见 Annotation.version 以及已验证的 `responseReference`。每个端口提供 `preview`、`prepare`、`listPending`、`execute`、`recover`。UI 先显示完整 preview：固定与当前 annotation/body/evidence、版本差异、选定回复、原 receipt 及将保存的可读 summary，再对独立操作明确确认。prepare 仅保存唯一原计划，只有明确 execute 才提交；处理成功只是 awaiting-verification，不是人工验收。B 的 Annotation CAS 保持生效，但不承诺 latest-Thread CAS、全项目 resolution 历史或跨 actor receipt 权限。

新增 workflow 的 preview/prepare 会**借用已选择窗口的 Client 做查询**，不创建、重连或切换 provider。前文原有三个 action store 的无 Client prepare 语义不扩张到它。Binding 与 pending discovery 仍不获取 Client/child；execute/recover 复用同一个窗口 session。调用开始即快照输入，原 target、完整 actor 与窗口 invalidation 保持绑定，Sources 同时负责 selection/epoch 和取消确认的零 dispatch。Late result 不能归入另一个当前选择。

Workflow journal 位于原 action policy 的目标隔离目录下独立 `workflow/`，沿用唯一 Editor plan/sidecar 格式和现有 `.native.json` 文件名，不扩张旧 native action union。每个原 intent 为 plan、dispatch 与一个 terminal sidecar 预留三项物理 entry；达到明确 `maxEntries` 时拒绝新准备，不截断发现或删除未知原件。原回复 selection 的内存引用也受该有限预算约束。重启后，**新 decision** 必须再次显式选择原 response plan；已有 workflow intent 则只需原 reference 和原 target，可通过 `listPending`/`recover` 查询原 key/signature，无需重读 Packet 或重选回复，不 resend、不替换 key。Committed 与本地记录失败、close 失败分开报告；已提交事实不会被改写为失败。

新增证据及其边界见 [D Task](../../../v1/icomment/modules/product/.controller/tasks/packet-workflow-human-ui.md)。Editor 的 focused 两后端检查使用实际 public composition/子进程/provider，并明确记录单 key 本地记录故障及 missing-receipt query shim；真实注册控件、确认交互和选择切换的唯一 VSCode witness 属于 [Sources/niho](../../../capabilities/capture/vscode/.controller/workflow-human-ui.md)。Node/provider 测试和 typecheck 不替代该宿主证据。


## 当前迁移验收

[编辑器迁移 Task](../../../.controller/tasks/v1-migration/editor-host.md) 与[实际宿主证据](../../../.controller/tasks/v1-migration/editor-native-evidence.json)验证了迁出后的终端入口：Code 1.139.1、内嵌 Node 24.20.0、外部 Node 24.21.0，SQLite/filesystem 各经历捕获和新宿主恢复。原生 dirty buffer、来源登记、明确保存、历史字节及原回执恢复均通过；恢复没有重新提交。实际 User settings/ExtensionContext 和终端 activation/deactivation 被调用，picker/input/modal 回答使用明确计数的测试代答。全部拥有的子进程、host 和隔离 profile 已清理。

两端 V8 版本不同使旧 advanced IPC 无法解码。当前应用采用[私有 JSON 字节载体](../src/desktop/.archive/ipc-codec.ts)，先检查明确预算再分配解码字节；容器与二进制标签不会与普通业务字段冲突。原 Clients 握手、scope、方法、并发和生命周期语义保持原合同。
