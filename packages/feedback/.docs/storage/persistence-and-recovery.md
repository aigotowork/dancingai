---
schema: document
description: Storage 持久化、历史、证据、身份、收据与恢复保证的合同依据。
links: ["../../core/.docs/application-contracts.md", "../.controller/interface-design.md", "../../../../v1/icomment/.docs/designs/phase-0-interface-issues.md"]
---

# Storage Gate B：持久化、证据与恢复候选

本页解释原 Project provider 的持久化、历史、证据与恢复设计；这些旧 writer/provider 已退出当前 package exports 和编译。当前文件与独立 SQLite 绑定使用 [Storage 公开入口](../README.md)，由 Application 的共同 Service 承载业务；不能用本页恢复原执行器。原 `MutationKey`、`MutationReceipt`、Packet、字节与 unknown 语义仍供独立历史 reader 解释。下文阶段措辞保留原推导，归档 [candidate.ts](../src/.archive/candidate.ts) 和 [consumer fixture](../test/.archive/consumer.typecheck.ts) 不属于当前可调用供给。历史依据见 [原架构](../../../../v1/icomment/.docs/designs/phase-0-architecture.md)与 [Core 原值/端口说明](../../core/.docs/application-contracts.md)。

## 1. 所有权与最小边界

| 能力 | 决策所有者 | Storage 提供的机制 |
| --- | --- | --- |
| Capture graph、workflow、Review/Packet 规则、应用 port 语义 | Core 公共声明；不兼容变更由当前绑定 Task 协调 | 保存已校验的完整图；不把 head context 改为 environment，不推断 workflow |
| 输入 ID 分配、资源匹配、冲突选择、可见的部分成功 | Product；Clients 映射结果 | 原子唯一约束、条件写、明确恢复结果 |
| 宿主实际 bytes、编码、坐标、允许的脱敏 | Sources；Clients 保留传输事实 | 校验收到的冻结 bytes；不重新采集宿主 |
| 元数据事务、历史、stage 与 byte 生命周期 | Storage | 下述机制；公共应用端口已提升 Core，Storage 拥有实现 |
| 传输错误、请求取消、分页、重试 UI | Clients/Product | 不泄漏数据库错误或内部对象路径；提供可判定的结果 |

不增加 event sourcing、消息总线、分布式事务或每实体一个 repository。一个元数据事务域覆盖一个项目中的相关实体、唯一映射、receipt 和 evidence binding。byte store 是另一个耐久域，先取得 ready 事实，再写元数据；不宣称 filesystem/blob/database 能一起原子提交。不同项目不共用外部身份或访问结果。

## 2. 元数据与历史的事务契约

Core `MetadataRepository.mutate` 接收 Core `MutationKey`、原始冻结语义 request 和一个应用决定回调。Repository 在同一个一致读/原子提交范围中：查 receipt → 校验同 key 请求 → 给回调一个一致只读 view → 校验 expected versions/新 ID/唯一绑定 → 保存 write set、历史版本和 receipt → 确认。回调只读该 view、调用纯 Core 函数；不得上传字节、请求宿主或发送网络消息。Core 允许为序列化竞争重新计算回调，因此 IDs/时钟须按应用合同固定或在未发布尝试内分配，回调不能产生外部副作用。冲突若无法安全重算则明确失败。

`VersionedWrite<T>` 必须给出 `expected: absent | version(n)`；新 annotation/thread/review 只允许 absent，更新需比较相应当前版本。每次更新追加完整不可变历史，原历史不可覆盖；Core 返回未改变的成员时不产生多余新版本。Repository 校验写入版本与期望的一致性，但不生成领域版本或执行 workflow。同 ID 同不可变内容可复用，同 ID 不同内容为完整性/冲突失败。Resource 行只有首次新建通过 graph；已有 Resource 的 project/kind/canonicalKey 等稳定身份必须一致，不用 capture 中较旧的 label/aliases 覆盖当前投影。aliases 变化只走经核验的 aliasChanges。Review membership、annotation、thread 读集必须在提交时仍有效，不能只比较 Review.version。

| 用例 | 必须一起提交的最小写集 | 不在此原子范围 |
| --- | --- | --- |
| 显式首次初始化（D-017） | 一个 Project、一个 active SourceConnection、一个空 draft Review v1 及原始结果 receipt；三个 ID 的 absent 条件与写入同一仲裁 | 调用方发送前耐久保存的配置；不存在 byte stage 或隐式 capture 初始化；见第 11 节 |
| 新 capture | 该图缺少的 Resource/Revision/Evidence metadata、Target 所属 annotation v1、空 thread v1、所有 stage binding、外部 record mapping（如有）、规范 ID 分配结果、receipt；如加入 draft Review，其 membership/version 同事务 | Sources 本机队列、byte upload；预先建立项目/来源不被 capture 偷改 |
| 修改正文 / workflow / location / 线程 | Core 产生的新 annotation/thread 版本、必要的 resolution/audit fact、对应历史与 receipt | 不自动改变另一个 workflow 维度；正文版本与 thread.version 各自独立 |
| Review submit（D-002） | Review 新版本及 submittedSnapshot、所有实际改变的成员最终 annotation 版本与历史、receipt；CAS 检查 Review 和所有成员的读取版本 | 不把提交前 draft 版本写入 submittedSnapshot；byte store 无需参与 |
| Packet create | Packet 元数据、ordered itemIds/sourceSnapshot、全部可读 item 的嵌入 annotation/target/thread messages/evidence summaries、逐项 gaps、保留依赖与 receipt | on-demand bytes 的以后可读性；Packet 固定不等于 blob 永不损坏 |
| 外部 ID / 资源别名首次绑定 | logical record/resource 写入、唯一索引、映射历史与 receipt；冲突整笔拒绝 | Product 的匹配/脱敏/合并决定 |

### 精确历史读取

- `readAnnotationVersion(project, FrozenAnnotation)` 返回该 annotationId/version/targetRevisionId，不能用当前 annotation 替代；完整性错误与确实不存在分开。
- Packet 创建时，`readThread` 在同一个 metadata snapshot 读到某个确定 thread.version，原 PacketItem 保存该时刻的 messages，原 Storage 保存该 bundle。选择的是 **Packet 创建时** 的线程快照，D-002 并未要求 Review 提交时冻结线程。以后直接读保存的 bundle，禁止再次 join 最新 thread；无需为此复制另一套 Core Thread 类型。
- 多次创建 Packet 可以获得不同创建时线程；同一 mutation 重放必须得到原 Packet。Packet 创建读集有冲突时失败/由应用重试，不能拼接两次不一致读。
- 缺 annotation/version/目标历史或缺 thread：固定 itemId/sourceSnapshot 保留；Core 当前用 `annotation-unavailable` + blocking 描述 thread 缺失。缺 evidence metadata 或 bytes：该 item 的 `evidence-unavailable` gap；其余授权项可读。元数据服务整体宕机、schema 不兼容和迁移失败是请求级失败，不能伪装成每个历史项都丢失。
- 整 Packet 过期/被拒绝由应用执行请求级失败；逐项拒绝不返回被拒绝内容。Storage 不实现认证，但所有读均在 Product 提供的项目/访问上下文中执行；内部 blob locator 不交给 Sources 当路径使用。

### 固定列表查询（Product #1117）

`MetadataRepository.listAnnotations` 明确提供 project/actor、resourceId/reviewId/workflow filter、pageSize 和可选 snapshotId/cursor。首次查询在一致 metadata snapshot 内固定有序 annotationId/version 集合，按 `(createdAt, annotationId)` 排序；后续只能读取这些版本。返回 expiresAt/nextCursor，null 表示结束；不得续接实时查询。cursor 绑定 project/actor/filter/schema/order/snapshot/position，变更范围返回 query-cursor-invalid，过期返回 query-snapshot-expired。具体游标编码由 Clients/Product 组合选择，不输出数据库 cursor。

首个 snapshot 必须 pin 所需历史至 expiresAt（或等价 MVCC 保留）；无法提供此保证则拒绝启动查询。历史损坏/缺失返回请求失败，不能过滤掉一项后让列表静默短缺。Product 负责授权决定，后续拒绝不能泄漏旧快照内容。此查询 snapshot 不是 Review/Packet；提交仍带用户看过的成员三元组并重验 CAS。Packet 使用自身固定 bundle/itemIds，不套用会随查询 lease 过期丢失的列表快照。

### 保留依赖

Submitted Review 引用 annotation 的精确版本、原 Target/Revision、Evidence metadata；关闭/归档不解除引用。Packet 保存的 item/body/thread 副本及其 evidence 引用在 Packet 保留期间固定。Evidence metadata/digest 和资源/外部身份 tombstone 不能随临时 receipt 清理。只有 Product 明确的保留/删除策略释放最后一个历史依赖后，GC 才能回收 bytes；本阶段无自动历史清理策略，也不承诺永久保留全部数据。已有授权历史意外遗失时显式 gap，不能重建成当前内容。receipt expiry 不是历史依赖释放事件。

## 3. 附件 staging、绑定与恢复（I-004 / I-014）

依 [D-012](../../../../v1/icomment/.docs/designs/phase-0-interface-issues.md#d-012先确保必要字节再提交完整捕获图)：**需要外部存储的必要附件 ready 后，才提交权威 capture aggregate**；inline-text/structured 内容可直接随 metadata 原子保存，不强制另作 blob stage。真正 capture-time missing 的 Evidence 可按 D-001 与用户已接受的 gap 提交。已取得 bytes 但上传失败，只是传输待恢复；保留 Sources 的冻结副本、annotation 意图和原 mutation，不伪造 missing、空 blob 或永久 blobRef。D-012 明确排除先发布不完整 capture 再偷偷补 Evidence；本期不增加 PendingCapture。用户改为只保存文字需明确新意图/省略事实，不能修改 unknown 的旧命令。

Stage 由 `(MutationKey, captureId, evidenceKey)` 唯一标识，绑定实际 bytes 的 manifest（digest、byteLength、mediaType、representation）。相同 key/相同 manifest 返回同一 stage；换 manifest 拒绝。stageId 是不透明上传句柄，不是 EvidenceContent.blobRef。候选 API 只要求 whole-byte retry，不预设 multipart、厂商 URL 或断点偏移协议。

| 状态 + 动作 | 前置条件 | 结果与失败恢复 |
| --- | --- | --- |
| absent + begin | mutation 与 immutable manifest 合法 | staging；返回 stageId/expiresAt；begin 响应丢失可按原 key 重试 |
| staging + put | 仍可写；实际 bytes 与声明长度/摘要一致 | 验证后写 durable object，再发布 ready；中断保留 staging，不返回伪 ready |
| staging + put 摘要失败 | 任一字节/长度不符 | integrity failure；不绑定、不改 manifest；用原正确 bytes 重传 |
| ready + put/retry | 原 manifest/bytes | 返回原 ready；新载荷不替换已有对象 |
| ready + metadata bind | 同项目/原 mutation/对应 evidenceId、digest、length；stage 未被 GC claim | 元数据事务保存 Evidence + binding ledger + receipt；annotation 才可见 |
| commit 成功 + 响应丢失 | receipt 与写集已同事务保存 | unknown 对调用方；查/重放原 mutation 返回原 annotation、版本、ID 映射；不新建 |
| bind 后 finalize 失败 | binding ledger 已提交 | 数据已提交，bytes 仍按 ledger 解析可读；重试幂等 finalize，不回滚 annotation |
| ready 未绑定 + 放弃/过期 | 在元数据串行化范围中确认没有 binding；阻止以后 bind | claim retired，再删除私有对象；删除失败保留可恢复 GC 状态 |
| bound + abandon/expiry | 已存在 binding | 拒绝删除；receipt/stage lease 过期均不取消 binding |
| staging/ready lease 过期 + 恢复 | 未提交 capture | 原冻结 manifest 可创建新 stage attempt；逻辑 mutation 不变；attempt handle 不属于 mutation 语义 payload |

`ready` 必须意味着其 bytes 已达到适配器明确的 durability 承诺，且在未协调的清理下不会消失；进程内缓存或仅上传响应不够。推荐 upload 时即写入最终不可变 object，metadata 只绑定不透明 locator。`finalize` 只是可重放的 retention/index 标记，不进行“成功才能读”的必要移动。若具体 adapter 必须跨域 move，需先证明旧 locator 在 move/recovery 期间可读或提交前完成；不接受 commit 后存在无记录丢失窗口。

stage lease/GC claim/binding ledger 必须在 **同一个 metadata 仲裁域** CAS；byte delete 在 claim 之后执行。metadata 读取失败时 GC 不删除。既有 binding 是保留根，不靠 blob tag 最终一致状态判断。对象若做内部 dedup，回收需计算全部 binding 和活跃 stage 引用；本阶段允许每 stage 私有对象，避免过早引入跨项目共享对象。挂在 ready 之前的孤儿 bytes 按适配器扫描日志恢复，不能通过猜 filename 删除。

重新尝试绑定可以更换 stage attempt；mutation request 的 semantic projection 固定 graph/body/resource choice/expectedVersion/接受的 gaps，以及 captureId/evidenceKey/digest/length/representation；排除 lease、stageId、upload URL、retry attempt 和传输时钟。Clients #1150 已同意此 projection；禁止在重试时更换正文或重新捕获。unknown 先恢复 receipt，只有明确未提交、有效去重保留窗口或 durable external key 保护时可重新提交；仅 stage ready 不证明安全重试。最小规范 ID 策略是 Product 在 metadata 回调内、receipt/外部映射查验之后分配 ID，再构建 Core 图；规范映射与 CaptureCommitValue 一起提交。成功重试只读原 receipt/外部 binding，不重新分配。明确 abort 的未发布 ID 可以丢弃；若应用在事务前公开规范 ID，就必须另有耐久 reservation，本候选不引入该机制。运行时未实现这些保证前只能称 proposed protocol。

## 4. 身份、收据与并发是三个维度（I-013 / I-007 / I-016）

### 外部导入身份

持久唯一 key 为 `(projectId, provider, collection, externalRecordId)`，比较字段为精确值；provider/collection 不得由文件名、临时 source connection ID 或 import run ID 推导。Product 定义命名空间与语义 payload 的版本化 canonical signature；签名包含正文、原资源/版本身份、允许的来源溯源与完整附件 manifest，排除临时 stage、mutation、规范随机 ID、导入时间。Storage 将 signature 作为不透明比较值，不私自规范化。

- 同 key/同 signature：返回 ExternalRecordBinding.original 中原 CaptureCommitValue（reused，含原 draft/版本、resource/revision 图及 localIds 映射），不创建 annotation/thread/binding；即使新 mutation 或旧 receipt 已过期也成立。
- 同 key/不同 signature：返回 existing mapping 的明确 conflict；依 D-011 默认冲突；Product 可取消或显式发起新意见，原意见修改是独立 expectedVersion 命令，首期不做 import-upsert 或重绑原 external key。新 mutation 不能绕过唯一 key；Storage 不做 last-write-wins。拒绝使用 Core ApplicationError.external-record-conflict 或 alias-conflict；signature profile 不兼容使用 signature-profile-conflict/unsupported，不能混入纯 DomainError.version-conflict，也不解析 message 猜分类。
- 同时两台机器首次导入：唯一检查与 capture commit 同事务，一方提交；另一方读取已绑定结果决定 reused/conflict，不能先查后无约束写。
- 逻辑 annotation 删除后映射保留 tombstone/原 logical ID，除非 Product 明确允许永久解除身份；否则 receipt TTL 后会复活出重复记录。映射的历史版本读取失败不意味着可以再创建一条。

### mutation receipt

原持久化设计使用 Core `MutationKey` / `MutationReceipt` 与 canonical JSON 请求签名；当前只保留这些原值类型和签名规则，不公开旧 mutation 执行器。key 的 project/actor/operation/clientMutationId 范围不缩短。Core 的 requestSignature 目前是 canonical JSON 字符串，不能冒充 bytes digest，也不能在 Storage 私改哈希算法。只在成功提交时生成 receipt，与写集一起提交；先查 receipt 再做 expectedVersion 检查，使已经成功的旧请求能重放旧结果。

查询返回 `found(receipt, retainUntil)`、`expired` 或 `unknown`。最小 metadata tombstone 可区分 expired；若系统不保留 tombstone，则只能 unknown，绝不能推断 not-committed。receipt 策略必须在接收请求时告知 retainUntil，已承诺期限不可提前缩短；数值由 Product/Clients 决定，Storage 不硬编码 TTL。同 key 异请求在 retained receipt 下拒绝；保留 tombstone 时继续拒绝已知 key 重用。receipt 历史若已完全清理，任何没有证明的重发都可能重复，应用必须走外部映射/持久提交身份恢复或停留人工核对。

客户端 timeout/abort/连接断开均可为 unknown，不是 rollback。仅明确 CAS/验证拒绝、事务确认 rollback 才可返回 rejected/not-committed。reject 只保证当前尝试没有新提交，不能推断之前 unknown 的同 key 操作从未成功。过期 receipt tombstone 阻止重新执行；若仍保存 request signature，异请求直接冲突；原结果不可恢复则 unknown/reconciliation。数据库报错若不能证明未提交，返回 unknown；恢复查询本身 unavailable 保持 unknown。没有 durable external key 的普通 capture 在 receipt 过期后，不承诺永久 exactly-once；需要另行批准长期 capture submission identity，或 Product 将其保留为 reconciliation-required，不能换新 key 盲发。

### 资源稳定 ID 与别名历史

依 D-010，ResourceId 由 Product 确定；Storage 只保存 opaque canonicalKey 与经核验的 alias claim。采用 Product §2 的精确唯一键 `(projectId, sourceId, policyNamespace, policyVersion, identityKey)`；namespace 包含 workspace/repository/site 范围，可读 displayValue 不必唯一。`AliasChange` 携带 basis、changedAt、目标 resourceId 及 expected absent 或 binding owner/version；当前 AliasBinding 与追加历史同事务保存，刷新 Core ResourceRef.aliases 投影，不虚构 Resource.version。

untitled→Save As：Product 明确选择且验证连续性后续接原 ResourceId，append 新别名；旧 revision/Target 和 alias 事实保留。相同 claim 已绑定另一资源时返回 conflict，首期不 transfer/merge。query-distinct/redacted URL：Storage 不删 query、不 case-fold、不 decode、不把 pathname 当 identity；脱敏后提示失去区分力时 Product 要求选择或建立独立资源。alias 命中只是事实，路径复用或连续性变更不能仅凭命中自动证明同一资源；权威写入重新验证 preview 的 binding owner/version。通用释放/转移/合并不进入本期候选。
## 5. Digest 与实际冻结表示（D-013 已接受）

依 D-013，本期新 byte content digest 为 `sha256:<64 lowercase hex>`，含义是对 **实际保存 bytes** 计算 SHA-256；算法前缀必须存在，不能将未知格式当 SHA-256。Core 已从 public entry 导出唯一 ByteDigest/ByteManifest/ByteRepresentation、asByteDigest 和 validateEvidenceManifest；Storage consumers 直接导入公共值，本地重复定义和转导出均已移除。实际 bytes 校验仍由未来 Storage adapter 执行，格式/关系检查不证明 hash 与真实内容相符。旧合成 fixtures 的示意摘要必须由 Core 更新为可追溯的真实合成摘要，不接受无效摘要兼容分支。缺少 digest 的现有值不能补一个未经核验的摘要。

`ByteManifest` 同时记录 byteLength、mediaType 与表示：binary；text(encoding/newline/BOM)；serialized JSON(serialization ID)。`CaptureGraphRows.representations` 与 evidence/ref 同事务保存，`evidenceManifest` 可读原始表示；staged blob 的 manifest 还必须与 binding ledger 一致。无 content 的 missing 分支不允许 manifest。Storage 验证来自实际 bytes 的 digest/length，不根据字符串 `.length`、声明或 Git commit ID判断。inline-text 若需要可核验 byte identity，应由 Sources 固定 UTF-8 等明确编码的序列化 bytes 并记录表示；Core 字符串不是任意原磁盘编码的逐字节副本。首期 inline-text 的可重建 bytes 可限定 UTF-8/no-BOM、不改换行；unpaired surrogate 或未记录的原始磁盘编码不能声称逐字节还原。结构化 JSON 若没有固定序列化规范和实际 bytes，不产生已验证 byte digest；需要保存原始 JSON 排版/编码时使用 acquired bytes。新 tagged digest 必须有可验证的 manifest/bytes，不能只填字符串。结构化 JSON 的字节摘要只针对实际冻结的序列化字节，不与 Core mutation canonicalJson 偷换。

- CRLF 原样保存；UTF-16 列/offset 属于 D-008 指定文本表示，不是 UTF-8 byte offset。编码转换、BOM、换行和 Unicode 正规化不能无记录发生；需转换时产生明确的新 representation/digest，并核对原 selectors。
- redaction 必须在 digest/stage 前完成；摘要验证允许保存的脱敏 bytes，同时保存 Core Redaction 描述与 representation provenance。不得上传原内容再以脱敏标签冒充；也不为了原摘要保留本不允许保存的原文。
- Git object identity 位于 Revision.identity 的 Git 事实中。commit/tree/blob object ID 不等于 arbitrary content digest；即使 object ID 同为十六进制，也不能填入 sha256 的槽位。实际内容独立计算摘要。
- digest 相同不自动说明同一个 Resource 或同一外部记录；内容身份与业务身份分离。校验失败不更改历史 digest 来迁就损坏 bytes。

## 6. 不可用、局部读与版本演进

Evidence metadata 和读取结果分离：历史 complete/bounded、digest、byteLength、capturedAt、redactions 保留；以后 read 返回 unavailable/forbidden/integrity failure，不改成 capture-time missing。read bytes 返回实际 immutable bytes 或明确失败；Core `EvidenceStore.read` 返回外层 ApplicationResult 和内部 evidence availability；旧 EvidenceReadPort 已移除。Product 先验证 Packet/item/ref 归属再组合 metadata + byte read，不把 blobRef 当公开下载路径。

适配器元数据 envelope 使用独立 storageSchemaVersion；Core/Packet.schemaVersion、Source profile 和 CLI bundle 版本不是同一个版本。打开不支持的 storage schema 拒绝读写；迁移未完成时拒绝开放部分新投影，不将失败当空库初始化。最小恢复要求是旧数据/备份保留、migration marker/checkpoint、成功后才切换 schema，或适配器能证明 metadata 原子迁移；具体迁移框架与厂商推迟 Gate C。迁移保持 ID、历史 bytes/digest、submittedSnapshot、Packet 内容和既有 requestSignature 语义，不通过重新 canonicalize 使旧 mutation 可再次执行。无法确定修复内容时报告失败并保留原材料。

## 7. 场景走查与证据范围

| 输入依据 | Storage 预期轨迹 | 不能声称已证明 |
| --- | --- | --- |
| [VSC N02/F02 fixture](../../../capture/vscode/.sketches/fixtures.json) | N02 base Target/base evidence 与可选 head context graph 一起保存；F02 无已知比较侧时零 capture 写，用户确认单文本 fallback 后才是新 mutation | Core 已按 D-009 交付 `headContextGraphFixture`；保存 graph 与 staging 仍是应用职责，纯 draft 成功不证明原子提交 |
| [Browser F1](../../../capture/browser/.docs/fixtures/browser-review-fixtures.json) | screenshot 未返回 bytes → genuine missing，无 content/digest；正文与缺口提交后丢响应 → 同 mutation receipt 返回原 annotation；later resolve 不改历史 | screenshot capture failure 与 upload failure 不是同一 fixture；后者用下行独立变体 |
| acquired-bytes / upload-failed 变体 | 原 bytes 已冻结 → staging 未 ready → capture 未提交 → 原 manifest 重传 → ready → atomic bind+commit；不产生 missing Evidence | 无浏览器、磁盘、blob 服务或 crash injector 实测 |
| [CLI F1/re-import](../../../capture/cli/.docs/cli-scenario-design.md) | A commit 后丢响应重放；B 真缺历史可保存 gap；C bytes 摘要不符在提交前拒绝；下一次导入依 durable external mapping reused/conflict | 不以本机 journal 或 mutation receipt TTL 保证永久外部去重 |
| receipt 过期 | 有外部 key → 查 durable mapping；无 key 或 payload 无法证明一致 → reconciliation-required；不新建假成功 | expired/unknown 的分类依 Storage 实际 retention 机制，当前是候选 |
| [跨来源 Review fixture](../../core/src/fixtures.ts) | submit 保存 post-submit versions；后续正文/workflow 改变不影响该 snapshot；Packet create 精确历史读、传入 D-009 evidenceContext 并嵌入当时 thread；后来 append 不改变旧 Packet | 仅消费 Core 值/纯函数，不重复运行已经通过的 Core suite |
| 缺历史和证据变体 | 缺 annotation vN 或 thread → fixed item gap；bytes 后来不可读 → 保留原 summary/digest，读可用项+逐项 gap；整个 metadata 服务失败为 request error | 无耐久性、生产迁移或权限引擎验证 |

## 8. 根决定请求与 Gate C 接续

| 提案 | 所需决定/精确缺口 | 受影响者 |
| --- | --- | --- |
| ST-01 / I-004/I-014 | D-012/D-014 已接受必要外部 bytes 先耐久、bind/retire/GC 同一 metadata 仲裁域；finalize 不作提交后首次可读的前置。实现及 crash/竞争证据仍未提供 | Core, Clients, Product |
| ST-02 / I-013/I-007 | D-014 已接受 Core application contracts 的窄提升；provider unavailable/schema/migration/integrity 与 query/stage 等 application failure 分层，DomainError 不扩充。Core #1461 已发布公共映射：CoreUseCases/HistoricalReadPort/EvidenceReadPort 已移除；消费者直连一致 read/mutate 和 EvidenceStore。T 泛型兼容问题已由 Core #1515 修复，Storage 消费检查通过；TTL 数值未选 | Core, Clients, Product |
| ST-03 / I-015 | D-013 已接受 tagged SHA-256 over exact permitted bytes 与显式 manifest；Core #1461 已发布纯值约束，Storage 在 Gate C 实现实际 bytes 核验，Git identity 保持独立 | Core, Sources, Clients |
| ST-04 / I-016 | D-010 已接受 Product 身份策略；本候选采用 Product 精确 claim key 与独立 binding version，Clients #1182 已对齐 exact key/absent-or-bound CAS 与 bytes 表示；D-014 公共类型已发布并由 Storage 直接引用 | Core, Product, Clients |
| ST-05 / I-014 | D-009 与 Core handoff #1058 已解决 graph 规则；候选 CaptureGraphRows + CaptureCommitValue.localIds 明确原子写集/映射，不新建第二份 canonical CaptureDraft；Packet 提交需使用 evidenceContext | Core, Sources, Clients |

Gate C 最小工作包：①在 Core 批准 consumer-owned ports 后实现一个 metadata transaction/history/identity/receipt adapter；②实现 byte stage + verifier + binding/GC recovery；③由 Product 组合真实 Capture/Review/Packet 流程；④对 commit-response loss、并发外部 key、GC/bind race、kill/restart、blob 丢失与失败迁移做故障注入。每项依赖上面公开决定；本次不创建生产 adapter、后台 worker 或子 Agent。

## 9. Peer mapping 与边界检查

- Product #1021/#1117：已给出 explicit alias CAS、原始导入结果、完整 stage command scope、fixed query snapshot 及全 Review 读集；调用入口已直接 handoff 给 taro。
- Clients #1150/#1182：同意 mutation semantic projection 排除 stage attempt handles；stage/query key 完整包含 mutation/captureId/evidenceKey；alias 输入采用精确 claim tuple + absent/bound；ByteRepresentation 保留 text encoding/newline/BOM 与 JSON serialization，不猜缺字段。
- Receipt mapping：Storage found + retainUntil → Client found + expiresAt；expired → expired；unknown → 无 replaySafeUntil 的 not-found；查询 ProviderError → unavailable/error，不映射成明确未写。首个未知请求没有充分保留证明时不得盲重放。
- D-013 digest DTO mapping：Client `{algorithm: sha256, value: lowercaseHex}` ↔ Storage tagged `sha256:<hex>`；需要实际 bytes/manifest 核验，不能只靠 TypeScript 字符串类型。normalization/redaction provenance 留冻结 graph/环境证据，ByteManifest 不发明原内容。
- D-015 接受 external-import/1，signatureVersion 与 import mappingVersion 分开；确定性 projection 和可执行向量由 Product 负责。Storage 只比较/原子保存 signatureVersion + signature + external key，不提供任意图相等推断；未知 profile 不静默复用或新建，不覆盖原 binding。

检查证据和剩余决定只见 [任务记录](../.controller/interface-design.md#completion-evidence-and-next-owner)。这些消费示例没有实例化任何 adapter，不把编译成功当作 durable exactly-once 或 crash-recovery 证明。

### D-014 declaration migration boundary

The [Core promotion map](../../core/.docs/application-contracts.md) owns the public names and old-port removal. Storage consumers import Core MetadataRepository, MetadataReadView, EvidenceStore, ApplicationResult and all byte/graph/binding/identity/query/receipt values directly. `src/candidate.ts` now declares only StorageMaintenanceCandidate for finalize/abandon/aliasHistory; it is not an application dependency and carries no duplicated Core values. Unused relation writes are not preserved through an unconsumed compatibility facade.

OperationError keeps unchanged DomainError separate from kind=application (stage/query/identity/signature outcomes) and kind=provider (unavailable/schema-unsupported/migration-incomplete/integrity). Only a successful Lookup may be absent; provider commit ambiguity remains CommitOutcome.unknown. Core keeps typed domain receipt values while requiring isJsonValue runtime JSON validation; it does not impose an index-signature constraint that rejects its own optional-never domain branches. The affected Storage consumption check passes without casts. Adapter durability, retirement, schema/migration and GC mechanisms stay in this module and remain unimplemented.

## 11. D-017：显式初始化与 prospective project scope

[Product bootstrap contract](../../../../v1/icomment/modules/product/.docs/bootstrap-contract.md) 拥有完整配置、固定 ID/actor/时间、显式首次调用与用户恢复策略；Core 拥有 `ProjectInitialization`、`InitializeProjectInput` 和 `MetadataRepository.initializeProject` 的唯一声明。Storage 只提供下列 metadata 保证，不增加另一套 bootstrap API、reservation、永久 bootstrap binding 或 receipt namespace。prospective projectId 是调用者提前固定的 key 范围，不是已存在项目或访问权证明；[D-018](../../../../v1/icomment/.docs/designs/phase-0-interface-issues.md#d-018显式命名空间与原子初始化) 已接受这条唯一初始化路径。

### 仲裁顺序与配置冲突

1. 按 Core 初始化合同验证 JSON-safe 配置、key/project/actor 关系和初始对象约束；访问前提由 Product 提供，Storage 不从 proposed ID 或 members 字段推断权限。不能把 schema 不支持、迁移未完成、完整性失败或 provider 不可读当作空库。
2. 在既有 metadata 仲裁域中按原 `MutationKey` 查 retained receipt，并比较 `canonicalJson(initialization)`，不加 `{initialization}` wrapper；key 单独比较。恢复查询也使用这一 Core 确认的签名规则。成功匹配先于对象存在检查，返回原 receipt 中的初始化结果；不根据当前 Project/Source/Review 重新构造结果。同 key 异配置保留既有 `idempotency-conflict`，并且不运行创建逻辑。
3. 没有可重放 receipt 时，在同一仲裁内验证三个对象 ID 均 absent，随后原子写入 Project、SourceConnection、空 draft Review v1 与 receipt。不能先独立提交父对象，再补来源/轮次/收据；任一 ID 已存在均拒绝整笔初始化，不 upsert、补齐或“修复”配置。相同配置但不同 mutation key 也不例外。冲突沿用 `version-conflict`，`details` 可记录对象及 `expected: absent` / `actual: exists` 的事实；Project/SourceConnection 没有 version，不人为添加数字 CAS version。
4. 成功 receipt 保存初始化当时的完整值和规范 ID。以后 Review 已增加成员、提交或归档，重放仍只返回原始 draft v1 快照，绝不覆盖当前行或历史。应用若需要当前状态，另走正常已存在项目读；旧初始化返回值不授权重置 Review。
5. 并发请求必须串行化 receipt key 与三对象 absent 观察：相同 key/相同配置的后到请求重放，相同 key/不同配置冲突；不同 key 争用任一对象只有一个创建者。已知失败且确定本次未提交可为 `rejected`，提交事实无法判定必须保留原 key 的 `unknown`。一次后来的拒绝不能证明此前 unknown 请求未成功。

### 读取与恢复边界

普通 `read`/`mutate` 及列表操作要求项目已存在且可访问，缺项目返回明确失败；只有显式 `initializeProject` 能创建首次 tuple。`receipt(key)` 允许在尚无项目的 prospective scope 只读查询，查不到可返回现有 `unknown`，保留 tombstone 时沿用 `expired`；查询不能创建项目、占位行或 reservation。访问拒绝与 provider 故障保持原错误类别，不变成 receipt 缺失。

| 已观察到的状态 | 允许的恢复 / 必须保留的事实 |
| --- | --- |
| 原子提交成功且 receipt 可用 | 确认原始 tuple；响应丢失后按原 key 查询得到同一结果，不再分配 ID |
| unknown，随后 receipt found | 校验原计划与 receipt 的 key/signature 后确认原初始化；不把当前对象读取当 receipt |
| 查询失败 | 保留原 unknown 请求及完整本机计划，同时暴露查询错误；不能按缺失处理或换 key |
| receipt expired/unknown | 不自动重发、不换 ID；显式读取这些固定 ID 仅辅助核对，不能证明原命令身份或无提交 |
| 原计划丢失 | 不根据名称、路径或当前 source profile 重新推导；交给 Product 显式核对 |
| 新 key 遇到已存在项目或 child | `version-conflict`；不采用已有对象、覆写配置或自动补齐缺对象 |
| 同 key 配置发生变化 | retained receipt 能证明不一致时为 `idempotency-conflict`；不承诺清理所有 receipt 事实后仍能永久比较旧 payload |

Stage/GC、外部记录永久身份映射和 bootstrap receipt 各有原用途，不能拿 attachment stage 或 external-import binding 代替初始化身份保留。保留期继续由实际 provider 发布；本节没有新增数值 TTL 或无限重试保证。

[类型化消费例](../test/.archive/consumer.typecheck.ts) 直接使用 Core 的 `parseContract("initializeProjectInput", value)`、`MetadataRepository.initializeProject`、`receipt<ProjectInitialization>` 和当时的 mutation 执行器；该归档示例不是当前可调用入口。初始化边界校验失败保留 `rejected`；恢复只读原 key，found 时按固定计划比较 signature 并返回原 tuple，expired/unknown 保持 unresolved，查询错误原样传播。该例不会在 query 失败后重新调用 initializeProject，也不以原初始化成功推断后续 capture/member/submit 成功。

上述是可以由既有 metadata transaction/唯一约束机制承担的提供者要求。Gate C 须验证并发初始化、任一写入前/后中断、提交后响应丢失、后续编辑后的重放及 receipt 过期；Gate B 的声明/类型消费不能证明原子耐久或恢复实现。
