---
schema: "document"
description: "共享完整性值、应用端口与初始化合同的消费映射。"
links: ["../src/ports.ts", "../src/integrity.ts", "../../../../v1/icomment/.docs/designs/phase-0-interface-issues.md"]
---

# Core application contracts（D-013–D-016）

唯一消费入口为 [`src/index.ts`](../src/index.ts) / `@icomment/core`，声明主体为 [`ports.ts`](../src/ports.ts)，完整性值为 [`integrity.ts`](../src/integrity.ts)。依据是根 [D-013–D-016](../../../../v1/icomment/.docs/designs/phase-0-interface-issues.md#d-013内容摘要与固定字节表示)、Product 的 [实际调用](../../../../v1/icomment/modules/product/.sketches/port-consumer.typecheck.ts) 和 Storage 的 [提供方消费例](../../storage/test/.archive/consumer.typecheck.ts)。这些声明和纯检查自身不实现存储、服务或上传；实际提供方与用例已分别归 [Storage](../../storage/README.md)和 [Feedback application](../../application/README.md)。下文 Product 是原组合层名称，当前职责见[应用装配](../../application/.docs/.archive/composition.md)。

## 候选 → 唯一公共声明

| 原声明 / 实际需求 | Core 公共声明 / 处理 |
| --- | --- |
| Storage ByteDigest/ByteManifest/ByteRepresentation | 同名 Core 值；ByteDigest 为 branded `sha256:` + 64 小写 hex，使用 `asByteDigest` 或 `parseContract("byteDigest", value)`，不保留宽松字符串兼容 |
| StorageFault（混合分类） | `ProviderError`（kind=provider：unavailable/schema-unsupported/migration-incomplete/integrity）；`ApplicationError`（kind=application：stage/query/alias/external/resource/identity/signature-profile），精确 code 以源码为准 |
| StorageResult | `ApplicationResult<T>`；error 为不变的 `DomainError` 或上述两个分类，即 `OperationError` |
| MetadataRepositoryCandidate / MetadataReadViewCandidate | `MetadataRepository` / `MetadataReadView`；保留 read/mutate/receipt/listAnnotations、完整历史三元组和全部实际 consumed read 方法 |
| CaptureGraphRows / MetadataWrites / CaptureCommitValue | 同名；Resource/Revision/Evidence 图、完整 local IDs、版本写入、bindings、外部 original-result、alias CAS 与 receipt 同一提交 |
| Lookup / VersionedWrite / ReceiptLookup / CommitOutcome | 同名；receipt/mutate/outcome 保留领域泛型 T；既有可选 never 分支不满足 TypeScript 的 JsonValue 索引签名，适配器必须复用 isJsonValue 做运行时 JSON 检查，不通过泛型约束伪称已证明 |
| AttachmentKey / ReadyAttachment / AttachmentStage / EvidenceBinding | 同名；公开的是应用实际使用的 stage 状态，不提升私有 ledger 或 GC 操作 |
| EvidenceStoreCandidate | `EvidenceStore`，仅 begin/put/inspect/read；`finalize`、`abandon` 和 GC 留 Storage-local |
| ExternalRecordKey/Binding、AliasKey/Change/Binding、AnnotationFilter/QueryPage | 同名；语义只声明一次，Product 负责身份政策和投影，Storage 负责权威 CAS 和固定查询 |
| aliasHistory / relations 写集 | 无本轮应用 consumer，不提升；Storage 保留内部 alias 历史要求，Core 领域 AnnotationRelation 与纯校验不变 |
| CoreUseCases | 移除未被实际 TypeScript consumer 使用的早期 façade；应用操作由 Product 组合 Clients 合同。`buildCaptureDraft` 仍是纯函数，不是权威 saveDraft，不声称接收或持久化完整图 |
| HistoricalReadPort | 移除；使用同一 `MetadataRepository.read/mutate` 回调内的 `annotationVersion(FrozenAnnotation)` 与 `thread`，避免彼此无一致性关系的独立历史读取 |
| EvidenceReadPort | 移除；应用使用 `EvidenceStore.read` 的外层 ApplicationResult，避免将 provider 故障塞成 per-evidence unavailable；领域 `EvidenceReadResult` 仍保留为内容读取值 |
| private internal.ts canonicalJson | `canonicalJson(value: JsonValue): string` 从 public entry 导出；内部 mutation/比较共用同一实现，非法非 JSON 抛 TypeError |

## 完整性边界

`parseContract("byteManifest", unknown)` 采用封闭对象校验，要求完整表示、非负安全整数 byteLength、非空 mediaType 和严格 digest；不计算或验证哈希。`validateEvidenceManifest(evidence, manifest, ref?)` 检查 mediaType、已有 digest、blob byteLength 和 inline 表示的一致关系；验证 graph representation/binding 时传入 ref，同时核验 evidenceId/revisionId 精确匹配，仍不能证明宿主字节真实性。

Manifest 通过 `CaptureGraphRows.representations` 的精确 EvidenceRef 和 attachment binding 关联，不在 Evidence 对象中另建一套 manifest。capture-time missing 不允许 content/digest/manifest，也不能有关联 representation。Evidence.digest 和 Revision.contentDigest 在未知时保持缺失；ByteManifest 自身总有 digest。

Inline text 对应 UTF-8/no-BOM，保留所有换行，纯计算其 UTF-8 长度并检查 newline 类型；不 trim 或 Unicode normalize。unpaired surrogate 与 leading U+FEFF 不能作为这种 inline manifest 的表示，必须显式冻结为有声明的 blob，不能偷偷替换或剥离。逻辑 structured JSON 和 external URI 不足以证明实际冻结字节，需先获取/序列化为 blob；JSON representation 必须声明实际序列化规则。Blob 的 UTF-8/UTF-16/BOM/序列化与 hash 真实性由 Storage 核验真实 bytes。

脱敏先于冻结和摘要；保留 Evidence.redactions provenance。[`byteIntegrityFixtures`](../src/integrity-fixtures.ts) 发布真实合成字节/摘要，包括 empty、emoji、CRLF、BOM、脱敏前后、两种 JSON 序列化和 unsaved buffer。测试用 Node crypto 重算；Core 运行时代码不导入 crypto、读取文件或执行哈希。

`canonicalJson` 仅稳定对象 key 顺序，保留字符串和数组顺序，沿用现有 JSON 字面值表示。它是命令语义签名，不声明原 JSON 文件字节或新的 canonicalization 标准；`external-import/1` 投影仍属于 Product。

## 端口保证与结果

- `read` 的 view 为一次一致读，作用域只在回调内有效；成功 `Lookup.absent` 才能说明权威缺失。整体 outage/schema/integrity 失败不变成空列表、空历史或一串 gaps。
- `mutate` 先比较/replay 原 receipt，再运行决定回调；同 key 的请求比较使用 `canonicalJson`。所有读行、absent 观察、Review 成员、alias/external claims、stage binding 与 retired 状态参与同一仲裁；不能仅对写行 CAS。回调可能重算，不得上传、启动宿主操作或做外部副作用。
- 图、全部历史版本、固定 PacketBundle、local-ID 映射、identity claim、evidence binding 与 receipt 原子提交。相同 immutable ID 的已有值必须匹配，不能静默覆盖。回执成功值必须 JSON 安全，不带 Uint8Array/Map/provider 对象。
- `CommitOutcome.rejected` 只证明本次没有新提交；无法确定 commit 结果的 provider 故障保留 `unknown` 和原 MutationKey。receipt 的 unknown/expired 不证明回滚，也不授权换 key。retainUntil/expiresAt 来自真实保证；不推算 replaySafeUntil。
- begin/put/inspect 在 metadata mutation 之外准备 immutable bytes；put 和 commit 都核对实际 stage scope、manifest 与访问事实。binding 与 retired claim 互斥；binding 是保留根，仲裁状态不可读不删除。commit 后立即可读，finalize 只能是可重放 bookkeeping。这些是实现要求，类型检查不证明 crash/GC 行为。
- Annotation query snapshot 固定 exact versions 和独立 expiry；无法保留这些版本时拒绝创建。cursor 保持 project/actor/filter/schema/order/snapshot/position，编码和解释由 Clients/Product 负责。
- Packet 永远读取固定 bundle，按原 itemIds 的全部 slots 分页，gap 也占位。应用在 `EvidenceStore.read` 之前检查 packet/item/ref 的精确归属、期限与权限；EvidenceStore 的 ref/access 不取代这项应用检查。后续读失败不改变原 completeness/digest，也不用 latest 补位。

原合同提升检查与消费方交接记录在 [Gate B 任务](../.controller/gate-b-contract-promotion.md)。

## 首次初始化（D-017 / D-018）

[根 D-018](../../../../v1/icomment/.docs/designs/phase-0-interface-issues.md#d-018显式命名空间与原子初始化)接受[Product 的唯一显式计划](../../../../v1/icomment/modules/product/.docs/bootstrap-contract.md)。Core 的 [ports.ts](../src/ports.ts)声明 `ProjectInitialization`、`InitializeProjectInput` 和 `MetadataRepository.initializeProject(input): Promise<CommitOutcome<ProjectInitialization>>`；没有额外 CRUD 或 bootstrap service。全部由现有 public index 导出。

`parseContract("projectInitialization", unknown)` 校验同 project 的三个对象、Project 恰含一个配置 source 且无 resources、active SourceConnection、空 draft Review v1（无 submitted 字段）、同一 createdAt 和 creator identity。sourceType 必须匹配 profile.sourceType；sourceVersion/profile.version 各自有效，不要求两个版本值相等。`parseContract("initializeProjectInput", unknown)` 额外校验固定 operation=initializeProject 的完整 MutationKey，以及 key 的 projectId/actorId 与计划相符。成员角色是显式事实，parser 不分配权限；Product 校验 facade project/actor，provider 在操作边界检查访问。

唯一 requestSignature 是 `canonicalJson(initialization)`，没有 `{initialization}` wrapper，MutationKey 另行比较。调用者发送前耐久保存完整计划与 proposed IDs，重试不刷新时间/profile/IDs。先输入/访问检查，再查成功 receipt；匹配 receipt 重放原 tuple，先于任何 absent 条件且不重置后续 Review。没有匹配 receipt 时，在同一仲裁内要求 Project/Source/Review 三者 absent，并与原 receipt 一起原子写入或完全不写。

同 key 的不同合法计划返回 idempotency-conflict；任一待建对象存在导致 version-conflict（details 可写 absent/exists，不虚构 Project/Source 数字版本）；坏初态/跨 scope 为 validation，权限拒绝为 permission-denied。provider ambiguous commit 保留原 CommitOutcome.unknown。receipt 可查询 prospective scope，但查询零创建；expired/unknown/outage 都不证明回滚或安全重发。初始化外的 read/mutate/capture/save 仍要求已存在项目，缺失为既有 not-found，不能隐式创建。

此为声明和纯值检查，不是存储实现；原子性、访问控制及恢复耐久性仍需 provider 实现验证。当前有界证据与消费交接见 [Core bootstrap task](../.controller/bootstrap-contract-consumption.md)，之前已验收记录不重开。

## 既有项目来源登记（D-021）

[D-021](../../../../v1/icomment/.docs/designs/phase-0-interface-issues.md#d-021既有项目登记另一来源)是共同语义来源。`MetadataWrites.sourceRegistrations?: ReadonlyArray<SourceConnection>` 已从 public entry 导出，继续使用 `MetadataRepository.mutate`；没有新增 repository 方法、整份 Project 写入或数字版本。Client 的 `{source}` 命令输入由 Clients 拥有；普通签名为 `canonicalJson({source})`，不复用初始化的无 wrapper 特例。

`parseContract("sourceRegistration", unknown)` 复用 SourceConnection 的封闭 JSON 校验并要求 active，返回复制后的冻结 SourceConnection。它保留 externalIdentity 的原始精确值以及独立的 sourceVersion/profile.version；原 `sourceConnection` parser 仍可读取 offline/revoked 历史值。

[`validateSourceRegistrations(project, existingSources, registrations)`](../src/source-registration.ts) 是无 I/O 的纯检查，返回需要新增的 SourceConnection 数组；已有同 ID、完整同值和成员关系的确认，以及批内完全相同的重复值，不产生新增项。调用方必须提供同一仲裁中的完整本项目来源和所有待登记 ID 的已有匹配（包括异项目占用）；Core 无法证明查询完整性或权威不存在。输入/项目 scope 错误为 validation，ID 异值或精确 tuple 异 ID 为 version-conflict，已有记录/成员关系矛盾为 provider integrity；不修复数据或升级连接。

Provider 先重放匹配原 receipt，再核验当前状态，使用纯检查返回的新 ID 追加到最新 Project.sourceIds，同时保留原成员顺序、resourceIds 和其他字段，并与新 source 和 receipt 原子提交。不同 key 的合法同值确认允许产生本次 receipt；空新增数组本身没有旧命令 receipt 或恢复证明。unknown/expired/查询失败继续保留原 key/计划。真实两进程仲裁、crash、旧 v1 和两个 provider 的证据归 Storage/Product；Core 实际检查与交接见 [CORE-N01](../.controller/source-registration-contract.md)。
