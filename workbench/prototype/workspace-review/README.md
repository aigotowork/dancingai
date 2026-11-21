# Workbench 工作区原型 · workspace-review/1

局域网预览：[6237 / Workbench 原型](http://192.168.2.178:6237/workbench-preview/index.html)。现有 Playground Vite 通过 `playground/public/workbench-preview` 直接提供静态文件，原型只使用本地样本。

直接用桌面浏览器打开 [index.html](./index.html)，保持它与同目录文件相邻。无需安装、构建或起服务。默认范围是 Reading Room；右上角可切换样本范围或打开连接设置。窄屏用左上菜单，桌面也可按 Ctrl/Cmd+K 看相同入口。刷新当前页面清空模拟操作和草稿，并按当前 hash 重新打开可识别的样本目标；“连接设置 → 重置样本”回到 Reading Room 初始队列。

本批检验：缩减常驻入口后，处理人能否从反馈和来源继续工作，并在读材料、打开草稿、核对原请求和切换范围时保留合法上下文。对比过另设材料页、将材料放在正文下方、固定三列三种组织。采用桌面两列加按需材料列、窄屏队列与详情分层、材料局部对话框，以保持原反馈和回复在同一工作区。源码与在线检查各保留自己的选择和读者，不借反馈页面模拟其领域操作。

| 范围 | 反馈 | 项目源码 | 开发工具 / 历史 |
| --- | --- | --- | --- |
| Reading Room | 会话、独立评论、可回复、可改普通状态、FB-0245 原状态请求待核对 | 只读文件，版本 `7bc2fa1` | Local 样本文档，可读状态或源码；无历史供给 |
| 设计归档 | 只读原反馈 | 未配置，隐藏入口 | 独立认证样本准入；有认证历史读者 |
| 空白试验区 | 可写，正常无数据 | 已提供但暂无文件 | Local 已连接但暂无在线文档 |
| 离线演练 | 读取失败，有重试提示 | 已配置，目录读取失败 | 连接失败，与空文档区分 |

| 页面 / Layout | 稳定 Block ID | 关键组件、触发与返回 |
| --- | --- | --- |
| 共享壳 / `WorkbenchShell` | `WorkspaceNav`、`ConnectionSettings` | 条件导航、范围选择、连接和身份面板、样本重置确认。导航和设置可关闭；保留当前范围的已读对象和未提交输入。 |
| 反馈 / `FeedbackWorkspace` | `FeedbackQueue`、`FeedbackDetail`、`ReplyComposer`、`MaterialReader`、`ActionRecovery` | `FeedbackCollection`、`FeedbackSubjectHeader`、`FeedbackDiscussion`、`MaterialPreview`。会话打开原评论，多成员可切换；两枚复制图标、就地普通状态、加号选本机附件。材料按附件/已保存现场分组、自动加载选中项，关闭回到触发器。原请求结果未知时冻结对应状态控件，只有核对；其他权限仍分别判断。 |
| 项目源码 / `SourceWorkspace` | `SourceTree`、`SourceReader` | 文件选中后展示路径、版本与只读代码；“反馈此文件”打开带该版本快照的草稿。关闭保留草稿，提交后进入新反馈，材料可读原快照。 |
| 开发工具 / `NativeWorkspace` | `DeveloperTools`、`NativeSessionPicker`、`NativeObjectInspector` | 连接或独立准入 → 文档 → 组件 → 状态/源码。模拟组件反馈只附所选文档和组件身份、当前读取面的许可文本；没有凭相似路径联动到其他现场。 |
| 共同披露 | `FeedbackDraft` | 新建反馈、源码读者与组件读者共同进入。草稿按范围和原材料保留，可重新打开或提交样本结果。 |
| 有供给时的历史、旧地址 | `HistoryReader`、`LegacyDestination` | 归档历史只读，可打开原反馈；旧总览回反馈，旧设置、源码与检查链接各自承接，资源与恢复可去设置。旧现场按精确地址读取，并独立保留回原反馈的入口。 |

Layout、Block 和关键组件标在 `data-ui-layout`、`data-ui-block`、`data-ui-component`。桌面保留原型的浅灰画布、白色工作表面、低对比分隔线与紫色动作，队列一行容纳标题和创建时间；完整标题仍在可访问名称和标题提示。窄屏保持各列表内距，返回键回原行；1270px 以下材料用同一内容的对话框。面板和 Toast 入场为 150ms，最终状态为静态；系统减弱动态效果时取消动画。状态更新结果是短时 Toast；失败说明及待核对事实留在对应 Block 内。

| 场景 | 实际操作与观察 | 画面 |
| --- | --- | --- |
| WB-1 | 打开 CV-014 的 FB-0248，填回复、附本机文本；选中图片、已保存现场和 JSON，关闭后原评论、材料选择、焦点和回复草稿保留；两种复制、提交样本回复、就地改状态和切换独立评论均得到结果。 | [1440 材料与回复](captures/1440-feedback-material.png) · [390 材料披露](captures/390-feedback-material.png) |
| WB-2 | 打开 Bookshelf.tsx，核对 `7bc2fa1`，打开/关闭/恢复草稿后提交，再从新反馈读回原快照；归档隐藏源码入口，空白试验区保留入口并显示无文件，离线样本显示读取失败。 | [1440 源码](captures/1440-source-reader.png) · [390 带快照的草稿](captures/390-source-draft.png) |
| WB-3 | 连接 Local 样本文档，切换组件验证缺状态提示，Bookshelf 可读状态或源码；将已读源码送进草稿并从反馈读回。归档另行准入；对照已连接但无文档与连接失败。 | [1440 已读组件源码](captures/1440-native-inspector.png) · [390 连接失败](captures/390-native-error.png) |
| WB-4 | 从设置回 FB-0245，核对原请求后同一反馈更新为已处理，没有重新提交控件；切换只读、空、失败范围后重回 Reading Room，原草稿保留。实走旧现场、源码与设置链接，验证带原主体/路径时按原身份定位。 | [1440 原请求待核对](captures/1440-recovery.png) · [390 同一原请求](captures/390-recovery.png) |

观察环境：Google Chrome 147 headless，直接加载 `file://`，1440×1000 / 390×844，比例 1。自动化以实际点击、输入、选择、Escape 和公开 DOM 结果观察以上路径，两尺寸均未出现页面横向溢出、未捕获浏览器错误或任何 HTTP(S) 请求。另读了材料并排 / 局部披露、源码草稿和组件读者画面：桌面材料开启时正文和回复仍可操作，390px 的材料/草稿聚焦当前任务，关闭后回原对象。截图取入场完成后的状态，关闭上一操作留下的临时 Toast；Toast 位置与内容在操作过程中另行核对。没有用生产服务数据或做独立可用性研究；没有验证真机软键盘、读屏、跨浏览器和权限变动中的长请求。

旧现场深链补验（同一 Chrome，两尺寸）：`#/contexts?scope=reading&resource=CTX-0132&fromFeedback=FB-0248` 打开原反馈并选中 CTX-0132；把返回主体改为 FB-0245 时，兼容读者仍显示原现场，可独立返回 FB-0245。将地址改为 `missing-never-replace` 后，页面显示该原地址不可读，不打开任何材料，仍可回 FB-0248 并保留草稿。也核对了不同范围下相同地址不可读，以及只提供 `fromFeedback` 时仍可回原反馈。

[fixtures.js](./fixtures.js) 是样本入口；[bookshelf.svg](./bookshelf.svg) 是本批原创图像重建示意，并非真实采集证据。附件文件由当前浏览器内存读取，最多 2 MB，不上传。提交、回执、认证和在线读取均为内存演练；WB-3 将选定远程组件材料带进正式 Workbench 草稿属于待接线能力，不能用当前宿主页面采集代替。认证历史不代表本机文件评审或本机副本供给。普通 `open / addressed / resolved` 与人工确认独立，本批没有模拟人工复核流程。文件链接只在能访问同一静态文件的环境定位相同样本；本次创建的临时反馈刷新后不可读。

复评优先判断 390px 是保留单独队列与返回，还是需要快捷切换同范围原评论。正式接线按[业务 Block 方案](../../.docs/workspace-blocks.design.md)验收 Native 可携带材料类型，以及旧现场的正式地址读取、权限和返回映射。
