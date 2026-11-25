# 页内文件反馈

实施由 [page Task](../../../products/.controller/dancingai-file-feedback/tasks/page.md) 负责，验收引用 [F4/F6/F8](../../../products/.controller/dancingai-file-feedback/scenarios.md)。现有选区、草稿、参考图编辑器和视觉样式继续复用。新的用户提交由宿主注入的 C3 文件客户端保存，不创建第二条 RuntimeIssue；独立检查发现仍使用 Inspection 的原合同。

## 场景与观察

| 操作 | 应观察的结果 | 独立核验 |
| --- | --- | --- |
| 打开已绑定目录的页内工具，点选组件或框选区域 | 保存目录不占用编写区，原正文保留；取消选区不会提交 | 真实 Runtime/DOM 选区，文件尚不存在 |
| 输入意见并提交 | 一条当前 Annotation，短 key 和规范文件地址；截图/参考图与缺口逐项显示 | 正式文件服务及 CLI 读取同一正文/目标/已保存材料；Inspection 无重复待办 |
| 复制给 Agent | 正式 CLI 的读取配方，可手工复制 | 对临时真实文件运行配方，不依赖原 Runtime |
| 退出、重开工具并刷新回看 | 读取同一文件正文与讨论，不以旧 Session 作为读取条件 | CLI 回复或手工编辑后明确刷新 |
| 已发出的保存失去响应或用户取消等待 | 保存结果未知，原草稿保留，刷新后仍禁止自动再提交 | 发送次数与实际文件数，迟到回复不改变新范围 |
| 确定拒绝/部分材料失败 | 无效果拒绝可显式重试；评论已存时显示材料缺口，不重复创建 | provider 原回执及文件内容 |
| 320/390px 视口 | 保存结果地址、正文、复制入口可见；无水平溢出 | 真浏览器截图、DOM/ARIA 和几何 |

## 所有权

`mountInspectionPage` 只接收宿主已准入的目录能力与 freshness fence。页面没有任意磁盘路径输入，也不从网页 URL 推断根目录。页内模型只保存一次提交的展示状态和草稿恢复知识；文件地址分配、单写、材料保存及读取配方由公共 API/Feedback 提供。实时目标来自当前 Client bridge/session，历史文件读取使用单独有效的目录连接。连接释放不停止业务 Runtime。

实际公开入口为 `mountInspectionPage(bridge, {fileFeedback, ...options})`；精确字段见 [PageFileFeedbackOptions](../src/file-feedback/contracts.ts)。`prepareSubmission({signal})` 只在明确提交时借用宿主固定的 `{materials?}`。Journey 专属 Context/path/readContext 已退役；原 observation 与普通附件不受影响。宿主需要必需材料时，未确认则准备失败，零 save，保留正文和参考图。可选 materials 可部分失败并显示缺口。旧返回值中的 context 会在发送前拒绝，不会静默丢弃调用者要求的依据。Page clone 返回值后用于一次原 save，未知结果及重挂载均不重新准备或发送。此前时序测试、12 个真实浏览器检查点、文件和 CLI 输出见 [历史实际证据](file-feedback-evidence/README.md)。未保存草稿可直接通过[当前上下文复制](inspection-feedback-experience.md)交给任意 Agent，无需此保存流程或 CLI。

```mermaid
sequenceDiagram
    participant User as 用户
    participant Page as 页内应用
    participant Runtime as 原 Runtime
    participant API as 原目录 API
    participant Files as YAML / 材料文件
    participant Agent as 正式 CLI / Agent
    User->>Page: 点选或框选、写正文、提交
    Page->>Runtime: capture_review_preview（不创建 Issue）
    Runtime-->>Page: 原事实、图片或缺口
    Page->>API: 一次 save（原目录 / Document）
    API->>Files: 材料 → Resource → 一条 Annotation
    API-->>Page: 短 key、文件地址、独立材料效果
    User->>Page: 复制读取命令
    Page-->>Agent: icomment file get --workspace … -- …
    Agent->>Files: 读取、回复原记录
    User->>Page: 重新打开 / 刷新
    Page->>API: discussion / resources / materials
    API->>Files: 当前读取
    API-->>Page: 原文、当前回复与保存材料
```

## 文件原请求恢复

在「反馈记录 → 草稿」的保存结果区，可下载本标签页的原请求记录。记录无法验证（如旧残缺格式、损坏、没有可证原范围或范围不匹配）时，只显示可读的原请求 ID、地址和正文；下载保留原始记录，不探查其他标签或项目，也不能用该记录提交或覆盖。如果当前 conversation intent 有确切原范围，才提供「核对原请求」；按钮只经现有目录 client 查询同一请求 ID。未找到、读取失败和部分完成都继续阻止再次提交。当前单条保存 intent 仍可阅读；它没有 conversation 查询入口。

新 journal 不保存会话回执里的连接 grant token。对已有旧记录的下载是本标签页仍读得到的原件；不会读取或附加连接设置。运行 [文件恢复 Chrome 场景](../test/file-recovery-browser.mjs)：`node --test packages/page/test/file-recovery-browser.mjs`。测试挂载真实反馈面板，用隔离的 client 记录全部调用，核对点击、原件字节和零提交，不连接实际目录。

## 公共资源与图片单独提交

用户明确添加参考图时可不输入文字。Page 按原文件名提交 `purpose:content`，正文保持真正空字符串；自动 Runtime 截图和 observation 属于证据，不使未输入内容的草稿可提交。API 只有确认用户内容资源保存成功后才创建空正文意见，全部失败时保留草稿和原附件并显示已知材料效果。Legacy Inspection 的文字要求未改变。

回看通过 `resources({address})` 分别读取 Annotation.resources 和 Response.outputs，`materials` 只供给页面现场事实；不再从 pageFeedback 清单判断附件权威。CLI 后续追加图片或一般文件、附件回复，经刷新即进入同一列表。每份附件显示当前名字、media type、长度和原描述；地址/digest/诊断可展开核对。只在点“读取附件”后调用 `readResource({address,resource})`，读取时重新检查关系/权限；外部 URI 只显示地址，不主动下载。

支持的 raster 图片显示真实 bitmap，text/json 惰性以纯文字显示；其他格式提供实际原文件下载，不造图片预览。字节经 Blob/object URL 展示，刷新、撤销、目录/记录切换和卸载时释放。显式重读缺失文件立即移除原预览及下载，迟到的旧范围响应不被采用。新证据来自 `test/file-feedback-browser.mjs --resources`，原已接受 F4/F6/F8 目录保持其当时合同和输出。

Current reading uses the accepted [two-layer contract](../../../capabilities/feedback/application/.docs/current-file-reading.md). Opening an exact address publishes the direct body and carrier replies independently from the external response query; Resource reads do not wait for that query. Pending, failed and stale external queries remain visible. Replies merge by full address and retain sequence; carrier-local replies do not prove a complete thread. “重读当前文件” reads the current file, while “刷新回复索引” explicitly reconciles the reverse query. Root/Document replacement fences both requests, and reads never clear unknown-write recovery.

Lists now consume v2 `CurrentRecordSummary` values directly. Description/address is the fallback for an absent preview; declared resource count remains separate from text and attachment readability. Non-supported model and omitted fields remain visible. Selecting the exact summary address performs the existing direct detail read; no list row is converted into a complete record or used as write authority. Whole-query coverage and detail/response lifetimes are unchanged. Adopt these UI clients with the v2 API; old discovery is rejected.
