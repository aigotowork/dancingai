---
scope: project-user-documentation
status: draft
owner: DancingAI maintainers
related:
  - ../../README.md
  - ../../docs/integration.md
  - "../README.md"
  - "../AGENTS.md"
last_updated: 2026-09-14
---

# Audit Core：按需运行的 DOM 页面审计

`@dancingai/audit-core` 是开发环境中的纯 DOM 审计引擎。调用方传入一个 `Document`，它按 SEO、文档结构和浏览器最佳实践执行内置规则，并返回确定性的有界 JSON 报告。它不会常驻监听页面，也不会改变页面 DOM。

## 何时使用

在以下情况调用 Audit Core：

- 用户明确请求一次页面审计，或某个 Review 流程需要当前文档的规则结果。
- 需要在浏览器运行时之外复用同一套纯规则和报告格式。
- 需要把发现结果交给上层流程，再由上层决定是否展示或提升为 Issue。

审计属于请求时行为。页面注入、调用时机、结果传输和 Issue 提升应由 Client、Extension、Runtime 或其他调用方负责。

## 最小示例

```ts
import { runAudit } from "@dancingai/audit-core";

const report = runAudit(document, { maxFindings: 24 });

if (report.status === "found" || report.status === "truncated") {
  for (const finding of report.findings) {
    console.log(finding.severity, finding.message, finding.locator);
  }
}
```

`runPageAudit` 是同一函数的兼容别名。报告的 `status` 可能是 `unavailable`、`empty`、`found` 或 `truncated`；调用方应根据状态和 `limitations` 处理结果，不把 `empty` 当作错误，也不把 `truncated` 当作完整清单。

## 已实现事实

- 公共入口导出 `runAudit`、`runPageAudit`、`DEFAULT_AUDIT_LIMITS`、`AUDIT_SCHEMA_VERSION`、定位器工具和报告类型。
- 规则按 `seo`、`structure`、`best-practice` 分类，报告同时提供分类检查摘要、分类分数和整体分数。
- Finding 只包含 ID、类别、严重级别、消息、帮助文本、权重和可选定位证据。定位器是 CSS 选择器、页面锚点和短文本片段，不保留 DOM 节点。
- 默认限制为最多 32 条 finding、每条最多 3 个 selector、8 层 selector 深度、180 字符 selector、120 字符文本、240 字符消息和 32 KiB 序列化报告；调用方可在 `AuditOptions` 中收紧这些限制。
- 报告只使用有界 JSON 值，并以 `finding-limit`、`serialized-size`、`locator-limit` 等 limitation code 说明信息被省略的原因。

规则内容和上限以 package 源码为准；本页不复制规则清单。

## 边界与限制

**Audit Core 负责：** 规则执行、分数聚合、状态分类、定位器生成、报告截断和序列化大小控制。相同的可用文档与选项应得到相同结构的报告。

**Audit Core 不负责：** Chrome API、React/Fiber、网络、Server、存储、axe 等第三方引擎、Issue 生命周期、UI 或持续监控。它只读取调用时提供的 `Document`，不会替调用方刷新文档或验证页面身份。

没有可用 `Document` 或页面没有可检查内容时，报告会明确返回 `unavailable` 或 `empty`。规则异常会转换为 `unavailable`，而不是向调用方抛出页面相关异常。超出 finding、定位器或序列化预算时，报告可能丢弃部分细节并标记 `truncated`；定位字符串是证据提示，不保证在页面变更后仍能唯一命中元素。Finding 只是证据，是否提升为 Issue 由上层工作流决定。

## 按需深入

- [Audit Core package README](../README.md)：包边界、状态模型和最小调用。
- [Audit Core Agent Guide](../AGENTS.md)：源码职责与维护检查。
- [集成工作流](../../docs/integration.md)：了解审计在浏览器运行时和 Review 流程中的调用位置。
- [Protocol 指南](../../protocol/docs/usage.md)：需要把审计结果映射到 RPC 或 Review 合同时阅读。
