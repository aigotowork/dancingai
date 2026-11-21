# 读取原工作

当前扩展默认使用新文件反馈。`icomment.desktop.policy` 仅作为历史配置保留，不会启动原 Project 写运行。旧命令转入承接说明，原目录不迁移、不清理。

从命令面板执行 **iComment 原工作: 读取原未决工作**，显式选择本扩展原目录或一个完整关闭副本：

- `globalStorage/capture-queue/v1`：原 buffer、正文、模板、材料、关联与派发状态。
- `globalStorage/product-actions/v1`：原完整目标下的来源登记、Review、正文/回复与处理计划。

原内容在只读编辑器中呈现。计划的已准备/已派发、本地结果与原 provider 回执各自说明；缺少计划、材料、合法摘要或可访问副本会显示准确缺口。没有回执不证明未执行。这里不提供重新派发、改投新目标、锁恢复或补写 sidecar。

打开完整原操作后，可执行 **核对原回执**。选择原 provider 的关闭、checkpointed 副本并确认完整原目标；读取使用独立 Node ≥24.21.0 <25，User runtime 设置与当前文件模式共用，或有界自动检测。本机旧 dataDir 只保留为历史身份，不自动访问它。SQLite 未完成 WAL/journal 不会被修复。

新普通文件、dirty、Untitled 和 Git 评论使用[当前 Editor](current-files.md)及[原材料](editor-originals.md)。编辑/回复可在 Editor 或 `icomment files edit/reply` 继续；评审成员与下一轮使用 Workbench 评审或 `files review create/members/get`；固定提交分享使用 `files share preview/submit/inspect/html`；处理与人的核对使用 `files handling observe/report/decide/read/compare`。所有 CLI 显式选择 `--workspace`。旧历史原版本使用 Workbench 历史入口的 source/project/kind/id/version。

正常源码 build 只编译 current/recovery；原writer与专属recipe/test已按不执行的历史快照清单归档，正常检查只复制冻结的真实原样本。原固定发行不改写。关闭扩展会停止新读取、等待已接受读取并释放只读视图与独立进程。
