---
schema: document
description: 可独立交给 UI 设计师的 DancingAI 插件能力说明，包含产品背景、业务流程和接口主要字段。
---

# DancingAI 插件：UI 设计输入

本文是独立的设计交接材料，阅读这一份文件即可开展设计，不需要访问其他文件。目标是说明产品背景、希望实现的能力、重要业务关系和可调用接口。功能组织、交互形式、布局、视觉风格与动效由设计师独立决定；本文不描述现有 UI。

接口部分依据 2026-10-06 的源码梳理，仅表达调用意图和主要字段。`...` 表示省略细节，`?` 表示可选；这些是便于理解的数据示意，不是完整代码或协议定义。已有能力与需要补充适配的能力会分别说明。

## 1. 产品背景

DancingAI 帮助用户在真实网页上提出意见、理解组件、保留问题现场，并与开发者或 AI Agent 继续协作。

用户说“这个金额不够醒目”时，产品希望同时留下：具体页面和对象、意见正文、当时的截图或状态，以及后续讨论。即使页面刷新或组件改动，原记录仍可阅读；协作者不必仅靠一句描述重新猜测现场。

主要任务角色：

| 角色 | 想完成的事 |
| --- | --- |
| 产品、设计、测试人员 | 准确指出问题、建议或疑问，附上现场与参考材料，查看后续进展 |
| 前端开发者 | 理解组件构成、源码位置、状态、样式及相关异常，定位问题 |
| 项目协作者与 AI Agent | 读取同一条准确记录，回复、推进处理并交回结果 |

有两种基础使用条件：

- **普通网页**：没有接入检查运行时，也能在浏览器许可下针对文字或页面内容提交反馈。
- **接入 Runtime 的网页**：Runtime 是安装在业务网页中的检查运行时，可提供组件、状态、几何、事件和操作等信息。具体能力取决于该页面接入了哪些采集器或操作提供者。

Server 提供项目目录、运行时通信和保存数据；Feedback 管理意见与后续讨论；Workbench 是同一项目的其他工作入口。它们提供协作背景，不要求本次设计同时重做这些应用。当前主要接入基线是本地项目服务；生产网站与远程认证需要相应部署支持。

## 2. 概念与主要数据

下表同时解释产品概念与设计可能用到的信息。ID 用于准确引用，显示名称用于理解；同名组件、相同网址不能直接当成同一对象。

| 概念 | 含义 | 主要字段示意 |
| --- | --- | --- |
| Project／项目 | 记录和协作数据的归属范围 | `{ projectId, name, status, ... }` |
| Document／页面实例 | 一次实际加载的网页；刷新后是新实例 | `{ chromeDocumentId, ... }`，由插件宿主管理 |
| Runtime Session／运行会话 | 网页 Runtime 的一次连接 | `{ id, projectId, appName, url, ... }` |
| Component／组件 | 当前页面中的实际组件实例 | `{ id, displayName, parentId, childCount, source: { file, line, ... }, flags, ... }`；flags 表示是否有状态、操作、错误等 |
| Selection／选择 | 用户明确指定的评论或检查对象 | `{ selectionId, target: { type, componentId?, rect?, anchor?, ... }, ... }`；type 可以是 component、region、page |
| Inspection Issue／现场问题记录 | 保存人工意见或异常及其原现场证据 | `{ id, revision, scope: { projectId, sessionId, url, ... }, annotation: { content, severity, ... }, evidence, resolution, ... }` |
| Feedback Annotation／反馈意见 | 支持后续讨论和处理流程的意见对象 | `{ annotationId, body: { text, ... }, target, threadId, workflow, version, ... }` |
| Thread／讨论 | 围绕一条反馈意见的有序回复 | `{ threadId, messages: [{ author, text, createdAt, ... }], version, ... }` |
| Evidence／证据 | 某时刻取得的截图、状态、事件等资料 | `{ status, references, capturedAt, limitations, ... }`；limitations 说明缺口或范围限制 |
| Reference Image／参考图 | 用户提供的设计稿或目标效果图 | `{ id, role: 'user-reference', name, mediaType, width, height, ... }` |
| Audit Finding／检查发现 | 一次明确检查得到的发现项 | `{ id, runId, title, description, severity, target, ... }` |

```mermaid
flowchart LR
    Page[网页与组件] -->|采集现场并保存意见| Issue[Inspection Issue]
    Web[普通网页文字或内容] -->|提交反馈| Annotation[Feedback Annotation]
    Issue -->|用户明确继续协作| Annotation
    Issue -->|保留| Evidence[原始证据]
    Annotation -->|关联| Evidence
    Annotation --> Thread[当前讨论]
    People[人或 AI Agent] -->|回复与处理| Thread
```

**需要区分三件事：现在能否访问现场、过去保存了什么、现在处理到哪里。**例如，原评论存在但组件已移除，评论已保存但截图缺失，Agent 已回复但人尚未验证，都是合理状态。

Inspection Issue 与 Feedback Annotation 是有关联的不同对象。可以在产品语言中自然地称为“意见”或“评论”，但不能靠名称或内容相似自行合并。参考图表达用户希望的效果，现场截图表达实际看到的内容。

## 3. 希望实现的能力

这是一份能力清单，不是导航、页面或功能区划分。

| 能力 | 用户希望完成的任务 | 应得到的信息或结果 |
| --- | --- | --- |
| 连接与范围确认 | 连接服务，确定项目与准确网页 | 知道正在处理哪里，以及哪些能力可用 |
| 普通网页反馈 | 对选中文字或页面内容提出意见 | 原目标、正文、页面上下文、可取得的截图与保存结果 |
| 组件探索 | 理解页面由哪些组件构成，按层级或搜索找到目标，并对应到页面位置 | 组件名称、关系、范围和可读取的信息 |
| 对象选择 | 针对组件、区域或页面开展检查或评论 | 清楚的目标归属，能够取消或重新确定目标 |
| 组件检查 | 阅读源码位置、具名状态及相关信息 | 采样时间、状态值、能力缺失或读取错误 |
| 现场评论 | 写下问题、建议或疑问，并保存相关上下文 | 正文、类别、原目标、实际取得的证据、准确记录引用 |
| 截图与参考图 | 保留现场图片，粘贴或选择目标效果图，提交前能检查和移除参考材料 | 区分图片用途，知道实际采样范围和图片是否保存 |
| 历史定位 | 理解当前位置有哪些已保存意见，定位能准确匹配的对象 | 原记录与当前位置的关系；无法定位时仍能读记录 |
| 项目历史 | 阅读其他页面或已关闭会话中的意见 | 原时间、对象、证据、处理状态与有界续读 |
| 讨论与处理 | 阅读人和 Agent 的回复，追加评论，推进允许的处理阶段 | 最新讨论、作者、版本、动作结果 |
| 显式检查 | 检查组件或整页，阅读发现项，把选定发现转为 Issue | 范围、规则发现、严重程度、依据和限制 |
| 视觉分析与比较 | 阅读位置、尺寸、样式及来源，比较明确选择的前后快照 | 发生了什么变化，哪些结论确定，哪些资料不可用 |
| 组件操作 | 发现组件声明的操作，理解参数与影响后明确执行 | 参数、影响类别、执行结果和轨迹 |
| 准确交接 | 将原记录引用与已读取内容交给协作者或 Agent | 能回到同一项目、同一记录与版本 |

**当前范围：反馈、Inspection 与复制交接。Journey/场景工具已按 2026-10-30 用户决定退出当前 Browser 装配。**

现场资料可能包含截图、组件状态、几何与样式、操作轨迹、网络／错误／交互事件、时间线及异常。实际取得哪些资料由页面能力和采集结果决定；阅读组件名称不应隐式采集全部状态或截图。

基础反馈、组件读取、现场评论、历史与讨论已有插件调用链。视觉深度分析、组件操作等有公共接口，采用它们时需要相应插件适配；截图、状态与检查结果还取决于页面提供的能力。

## 4. 业务流程与结果要求

图中的节点是业务动作与结果，不规定界面数量、入口或操作次数。

### 4.1 发现问题并保存意见

```mermaid
flowchart TD
    A[确定项目和原网页] --> B[选择文字、组件、区域或页面目标]
    B --> C[填写意见并按需附参考图]
    C --> D[了解将取得的资料与缺口]
    D --> E[确认原目标仍有效并提交]
    E --> F{提交结果}
    F -->|确认成功| G[取得原记录并阅读实际证据]
    F -->|明确未执行| H[保留草稿并修正原因]
    F -->|结果未知| I[保留原请求并核对结果]
    G --> J[继续讨论或交给协作者]
```

普通网页反馈保存为 Annotation；Runtime 现场评论保存为 Issue，需要继续协作时再建立对应的 Feedback 关系。截图缺失与评论保存失败分别表达。页面变化后保留草稿，但不能未经确认把原证据和意见转移到新对象。

### 4.2 阅读历史并继续协作

```mermaid
flowchart TD
    A[连接项目] --> B[读取已有意见]
    B --> C[阅读原描述和证据]
    C --> D{是否已有对应讨论}
    D -->|有| E[读取当前 Thread]
    D -->|无且用户希望继续| F[确认原记录和资料缺口后建立讨论]
    F --> E
    E --> G[追加回复或执行允许的处理动作]
    G --> H[确认新版本或核对原提交结果]
```

原页面不在线也应能够读取持久历史。历史证据与最新讨论具有不同时间含义；单纯阅读不创建新意见。别人已经更新记录时，应读取新版本再决定下一步，不能静默覆盖。

### 4.3 专业检查任务

| 任务 | 业务关系 |
| --- | --- |
| 理解组件 | 确定实例 → 按需读状态、源码位置或样式；结果对应原实例与采样时间 |
| 运行检查 | 明确范围 → 发起一次检查 → 阅读发现 → 可选择转为 Issue；读取旧结果不执行新检查 |
| 比较变化 | 明确取得 before 与 after 两个快照 → 比较；资料缺失或条件不兼容时说明原因 |
| 调用操作 | 发现声明 → 理解参数与影响 → 确认执行 → 阅读轨迹；超时或取消等待不证明业务没有执行 |

## 5. 服务通信概览

```mermaid
flowchart LR
    UI[插件交互层] <-->|Chrome 私有消息| Worker[扩展后台 Worker]
    Worker <-->|HTTP JSON| API[项目与反馈服务]
    Worker <-->|WebSocket RPC| Server[Inspection Server]
    Server <-->|WebSocket| Runtime[业务网页 Runtime]
    Worker <-->|浏览器消息与权限| Page[原网页 Document]
    API --> Store[已保存的意见、讨论与证据]
```

- **Worker** 是扩展后台协调者，维护项目连接、准确页面身份和浏览器许可。交互层通过 `chrome.runtime.sendMessage` 调用已有宿主能力并接收状态通知。
- **HTTP** 用于项目发现、普通反馈、持久历史和讨论。当前本地地址形如 `http://127.0.0.1:<port>`；项目和服务实例共同确定数据范围。
- **WebSocket RPC** 用于当前 Runtime 的组件、状态、检查和现场记录操作。网页没有 Runtime 时，这部分不可用，但不影响普通反馈与项目历史的概念成立。
- 页面刷新、项目切换、连接重建会影响现场身份。后台负责核对；设计需要表达能力变化和草稿归属，不需要展示底层身份字段。

还有独立的认证连接能力，主要配置为 `{ endpoint, brokerEndpoint, projectId, profile, ... }`，由后台取得一次性票据。设计需能表达等待认证、拒绝、到期和重新连接；它不自动赋予任意远程网页的检查能力。

## 6. 可调用接口摘要

以下使用真实方法名和主要字段，供理解功能与制作合理原型。调用和返回都省略了部分校验、身份与错误细节。UI Agent 不需要补写协议或阅读源码；若设计需要额外信息，可以明确列为接口增补需求。

### 6.1 项目与插件宿主

| 调用／意图 | 主要输入 | 主要结果 |
| --- | --- | --- |
| `GET /api/v1/projects`：发现项目 | 无 | `{ projects: [{ projectId, name, status, ... }], ... }` |
| `GET /api/v1/projects/{projectId}`：读取项目连接信息 | `projectId` | `{ projectId, instanceId, clientPath, sessions, ... }` |
| `openBrowserApi(...)`：建立反馈访问 | `{ origin, fetch, ... }`；fetch 由固定项目适配提供 | `{ session: { instanceId, target, ... }, ... }`；target 包含原项目与作者身份 |
| 页面选择能力：`start / overview / cancel` | 原页面目标引用，其他字段 `...` | 当前选择状态、选中的组件及不可用原因 |
| 页面定位能力：`refresh / locate` | `{ target, issueId?, ... }` | 原意见对应的位置或不能定位的原因 |
| 普通反馈能力：`capture / preview / save / recover` | `{ selection, ... }`、`{ previewId, body, referenceImages?, ... }` 或原提交引用 | 原文字／页面资料、预览、保存结果或原结果核对 |

这些宿主动作由 Worker 接收，具体消息封装由工程适配。目标引用代表原页面，不应仅根据网址或组件名称自行生成。

### 6.2 Runtime 检查 RPC

基本消息形态：

```text
请求：{ id, type: 'request', method, sessionId, params, ... }
成功：{ id, type: 'response', ok: true, result, ... }
失败：{ id, type: 'response', ok: false, error: { code, message, ... } }
事件：{ type: 'event', event, sessionId, payload, ... }
```

`sessionId` 指定原 Runtime 会话，`id` 对应一次请求。能力和结果按会话验证；事件可以报告页面在线信息或选择结果，不等于存在一个推送所有历史评论更新的订阅。

| 方法／意图 | `params` 主要字段 | `result` 主要信息 |
| --- | --- | --- |
| `get_runtime_info`：了解页面能力 | 无参数 | `{ appName, componentCount, capabilities, ... }` |
| `get_page_snapshot`：读组件根；`dive_into_component`：读子组件 | `{ limit?, cursor?, ... }`；后者加 `componentId` | `{ components, ... }` 或 `{ children, ... }`，含截断与续读信息 |
| `search_components`：找组件 | `{ text?, hasState?, hasOperations?, ... }` | `{ components, truncated, ... }` |
| `get_component_exploration`：读构成或摘要 | `{ kind: 'inventory', ... }` 或 `{ kind: 'summary', componentId }` | 组件与位置，或简要状态／事件信息 |
| `get_component_at_point`：按页面位置找组件 | `{ x, y }` | `{ componentId, ... }`，未命中为 null |
| `get_component_summary / get_component_source / get_component_state`：检查选定组件 | `{ componentId }` | 组件信息／源码位置／`{ status, snapshot, ... }`；源码位置不是文件全文 |
| `get_review_issue_capture_plan`：了解准备采集什么 | `{ selection, includeScreenshot?, ... }` | `{ status, plan: { lanes, ... }, ... }`；lanes 是各类资料的准备情况 |
| `create_review_issue`：保存现场评论 | `{ clientMutationId, selection, annotation: { content, severity }, includeScreenshot?, referenceImages?, ... }` | `{ status, issue, ... }`；severity 为 bug、suggestion、question |
| `get_issues`：列出原会话意见 | `{ componentId?, status?, cursor?, limit?, ... }` | `{ issues, nextCursor?, truncated, ... }` |
| `get_issue_trace / get_review_context`：读已存现场 | `{ issueId, ... }` | 原 Issue 与事件，或可读上下文及缺口 |
| `get_issue_screenshot / get_issue_reference_image`：读取原图片 | `{ issueId, referenceId, ... }`；参考图另带 `expectedRevision` | 图片字节、尺寸、原范围，或不可读原因 |
| `run_component_audit / run_page_audit`：发起检查 | `{ requestId, explicit: true, ... }`；组件检查加 `componentId` | `{ status, run, limitations, ... }` |
| `get_audit_run / promote_issue`：读检查／把发现转为 Issue | `{ runId, ... }`／`{ requestId, runId, findingId, ... }` | 原发现项／创建或复用的 Issue |
| `get_component_box / capture_visual_context`：读位置和视觉资料 | `{ componentId, ... }` | 边界、视口、可选样式与来源；不等于位图截图 |
| `get_computed_style / get_style_attribution`：读 CSS 与来源归因 | `{ componentId, properties?, ... }` | 计算值、来源、来源冲突或未解析信息 |
| `create_visual_snapshot / compare_visual_snapshot`：保存／比较视觉快照 | `{ target, ... }`／`{ beforeSnapshotId, afterSnapshotId, ... }` | 原快照／变化信息，或不可比原因 |
| `get_component_operations`：发现组件声明的操作 | `{ componentId }` | `{ revision, operations: [{ id, name, parameters, safety, ... }], ... }` |
| `invoke_component_operation`：执行选定操作 | `{ componentId, operationId, discoveryRevision, args, confirmed, ... }` | `{ status, value?, trace, ... }`；操作可能影响状态、网络或业务数据 |
| `resolve_issue`：处理或重开检查记录 | `{ issueId, expectedRevision, clientMutationId, action: 'resolve' / 'reopen', ... }` | 新 Issue 或冲突；不改变 Feedback 处理阶段 |

图片资料分开表达：现场截图返回 `{ referenceId, base64, width, height, capturedAt, sampling?, ... }`；参考图主要为 `{ id, name, role: 'user-reference', mediaType, base64, ... }`。`sampling` 说明实际截到了组件的哪一部分。

### 6.3 Feedback、历史与讨论 HTTP

以下路由均为 `POST /browser/v1/<路径>`。连接 session 的 body 为 `{}`，其他请求形如 `{ instanceId, input, ... }`。多项目部署还带固定项目路径前缀，由宿主处理。

| 路径／意图 | `input` 主要字段 | 结果要点 |
| --- | --- | --- |
| `session`：确认反馈范围 | 无 | 项目、作者、来源和服务实例 |
| `preview`：预览普通网页捕获 | `{ captureId, resourceHint, target, evidence, gaps, ... }` | 资源匹配结果与缺口；resourceHint 是原网页的名称／地址线索 |
| `stage / stage-state`：暂存或核对图片 | `{ stageKey, base64, mediaType, ... }`／原 stageKey | 附件状态；附件上传成功不等于意见保存成功 |
| `submit`：提交普通网页反馈 | `{ clientMutationId, graph, body: { text, ... }, stages, acceptedGaps, ... }` | committed、rejected 或 unknown；graph 是原捕获资料，stages 是附件回执 |
| `receipt`：核对原提交 | `{ operation, projectId, actorId, clientMutationId, ... }` | 原回执或未能确认的原因 |
| `inspection-sessions / inspection-issues`：读持久历史 | `{ cursor?, limit?, ... }`；读意见另带 `retainedSessionId` | 已保存会话／原意见摘要和续读信息，不要求 Runtime 在线 |
| `inspection-trace / inspection-screenshot`：读原现场或图片 | `{ retainedSessionId, issueId, expectedRevision?, ... }`；图片必需 revision 和 `referenceId` | 原记录、事件或原图及缺口 |
| `comments/query`：读反馈意见或讨论 | `{ operation: 'list' / 'annotation' / 'context' / 'thread', input: { ... } }` | 意见列表、单条意见、原证据上下文或 Thread |
| `comments/command`：回复或推进处理 | `{ operation: 'appendMessage' / 'transitionAnnotation', input: { ... } }` | 已确认结果、拒绝或未知 |
| `comments/receipt`：核对原回复／处理 | 原命令身份 `{ operation, clientMutationId, ... }` | 原回执，不再次执行 |
| `comments/lookup`：查 Issue 的对应讨论 | `{ retainedSessionId, issueId, ... }` | 已有关联的 Annotation 与版本，或尚未建立关联 |
| `comments/prepare / comments/execute / comments/recover`：从现场记录继续协作 | 原记录与正文／原预览确认／原操作引用 | 准备、建立或核对同一 Feedback 关系 |
| `evidence`：读取反馈原证据 | `{ basis: { annotationId, version, targetRevisionId }, ref: { evidenceId, revisionId }, ... }` | 原证据内容或图片字节，以及不可读原因 |

几种常用操作的主要输入：

```text
列出意见：{ filter: { workflow?, ... }, pageSize, page?: { snapshotId, cursor }, ... }
读取讨论：{ threadId }
追加回复：{ threadId, text, kind: 'comment', expectedVersion, clientMutationId, ... }
推进处理：{ annotationId, action, expectedVersion, clientMutationId, ... }
准备协作：{ reference, observation: { retainedSessionId, issueId, expectedRevision }, body, ... }
确认协作：{ reference, digest, acceptGaps, ... }
核对协作：{ reference }
```

`expectedVersion / expectedRevision` 是用户依据的原版本，用来发现并发变化。`clientMutationId / reference` 标识同一次写入意图。`digest` 确认的是原预览内容，`acceptGaps` 表示用户了解资料缺口。读取原证据需要记录和证据的准确版本，不用当前内容覆盖历史。

## 7. 设计必须能表达的状态与边界

| 情况 | 应表达的业务含义 |
| --- | --- |
| 服务可用但无 Runtime | 普通反馈与项目历史仍有价值；深度组件检查不可用 |
| 能力准备中／不支持 | 区别于“读取成功但没有数据”，保留其他可用任务 |
| 读取为空、部分、截断或失败 | 分别说明；已经加载的一页不等于全部项目数据 |
| 页面刷新或目标消失 | 原现场操作需要重新确认；历史记录与原草稿有独立归属 |
| 截图缺失或只截到一部分 | 不否认已保存的意见，不将部分图片称为整个组件／长页面 |
| 提交已确认／明确拒绝／结果未知 | 未知时保留原请求并核对，不自动换 ID 重发；停止等待不等于撤销远端动作 |
| 版本冲突 | 已有其他修改，先读新版本，再由用户决定下一步 |
| 历史对象无法在当前页面定位 | 仍然可以阅读原记录；不能按重名或相似位置猜测关联 |

处理状态有两个独立维度：

- **Inspection Issue**：待处理／已处理，即 `open / resolved`，可以明确重开。
- **Feedback Annotation**：草稿、已提交、处理中、待验证、已解决、重新打开、归档。现有普通处理动作包括提交、开始处理、处理成功／失败、归档；“处理成功”进入待验证，不等于人已验证通过。

还需要保留以下能力边界：

- 图片、具名状态与检查依赖实际采集能力；有证据引用不保证原图片仍可读取。参考图当前支持 PNG／JPEG／WebP、最多 4 张，实际大小受通道约束。
- 组件操作、深度视觉分析、Inspection 状态变更有公共接口，但并非都已有插件调用适配。Inspection 参考图的完整历史读取也需要补充对应 Browser 接口。
- 普通评论 HTTP 没有人类验证命令；设计若纳入正式验证，需要独立能力接入。
- 列表有分页和查询快照；当前反馈查询未提供任意全文搜索或自由排序。检查结果与视觉快照也不保证无限保留。
- 复制准确引用可以帮助协作，但不代表 Agent 已收到或执行；原网页可被检查也不代表可以随意执行其业务操作。

## 8. 设计交付的判断标准

方案应能让用户顺畅完成：普通网页提意见；探索并检查组件；附现场与参考图片保存评论；刷新后阅读历史；查看和追加回复；理解处理阶段；在需要时运行检查或比较变化。

请围绕这些任务重新组织功能和视觉表达，并覆盖能力不可用、资料不完整、目标失效、并发冲突、提交未知等关键状态。业务流程图与接口分组都不规定最终界面结构。需要的新能力可直接写明用户意图及缺少的主要输入／结果，无需为省略字段补出完整协议。
