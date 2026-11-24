# 文件原生 Browser 反馈

`npm run build:v2` 构建当前 `dist`，普通网页和已接入 Inspection 的页面共用同一文件意见与讨论。仅构建源码候选，不替换用户 Chrome profile。API 配置与权限由 [local-feedback 公共 Node 合同](../../api/src/local-feedback/node.ts)维护；本页不复制配置字段。

在网页点击扩展图标，打开「连接与设置」填写本地目录 API 的 loopback 地址。选择服务实际提供的保存根目录；可输入根内已有子目录并点「应用目录」。界面始终显示工作目录绝对路径和子目录，目录路径不建立 Project。服务重启后重新连接、重新选择根；旧 root handle 不保存在业务文件中。

普通网页选择整页、DOM 元素或区域，再明确采集。元素点选/区域拖动有真实页面覆盖层，Esc 取消并保留原正文；原页面导航、关页和更换保存目录撤销原写授权。采集保存真实引用与图像，缺失源码映射有明确说明。参考图沿用原有粘贴/文件选择控件；普通页也可选最多4个一般文件，用户图片与文件合计不超过6 MiB。保留原文件名与媒体类型，零字节文件有效。可只选图片或文件而不写正文；只有自动截图的空草稿不能提交。重新确认目录并采集才将保留正文用于新范围。

服务提供 Inspection 时，点「连接当前页 Runtime」，原 Worker 通过 Chrome Document proof 连接真实 Runtime。组件点选/树选择、区域/整页预览仍使用 `capture_review_preview`；源码位置、命名状态、布局/事件事实及组件/父级/页面图像传入原生文件保存。用户评论只产生一条 Annotation，不调用 `create_review_issue`。检查页的显式 Audit、操作、历史 Issue 处理仍属各自 Inspection 权威。高级认证连接与目标策略继续位于设置中。

成功保存显示完整文件地址与 `c100` 等局部 key。根和子目录的同号由载体路径区分。「复制给 Agent」使用 `@dancingai/cli/current-files` 正式配方；剪贴板不可用时显示可选择的完整命令。保存结果中的原 workspace 保留在配方中，不因后来切根而改变：

```sh
dancingai file get --workspace '/absolute/workspace' --format text -- '.icomments/comments.yaml#comments/c100'
dancingai file reply --workspace '/absolute/workspace' --body '已处理，等待人工核对' -- '.icomments/comments.yaml#comments/c100'
dancingai file status --workspace '/absolute/workspace' -- '.icomments/comments.yaml#comments/c100' addressed
```

复制不执行命令，不改状态，不给评论正文执行权限。CLI 直接读取原文件，不需要原页面/Runtime/API 在线；`get` 可能因扫描中的图片不属于 UTF-8 文本而以 exit 2 报告部分 coverage，即使目标正文完整可读。保持诊断；图片由显式材料读取取得，不能把二进制图片称为文本读取成功。

「意见」可选直属目录或目录子树；刷新读取当前文件和讨论，CLI/Editor/手工修改会显示同一结果。「发送回复」和「标记已处理」是独立动作，已处理不代表人工验收通过。原文件改名/删除、资源关系变化或坏文件显示不可读/缺口，不猜新身份。每条意见与回复均有「读取附件列表」，沿当前 Annotation.resources / Response.outputs 读取 Resource 描述，包含 CLI/Workbench 追加的材料，不依赖页面私有清单。列表不会自动读取 bytes；PNG/JPEG/WebP 可显式「预览图片」，所有本地附件可「下载附件」。下载使用实际验证后的 bytes，浏览器决定下载落点；外部 URI 仅显示，不自动联网。文件被改动/删除或解除关联时报告缺口。刷新讨论、刷新列表、更换根或关闭面板会释放已加载图像/object URL。「读取采集事实」独立显示原页面事实与缺口。

保存或讨论回包丢失显示 unknown，保留原正文/请求并禁止自动重发；普通正文与未知提交的原请求/digest/长度保留在 Chrome session storage，不保存附件 base64；未保存 bytes 只在当前面板内。关面板后重新打开，失去 bytes 的原选择会明确列出，必须重选或明确移除后继续。丢弃草稿立即释放本地选择。Worker 重启不会恢复旧目录授权。Runtime 草稿属于当前 sidepanel 生命周期，关掉侧栏前应先核对未知结果。文件材料先经公共 Feedback Resource 能力保存，返回拒绝或未知时冻结本次尝试并显示已知逐步效果；需要另提评论时先核对，不能自动重用请求或重新导入。部分失败按 API 返回逐项说明，不能把 Annotation 未写理解为材料已回滚。

当前原生文件入口不装配 Journey/录制、Story 执行或背景关系。原反馈正文、材料、截图、Document 身份与复制交接由原文件反馈合同保留；已有历史 Context 不被改写或清除。

## 验证

准备公共依赖后在 `apps/browser` 运行：

```sh
npm run typecheck
npm test -- src/v2/files/controller.test.ts src/v2/inspection/controller.test.ts src/feedback/content.test.ts src/background/native-capture.test.ts src/v2/settings.test.ts
npm run build:v2
BROWSER_RESOURCE_EVIDENCE=/absolute/new/evidence npm run test:resources:browser
```

runner 使用 Node24、临时两个文件根、真实 API/CLI、真实 Inspection/Vite 与隔离 Chrome MV3。它只安装临时 unpacked 扩展，最后关闭 Chrome、Vite、HTTP 和所有 provider，移除临时 profile/文件根。原已接纳证据保留在 [file-feedback-evidence](../.docs/file-feedback-evidence/README.md)，本次资源增量见 [resource-feedback-evidence](../.docs/resource-feedback-evidence/README.md)。旧 `test:v2:browser` 保留旧 Project/Issue 历史场景，不是新文件入口验收命令。

```mermaid
flowchart LR
  Page[原网页 / Runtime] -->|activeTab + Document proof| Worker[Browser Worker]
  Panel[v2 目录 / 草稿 / 讨论] --> Worker
  Worker -->|公开 local-feedback client| API[目录 API]
  API -->|公共 import → Resource → resources / outputs| Files[YAML / Markdown / 图片]
  CLI[正式 dancingai file] <--> Files
  Files -->|显式刷新| Panel
```

Current reading uses the accepted [two-layer contract](../../../capabilities/feedback/application/.docs/current-file-reading.md). Opening an exact address publishes the direct body and carrier replies independently from the external response query; Resource reads do not wait for that query. Pending, failed and stale external queries remain visible. Replies merge by full address and retain sequence; carrier-local replies do not prove a complete thread. “重读当前文件” reads the current file, while “刷新回复索引” explicitly reconciles the reverse query. Root/Document replacement fences both requests, and reads never clear unknown-write recovery.

Lists now consume v2 `CurrentRecordSummary` values directly. Description/address is the fallback for an absent preview; declared resource count remains separate from text and attachment readability. Non-supported model and omitted fields remain visible. Selecting the exact summary address performs the existing direct detail read; no list row is converted into a complete record or used as write authority. Whole-query coverage and detail/response lifetimes are unchanged. Adopt these UI clients with the v2 API; old discovery is rejected.
