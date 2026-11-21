# 项目与反馈：领域对象及状态评审

结论：核心领域划分成立，跨边界的状态保证还没有自洽。`Conversation` 拥有有序成员，`Annotation` 拥有处理状态，`Response` 拥有自己的材料，`Context` 表示冻结现场，`Submission` 表示一次请求及其效果。会话进度由成员派生，运行会话不充当反馈身份，令牌与 Native 票据也有独立准入。应保留这些边界。优先修复请求身份和状态提交两个问题；增加类或重排目录不会修复它们。

范围：按当前源码检查 Vite 默认项目、独立 Node/Worker 项目、Page 提交、Workbench 读取/回复/审查、源码版本关闭、回执恢复和 Native 准入。用两个临时数据实例验证 P1 场景；其余为源码判断。未做逐行审计、完整故障注入、线上部署或旧数据迁移。本文只做评审，不改变产品代码。

```mermaid
flowchart LR
    P[Project: 资源与生命周期边界] --> W[项目工作区: 绑定仓库与能力]
    T[凭据] --> G[项目访问授权: 主体与用途]
    G --> W
    W --> C[Conversation: 有序成员]
    C --> A[Annotation: 可独立处理]
    A --> R[Response: 回复或处理证据]
    A --> M[Resource / Context: 原始材料与冻结现场]
    R --> M
    W --> O[Operation Receipt: 原请求及逐步效果]
    W --> N[Native Inspection: 可选子能力]
```

图表示建议稳定下来的责任边界。当前代码没有一个唯一的项目工作区对象，且回执责任分散在两条服务器链路。

## 已确认的高优先级问题

### P1 · 同一个请求 ID 有两套唯一性规则，已有回执会被遮住

普通创建、状态修改和处理报告的 [HTTP Journal](../../packages/api/src/feedback-service/journal.ts#L7)以 `(serverId, spaceId, requestId)` 定位；[批量提交与回复](../../packages/api/src/feedback-service/conversations.ts#L49)的原生键额外包含 `actorId`。[统一 lookup](../../packages/api/src/feedback-service/provider.ts#L262)先查 HTTP Journal，命中其他主体时立即返回 `unknown`，不会查同一主体的原生回执。反向冲突检查只查询当前主体的原生键，故无法守住项目内唯一性。[材料发布](../../packages/api/src/feedback-service/materials.ts)也独立认领 HTTP Journal。

**实测：** 同一项目内，`submit` 主体批量提交 ID `R`，核对得到 `found`；`manage` 主体用 `R` 普通创建，得到 `saved`；原 `submit` 主体再次核对变为 `unknown: Original request is not admitted`。两个写入仍存在。这不是服务不可用，而是查找顺序改变了已经存在的结果。

**建议：** 按当前公开方案保留项目内唯一性。由同一个 `FeedbackRequestLedger` 以 `(serverId, projectId, requestId)` 排他认领，冻结主体、操作、输入和执行计划，所有可恢复写入统一通过它。若底层批次另存逐步效果，顶层回执只保存指向该计划的稳定引用，不能再独立决定公开请求是否存在。验收覆盖两种操作先后、两个角色、进程中断和重启。

### P1 · 审查基准没跟到最终状态写入

[处理服务](../../packages/feedback/src/services/decisions/service.ts#L32)比较原基准、写处理记录、再比较，然后只把地址和目标状态交给 `setStatus`。[记录服务](../../packages/feedback/src/services/records.ts#L32)重读当下记录，把本次读出的临时修订作为自己的预期修订，再向[写入端口](../../packages/feedback/src/model/model/ports.ts#L20)提交无条件的字段更新；最初审查的基准已丢失。[按构建关闭](../../packages/api/src/feedback-service/build-feedback.ts#L87)也经过相同边界。单个进程或 Worker 队列内的其他应用写入有现有串行保护；这不覆盖外部文件编辑或另一个写入者。

**实测：** 在临时文件项目里，通过现成的准入钩子，在第二次基准比较通过、状态写入开始前，从文件侧替换正文。原基准仍是旧正文，处理报告却返回 `ok: true`，记录和状态两步都是 `saved`，新正文以 `addressed` 保存。

**建议：** 由 `Annotation` 或其仓库提供带预期版本的处理命令。把被审查的版本/指纹交给最终写入；数据库在同一条件更新或事务中检查。文件后端若无法与外部编辑器保证原子比较写，就把单 writer 前提写进契约，并在检测到变化时保留处理记录、返回状态未改的部分结果。不要给各宿主承诺高于实际存储能力的保证。

## 其他需要收敛的边界

| 优先级 | 观察到的问题 | 责任调整 |
| --- | --- | --- |
| P2 | **部分执行的原事实在投影层丢失。** 原生普通回复已保留逐步效果，[便携回复投影](../../packages/api/src/feedback-service/conversations.ts#L100)只映射成功，其余统统变成 `unknown`；lookup 又调用同一个投影。[Workbench 的批量关闭](../../workbench/src/product/application/source-build-closure.tsx#L30)遇到 `partial` 即清除本地原请求，即使 `unconfirmed > 0`。相反，[Page 的发送槽](../../packages/page/src/service-feedback/controller.ts#L102)只有 `saved/failed` 能确认退出，无法将查不清或部分完成的原请求安全归档并释放编辑槽。 | 分开记录 `OperationEffect`、对结果的了解、是否仍需核对、是否占用编辑槽。回复 lookup 保留已知步骤；仍有未知效果的关闭请求保留原材料。允许把请求停放到恢复列表，禁止重派原输入，但允许创建另一份独立草稿。 |
| P2 | **单个操作被拒绝会撤销整个连接。** [SDK](../../packages/api/src/feedback-service/client.ts#L94)把全部 `401/403/409` 交给 `onAccessError`；[Workbench](../../workbench/src/product/application/admission-controller.ts#L51)因此清掉 admission、取消请求并可能重置深链接，[Page](../../packages/page/src/service-feedback/local/index.ts#L110)也撤销连接。举例：[一个会话地址不再获准](../../packages/api/src/feedback-service/provider.ts#L174)会返回 403，这并不说明项目凭据已失效；观察能力拒绝也不等于项目读取撤回。 | 错误合同区分 `connection-invalid`、`operation-denied`、`object-unavailable`、`basis-changed`。只有身份/项目准入失效撤销连接，其他错误保留选中项目和原位置，由对应业务区展示。电子令牌轮换、操作拒绝、切换后迟到响应各测一条。 |
| P2 | **「关闭」有两套分类。** [构建关闭](../../packages/api/src/feedback-service/build-feedback.ts#L102)写 `closed`，领域[进度分类](../../packages/feedback/src/model/model/validation.ts#L22)把它归入 `unclassified`；[Workbench](../../workbench/src/product/application/feedback.tsx#L70)从成员重算 `closed`，再从 `unclassified` 减掉。由此 SDK 原生进度与 Workbench 显示不同。[处理动作](../../packages/feedback/src/model/model/decisions/validation.ts#L80)没有 `closed → reopen`，详情实际上通过[通用状态下拉框](../../workbench/src/product/application/feedback-controls.tsx#L19)恢复。 | 明确定义 `closed` 为「无需验证的关闭」、`resolved` 为「解决状态」，验证是否发生看独立、适用的验证记录。双方共用分类、允许动作和重新打开语义。原始外部状态单独保留；通用状态设置不应冒充有证据的处理动作。 |
| P2 | **项目生命周期与子能力状态没有明确主从。** [托管清单](../../packages/api/src/service/project-configuration.ts#L14)与[原生项目仓库](../../packages/api/src/inspection/server/application/project-service.ts#L56)都拥有 `active/disabled` 和允许来源。Node 组装时会检查原生项目；运行中 Feedback 的令牌只读清单，Native 则检查自己的项目。源码允许原生停用后 Feedback 保持可用，而重启时同一个原生停用状态会[阻断整个宿主启动](../../packages/api/src/hosted/managed.mjs#L47)。 | 项目清单拥有平台启停；Native 拥有子能力授权和运行状态。项目停用应关闭所有子能力；仅 Native 停用应撤回相应能力，Feedback 保持同一规则，重启前后相同。若产品要把两者绑定，必须由单一项目生命周期 owner 协调，避免只在启动时生效。 |
| P2 | **Context 归属由不同入口各自判断。** [独立 Context 路由](../../packages/api/src/context/project-resources.ts)在写入时记录项目与主体，随后按角色读；[Feedback 关联](../../packages/api/src/feedback-service/contexts.ts)另用拼接出的 actor ID 识别 submit 角色；[Native RPC](../../packages/api/src/sdk/host.ts#L41)从原始 Context owner 导入，没走同一归属适配；[便携 Context 目录与读取](../../packages/api/src/feedback-service/provider.ts#L148)直接用项目仓库。由此同一个 Native Context 可以被项目目录读出，却不符合 managed Feedback 的关联检查。这里不是已证实的跨项目泄漏，问题在同项目有多套材料身份规则。 | 统一 `ProjectResourceRef` 和 Context owner 的导入、读取、关联规则。用结构化 grant 传项目、主体、权限用途，不从字符串反推角色；Native 资源要么走同一资源入口，要么显式转换并保留原证据。 |

独立部署用一个项目角色令牌作为一个服务主体，是已选首版范围。共享令牌能代表一组调用者，不能追溯到具体个人；令牌轮换时保留同一主体 ID 是正确做法。拿到成员审计需求时，需要加入 `Principal` 与 `ProjectGrant`，不能给当前 role 字符串补显示名就声称具有个人审计。

## 推荐的状态归属与验收顺序

| 对象 | 应拥有的状态 | 不应一并改变的状态 |
| --- | --- | --- |
| Project / ProjectScope | 配置启停；可用子能力；当前项目及存储选择 | 单个运行会话、反馈条目或请求是否成功 |
| ProjectConnection | `disconnected → connecting → admitted → invalidated`；切换时取消旧代请求 | 只因一个资源不可读而清除项目、原链接或原请求 |
| Conversation / Annotation | 前者维护有序成员和派生进度；后者保存当前处理状态和修订 | 审查证据、请求回执和 UI 是否已阅读的状态 |
| HandlingRecord | 对哪一版、观察了哪些证据、表达何种结论 | 保证状态已经提交；由条件写和回执分别证明 |
| OperationReceipt | 独占认领、逐步效果、最初主体和冻结输入、发送结果未知时的只读核对 | 当前页面选择或编辑槽是否可用 |
| Draft / Workspace UI | 本地可编辑内容、选中项目、已停放的原请求和当前展示 | 原始服务器事实、授权及重新执行权限 |

先修 P1 并将两个可复现用例纳入回归，再收归同一回执契约和操作级错误分类。随后统一 `closed` 动作、项目与 Native 状态、Context 归属。每项验收针对同一条边界：主体切换不能遮住旧回执，旧基准不能更新新正文，部分结果不能丢掉未确认效果，资源拒绝不能让已准入项目失效，重启不能改变启停语义。保留现有分项目存储、原生票据校验和取消旧查询机制，不需要整体重写。

## v5 实施与验收

项目请求账本独占公开请求 ID，保存原主体、操作、规范化输入和原生执行引用。批量提交与回复的逐步效果仍由原生执行记录提供。二进制材料发布使用同一个项目 ID 空间；大型 JSON 原输入由 Cloudflare 私有 R2 保留。处理和关闭的最终状态写入核对单条逻辑记录的原基准；文件写入序列不与任意外部编辑器共享锁。

- [文件和 SQLite 的跨操作、跨主体、重启和丢失响应](../../packages/api/test/feedback-conversations.test.mjs)
- [处理报告最后一次比较后的并发正文修改](../../packages/api/test/feedback-handling.test.mjs)与[逐条构建关闭](../../packages/api/test/source-build-feedback.test.mjs)
- [Wrangler 本地 D1/R2 的条件更新](../../packages/feedback/test/storage/cloudflare.test.mjs)与[Worker 重启、大原输入和近上限附件](../../deploy/cloudflare/e2e.test.mjs)
- [Page 停放、跨项目恢复、读取被拒和令牌失效](../../packages/page/test/parked-feedback.browser.mjs)与[Workbench 项目切换和迟到响应](../../workbench/test/project-switch.browser.mjs)

项目 URL 保留；独立服务、嵌入服务和客户端使用同一 v5 协议，从新数据实例启用。启动不清理旧实例，不迁移或双读旧回执。
