---
schema: document
description: DancingAI 页内 Runtime 设计所需能力的源码缺口、具体断点、影响与关闭条件。
links: [./runtime-ui-design-brief.md, ./runtime-ui-source-audit.json]
---

> 2026-10-30 当前范围更新：本文录制/Journey 部分保留为原调查依据，相关 Page 功能和 mount 合同已移除。当前直接上下文路径见 [页面体验](inspection-feedback-experience.md)，不需要保存或 CLI。

# 页内 Runtime 能力缺口与问题定位

**后续实现更新：** 本文保留最初源码调查时点。v2 已接通参考图与若干控制器能力；最新问题根因、已修复项、端到端证据及仍缺的合同见 [v2 问题清单](runtime-ui-v2-gaps.md)。

本文件回答“究竟缺了什么、为什么缺、会影响什么、怎样才能证明已经补齐”，供产品与工程对接。设计背景、能力目录与调用签名在[设计交接文档](runtime-ui-design-brief.md)。这里不记录现有 UI 的布局、控件或交互组织。

## 调查范围与结论强度

检查对象为页内应用、Inspection Protocol / Client / Core / Server / Transport、相关视觉及状态能力，以及可选 Journey 记录接口。判断依据是实际类型、参数 guard、调用路径与保存/读取路径，避免只看函数名或早期文档。

本轮只做源码调查与文档核对，没有修改业务代码，没有启动用户页面或重演实际浏览器故障。因此，“已确认”指源码中可定位的接口/数据流缺口；实际部署、安装版本和浏览器行为未由这次调查证明。检查时间与文件 SHA-256 见[核对记录](runtime-ui-source-audit.json)。工作区存在并发修改，尤其是参考图片链路，需要把进行中的工程工作与稳定缺口分开。

| 编号 | 结论 | 问题层次 | 对设计的直接影响 |
| --- | --- | --- | --- |
| G01 | 已确认：独立全局状态 RPC 有名称，但没有完整合同及 Runtime handler | 公共接口暴露不完整 | 不可把“任意 Store 独立浏览”当作已经可调用 |
| G02 | 已确认：独立布局关系 RPC 有名称，底层分析存在，但 wire 返回链未接通 | 公共接口与结果投影缺失 | 不可凭一个 method 名承诺完整布局关系数据 |
| G03 | 已确认：提交结果未知时没有按原 mutation 查询创建结果的公共读接口 | 恢复合同及可关联数据缺失 | 无法可靠回答“刚才那次提交是否保存” |
| Q01 | 并发实现中：参考图合同、Runtime 保存/读取正在补充 | 页面到留存读取的端到端接通待核验 | 可纳入设计目标，不能宣称所有宿主已可用 |
| B01–B07 | 已确认的范围条件，不直接判为缺陷 | 宿主装配或产品能力边界 | 需要区分现成能力与新设计所要求的扩展 |

“缺口”不表示本次已授权修改底层产品，也不构成新的实施排期。每项给出建议责任模块与验证标准，便于另行安排。

## G01：`get_global_state` 只有目录名称，缺少独立远程读取链

**用户需要。** 不依赖某一个组件，选择已接入的 Store 或数据源，读取其当前全局状态。

**已经有的部分。** [RPC catalog](../../../capabilities/inspection/protocol/src/transport/catalog.ts)定义 `getGlobalState: "get_global_state"`。[AdapterRegistry](../../../capabilities/inspection/adapters/src/registry/adapter-registry.ts)实现了 `getGlobalState(adapterId, options)`；适配器合同也提供对应采集入口。[Client 的生态证据组合](../../../capabilities/inspection/client/src/evidence/ecosystem-evidence-lifecycle.ts)把它接成 `registerStateAdapterSlot`，供组件状态查询的相关全局状态使用。

**确切断点。**

1. [RpcMethodContractMap](../../../capabilities/inspection/protocol/src/contracts.ts)没有 `get_global_state` 的 params/result 映射。
2. [state family](../../../capabilities/inspection/protocol/src/component/state.ts)的 `StateMethod` 只有 `get_component_state`，没有独立全局状态选择、参数校验和结果校验合同。
3. 在 `client/src`、`runtime-ws-client/src`、`runtime-core/src` 中未找到 `get_global_state` / `RPC_METHODS.getGlobalState` 的 handler 注册。Server 的[权限分类表](../../../capabilities/inspection/server/src/transport/connection-authority.ts)包含该名称，但允许分类不等于执行 handler。
4. [Runtime dispatch](../../../capabilities/inspection/runtime-ws-client/src/request/runtime-handlers.ts)在查询适配器不处理、custom handler 也不存在时返回 `METHOD_NOT_FOUND`。

因此问题不是“系统完全不能读取全局状态”，而是**已有采集能力仅被组合到组件读取路径，独立远程入口未定义并连接**。`RPC_METHODS` 不能作为完整可用 API 清单。

**现在可以使用的路径。** 对已确认的 component 调用 `get_component_state`，在结果 `snapshot.relatedGlobalState` 中读取已接入适配器的结果；保留 adapterErrors、采集时间和序列化限制。这不能代替独立选择任意 Store，也不保证某个组件只返回与其业务严格相关的 Store。

**建议责任与补齐内容。** Inspection Protocol 定义合法的数据源选择、入参/结果、容量、错误及相关校验；Client/Adapter owner 决定哪些已获准数据源可枚举、可读取；Runtime 注册 handler 并声明能力。不能为了补接口让 UI 任意传模块路径或探测页面全局变量。

**关闭条件。** 在原会话中能发现被允许的数据源并读取；未接入、采集失败、超时、会话替换和结果截断有明确结果；类型目录、validator、handler、capability、消费者调用一致。需至少一个实际装配的状态适配器见证，单纯新增 catalog 名称不能关闭。

## G02：`get_layout_relations` 未连接到公共查询结果

**用户需要。** 理解同一现场中对象之间的包含、重叠、间距或对齐关系，并知道证据的采集范围与限制。

**已经有的部分。** [catalog](../../../capabilities/inspection/protocol/src/transport/catalog.ts)存在 `getLayoutRelations: "get_layout_relations"`。[EvidenceLayoutRelationAnalyzer](../../../capabilities/inspection/runtime-visual/src/relation/LayoutRelationAnalyzer.ts)可根据复制的视觉 box 计算关系，且返回 limitations。`create_visual_snapshot` 也接受 `includeRelations`，内部视觉采集可以使用关系能力。

**确切断点。**

1. [RpcMethodContractMap](../../../capabilities/inspection/protocol/src/contracts.ts)没有 `get_layout_relations` 的 params/result。
2. [组件视觉 wire 合同](../../../capabilities/inspection/protocol/src/visual/component.ts)只有 box、context、computed-style、style-sources；`CaptureVisualContextResult` 没有 relations 字段。
3. [快照合同](../../../capabilities/inspection/protocol/src/visual/snapshot.ts)返回 `VisualSnapshotDescriptor`，主要是 id、scope、target、viewport、时间和限制，不返回内部关系数组。
4. [Client 快照投影](../../../capabilities/inspection/client/src/evidence/visual-evidence-lifecycle.ts)确实读取 `includeRelations`，但给调用方的是描述符。不能从“内部采集过关系”推断“接口返回了关系”。当前 Runtime 组合中也未找到该独立 method 的 handler。

根因是**本地分析器与远程 UI 所需读取合同之间缺少明确出口**，不是必须从零开发布局分析算法。

**现在可以使用的路径。** `capture_visual_context` 已能返回 childBoxes/domBoxes；若工程选择在消费者侧调用公开的纯分析器，可以在同一次采集的中性数据上计算有限几何关系。需要显式做模型映射、限制处理与范围关联，这是一条需要接线的替代方案，不能写成现成 RPC。`detect_visual_anomalies` 可提供某些异常线索，也不能代替完整关系数据。

**建议责任与补齐内容。** 由视觉能力与 Protocol owner 选择：公开独立关系读接口，或在已有视觉合同中明确提供关系投影，或采用消费者侧纯分析器组合。要定义关系目标 ID 对应什么、坐标/viewport、数据新鲜度、maxRelations、limitations 与截断语义。

**关闭条件。** 消费者能从同一采集版本得到可解释的关系、参与对象与限制；对缺少子/DOM box、不同 viewport、现场变更、容量截断有可验证结果。仅返回 snapshotId 或内部启用 includeRelations 不算完成。

## G03：未知提交的“查询”无法识别原提交

**用户需要。** 点击提交后连接中断，用户需要知道刚才这一次是否已经保存，避免重复反馈。

**已经有的部分。** `CreateReviewIssueParams` 有 `clientMutationId`。[Core 的 IssueMutationStore](../../../capabilities/inspection/runtime-core/src/issue/issue-mutation-store.ts)保留有界 mutation 信息；[IssueService](../../../capabilities/inspection/runtime-core/src/issue/issue-service.ts)在创建路径中检查原 scope 和 fingerprint，并可返回 existing、范围冲突、输入冲突或结果过期。这是创建用例内的有限去重机制。

**确切断点。** 页内 controller 的[checkSubmission](../../../capabilities/inspection/page-control/src/controller.ts)执行的实质为：

```ts
const params = { limit: 20 };
const result = await transport.request({
  method: RPC_METHODS.getIssues, params, sessionId,
});
return { status: "checked", count: result.issues.length, truncated: result.truncated };
```

它没有按原 mutation 过滤，没有取得“这个 mutation 对应哪个 Issue”的结果，也不把结果关联成原提交的成功回执。返回最近 20 条的数量，只能说明这次列表查询完成。

问题不只是 controller 少写了一个过滤条件：

- [GetIssuesParams](../../../capabilities/inspection/protocol/src/issue/queries.ts)只有 componentId、status、severity、cursor、limit，没有 clientMutationId 查询字段。
- [IssueRecord / IssueSummary](../../../capabilities/inspection/protocol/src/issue/model.ts)不提供创建 mutation 标识。[Client 的 Issue 投影](../../../capabilities/inspection/client/src/issues/issue-protocol-projection.ts)也不把 Core 的原 mutation 身份投影成可用于查询的回执。
- [公共方法映射](../../../capabilities/inspection/protocol/src/contracts.ts)没有专门的创建结果 receipt/read-by-mutation 操作。`get_issue_trace` / `get_review_context` 先要求 issueId，而丢失首次创建回复时调用方可能恰好不知道 issueId。

因此这是**恢复 API 与关联数据的缺口**。即使翻完列表，凭相同文字、同一组件或相近时间匹配也不能严格证明是原提交。重复点击创建所返回的 existing 也不能被包装成一个无副作用的 receipt 查询：原 mutation 不在当前 cache 时，创建路径有其自身生命周期与约束。

**现在能保证什么。** 保留原冻结输入和未知状态，读取已经知道身份的历史结果，并向用户准确说明尚未确认。不能把 `checked/count` 解释为“刚才保存成功”，不能自动生成新 mutation ID 重发，也不能因没在 20 条内看到记录就断言未保存。

**建议责任与补齐内容。** Protocol / Core / Server 共同定义一个不会创建新 Issue 的原提交查询用例，明确 scope、原 mutation 身份、输入关联、留存位置和期限。需要区分处理中、已保留、已证明未执行、过期、不可判定；这些是拟议语义，不是本文宣布的新 API。Server 已留存但 Runtime 丢失、Runtime 已执行但 Server 未确认留存，两类事实也要分开。

页内应用在拿到这项能力后，再把查询结果接回原冻结提交；不要先用文案或本地猜测填补数据缺口。

**关闭条件。** 验证：创建成功但响应丢失；执行前断线；Runtime 回执存在但 Server 写入未知；服务重启；原会话被替换；超过留存期限；超过 20 条记录；同文本多次真实提交。每次查询都必须证明不触发新采集或创建，并准确关联原 mutation。只测正常提交不能关闭。

## Q01：参考图片处于并发接线阶段，不能固化成“完全缺失”

**用户需要。** 在反馈中附上期望效果、设计稿片段或示例图片；保存后按原图片继续阅读，且图片来源不会与 Runtime 实际截图混淆。

本轮检查期间源码发生了可见变化：最初只有 Shared/Protocol 图片模型与 guard；后续检查已出现 method catalog / contract map、创建参数、Issue 元数据、Core 字节存储和 Client 读取 handler。具体文件有：

- [ReferenceImage / ReferenceImageDraft](../../../capabilities/inspection/shared/src/contracts/reference-images.ts)。
- [create_review_issue 参数及结果关联](../../../capabilities/inspection/protocol/src/issue/commands.ts)。
- [get_issue_reference_image 选择与结果](../../../capabilities/inspection/protocol/src/issue/reference-images.ts)。
- [Core IssueService](../../../capabilities/inspection/runtime-core/src/issue/issue-service.ts)中的 reference image 保存/读取。
- [Client Issue RPC](../../../capabilities/inspection/client/src/issues/issue-rpc-lifecycle.ts)中的 handler 与原 Issue revision 检查。

因此不再把它列为“只有类型、没有 Runtime 实现”。最终源码复核时，具体剩余断点如下；这些是检查时点的事实，不代表并发工作结束后的状态：

| 层次 | 查到的源码事实 | 影响 |
| --- | --- | --- |
| 公共调用类型 | `RpcMethodContractMap` 已新增 `get_issue_reference_image`，但同文件 `RpcContractMethod` union 及它引用的方法族尚未包含此方法 | 直接使用公共 `transport.request` 的泛型约束仍不接受这个新方法；有 map entry 不代表完整发布 |
| 页内输入→提交 | [page-control controller](../../../capabilities/inspection/page-control/src/controller.ts)构建 CreateReviewIssueParams 时只有 clientMutationId、selection、annotation、includeScreenshot；PageInspectionController / snapshot 未接入 referenceImages | 普通页内提交链尚不能把用户选择的参考图传入已有 Runtime 图片能力 |
| 冻结提交输入 | [freezeReviewSubmission](../../../capabilities/inspection/page-control/src/submission.ts)只复制并冻结 selection 和 annotation，其他字段通过浅展开传递 | 若新调用方传 referenceImages 数组，会保留调用方对象引用，尚不能保证图片输入与原 mutation 一起固定；需纳入新的值复制语义 |
| Server 留存 | 最初检查时只传递 original screenshot；收尾复核发现 [storeCapturedIssue](../../../capabilities/inspection/server/src/issues/request.ts)已新增 readOriginalReferenceImages 并传给 storage.createIssue，[IssueStore](../../../capabilities/inspection/server/src/storage/types.ts)也已新增 StoredReferenceImage[] 和 readReferenceImage | 此段已进入实现，撤回“Server 完全无字节接线”的判断；仍需验证实际存储实现、重启读取与丢失回执的恢复 |
| 读取路由 | Client 已注册 getIssueReferenceImage handler，Server 存储端口在收尾时新增；本轮未取得原 Runtime 关闭后的完整读图见证 | 在线 Runtime 可读、存储端口存在、持久读图可用需要分别证明，不能互相替代 |

[源码核对记录](runtime-ui-source-audit.json)保存这些判断的文件身份与检索结果，并记录收尾时发现并复核的源码变化。传输大小预算正在同步调整，本次未运行大小边界或重启读图实验；不能据现有函数名声称这些路径已被验证。本文为注明时点的调查材料，后续代码变化需重新确认这些断点，不能据本文阻断已经完成的新实现。

**建议责任。** 正在维护参考图的 Protocol / Core / Server / Page 组合拥有者继续完成链路核验；本次文档工作不覆盖或改写其进行中的代码。

**关闭条件。** 用真实上传字节完成页内提交→原 Issue 元数据→按原 revision 读图→选定存储模式下重开读取；验证 PNG/JPEG/WebP、数量/字节/尺寸限制、传输断开、revision 冲突、原图缺失及同内容不同附件身份。必须证明保留的是用户原图，未被标成 Runtime screenshot。实际能力若只支持当前会话内存，应把这一边界明确留在文档中。

## 已查明的范围条件，不直接判为缺陷

### B01：提交前截图预览、自由配置采集项、采集进度尚无统一公开合同

`get_review_issue_capture_plan` 返回 readiness/intent 与策略；它不返回采集出的图片，也不发起采集。`get_issue_screenshot` 需要已经存在的 issueId 和 referenceId。`capture_visual_context` 返回结构化视觉事实，不返回图片字节；创建参数明确接受的采集开关是 includeScreenshot。

因此，如果设计需要“提交前预览这次精确画面”“手动切换每一类证据”“展示真实采集百分比”，需要新增相应数据供给，而不能从已有字段推导出来。[截图 provider](../src/screenshot-provider.ts)有采集实现也不等于存在公开的预览事务、冻结结果复用或进度事件。现有基线仍可表达计划、等待与最终分项结果。

**需要补齐时的责任。** Capture / Client / Protocol 明确预览属于哪个目标、结果存活多久、提交是否复用同一字节、现场变化如何处理、取消如何释放；进度事件需定义真实阶段及关联。验证不得因预览后提交而不知情地采集两次。

### B02：源码接口返回文件位置，不返回文件全文或编辑能力

[GetComponentSourceResult](../../../capabilities/inspection/protocol/src/component/query.ts)是 `{componentId,source:{file,line,column?}|null}`。[Runtime 查询适配器](../../../capabilities/inspection/runtime-ws-client/src/request/component-query-adapter.ts)把已有 SourceLocation 投影出来，没有源码全文读取。这是定位能力的合同边界，不能把 file 字段当作浏览器可直接 fetch 的授权路径。

若设计需要编辑器跳转、代码预览或修改，应由具备工作区权限的宿主提供明确入口。不存在映射时仍然允许反馈，不应猜测路径。关闭新的源码阅读需求要验证文件范围、版本、缺失文件及与当前 use-site 的关联。

### B03：视觉比较不是像素差异引擎

[VisualDiffService](../../../capabilities/inspection/runtime-visual/src/diff/VisualDiffService.ts)比较 box、样式与异常；`screenshotChanged` 比较两个已提供 screenshot 值是否不同，并在缺图时返回限制。它没有逐像素差异位置、差异热图或相似度计算。

因此，新设计可以表达已有结构化比较；若需要拖动查看两幅原图，需要另外取得两幅图片及其范围；若需要像素热图，需要补图像比较算法与数据接口。`screenshotChanged:false` 在缺图情况下不能解释为“画面完全一致”。

### B04：有认证传输库，不等于页内应用已经接入认证服务

[BrowserDevtoolsTransportOptions](../../../capabilities/inspection/client-transport/src/websocket.ts)接受 authentication；[页内 mount options](../src/index.ts)没有暴露或组装该认证供应者，而是使用本地 / 已准入项目端点。仅更换为某个认证服务 URL 不能完成票据、可信绑定与权限失效处理。

这属于宿主组合范围，而不是传输库没有认证功能。若首轮选择本地开发页，可按已给出的本地范围设计。若要支持认证服务，需要宿主提供短期票据与原绑定，明确重连/撤权语义；不能让设计师用一个“填写 token”的字段代替接入设计。

### B05：自然录制、场景执行、业务回放是三条不同能力链

2026-10-11 J55更新：以下为原调查结论；当前Page已退出旧服务形状，采用[借用会话与固定依据合同](recording-session.md)。下文`PageJourneyOptions`所处旧Page文件已被替换，不能再据其配置新宿主。三类能力的职责区别仍成立；真实新宿主接受由J55记录。

[NaturalRecordingService](../../../capabilities/journey/src/contracts/natural-recording.ts)有 begin/observe/mark/pause/resume/finish 和 receipt/read，没有执行用户动作的 replay/run 方法。当时页内 Journey 接入需显式 `connectRecording`；原 `src/journey/contracts.ts` 的 `PageJourneyOptions` 可承接宿主提供的场景内容与状态，但这些呈现输入不等于通用场景执行合同。

现有[Page Recording HTTP](../../api/src/journey/recording/contracts.ts)是 record/read 权限入口。缺少某个项目的 connectRecording 配置，是该项目未装配录制；不能据此说整个 Journey 录制能力不存在。若新设计需要场景选择、执行、停止和重跑，应另行接入原执行拥有者，并定义可用动作、执行状态和原结果身份。

### B06：Inspection 创建接口不是讨论线程接口

[IssueAnnotation](../../../capabilities/inspection/protocol/src/issue/model.ts)是一份 content/severity/author；已有 Issue 命令是创建与 resolve/reopen。这个范围没有建立一套多人回复、编辑历史、@提及、接受或人工验证 API。

如设计要让用户就反馈继续对话，应复用 Feedback 的独立讨论合同和明确的 Issue→Feedback 关系，不能把新的回复追加到不可变的原始证据上。Inspection resolve 也不能显示成“已被用户接受”。这是跨领域接入条件，不是所有讨论能力均未实现。

### B07：数据留存与截图质量依赖实际宿主，不是统一产品保证

Server 可选择内存或持久存储；保存 Issue JSON 不自动保证其所有图片字节永久可读。DOM 渲染截图与浏览器实际像素截图的来源不同，跨域 iframe、受保护视频、污染 canvas 等内容各有边界。

这些需要从具体宿主与采集结果读出，不应写成“永远支持/永远不支持”。相关已有合同在[截图结果](../../../capabilities/inspection/protocol/src/issue/screenshot.ts)、[采样范围](../../../capabilities/inspection/shared/src/contracts/screenshot.ts)和[截图 host support](../../../capabilities/inspection/client/src/screenshot/screenshot-host-contract.ts)。首次设计可以覆盖有图、无图、部分范围、字节失效；更强保证需要对应的实际采集与留存见证。

## 本轮实际核对与后续使用

本轮对 G01/G02 比较了 catalog 名称、方法映射、family validator、Runtime handler 和已有内部能力；对 G03 追踪了原创建去重、wire 投影、查询输入及页内恢复读取；对 Q01 复读了并发变化后的合同与实现入口。核对记录同时列出文件哈希和检索范围，以免把工作区某个时刻的状态当作固定发布承诺。

修改相关合同后，需要重新核对本文件和设计交接文档中的对应能力；不能只改 API 表而保留过时的缺口结论。修复的关闭应引用真实调用、数据关联和失败恢复结果；只有截图或普通成功态不能证明这些协议与留存问题已经解决。
