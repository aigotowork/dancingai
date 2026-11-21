---
schema: "document"
description: "Core 公开领域契约、纯用例与调用方责任说明。"
links: ["../src/index.ts", "../src/types.ts", "../../.docs/.archive/domain-model.md", "../../../../v1/icomment/.docs/designs/phase-0-interface-issues.md"]
---

# Core callable contract

Core 的公开类型与纯函数位于 [`src/index.ts`](../src/index.ts)，字段定义位于 [`types.ts`](../src/types.ts)，运行时边界位于 [`boundary.ts`](../src/boundary.ts)。模块只拥有领域事实、不变量、纯用例决策和接口类型；[当前领域模型](../../.docs/.archive/domain-model.md)说明用户语义，[应用装配](../../application/.docs/.archive/composition.md)维护跨模块消费边界；[原 D-001–D-016](../../../../v1/icomment/.docs/designs/phase-0-interface-issues.md)保留决定依据。此文说明如何消费声明，不另抄字段表。

## 结构与依赖

```text
core/
  src/index.ts          公开消费入口
  src/types.ts          领域值、命令、结果、所有权上下文
  src/boundary.ts       unknown/JSON → 可验证领域值
  src/ids.ts            branded IDs、UTC 时间、JSON 边界
  src/integrity.ts      冻结字节摘要/表示值；无 hash I/O
  src/canonical-json.ts 命令语义签名的现有 JSON 规则
  src/validation.ts     Project/Resource/Revision/Evidence 图不变量和 CaptureDraft
  src/lifecycle.ts      workflow 与 locationStatus 的独立变更
  src/resolution.ts     完整候选、引用核验、明确选择
  src/reviews.ts        原固定 Packet 读取与证据摘要
  src/mutations.ts      原 mutation 身份、收据和结果的纯类型
  src/ports.ts          可移植应用结果、metadata/evidence 端口
  src/fixtures.ts       可导入的合成输入、期望、不变量和限制
  src/integrity-fixtures.ts 真实摘要的合成冻结字节向量
  src/internal.ts       非公开的拒绝结果、复制冻结
  test/                 public-entry 行为检查和 consumer 类型负例
```

Core 运行时代码没有外部包依赖，也不导入 Node、HTTP、存储、宿主、UI 或 AI SDK。ESM JavaScript 与 `.d.ts` 由锁定的 TypeScript 5.9.3 构建；Node 内置 test runner 只用于测试。已验证运行环境见 [任务证据](../.controller/phase-0-core-contracts.md)，不由本模块制定全项目运行时政策。

| 调用方 / 提供方 | 使用 Core 的内容 | 对方提供的能力 / Core 限制 |
| --- | --- | --- |
| Sources | SourceProfile、Resource/Revision/Target/Evidence、ResolutionCandidate | 宿主采集、规范 ID 映射前的观测、resolve/Open、document/generation validity；不得把 DOM 或编辑器对象放入领域值 |
| Clients | CaptureInput、MutationOptions、DomainResult、ApplicationResult、ByteManifest | 通用 DTO、单次调用/传输边界与 schema/cursor；持久队列属于实际应用/宿主，不复制领域状态 |
| Storage | FrozenAnnotation、MetadataRepository、EvidenceStore、MutationReceipt | 精确历史版本、线程一致读取、字节读取、并发唯一性、原子写入/收据与恢复 |
| Feedback application | 全部纯用例函数、MetadataRepository、EvidenceStore | 注入 IDs/时间、权限判定、事务编排、审计记录、服务组合；这是组合责任，没有在 Core 实现 |

## 边界与身份

`parseContract(kind, unknown)` 返回 `DomainResult<DomainContracts[kind]>`，检查普通 JSON、必填字段、封闭字段集合、判别联合、时间、范围和局部不变量，并返回复制后的冻结值。`parseContract("captureInput", value)` 是应用捕获写入边界；`buildCaptureDraft` 内部也调用它。完整 `DomainContracts` 名称表以声明为准。

ID 构造器 `asProjectId` 等只校验非空不可交换的字符串，不生成 ID，也不能证明实体存在。构造器失败抛 `TypeError`；外部实体 JSON 应通过 `parseContract` 获得结构化 validation 结果。全部时间要求 UTC `Z`，接受秒或三位毫秒精度；不默默换算本地时间。JSON 拒绝循环、undefined、NaN/Infinity、SDK 类实例、函数、符号键、稀疏数组和访问器，并有深度上限。它不是任意大载荷的传输保护，字节限额由 Sources/Clients/应用入口实施。

局部形状正确不表示图关系正确。`validateAnnotationGraph(annotation, context)` 使用调用方传入的只读映射核验资源/版本、项目、证据和 file/snapshot contentRef。不同 revision 的证据仅允许明确 `environment`（同项目）或 D-009 的 `context`（同 Resource/project）；对应 Revision 必须在显式校验图中。primary/visual/operation 仍须目标 revision。外部引用不会触发任何网络读取。

D-021 的 `parseContract("sourceRegistration", value)` 与 [`validateSourceRegistrations`](../src/source-registration.ts) 分别检查 active 来源输入及 authoritative source/member 快照。前者复用 SourceConnection，不创建宿主或 Client DTO；后者只返回新增来源，不替换 Project、不提交 receipt。消费前提和错误边界见[应用合同](application-contracts.md#既有项目来源登记d-021)，实际证据见 [CORE-N01](../.controller/source-registration-contract.md)。

## 文本坐标（D-008）

[`LineRange`](../src/types.ts) 单点声明一基行/列，列为 UTF-16 code unit。起止列同时提供时起点包含、终点排除；终点为下一行第 1 列不包含该行字符。只提供一个列端点被类型及运行时拒绝；两列都省略表示 startLine..endLine 整行闭区间。`text-position` 是声明 unit 下的零基半开区间，允许 utf16 或 codepoint。

坐标针对捕获时的固定表示。CRLF 是一个行分隔符；列不横跨分隔符，但在保留 CRLF 的 UTF-16 text-position 中 CR、LF 分别计一个 code unit。Core 检查字段组合、整数与顺序；它没有根据范围数字判断真实文件长度的能力。实际文本边界、编码、换行和脱敏转换由 Sources 核对；不得用规范化文本偷偷替换捕获表示。[`textCoordinateFixture`](../src/fixtures.ts) 提供 emoji/CRLF、跨行终点、整行和非法单端点的共同样本。

## 捕获与缺证据

```text
来源捕获事实 → 应用注入规范 ID/正文/作者/mutation → buildCaptureDraft(input, context)
  → CaptureDraft(annotation + evidence + gaps)
  → 应用原子保存捕获与幂等收据
```

`EvidenceRef` 只有 evidenceId/revisionId，不嵌套循环对象。Revision 的 partial/unavailable 必須有具体 gaps。捕获时缺失的 Evidence 使用 missing 分支，只带 gap，不允许 content/digest/manifest；不存在用空文本、空 blob 或假摘要填洞的路径。以后读取失败用独立 `EvidenceReadResult` 表示，原本完整证据的 digest、completeness 和历史元数据保持不变。摘要真实性和字节可读性由 EvidenceStore 核验；Core 不执行文件或图片读取。

可恢复的截图/内容缺口保留正文并产生 partial 草稿；blocking gap 返回 `evidence-gap`，不假装完成捕获。调用方保留尚未保存的用户输入。SourceProfile 是可序列化能力快照；`validateCaptureProfile` 核对 target/selector/content kind，宿主的实时可用性、最小采样和大小预算由 Sources 实施。

## 状态与验收

合法转移以 [`lifecycle.ts`](../src/lifecycle.ts) 中的表为唯一可执行规则：draft → submitted → in-progress → awaiting-verification；失败可以回 submitted；验收进入 resolved，拒绝/新问题进入 reopened，再次处理进入 in-progress。归档的允许来源也由同一 lifecycle 表定义。公开数据只使用 `in-progress` 与 `awaiting-verification`，没有别名兼容层。

`transitionAnnotationWorkflow` 不提供无凭据 verify/reopen 入口。`recordAnnotationResolution` 必须返回处理事实和新 Annotation；human authority 要求 user actor，明确 project-policy authority 必须带 policyId/decisionId。应用负责确认这些身份/策略事实已经被授权，Core 不实现认证。AI 回帖、处理成功和定位成功均不能单独产生 resolved。

`updateLocationStatus` 与 `applyTargetResolution` 只更新 locationStatus/version。历史 Target、evidenceIds 和 workflow 不变；not-found → stale，ambiguous → ambiguous，candidate → partial；not-attempted 保留当前定位状态。resolved 需要验收这一要求不等于定位必须 exact：人可以明确验收保留 stale 的历史意见。

## 完整候选（D-007）

`Resolution.candidates` 是唯一权威集合。每个 `ResolutionCandidate` 包含一个落点的 candidateId、可区分 label、resource/revision、locators 和按 selector 分组的 reasons。exact/candidate 恰好 1 个；ambiguous 至少 2 个；not-found/unsupported/not-attempted 为 0。边界拒绝重复 ID、重复同落点、不可区分标签和不一致 revision；分数只作为理由，不能自动生成 exact。

```ts
const result = selectResolutionCandidate({
  resolution,
  selection: { resolutionId: resolution.resolutionId, candidateId: "row-B" },
  target: historicalTarget,
  observedRevision,
});
```

`validateResolution` 核验 observedRevision 确实属于 historicalTarget.resourceId，并核验候选与该观测一致。候选选择按 `(resolutionId,candidateId)` 查找，重排数组不会把 B 换成 A；未知 ID 或错尝试返回 validation。返回候选不会创建新锚点，不修改 Target/Evidence/workflow，也不把 ambiguous 偷改为 exact。

Sources 必须在 Open 前重验 document/session/generation、观测 revision 和元素/buffer 生命周期；这与 Core 的不可变记录存在是不同事实。Core 不包含 `selection-expired` 宿主语义，不能因选中 candidate 就声称已经安全打开或高亮。网页与文件的纯选择证据见 [`dynamicElementFixture` / `editorCandidateFixture`](../src/fixtures.ts)。

## 原固定 Packet 与收据读取

`Packet`、`PacketItem`、`SubmittedReview` 和原命令输入类型保留原始资料的版本、身份、顺序与 gaps。`summarizeEvidence` 只投影已经观察的证据元数据，`packetItemIdForAnnotation` 保留原 item 身份规则。当前 Core 不提供旧 Review/Packet/正文/线程写入工厂。

`readPacketItem` 在授权/到期检查后返回 packet/item/annotation version/target revision，缺项同样携带这些依据及 gaps。应用先执行整包权限判定，并在读取原字节前核验 packet/item/ref、期限与权限。读取不会重新生成 Packet、替换历史版本或写入当前记录。

`MutationKey`、`MutationReceipt`、`MutationResult` 保留原 project/actor/operation/clientMutationId、requestSignature 和结果，供独立 history/intent reader 解释原资料。`canonicalJson` 仍提供原命令语义的确定性 JSON 表示；它不是摘要或认证凭据。这里没有 receipt 执行器、自动重放或持久事务；当前业务写入使用 Application Service/契约入口。

## 结果与兼容边界

`DomainResult` 是 `ok/value` 或 `ok/error`。错误只表达纯领域判断：validation、version-conflict、invalid-transition、idempotency-conflict、evidence-gap、not-found、permission-denied、unsupported、packet-expired。确定性拒绝的 retryable 为 false：相同输入不会凭重复调用变为正确。网络、上传和存储暂态故障及 Client 错误映射由其他模块定义，历史推导见原 I-007；这里没有 HTTP 状态码或 transport requestId。

这是 private 包，保留当前 `@icomment/core` 身份和显式 exports。消费者引用公开入口和 fixtures subpath，不能依赖 `internal.ts` 或复制字段表。改变公共语义须在当前绑定 Task 协调真实消费者，不能让 Capture/Clients/Storage 各自维护一套状态。

## 已识别的下游接口依赖

I-014 的发现与 D-009 提案来源见 [Core 图评估](../.sketches/gate-a-contract-gaps.md#i-014base-target--head-context-的精确缺口)。Core 已允许同 Resource/project 的显式另一 revision 作为 context，并由 `headContextGraphFixture` 验证 Annotation 的关系一致性；未放宽其他角色，也没有改变旧证据 revision。完整写集、附件 staging 和 unknown 恢复已有公共应用端口与实现，分别由 Clients、Feedback application 与 Storage 拥有；见[当前装配](../../application/.docs/.archive/composition.md)。

原 I-007/I-005/I-015/I-016 记录错误、分页、摘要和身份策略的推导；现行消费者读 Clients、应用和 Storage 公共说明。Core 的 pure checks 与类型声明不代替提供方或宿主的真实执行证据。

## 公共应用边界与原 Gate B 依据

完整性值、canonicalJson、应用/provider 失败与持久化端口的唯一迁移说明见[application-contracts.md](application-contracts.md)。该文档明确记录旧 CoreUseCases/HistoricalReadPort/EvidenceReadPort 的移除和实际 consumer 映射；没有第二套权威 saveDraft。端口声明不改变纯 DomainError，也不证明 provider 原子性、字节真实性或崩溃恢复已经实现。原合同提升证据见[Gate B 任务](../.controller/gate-b-contract-promotion.md)，Gate A 历史记录保留原样。
