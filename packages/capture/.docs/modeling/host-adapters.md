---
schema: document
description: Browser、Web SDK、Editor/Git 与 CLI/native 的取得条件及当前装配
---

# 宿主适配

Capture 的复用点是事实、表示和交付语义；读页面、读 dirty buffer、读 Git object 和读文件仍需要不同宿主。以下区分公共能力、当前实际调用和已有执行证据，不由 package export 推断每个产品界面都已经提供该动作。

| 场景 | 实际取得对象 | 关键约束 | 当前归属与来源 |
| --- | --- | --- | --- |
| Browser 文字/元素 | 获准顶层 HTTP(S) document 的普通 DOM 文本、selector 和有限几何 | 不遍历 shadow root/frame 内部，不读取表单/contenteditable 值；URL 默认只保留 origin/path | I [session](../../browser/src/session.ts#L55)、[createBrowserSource](../../browser/src/index.ts#L41) |
| Browser viewport/region | 实际可见 PNG，经明确遮挡、裁剪和测量变换 | screenshotHost 独立授权；DOM/像素非原子快照，失败不保留未遮挡替代图 | I [screenshots](../../browser/src/screenshots.ts#L21)、[Chrome broker](../../browser/src/chrome/screenshot-broker.ts#L22) |
| Web SDK | 页面自己发布的 build/component/stable-id/sourceRef 提示 | 未认证提示；registration/generation/publicationRevision 一致才可使用，不授予项目权限 | D [contracts](../../web-sdk/src/contracts.ts#L13)，I [公共实现入口](../../web-sdk/src/index.ts#L12) |
| VSCode 普通文字 | 明确原 document/version/selection 的 dirty buffer | 本机桌面，file/untitled，单选区；受限工作区只读选中文字 | I [selection 与 capture](../../vscode/src/index.ts#L53) |
| VSCode Git 比较 | 明确仓库与两侧 commit/index/working-tree 的冻结文字 | 自有 comparison + side/hunk；不推断任意 diff 焦点；可变两侧非原子取得 | I [comparison](../../vscode/src/git-comparison.ts)、[captureGitSelection](../../vscode/src/git-capture.ts#L19) |
| CLI/native file | 明确根目录下 UTF-8 文件或调用方提供 bytes | 显式 external identity/resource key、路径约束、长度/摘要、输入预算 | I [createCliSource](../../cli/src/source.ts#L28)、[native format](../../cli/src/native-input.ts#L8) |

## Browser：先固定原 Document，再发布有界证据

Browser session 在异步工作前固定引文、URL/title、选区与几何，在发布前复核 document、节点、导航/操作世代、DOM mutation、viewport、权限和取消。WebRevision 始终是 `partial`，文字/图像证据为 `bounded`，保留全文不可用的缺口。当前默认通用 Feedback 宿主的 [content](../../../../apps/browser/src/feedback/content.ts) 调 `captureProjectDocument` 取文字；[worker](../../../../apps/browser/src/feedback/.archive/worker.ts#L51) 使用注入返回的 documentId 再执行，并明确拒绝带 attachments 的结果。**能力包能截屏，不等于这条当前默认入口提供截屏。** 完整许可截图另有 retained feedback-host 消费和原宿主证据。

截图 broker 校验同扩展 sender、frameId 0、tab/window/documentId，前后检查该窗口 active tab、导航世代和 zoom；captureVisibleTab 绑定原 windowId。区域和遮挡使用顶层 viewport CSS 坐标，PNG 双维度测量校验比例；不能只乘 DPR。遮挡在最终编码、SHA-256、长度计算之前，返回 `visual.atomic:false`。用户框住 iframe 的可见像素只证明取得像素，不证明能访问 iframe DOM。

Web SDK 是可选增强。页面 `register` 持有 document-local handle，节点 stableId 相同仍可有不同 instanceKey；publisher 用 root updating/ready 与 publicationRevision 包围描述更新；reader 按 root-before/node/root-after 校验。无 SDK、版本不兼容或不完整描述应保留 unavailable/incomplete，不能由不完整候选断言唯一。它不读 React props/state，也不代替 Inspection Runtime SDK。来源：I [identity](../../web-sdk/src/identity.ts)、[publisher](../../web-sdk/src/page-bridge.ts)、[decoder](../../web-sdk/src/descriptor.ts)、[Browser reader](../../browser/src/web-identity.ts)。

## Editor：dirty buffer、当前引文和 Git 两侧各有用途

普通 capture 在任何 UI await 前记录原 editor generation，读取 `document.getText`，再检查版本/关闭状态。工作区外或 untitled 也可先产生 snapshot；相对路径只是 hint。受限工作区将位置重映射到允许读取的选中文字，并在 environment 记录原坐标及 `contextLimitedBy`，不偷读全文。

当前文件意见有更轻的真实路径：`readEditorTextQuote` 同步取得 exact、有限 prefix/suffix、documentVersion 和 isDirty。默认上下文每侧 120 个 code points，exact 最多 1 MiB UTF-8，超限拒绝不截短。当前 Editor [ReviewSession.addComment](../../../../apps/vscode/src/file-feedback/experience/review-session.ts#L198) 在普通 selection 分支先调用 helper 再准备当前文件意见；支持 inline composer 的文档可走先行分支。此处没有历史 Capture graph、Source 注册或 capture receipt 的必然前置条件，实际文件权威归 Editor 与 Feedback current-file 模型。

Git comparison 显式解析 commit object，index/working-tree 以 fingerprint 冻结；工作树读取原编辑器 buffer。`captureGitSelection` 保留 base/head 两个 revision，target 引用选中侧，路径、line-range 和 diff-hunk 也带侧别；缺失一侧不伪造空文件。用户确认“两条路径是同一预期资源”仍不分配/合并 ResourceId。关闭比较、原 side 变化、外来选择 token、零行侧、符号链接/二进制或预算超限均拒绝；正文保留，普通文字降级另需明确选择。实际普通历史宿主由 [activateDesktopVscodeHost](../../../../apps/vscode/src/desktop/.archive/vscode-activation.ts#L12) 注入 acquisition/actions 并等待关闭；能力中的 preview shell 不代表完整产品。

## CLI/native 与离线 Packet

这里的 native 是 `icomment.native/1` 输入格式，不是 Chrome native messaging。manifest 显式写 provider、collection、externalRecordId、resource/revision externalId、源时间或 null、相对文本路径、SHA-256 和长度；import clock/cwd/文件名不替代这些来源身份。`createCliSource` 可以项目无关地 preview，但 resolve/open 在该 profile 是 unsupported。`runSourceCli` 接受应用上下文后才提供 prepare/apply/resume；固定计划不会在恢复时重读已变化输入。顶层 executable 与 provider 关闭属于 [Feedback CLI](../../../../apps/feedback-cli/src/local/cli.ts#L245)。

已有固定 Packet 的 `exportPacketBundle` 借用只读 Client 导出到新目录，不创建业务 Packet、不修改领域数据；缺口经明确 allowPartial 才成为合法 partial 输出。`inspectPacketBundle` 无 Client 地核验本地 manifest、路径、长度、摘要及证据关系，区别 verified partial、corrupt、incomplete 与 unsupported。若发布状态是 `publication-unconfirmed`，保留目标并检查，不能自动删掉再导出。来源：D/I [export](../../cli/src/packet-export.ts#L12)、[inspect](../../cli/src/packet-bundle.ts#L259)。

Chrome native messaging 则由 [apps/feedback-native](../../../../apps/feedback-native/src/index.ts) 提供已配置的 ProjectHostPort、进程与传输边界；它不是新的采样 adapter。来源事实在 Browser 取得，provider/完整 Actor/目录由 native 应用配置，消息分片 ACK 不能冒充 Feedback receipt。

[返回入口](README.md) · [交付与跨域](delivery-and-boundaries.md)
