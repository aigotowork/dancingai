---
schema: document
description: Capture 六个用户场景，连通正常、拒绝、过期与原意图恢复
---

# 场景地图

以下是从当前声明/实现推导的具体用户轨迹，用于理解职责；不是本轮已运行的产品录像。历史宿主执行只按[入口证据表](README.md)的范围引用。

## S1：评论尚未保存的文字

开发者把函数参数改了但尚未保存，在原 editor 选中一段并发起评论。普通历史 capture 路径同步记录 document/version/range，读取 dirty buffer，产生 frozen text、准确 quote 与可取得的上下文；预览保持原内容，用户后来保存源文件不会改变这份事实。受限工作区只读取允许选区，原全文显示明确缺口。

若准备期间原文档改变或关闭，拒绝本次晚到结果并要求重选，不读取稍后 active editor 替代。空选区、多选区、切开 surrogate/CRLF 或超出允许预算分别拒绝/保留 missing，不能伪造完整版本。当前文件意见的普通 selection 分支则只用 `readEditorTextQuote`，随后由 Editor/Feedback current-file 保存可变意见；不以“有 quote”声称历史 Capture 已提交。

I：[Editor 选取](../../vscode/src/index.ts#L53)、[freezeText](../../vscode/src/index.ts#L91)、[文本规则](../../src/text.ts#L61)、[当前引文](../../vscode/src/text-quote.ts#L15)、[当前调用者](../../../../apps/vscode/src/file-feedback/experience/review-session.ts#L198)。

## S2：保留网页一块区域并遮住账户名

审阅者在获准顶层页面拖出 region，再明确遮挡账户名。adapter 固定原几何与 permission；screenshot broker 核对原 tab/window/document，再捕获可见 PNG。裁剪和黑色遮挡先作用于像素，之后才编码和计算 manifest；得到有界附件和 `atomic:false` 的变换事实。此时只是取得证据，业务保存仍是独立批准。

```mermaid
sequenceDiagram
  participant U as 审阅者
  participant A as Browser adapter
  participant H as Chrome screenshot broker
  participant D as 原 Document
  U->>A: 选择 region 与遮挡
  A->>A: 固定几何/权限/世代
  A->>H: 请求本次可见截图
  H->>D: 复核原 tab/window/documentId
  H->>H: captureVisibleTab 原 window
  H->>D: 再检查导航、active tab、zoom
  H-->>A: 原 PNG 或 context-changed
  A->>A: 裁剪/遮挡/编码/摘要
  A-->>U: 有界事实与精确 PNG，或明确失败
```

切换 active tab、导航、缩放变化、不可证明 viewport 变换或遮挡 renderer 失败会拒绝，不延迟到另一个页面截屏，也不回退未遮挡图。当前默认 Browser 通用 Feedback 只取 bounded text；本场景的 screenshot capability 和原宿主证据不能扩张成该默认界面的功能证明。

I：[screenshot pipeline](../../browser/src/screenshots.ts#L21)、[broker](../../browser/src/chrome/screenshot-broker.ts#L22)、[默认文字宿主](../../../../apps/browser/src/feedback/.archive/worker.ts#L91)；E：[原截图验收](../../browser/.controller/screenshot-region.md)。

## S3：历史目标出现两个候选，只打开明确选中的 B

审阅者从旧 Target 发起 current resolve，得到同一完整 observation 中 A/B 两个候选。界面可以重排它们，但用户选的是原 `candidateKey` B；`selectObservedCandidate` 核对完整 observation 结构，host 再比对保留原件、资源关联及当前落点。成功只滚动/高亮 B，不触发页面业务点击，也不修改旧 Target。

如果 B 在选择后卸载、页面导航或会话撤销，返回 `selection-expired`；即使 A 仍匹配也不替代。伪造/跨观察/关系错误返回 invalid-input。用户可重新观察和选择；若想看当时内容，另走 historical，不能以当前 A/B 文本补旧历史。

I：[公共选择器](../../src/observation.ts#L66)、[保留观察](../../browser/src/resolve.ts#L180)、[明确打开](../../browser/src/open.ts#L33)、[历史 handle](../../browser/src/history.ts#L33)。

## S4：给 Git 被删除的旧行写意见，再读回双侧历史

开发者明确选仓库、base/head 的 commit/index/working-tree 和两条路径，确认同一预期资源，打开自有 comparison。用户选择旧侧删除 hunk，Capture 将 target 绑定 base，同时冻结 head 上下文和两侧事实。之后进入原本机 Comments/确认保存流程；提交成功后历史阅读仍对应原侧和原字节。

若 base/head 可变输入已变化、所选侧没有文字、comparison 已关闭或 token 外来，则拒绝并保留待写正文。缺任一完整历史侧时只展示真实片段/缺口，不拼出完整 diff，不跳到新侧同一行。普通文字降级是另一次明确选择。两侧先后采样，不能宣传为原子 Git snapshot。

I：[comparison](../../vscode/src/git-comparison.ts)、[多 revision 捕获](../../vscode/src/git-capture.ts#L19)、[历史重建](../../vscode/src/git-history.ts)；E：[原双 provider Git 验收](../../vscode/.controller/git-comparison.md)。

## S5：保存回复丢失后，重开时仍核对原意图

用户批准原 preview、正文、资源选择及缺口，宿主把完整 target/key/request/attachments 先写入 journal。共享 coordinator CAS 接纳一次，stage 原字节后 submit；服务端可能已经保存，但回复丢失。本机保留 unknown，用户重开原项目后 recover 只查原 receipt；找到并核验后显示 committed。

找不到/过期/不可用都继续 unknown；换当前项目、换 Actor、重读当前源文件或生成新 mutation key 不能“修复”原未知。在权威 receipt 已拿到但本机记录失败时，显示 committed/localRecord failed。Node journal 达容量时保留旧记录，close 等实际已接纳操作完成。

CLI/Editor 的显式原计划重试是有差别的分支：只有权威返回仍有效的 replaySafeUntil、用户选择 execute/apply/resume 且原前提通过，才继续同一原计划；query-only recover 不派发。native manifest 文件后来变了也不替换固定计划字节。

I：[共享交付](../../delivery/coordinator.ts#L33)、[Node journal](../../delivery/node.ts#L117)、[CLI 重试前提](../../cli/src/import-control.ts#L207)、[Editor 模式区别](../../vscode/src/delivery.ts#L393)。

## S6：把保留 Inspection Issue 明确转为 Feedback

审阅者选择 retained session、Issue 和 expected revision，另写 Feedback 正文。page-review workflow 核对完整 user Actor、Project 和已登记 Inspection Source，读取原 snapshot，校验原 archive 字节与 digest，形成固定 request。用户确认显示的缺口与 digest 后，workflow 借 Capture Node journal 交付给 Feedback。

如果原 revision 不符或 snapshot 摘要不同，拒绝，不回到 live Runtime 重新采一份替代；若 archive 只含 screenshot/state 等引用，就保留 missing slot，不能把完整 JSON 等同专业 payload 完整。原外部 identity 命中仅支持语义核对，不伪造原 receipt。保存 Feedback 不改变 Inspection resolved，也不证明 Feedback 已被人工验收。

I：[workflow admission/prepare/execute](../../../../workflows/page-review/src/.archive/workflow.ts#L24)、[archive 映射](../../../../workflows/page-review/src/.archive/mapping.ts#L29)。Inspection 数据身份和历史读取回到[原领域模型](../../../inspection/.docs/.archive/modeling/README.md)。

离线交接是后续另一种读取：用户导出已有固定 Packet，`exportPacketBundle` 只读原 Packet/证据；同伴 `inspectPacketBundle` 离线核验 complete 或 partial。manifest 完整性通过不补齐缺失 payload，也不改变意见或验收状态。API 与发布未知边界见[宿主适配](host-adapters.md)。

[返回入口](README.md) · [交付与跨域责任](delivery-and-boundaries.md)
