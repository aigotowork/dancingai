---
schema: document
description: Capture 的身份、冻结证据、定位观察及打开生命周期
---

# 事实与导航

以选中编辑器中的 `总价 = 单价 × 数量` 为例：用户要保留的是当前缓冲区里的确切文字，而不是稍后磁盘上恰好同路径的文件。Capture 先同步固定原 document、version 与选区，再形成可传递事实。选区可能拥有 UTF-16 位置、引文、行列等多个 selector；它们描述定位依据，不自动成为资源身份或访问授权。

## 关键概念与身份

| 概念 | 作用与身份 | 生命周期及拥有者 |
| --- | --- | --- |
| SourceAdapter / SourceDescriptor | `profile/capture/resolve/open` 与实际支持条件；描述可早于项目注册 | adapter/宿主创建和释放；声明 `available` 不免除运行时前提 |
| SourceCaptureRequest / CapturePolicy | 明确 Selection、full/selection 策略、字节预算与取消信号 | 单次操作；宿主负责读什么、何时允许读 |
| CaptureFacts | `captureId` 下的来源、resourceHint、revision/target/evidence 与 gaps | 取得后保持原事实；本地 key 只在该 capture 内有效 |
| RevisionFact / Target | 当时的表示与用户指向；`revisionKey` 将 target/evidence 归到同一版本 | 本地事实到业务图时由 Feedback 绑定规范身份 |
| EvidenceFact / CapturedAttachment | inline 内容、已取得 acquired 的元数据、或 missing；真实 `Uint8Array` 单列 | 调用者保留独立字节副本并按不可变使用；不在恢复时重采 |
| ByteManifest / ContextGap | 长度、mediaType、表示与 SHA-256；缺口描述当时未取得/有限的内容 | Capture 生成真实内容描述，业务方决定是否可继续并明确接受 |
| SourceBinding | 应用提供 `sourceId`、可选 `knownResourceId` | `bindCaptureFacts` 显式绑定；路径、URL 和标签不能代替 |
| SourceResolution | `observationId` 下完整本机 revision/candidate facts 及 HostValidity | 每次 resolve 的当前观察，不改原 Target/Revision |
| ObservedCandidateSelection | 原 `observationId + candidateKey` 选中的落点 | 选择前可重排显示列表，不能以数组位置识别 |
| HostValidity | provider/version/context 的当前有效性条件 | host 每次 open 重核；结构正确不证明原观察可信 |

来源：D [公共类型](../../src/index.ts#L8)，I [文本取得与绑定](../../src/text.ts#L61)、[本机候选校验](../../src/observation.ts#L66)。规范 Revision/Target/Evidence 的完整语义由 Feedback Core/Clients 所有，本模型只说明 Capture 使用方式。

## 精确文本与缺口

`captureFrozenText` 对输入作独立拷贝，按明确选区或 whole action 处理。它拒绝未配对 surrogate，也拒绝选区切开 surrogate pair 或 CRLF。UTF-16 位置与 UTF-8 字节预算各有单位；反向选区归一化，空选区不能隐式扩大成全文。BOM、Unicode 和换行不归一化；BOM 文本走可保留精确字节的 acquired 路径。Node wrapper 用 SHA-256 对实际字节生成 manifest，不读磁盘或编辑器。

若正文 `A😀\r\nB` 被允许完整保留，full evidence 描述原字节；若只允许选中的 `😀`，选区仍是准确引文，全文是明确 missing slot。预算不够时，纯文本 helper 可返回 `ok:true` 的事实图，同时含 blocking missing evidence 和 `unavailable` revision；这不等于业务上可保存。Browser 的有界 DOM capture 则会对过大引文/序列化 facts 明确返回 `invalid-input`，不会把用户原选区截短。各 adapter 的取得政策必须分别阅读。

`bindCaptureFacts` 检查局部 key 唯一和引用闭合、acquired 元数据与附件长度/manifest 对应、missing 不携带字节，再产生独立 `CaptureGraph`。它没有分配规范 ID、stage、提交或重新计算所有附件摘要的 effect；Node journal 和后续接收方另有精确字节校验。一般脱敏由调用方在传入前完成，并重新映射选区及携带 redactions；不能把字符串截断当成脱敏。

来源：I [文本规则](../../src/text.ts#L6)、[预算/缺口](../../src/text.ts#L84)、[局部图绑定](../../src/text.ts#L143)、[Node 精确编码](../../src/node.ts#L12)、[Browser facts](../../browser/src/capture.ts#L7)。

## 历史、当前资源和明确候选

```mermaid
stateDiagram-v2
  [*] --> Historical: 已有原 Target 与 Revision
  Historical --> Observing: 显式 resolve 当前表示
  Observing --> Observed: 返回完整观察与候选
  Observing --> Failed: 无权限/上下文变化/预算不足
  Observed --> Selected: 用户选择原 candidateKey
  Selected --> Opened: 结构、原观察、关联和当前落点均有效
  Selected --> Expired: 原文档/内容/会话变化或已释放
  Expired --> Observing: 用户重新观察并选择
```

`open` 有四个意图：`historical` 展示原历史；`current-resource` 明确去当前资源；`candidate` 使用业务 Resolution、CandidateSelection 与 ObservationBinding；`observed-candidate` 使用原本机 SourceResolution 和明确 local key。最后一个分支避免为临时导航制造规范 Revision/Evidence ID，也没有 stage 或业务 mutation。 Browser 的 `current-resource` 只确认已明确关联的当前 document，返回 `targetLocated:false`；`opened` 不能单独解读为找到了历史目标。

`selectObservedCandidate` 只证明输入关系与完整性：原 target/revision 对应，状态与候选基数合理，所有 revision/candidate key 和 locator/reason 完整，选择来自同一 observation。它不能证明调用者提交的同形对象真是该 host 的观察。Browser/Editor 导航还要核对保留的原观察、source/resource/session 关联、buffer/document/generation 及真实落点。原来合法但现在过期时返回 `selection-expired`；不得把失效的 B 改开成仍在页面里的 A。

Browser 的历史 handle 读取本机冻结事实或应用预先取得的授权历史；缺内容时报告 unavailable/gaps，不拿当前网页补旧截图或旧引文。它创建的只读视图/object URL 由 source 释放，借入的 history handle 另由调用者释放。Editor 的历史读取同样保留原 Revision/Evidence basis；当前资源关联是另一项明确动作。

来源：D [open 合同](../../src/index.ts#L78)，I [候选结构选择](../../src/observation.ts#L66)、[Browser 当前观察](../../browser/src/resolve.ts#L127)、[Browser 打开](../../browser/src/open.ts#L33)、[冻结历史 handle](../../browser/src/history.ts#L7)，详细 Editor 合同见 [navigation](../../vscode/src/navigation.ts)。

[返回入口](README.md) · [看宿主差异](host-adapters.md) · [看具体场景](scenarios.md)
