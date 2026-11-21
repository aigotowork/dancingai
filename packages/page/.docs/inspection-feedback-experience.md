# 页面内反馈与检查

本轮采用见 [runtime Task](../../../products/.controller/inspection-feedback-experience/tasks/runtime.md)。现有开发页面仍是主要舞台：初次打开显示紧凑入口，用户选择点选或编写后才展开。恢复正文或未知尝试时直接显示原工作。点选时暂藏面板，取消保留正文；收起不重建 controller，也不取消保存或正在等待的操作。

`v2/root.tsx` 持有 closed ShadowRoot、React root、公共 `@dancingai/ui/styles` 租约。React/portals 先卸载，之后释放样式。宿主只管理导航、空间、焦点和寿命；page-control 保留目标/草稿/交互租约，原 file-feedback controller 使用 `capture_review_preview` + 当前目录 `client.save`，公共 workspace 继续负责调查。新 TargetSummary 投影原身份，当前范围另外判断；显示路径不授予读取或执行权限。

Feedback 当前公共 FeedbackComposer 用于文件目标；其合同要求真实页面继续通过原 save 流程采集，页面没有复制文件 composer 的业务逻辑。正文与主要动作使用公共 Surface/Button/Textarea。技术身份、布局、相邻组件和连接诊断渐进显示，调查/审查保持显式入口。

S/F 仅在工具内非输入位置生效；已处理事件和输入法组合不被占用。Esc 在点选中取消，在工具内逐层退出；业务页面普通按键保持原处理。pagehide 关闭原 mount；显式 dispose 幂等，释放自己的 DOM、样式、图片 URL、controller 和专用连接。

工具栏的“关闭”与“收起”分开：关闭先打开原确认对话框，继续使用或仅收起不会丢失草稿；未知/保存中的结果仍禁止放弃。收起状态也能打开确认。原底部退出行和版本标签已移除。浮动面板通过 8px 边缘热区调整高度（桌面底边、手机顶边），鼠标显示纵向调整光标；Tab 可聚焦边缘，↑/↓ 每次调整 40px，保留最小高度、视口边界及取消/卸载清理。可检查 subject 不渲染内部调整边缘，由外层体验宿主控制尺寸。验证见 [chrome refinement Task](../../../products/.controller/inspection-self-feedback/chrome-refinement.md)。

`fileFeedback.onOpenFeedback(address)` 可选回调把已保存的完整原地址交给 Workbench；回调仅来自用户显式继续。目的宿主独立检查根目录和地址准入，未提供时没有对应按钮。它不是 URL 推断，也不修改 Feedback。

验证由原真实 fixture 的 `--experience --resources` 场景承接，依赖准备归 adoption。可使用 `INSPECTION_PAGE_DIST=apps/inspection-page/.candidate-ifx/dist` 选择独立 app 构建。固定旧 evidence 不改写，新增输出在 [本轮 evidence](../../../products/.controller/inspection-feedback-experience/evidence/runtime/)。


## 直接交给 Agent（2026-10-30）

当前反馈任务提供“采集现场并复制给 Agent”和“仅复制文字与对象”。公开 `@dancingai/inspection-page/context` 的 `formatPageAgentContext` 生成自包含文本：用户描述、页面 URL、原目标、已有组件/源码位置、显式 preview 的状态/视觉/时间线与覆盖限制。每项最多 12,000 字符，截断会明确标注。原始图片仅提供单独下载；复制文本不包含像素。无连接也可复制文字；剪贴板被拒绝时保留可选择全文。

```mermaid
sequenceDiagram
  participant U as 用户
  participant P as 页面工具
  participant R as 当前 Runtime
  participant A as 任意 Agent
  U->>P: 选择目标、写描述、明确采集并复制
  P->>R: capture_review_preview
  R-->>P: 原事实、图片与缺口
  P-->>U: 可复制文本与图片下载
  U->>A: 粘贴文本、按需附图
```

采集不会调用文件 prepareSubmission/save 或 create_review_issue。草稿/选区/页面范围变化、停止等待与卸载作废迟到响应；不自动重试。此流程与原保存/未知结果核对独立。截图 provider、组件源码信息与客户端挂载能力的真实限制仍保留；仅服务端组件不在浏览器组件覆盖范围。

Page 已移除录制 UI、录制公开类型和 recording/scenarioTask/persistentTask mount 字段；旧录制证据属于历史，不再作为当前宿主用法。验收由 [Page Task](../../../products/.controller/inspection-page-first/tasks/page.md) 记录。

## Local layout ownership

`src/v2/layouts/panel-layout.tsx` owns the floating shell composition (resize controls, toolbar, selection status, workspace, independent dialogs). `PanelWorkspaceLayout` places status, target tools and task navigation above the scrolling task body and submission footer below it. `layouts/styles.ts` owns panel height and workspace/body scroll boundaries; shared visual styling remains in the original ShadowRoot style composition. Layouts accept slots and import no controllers or business features. Workspace retains draft, selection, submission and drag authority. TaskNavigation and WorkStatus remain independently named components. Hidden workspace children stay mounted; dialogs remain outside the collapsed region so close/recovery is usable while collapsed.

## Portable Inspection context

当前双工具界面在工具栏独立打开 Feedback 与 Runtime Inspection；没有当前 Runtime 范围时隐藏 Inspection 入口。紧凑工具条只放图标动作，通过无障碍名称与提示说明用途，按实际内容宽度收缩；草稿恢复与操作状态另放提示区。工具栏把手复用公共浮动拖动，不移动已打开的面板；重叠时工具条保持在面板之上。默认关闭沿用原宿主退出；自有重开入口的宿主通过 `onClose` 隐藏原 mount，保留同一个 Feedback owner 和未提交草稿。

结构树选择同步原 controller，并通过原 Session 的 `overlay.highlight_component` 高亮业务组件。每次进入状态页签或重新打开该页签时自动读取；离开页签、改选对象或撤销范围后，旧响应不得显示。状态保留原采集时间与缓存来源，序列化标记说明折叠展示。未提供源码时隐藏源码页签。

“复制现场”使用公共 `formatContextCapture` 复制组件、源码、当前状态和页面深度 3 结构；“复制结构”单独读取并复制嵌套标签。状态与源码另有就地复制。读取截图后按选中对象、父级、可见页面复制实际 PNG 字节，也可下载原图；缺图保留真实缺口。剪贴板文字被拒绝时提供可选择全文。

“添加到反馈”始终采集并添加本地上下文，即使配置了远程保存服务也不调用 retain。保存上下文与添加已保存引用继续使用各自显式动作。Feedback 快捷结构与页面截图无需选择组件，原范围和 AbortSignal 传递给 capture owner。公共 composer 独占正文粘贴；旧附件编辑器只处理自身文件输入。

实现与当前验证范围见 [portable Task](../../../products/.controller/context-workspace/portable-context-task.md) 和 [Page evidence](../../../products/.controller/context-workspace/evidence/portable-context/page.md)。真实 Runtime、剪贴板准入与完整宿主重开由 controller 的集成场景验证。
