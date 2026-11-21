# 当前文件处理声明与人工核对

`@dancingai/feedback/decisions` 提供处理声明、显式人的决定与所据内容，使用既有 current 文件读写和 Resource 读取。完整合同归 [Application declarations](../src/services/decisions/contracts.ts)，存储值与解释规则归 [Core declarations](../../core/src/model/decisions/contracts.ts) 和 [validation](../../core/src/model/decisions/validation.ts)。不新增中央 Actor、业务数据库或历史 Receipt。

## 事实权威

| 内容 | 权威与解释 |
| --- | --- |
| 当前反馈、目标、正文、状态 | 原 Annotation 文件；地址/key 改名就是身份变化，custom 状态原样保留 |
| 报告处理 | 新 Response 的 `handling.kind=processing`、正文、描述作者和时间；`statusIntent` 是想写的状态，不是状态成功回执 |
| 人的决定 | 新 Response 的显式 `verification` 与 `confirm/reopen`、说明、作者描述；服务不证明作者确为人或具有权限，宿主负责明确人的动作和准入 |
| 当时所据内容 | Response 内有界 `basis` 保存原 Annotation、可选指定处理声明及 Resource 描述；每份内容是当时读到的逻辑记录，不从后来文件现值倒推 |
| 图片/附件 | 保存已实际观察的 file、digest、byteLength，或缺失原因/未抓取 URI；字节不复制，失去原文件时不可从 digest 还原 |
| 已产生效果 | 本次调用的两个 step；记录保存与状态写入分别成立。当前文件读取只能证明当前存在，不是原动作回执 |

独立新记录类型与 Response 扩展两种表达经过比较：这里选择既有 Response 载体，以复用讨论关系和文件发现；使用明确版本字段防止普通回复被解释成处理/验收。新记录采用独立 YAML/Markdown 文件，`reply_to/thread` 指向规范化反馈地址。直接 `writer.create` 不预留普通回复序号；created_at 与当前查询已有无序号 Response 支持用于展示，不能声称它参与了普通回复的序号分配。

文件仍允许外部编辑，不是不可篡改审计库。`read` 对普通回复返回 `ordinary`，对未知版本/破坏的扩展返回 `invalid` 并保留原文。单独的 `reply`、`setStatus` 不创建 handling；看到 `resolved` 不能补造一次人的决定。

## 调用与完整操作

Node 宿主优先直接使用现有 owner：

```ts
import {createFeedback} from '@dancingai/feedback/node';
const owner = await createFeedback(input); // 原 host 的明确配置/生命周期
try {
  const basis = await owner.decisions.observe({feedback: address});
  // 展示依据，按后文 report/decide 合同提交。继续使用 owner.decisions。
} finally {await owner.close();}
```

`FileFeedback.decisions` 已组合新鲜 direct reads、原 Resource、独立 status、完整写 lane、索引变更 hint，以及 close/rebind guard。report/decide 在入队前复制输入；关闭等待已准入写完成，重新绑定撤回旧 facade。[实际 owner 测试](../test/current-decisions/owner.test.mjs) 覆盖这些行为。下面是为其他已有准入资源的宿主提供的底层组合合同，不需要 Node 调用者重复拼装：

```ts
import {composeCurrentFeedbackDecisions} from '@dancingai/feedback/decisions';

const decisions = composeCurrentFeedbackDecisions({
  reader,             // 相同已准入范围；每次 read 都读新源，不沿用之前的 carrier cache
  writer,             // 当前文件 create-if-absent；只创建这个文件
  setStatus,          // 已有独立状态 patch，不扩展原语义
  reference,          // 原 current 引用解析器
  readResource,       // 原 Resource 字节校验/URI 解释
});
const observed = await decisions.observe({feedback: 'notes/feedback.yaml', materials: ['notes/result.yaml']});
if (observed.ok) {
  // 宿主展示完整 basis 和缺项，由处理者明确提交；在宿主完整操作写 lane 内调用。
  const result = await decisions.report({address: 'notes/processing-1.yaml', basis: observed.value,
    author: '处理者描述', explanation: '已修复并检查所附结果。'});
  // 保存原 result，逐项呈现 record/status 效果。失败或未知都不自动重发。
}
const verification = await decisions.observe({feedback: 'notes/feedback.yaml', processing: 'notes/processing-1.yaml'});
if (verification.ok) {
  // 展示原要求、指定处理声明、新依据；下面的调用必须来自明确的人的选择。
  const result = await decisions.decide({address: 'notes/decision-1.yaml', basis: verification.value,
    author: '核对者描述', explanation: '对照原要求后确认。', choice: 'confirm'});
}
```

借用端口必须属于同一宿主范围和生命周期；组合本身不打开/关闭资源。`writer.create` 不能替换为 application 的 `service.create` 或 `createReply`，后两者可能先写回复计数器，会增加未在本合同中的效果。生产宿主采用已接通的 current owner，不另开不受 scan/admission 限制的旁路 store。真实 provider 底层组合示例归 [测试](../test/current-decisions/files.test.mjs)，其中只授权独立临时根。

`observe` 读取当前反馈、可选指定处理声明、双方声明的资源及显式附加 Resource。最多 32 个去重 owner/ref 槽，单材料字节读取上限 8 MiB，basis 最多 1 Mi 个 UTF-16 code units（JSON），最终记录最多 3 Mi。超限拒绝，不截断。没有枚举全部讨论、猜最近处理或抓取 URI；不是原子文件系统快照。材料缺失会留槽，读回不伪装完整；人在明确看到缺口后仍可作出带解释的决定。

`compare` 重读源和材料，区分 unchanged/changed/unavailable；反馈只改状态时额外标 `status-only`。比较完整逻辑文档而非 YAML 字节，格式、键序变化不制造冲突。材料相同缺失只说明已知缺口未变。`compare`、`observe` 和 `read` 均无业务写入。

| 原状态 | 服务支持的显式动作 |
| --- | --- |
| open | report → 声明处理并尝试 addressed |
| addressed | report → 新处理说明；confirm → resolved；reopen → open |
| resolved | reopen → open |
| 其他合法非空状态 | 保留原值并可读；本服务不提供动作，不偷偷映射 |

confirm 必须指定本反馈的一份有效处理声明；report 不选择旧处理声明；人的 confirm/reopen 必须有说明。声明的原要求与目前要求可以不同，但两者都在人的所读 basis 中明确保留。服务不能证明宿主真的展示了内容，也不替人判断业务效果。

```mermaid
sequenceDiagram
  participant H as 明确动作/宿主写 lane
  participant D as decisions
  participant F as 当前文件端口
  H->>D: report / decide(原 basis)
  D->>F: 重读 basis
  D->>F: 独立创建 handling Response
  Note over D,F: 失败或未知即停止
  D->>F: 再读原 basis
  Note over D,F: 有变更则保留记录并停止状态写入
  D->>F: 原 setStatus（一次）
  D-->>H: record 与 status 各自效果
```

当前 provider 是单 writer 文件体系，宿主串行整个操作；重读之后至 patch 之间仍有外部进程竞争窗口，没有跨文件事务或 CAS 保证。若以后需要更强一致性，应由 provider/owner 明确实现，不能把本合同描述成原子提交。

## 部分完成与未知

| record step | status step | 解释 |
| --- | --- | --- |
| not_attempted/none | not_attempted | 没有声明成功，状态未写 |
| unknown | not_attempted | 声明可能存在；保留原地址和输入，读回仅解释现在的文件 |
| saved | not_attempted/none | 声明已保存，状态未确认；整体 partial |
| saved | unknown | 声明已保存，原状态写入结果未知；不能由当前状态相等清除 unknown |
| saved | saved | 原调用观察到两个成功；以后外部编辑不改写本次结果 |

服务无 retry/resume/reconcile-write 方法，重复读取不写。宿主保留调用原输入、目标地址和 result；进程丢失原 result 后只能展示所读文件与其 `statusIntent`，不能恢复一个从未持久化的状态成功回执。修复部分结果由人看原事实后作出新的明确动作，不能换新地址偷偷重复未知请求。记录失败不自动删已产生内容，状态失败不撤回人的声明。

本服务完成只覆盖当前文件 W7 领域供给。[Task/证据](../../../../products/.controller/inspection-feedback-experience/tasks/decisions.md) 记录真实文件验证。API/CLI/UI 接入、宿主持续保留未知结果、旧历史决定迁移和用户验收归后续 owner。
