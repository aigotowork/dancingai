---
schema: "document"
description: "CLI 来源场景：可预览导入、可核对导出与离线恢复。"
---

# CLI 来源场景：可预览导入、可核对导出与离线恢复

> 原场景设计：以下用户场景、候选调用、阶段决定和 fixtures 保留原时点。当前能力与明确限制见[本场景 README](../README.md)，精确共享接口见 [Capture public entry](../../src/index.ts)；业务实例与恢复见[应用装配](../../../feedback/application/.docs/.archive/composition.md)。原签名、主控和“未实现”不覆盖现行公开声明，也不授予新的执行。

本页保留早期场景推导。当前固定导出/离线核验的有界方案与公共读取调用以 [Packet 导出规划](../../../../.docs/maintenance.md) 为准；C01/C02 与最终双后端验收保持关闭，旧占位 API/queue/重试文字不构成新授权或已实现能力。

- 范围：CLI 场景设计；不是已实现命令、SDK 声明或服务承诺。
- 当前状态、责任人、公共议题与验证证据以[场景任务](../.controller/scenario.md)为准。
- 公共边界：[Sources interface](../../.controller/interface-design.md)、[场景派发](../../.controller/scenario-dispatch-plan.md)、[根架构](../../../../v1/icomment/.docs/designs/phase-0-architecture.md)。方法名依据[概念 Source Adapter](../../../../v1/icomment/.docs/designs/annotation-context-and-contracts.md#7-来源-profile-与定位策略)及[Client 候选](../../../../v1/icomment/.docs/designs/annotation-integration-plan.md#3-client-设计让使用方只理解项目动作)；领域映射对照 [Core 当前候选](../../../feedback/core/src/types.ts)，不复制类型定义。
- 复现材料：[fixture 草案与取舍](../.sketches/cli-fixtures.md)、[fixture 数据](../.sketches/cli-fixtures.json)。示例中的 ID、命令参数、格式版本与限额是本场景提案，尚未发布为公共契约。
- 根约束采用[议题决定 D-001–D-006](../../../../v1/icomment/.docs/designs/phase-0-interface-issues.md)：缺失证据/版本、固定 Packet、定位与验收分离、公开领域声明、能力值归属和无副作用捕获。后文是 CLI 消费验证，不是这些决定的第二份契约。

## 1. 用户任务与责任边界

用户要把已有意见批量导入明确的项目，先知道哪些记录会创建、复用、缺证据或被拒绝；中断后能够安全继续；把固定的一批意见、原始上下文和附件带到没有 daemon 的机器审阅。

| 所有者 | 输入与输出 | 边界 |
| --- | --- | --- |
| CLI 宿主 | argv/stdin/本地目录、预览报告、逐项回执、离线计划、JSON/Markdown/附件导出 | 负责解析、资源限制、用户选择、路径约束、输出和未确认命令恢复；不持有第二套项目数据库 |
| Sources adapter | 导入记录及已读取的证据事实 → capture；历史目标 → resolve/open | 负责来源映射、selector/evidence、能力与 gap；不把捕获当作 Annotation 已持久化 |
| Clients / 应用组合 | ProjectClient 的项目校验、来源连接、保存草稿、固定 Packet 读取 | 分配/验证领域 ID、资源身份、事务、幂等与并发由公共应用契约承担；缺少入口时提议题，不直连 Repository |
| Core / Storage | Core 校验不变量；应用通过公开端口保存元数据/证据 | CLI 不读私有 SQLite、blob 路径或缓存来绕过缺失的公开能力 |

首个可实现范围建议是版本化原生 JSON bundle、文本快照和正文 Markdown。W3C Annotation、GitHub 导出及独立 Markdown 是后续 parser 输入，不是另一套领域类型；未支持的格式拒绝并保留原文件。仅有自由 Markdown 而没有项目/资源/目标映射时不能猜测目标。`import` 默认创建 draft；不是完整灾难恢复，不重放外部 `resolved`/`submitted` 状态、成员身份或权限。导入者作为实际 actor，原作者/外部状态作为来源证据保留。

## 2. 正常流程：先预览，再逐项保存

以下命令只表达使用方要求，参数名待 CLI 实现阶段确认：

```sh
icomment import ./review-bundle --project project-fixture-a --dry-run --report ./plan.json
icomment import ./review-bundle --project project-fixture-a --apply-plan ./plan.json
icomment export --project project-fixture-a --packet packet-fixture-1 --output ./review-export
icomment inspect ./review-export --offline
```

```mermaid
sequenceDiagram
    actor U as 用户
    participant H as CLI 宿主
    participant S as Source adapter
    participant C as ProjectClient / 应用
    U->>H: import --dry-run（bundle、项目、映射）
    H->>H: 校验 schema、重复外部 ID、附件摘要、输入限额
    H->>S: profile()；capture(候选来源请求)
    S-->>H: 目标、版本、证据事实与 gap（尚未保存）
    H->>C: getProject / 只读核对资源与外部 ID 映射（缺口）
    H-->>U: 逐项 create/reuse/warning/reject；零领域写入
    U->>H: apply-plan（明确接受范围和警告）
    H->>H: 重验输入摘要；落盘不可变操作与 mutation ID
    H->>C: 重新校验项目/连接；registerSource（如需要）
    loop 按记录逐项执行
        H->>C: 建立资源/版本与证据引用（公共编排缺口）
        H->>C: saveDraft(候选输入 + 稳定 mutation ID)
        C-->>H: 确认回执 / 可解释错误
        H->>H: 记录回执后显示 saved 或 reused
    end
    H-->>U: 汇总 + 外部 ID → 领域 ID 对照 + 剩余项
```

预览必须列出项目和来源映射、每个外部 record ID、目标 label、原始修订、目标转换损失、附件总数/字节数、摘要验证、重复/冲突记录以及 gap 的补救方式。不能从 cwd、路径或同名项目推定项目 ID。在线核对失败时可完成本地预览，但显示“仅本地检查；项目状态、重复记录及当前权限尚未核对”，不能显示“可以安全提交”。预览只写用户请求的报告，不注册来源、不上传附件、不预留业务 ID、不保存草稿、不修改现有离线队列。

apply 重验 bundle 字节摘要、映射版本、目标项目、选择集合和附件摘要；不同则拒绝旧计划并要求重新预览。服务端版本可能在 dry-run 后变化，apply 仍须重新校验；报告不是事务锁。默认只在所有选中项可应用且警告已接受时发送；`--allow-partial` 仅允许跳过已列出的拒绝项，不隐式接受缺证据。缺证据接受与 partial 选择分别记录。非 TTY 必须通过参数/计划给出这些选择，不能阻塞等交互。

批次不承诺全局事务。每条记录以“资源/版本绑定 + Target + body + Evidence 元数据/引用”形成一个应用逻辑提交；其原子性与失败补偿由 Clients/应用/Storage 明确。附件分阶段上传时，未绑定字节不能被报告为已保存证据。已确认的其他记录不会因后续失败自动回滚。默认按 manifest 顺序串行发送，避免在未知结果之后继续制造更多未知项。

## 3. 失败与离线流程

```mermaid
flowchart TD
    I[本地预览] --> V{schema / digest / 映射可接受?}
    V -->|否| B[记录 reject；不调用写接口]
    V -->|是| P[固定计划与逐项 mutation ID]
    P --> N{应用可达?}
    N -->|否且显式 queue| Q[queued：尚未提交；保留输入和附件]
    N -->|是| W[逐项发送]
    W --> A{收到确认?}
    A -->|是| D[saved / reused；持久化回执]
    A -->|未确认| X[unknown：可能已保存；停止后续发送]
    Q --> R[resume：核对项目、计划与原始字节]
    X --> R
    R --> K[查询原结果或相同 key/payload 重放]
    K --> D
    K -->|冲突 / 不支持| B
```

用户可见例子：“记录 issue:101 的提交结果尚未确认，可能已保存；其余 1 条仍在本地等待。请用原计划恢复，不要重新创建导入。”附件缺失例子：“意见正文可读取，但 doc:43 的完整历史原文没有随包提供；本次不会联网补抓。接受缺口后保存为不完整上下文。”摘要不匹配是损坏，不是普通缺失警告；损坏附件所属项必须 reject，不能用 `--accept-gaps` 绕过。

下表是 CLI 操作状态，独立于 Annotation.workflow、locationStatus、Revision.availability 和 Evidence.completeness，不新增领域状态：

| 当前状态 + 事件 | 下一状态 / 行为 | 对用户保证 |
| --- | --- | --- |
| preview + 输入或兼容性错误 | rejected；不给应用提交 | 没有领域写入 |
| planned + 明确 queue 且离线 | queued；固定输入/字节及操作 ID | 只在本地保留，不显示 saved |
| queued + 项目复核成功 | sending | 未确认前不计算为成功 |
| sending + 确认成功 | confirmed；保存远端返回 ID/版本 | 重放/新建分类以应用回执为准 |
| sending + 超时、断线、取消 | unknown；停止后续发送 | 不推定失败或回滚 |
| unknown + 相同请求重放成功 | confirmed；复用原结果 | 不生成第二条意见 |
| sending + 确定性冲突/校验失败 | rejected；保留原因 | 不换 key 强行重试；用户修正后生成新计划 |
| 进程重启 + journal 不完整/摘要变化 | 暂停恢复；报告损坏 | 不丢弃旧 key 后重新发送 |

首次写入前固定 journal，收到确认后再固定回执；崩溃在两者之间时按 unknown 处理。journal 持有版本、项目、来源命名空间、原始记录 ID、plan/input/payload 摘要、已分配的 mutation ID、附件清单和回执引用。它是本地传输恢复资料，不是领域事实；CLI 不以自写 ledger 代替服务端唯一性保证。同一 journal 只允许一个本地恢复进程；不同机器同时导入由应用端原子幂等约束决定。

离线可 inspect 已导出 bundle、解析/预览、明确 queue；不能凭缓存创建项目、确认来源仍有效或宣称完成远程导出。恢复前重查项目范围和连接状态，已撤销来源停止提交。取消只停止等待/后续请求，不撤销可能完成的写入；保留已确认及 unknown 项。CLI 的 cancelled/queued 不更改批注 workflow。

## 4. 公共 Source SDK 候选调用

以下是公开方法名的消费示例，不是可运行 TypeScript；没有发布的 payload 以具名参数占位。`captureInput`、`resolveRequest`、`saveDraftInput`、各结果的判别字段和组合器等待 Sources/Clients 发布。依根 D-006，`captureInput` 仅携带宿主选区/context，不带 annotation/thread/body/mutation ID；N1 的附件原文、quote/位置、资源/修订外部提示映射到它。正文与实际 actor 保留在 CLI 的待提交意图中，由 Client/应用接收；Core 的完整 ID 写入输入不是 dry-run 来源请求（[CLI-01](../.controller/scenario.md#public-gaps)）。

```ts
// N1：宿主已读取本地字节、验证 schema/digest 并取得明确映射。
const profile = await adapter.profile();
const captureResult = await adapter.capture(captureInput);
// captureResult 的事实与 gap → 本地预览；dry-run 到此停止，零应用写入。

// 用户应用原计划；应用负责 ID/Resource/Revision/证据绑定。
const projectResult = await projectClient.getProject(projectId);
// 若缺连接，由 registerSource(registerSourceInput) 建立，注册自身也须幂等。
// 只有非 blocking capture、已接受的 gaps、成功项目核对才会进入下一步。
const saveResult = await projectClient.saveDraft({ ...saveDraftInput, clientMutationId });
// saveResult.ok === false：按公开 error.code/retryable 分类；不得标记 saved。

// 历史定位/打开：显式请求 N1 中带入的 revision，不隐式解析当前工作目录。
const resolution = await adapter.resolve(resolveRequest);
if (resolution.status === "exact") {
  const handle = await adapter.open(capturedTarget, capturedRevision);
  // 句柄释放、非交互打开结果与失败形状未定；使用者不能猜测其字段。
}

// 导出只消费固定 Packet；cursor 和 schema 由 Clients 提供。
const page = await projectClient.readPacket(packetId, readPacketInput);
// 逐页读取必须保持同一 packetId/snapshot；附件 bytes 的公共读取入口尚缺。
```

`adapter.capture` 的无项目持久化副作用已由根 D-006 决定；`ProjectClient.capture` 与 `saveDraft` 的最终组合由 Sources/Clients 发布，不能在 CLI 中未经定义地连续调用两次 capture 造成双写。来源运行时对象留在宿主，Client 仅接收来源无关数据，不反向导入 Sources（D-005）。`ResolveRequest` 必须能携带原 Target、请求 Revision 和本地可读证据，实际字段由 Sources 定义。CLI 仅在已核对唯一 exact 位置后请求 open；candidate/ambiguous 时输出候选及原因，不选择第一项。人工选择需要可标识的候选及新增 Resolution，当前 `matches` 分组/选择问题沿用父任务 S-03 / 根 I-003。

open 默认输出可审查的位置或快照片段；无 TTY/编辑器时不启动程序。启动外部 viewer 需要显式选项和可用宿主能力，不能把 URL、附件文本或 `sourceRef` 当作 shell 命令。历史包可读取不等于当前源码可打开。open 失败不回写原 Target/Evidence，也不把已保存批注改为 resolved。

失败 F1 的公开调用轨迹：`profile → capture(F1-A)` 得到完整捕获；`capture(F1-B)` 得到可继续的缺口；F1-C 在摘要检查即 reject。用户明确接受 partial/gaps 后 `saveDraft(A, key-A)` 服务端完成但回执丢失；连接恢复后以**相同 payload、key-A**重放得到原 A，再提交 `saveDraft(B, key-B)`。不调用 `submitReview`，不因导入成功自动提交。没有应用幂等重放保证时停在 unknown，不自行生成新的 key。

## 5. 能力声明与领域映射

候选值例子引用 Core 的可序列化 `SourceProfile`，Sources 拥有引用它的运行时 descriptor/探测（根 D-005），不创建第二份类型。首批 CLI profile 仅声明原生文本/整资源输入；其余格式必须有实际 mapper 后再增加：

```json
{
  "sourceType": "cli.bundle",
  "version": "0.1-design",
  "targetKinds": ["whole-resource", "text"],
  "selectorTypes": ["text-quote", "text-position", "line-range", "path"],
  "evidenceKinds": ["inline-text", "blob", "structured", "external"],
  "canResolve": true,
  "canCaptureFullRevision": false,
  "limits": { "maxInlineBytes": 262144, "maxAttachmentBytes": 16777216 }
}
```

`canResolve: true` 仅表示可解析包内可读文本，不能代表在线网页/编辑器可用。`canCaptureFullRevision: false` 是对任意导入目标的保守声明；导入实际携带完整快照时仍记录 complete evidence。需 Sources 明确该布尔值是“某类输入有能力”还是“对该 profile 的所有输入保证”；不能让调用方据此丢弃 N1 的完整快照。完整性由每个实际结果决定。`SourceContext.capabilities` / `Target.sourceCapabilities` 的规范词表尚未发布；使用父模块将来公布的实际能力字符串，不臆造公共 token。batch、dry-run、离线 queue 和 export 是宿主功能，不能塞入 selector 列表。`SourceProfile` 当前无 open/headless 能力字段，调用方必须能探测或接收可解释的 unsupported。

| 输入事实 | 映射 | 不可越过的限制 |
| --- | --- | --- |
| project mapping、provider/外部集合身份 | ProjectId 与 SourceConnection.externalIdentity | externalIdentity 标识来源连接，不是每条意见 ID；不以路径/URL/摘要当领域 ID |
| 原始 `externalRecordId`、资源外部键 | 保留来源溯源证据；应用维护 project + 来源命名空间 + record ID → annotation ID 的唯一绑定；Resource aliases 保留路径 | 唯一绑定公开入口缺失；普通 Evidence 中的字符串不能承担事务去重 |
| N1 原始完整文本附件及不可变摘要 | Snapshot Revision.identity 指向对应 EvidenceRef；availability=available；原来源时间及外部版本保留 | 不能因导入时间较新就声称是当前文件；领域 ID 由公共应用策略分配 |
| 明确 workspace/路径及真实文件快照 | 可使用 FileRevision，dirtyState 只来自可靠记录，否则 unknown | CLI 磁盘读取不等于未保存编辑器 buffer；不冒充 clean |
| 提供 commit、仓库、路径和 side 的历史 Git 数据 | GitRevision 与 path/diff-hunk/line-range selector 的候选映射 | 当前文本 profile 不声明 diff；无 commit/side 就不能伪造 Git 历史，缺失侧不能补当前内容 |
| F1-B 只有外部版本 ID、quote 和历史 URL | OtherRevision(provider + externalId + 来源 attributes)，availability=partial，Revision.gaps 明列缺原文（D-001）；原 URL 留在 provenance | 没有 snapshot bytes 不构造可读 SnapshotRevision；不自动抓取 URL |
| quote、原文位置、上下文及行号 | 一个 text Target 的互补 text-quote/text-position/line-range/path selectors | 位置必须相对声明的 revision；fixture 使用 0-based、end-exclusive 的 UTF-16 offset；line/column 用 1-based 并明确 end-exclusive 转换。公共终点约定须 Sources 确认，未知单位不猜测 |
| 不认识的导入 selector | 保存原始结构作为 provenance；可用已有 custom provider/version 方案需 Sources 批准 | 不通过把 target 改成 whole-resource 隐藏精度丢失；无可表达主目标时 blocking reject |
| 完整选中文本、完整原文、原始来源记录 | primary inline-text；context snapshot；environment structured provenance，逐项 completeness | complete 只说明该份证据内容完整，不保证整个 Revision 可重建；F1-B quote complete 而上下文 missing 合法 |
| 捕获时缺失附件 | Evidence.completeness=missing + gap，**不提供 content/digest**（D-001）；原链接只保留在独立 provenance | 不伪造 blobRef/字节数/摘要；missing 字节不能输出为空文件后标 complete |
| 真实保存过、后来读取失败的附件 | 保持原 Evidence 的 completeness/digest；读取结果/Packet/导出清单另记不可用 | 不把历史 complete 改成 missing；这与 F1-B 捕获时就缺失是不同事实 |
| 重新定位结果 | 新 Resolution；exact/candidate/ambiguous/not-found/unsupported/not-attempted 依事实返回 | 保持历史 Target 不变；locationStatus 与 workflow 分离，解析不意味着问题已解决 |

## 6. 导出、格式版本与 partial 行为

优先导出调用方指定的固定 Packet；没有 Packet 时，由应用公开的 snapshot 查询生成计划，不能拼接不同时间的 `listAnnotations` 页面声称是固定导出。依根 D-002，submittedSnapshot 固定 annotationId/version/targetRevisionId，Packet 同时固定线程内容或版本；后续消息、正文或 workflow 均不能混入。本 fixture 在导入之外预置一次明确提交后生成的 Packet，绝不为了导出偷偷提交 Review。Packet 导出是可审阅的固定集合，不承诺包含整个项目或所有历史；全项目备份/恢复另属应用能力。

候选 bundle 包含 `manifest.json`（bundle 格式版本、来源/项目映射、固定 packet/snapshot、创建时间、范围、文件摘要与 gap）、结构化记录、可读 `REVIEW.md` 和相对路径附件。字段布局由 Clients/Sources 共同确认；fixture JSON 是测试资料格式，不是该传输 schema。bundleSchemaVersion、SDK/profile version、import mapping version、Packet.schemaVersion 是四种不同版本，不能互相代替。未知 major 或无兼容规则的结构先整体拒绝；已知兼容 minor 的可选扩展原样保留，不默默丢弃影响 target/evidence 的字段。schema 迁移不得静默改变原字节、外部 ID 或旧重试载荷；重新映射生成新计划，仍核对外部记录绑定。

导出逐项保留 Target、Revision、Evidence 摘要/状态、正文版本、可读线程与来源溯源；不把 Markdown 当机器权威。不在范围内/不可读的关联显式列为 gap。应用公开入口必须提供读取附件 bytes 的权限与失败语义；CLI 不从 `blobRef` 推导存储路径。外部 URL 只作为未归档引用，不能算本地附件。完成前核对清单与每个文件摘要，写入临时输出目录，最终生成已完成标记；同一文件系统内发布到新目录，失败/磁盘满保留 `.partial` 状态，不覆盖上次完整输出。跨文件系统发布不承诺原子重命名，需再次核对后显式完成。

缺附件时默认阻止“完整导出”完成；显式允许 partial 可发布包含 `missing` 清单的包，终端和离线 `inspect` 都显示具体缺口，不能只在日志警告。Packet 内容固定不代表附件永远可读；导出时再次报告实际缺失。缺历史 annotation/thread 时保留固定 item 位置与逐项 gap，不能丢行、填当前版本或加入新回复（D-002）。权限拒绝不输出被拒绝内容；整个 Packet 过期/拒绝是请求级失败，不伪装为成功的 partial 包。分页/连接中断只从同一 Packet/cursor 恢复，快照过期则生成新导出计划，不能接上实时新页。重复导出同一 Packet 不创建业务记录；最终目录存在则校验后复用或选新目录，不能混入旧附件。

## 7. 重试、幂等与并发

| 条件 | 要求 |
| --- | --- |
| 同次逻辑保存的 transient / rate limit | 重放完全相同请求与 clientMutationId；有限退避，遵从公开 retryable/Retry-After；耗尽后保留 queued/unknown |
| 同一 record 出现在不同文件/重复启动 | 持久去重范围为 project + provider/collection namespace + external record ID；不依赖导入文件名、文件 digest 或本机 journal |
| 相同外部 key + 相同语义载荷 | 返回现有注释/版本与 reused 回执；不重复注释、线程或附件绑定 |
| 相同 key + 不同正文/修订/映射 | 明确 conflict；不得新 key 偷渡覆盖。用户选择更新/新意见后走另一个受版本约束命令（入口待定） |
| 同一 mutation key + 不同载荷 | idempotency-conflict；确定性失败，不重试 |
| 不同项目 / 同名外部记录 | 独立映射，验证每条图关系的项目范围；不复用另一项目的 annotation/target/evidence ID |
| 缺少 external ID | 默认要求用户映射或拒绝；可显式生成一次本地 import identity 并写回计划，只保证此计划重试，不宣称未来不同计划可去重 |
| expectedVersion 冲突 | 重新读取并展示当前摘要，用户重做计划/选择；不自动覆盖或递增版本碰运气 |
| 附件上传成功但元数据未确认 | 以原引用/上传操作恢复；应用维护未绑定字节清理与所有权，CLI 不自行删除可能已绑定对象 |

有限重试提案是初次请求后最多三次自动重试，等待 0.5/1/2 秒并加抖动，遇到离线立即保留计划而非持续轮询。服务建议等待超过本次命令预算时暂停恢复；该数值是 CLI 交互策略，不是公共 SLA。validation/unsupported/权限拒绝/摘要错误/并发冲突不自动重试。带永久外部 ID 的长期去重必须由应用保证；幂等 key 的保留期限、摘要算法/规范化和查询原结果接口仍待 [CLI-02](../.controller/scenario.md#public-gaps)决定。

## 8. 宿主 API、限额与输出

| 宿主能力 / 输入 | 可保证的输出与限制 |
| --- | --- |
| argv、stdin、文件读取、文件 stat、hash、临时目录/rename | 严格区分 stdin 数据与 stderr 进度；stdin 不可重读时先明确落盘计划再申请可恢复应用；dry-run 不隐式缓存附件 |
| 本地文本解码/行号换算 | 首批限定 UTF-8；offset 依据解码后的明确 UTF-16 或 codepoint 单位，保留原始 bytes/digest，不静默改换行或 Unicode 规范化 |
| 本地文件权限、相对路径与 symlink | 附件必须在授权包根内；拒绝绝对路径、逃逸路径和越界符号链接；相同归一化输出路径冲突先拒绝；不执行导入文本/脚本 |
| 非交互 CI、无 GUI、无 daemon | 机器输出可解析，状态写 stderr；只读 bundle 可离线 inspect；open viewer 或服务写入必须明确不可用，不假装成功 |
| SIGINT / 进程终止 / 磁盘满 | 停止新发送、保留确认/unknown；若无法先可靠写 journal，则不发应用写入；部分输出不标完整 |
| 文件在 preflight 后变化 | apply 再核 digest，变化拒绝旧计划；读取时固定实际 bytes，而不是仅依靠 mtime |
| 资源限额（设计默认值，未做性能验证） | inline 256 KiB、单附件 16 MiB、包内原始附件总量 64 MiB、每批 10,000 项、JSON 嵌套深度 64；以宿主与应用限制较小者为准。超限明确 reject/拆包，不能隐式截断 |

首期接受目录/文件，不要求支持压缩归档；后续归档需在解压前/中落实展开尺寸及路径约束。CLI 不采集 DOM、截图或未保存 editor buffer；不会依据 URL 自动联网补抓，不把本机路径当跨机器身份。隐私策略在字节提交前执行并留下 redaction 描述；脱敏后原 selector 若不再可核对，必须报告 gap。Token、Keychain、密钥管理及认证实现不在本任务范围。

建议退出语义：0 表示请求目标完整完成；2 表示结果已确定但 partial/有待接受的缺口；3 表示存在 queued/unknown 写入，需恢复；1 表示整体 schema/使用错误或无法生成有效结果；中断为 130。dry-run 的 0 只表示预览完成且选中项可接受，不代表业务已保存。混合结果含 unknown 时优先 3；无 unknown 的确定 partial 为 2。具体数字由 CLI 公共规范确认；JSON 报告始终给逐项状态、原因、domain IDs（仅确认后）、gap、重试提示和计数，不要求调用方从自然语言推断结果。

## 9. 完成边界与下一次核对

N1 验证文本快照 → 多 selector → 草稿 → 固定 Packet 完整导出；F1 验证 missing evidence、损坏附件、部分导入和提交确认丢失后的相同 key 恢复。扩展表覆盖不支持 schema、双进程、同 key 异 payload、目标歧义和取消。当前交付只完成文档/fixture 一致性核对，不声称 daemon、SDK、磁盘崩溃恢复或真实网络经过测试。

Sources 主控发布 SDK 后，用相同 N1/F1 数据替换第 4 节的占位参数，补一个正常与一个失败的可编译消费调用；Clients 明确 record 外部映射和 bytes/回执能力后，再决定实现任务。公共未决项只维护在[场景任务](../.controller/scenario.md#public-gaps)，由 rumi 汇总；本文件不自批 Gate B，也不安排生产实现。

## Gate C 实施路线

Gate B 已验收；早期示例中的registerSource/saveDraft、永久重放与未定摘要文字不再是当前合同。实施消费当前 [Source/Client映射](../../../../.docs/maintenance.md) 与根D-010–D-018。执行授权和跨模块依赖见 [Sources计划](../../../../.docs/maintenance.md)，不重新打开场景设计任务。

| 切片 | 可观察结果 / 独立验收 | 启动及集成前置 |
| --- | --- | --- |
| CLI-C01 | [原生输入与本地预览](../.controller/local-preview.md)：真实UTF-8/native bundle、零写dry-run、离线inspect；digest/路径/预算/非TTY可见结果 | Node文件/crypto与临时目录；统一CaptureFacts映射接SRC-C01；无client也能明确完成本地检查 |
| CLI-C02 | [应用与恢复](../.controller/apply-and-resume.md)：确认原plan后逐项stage/submit，journal损坏/取消/unknown停止，原key恢复不重采 | CLI-C01先交；Client double只验控制流，实际保存等Product政策/Storage及可实例化Client |
| 固定bundle导出 | 使用注入Client读取同一Packet全部slot和实际evidence，临时目录核验后发布完整/显式partial包；offline inspect报告缺口，损坏/磁盘满不覆盖旧完整包 | 前两片及Product固定Packet读取；Product顶层packet/export路由可调用未来Sources序列化入口，不把顶层命令复制进runner |
| 新格式parser | 按真实需求新增一个W3C/GitHub等parser，保留来源身份/时间/显式mappingVersion | 原生格式稳定及Product认可该mapping；不在首片引入archive通用框架 |

公开runner计划只接顶层已分派的import（dry-run/apply/resume）与inspect，返回结构化report/exitCode；Product拥有init/list/review/packet/manual reply/recovery路由。import私有plan/journal由Sources负责，Product的恢复入口只分派到runner，不读其内部文件。初始化是Product显式initializeProject，不是capture或import缺项目时的补救。外部重用/签名计算仍由Product决定。

沿用设计限额作为待实际测量的CLI上限候选，不宣称公共SLA；实现必须有明确输入限额且取公开应用限制较小者。Node/runtime/package由模块现有基线与Product组合约束核对，不在本轮安装或运行。失败测试分清本地文件/journal、Client double与真实provider重启三类证据。
