# 当前讨论查询证据的类型不一致

状态：已解决。2026-11-10 在 [想法面板实施](../../../../products/.sketches/ideas-panel/implementation.md) 的公共包构建中发现，并在用户要求完成构建后修复公共契约。

`npm run build --prefix capabilities/feedback/ui` 在未改动的
`src/features/current-files/useFileDiscussion.ts:15、21` 报 TS2345：查询传输返回的
`observations[].evidence.capabilities` 缺少当前应用查询类型要求的 `format` 和 `entry`。
以该讨论入口为唯一编译文件、排除想法模块的基线检查复现相同错误，见
[基线日志](../../../../products/.sketches/ideas-panel/evidence/existing-build-limit.log)。

根因在 `@dancingai/feedback-contract` 的 `schemas/evidence.ts`：源能力枚举、查询错误
及观察计数仍沿用旧集合。现已在公共契约补齐 `entry`、`format`，重新生成当前文件、
原目录授权及便携 Feedback 的 HTTP 协议投影，更新 API 公共客户端声明。
讨论 Hook 继续使用原类型，未加断言或补造观察数据。

Feedback UI 全量构建、共享 110 项测试、契约 7 项测试、真实 files／SQLite Provider
8 项测试通过。公开载荷兼容检查及 exact optional 两种模式通过；新增类型约束检查
native／wire 能力键的双向一致性，真实文件索引回复检查保留两种观察计数。
实际日志保留在 [验证记录](../../../../products/.sketches/ideas-panel/evidence/verification.log)。
