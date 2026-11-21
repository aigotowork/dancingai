---
schema: "document"
description: "Web SDK 模块能力、使用方法与验收边界。"
---

# Web SDK 页面身份

资料与公开入口见 [Module 资料清单](.xmeta.yaml)。

公共边界见 [Capture](../README.md)与本地 [contracts](src/contracts.ts)；项目/权限和应用责任见[当前装配](../../feedback/application/.docs/.archive/composition.md)。本目录保存该场景的独立设计、任务和探索材料。


## 当前公共边界

`@icomment/sources/web-sdk` 已发布[生命周期与描述合同](src/contracts.ts)及协议/属性常量，供 [WS-C01](.controller/identity-lifecycle.md) 与 [WS-C02](.controller/descriptor-bridge.md) 使用同一边界。现已提供真实纯函数 `decodeWebIdentitySnapshot(input, policy)`，可在没有 DOM、registry 或 Client 的环境校验版本化 root/node/root JSON。`register(document, input)` 也已公开，返回具有 `identifyElement`、`isCurrent`、`onDispose` 和重复安全 `dispose` 的本机句柄。`createWebIdentityPublisher(registration, policy)` 现已公开，负责有界 root/node JSON 与自身属性/释放钩子。C01 已完成九项真实 Chrome DOM 检查；C02 已完成使用修正 registry 和实际公共 publisher 的页面验收，精确边界见各 Task。

页面节点和 document 只留在本机 handle；root/node JSON 仅携带版本化的身份提示。调用方明确提供有限 UTF-8/节点数量预算；缺失、不兼容或无效身份返回不可用，截断保留 incomplete。页面 JSON 不是规范身份或权限。实际字段、句柄、结果和释放语义以合同为准。

父级定向构建：`npm run build:web-sdk --prefix capabilities/capture`。该命令只刷新 `dist/web-sdk`；[发布证据](../.controller/source-foundation-wave.md#typed-web-sdk-boundary-publication)记录类型消费、实际包导入与其他输出不变检查。

公开 decoder 的 13 组纯边界用例和真实包类型消费已通过；[codec 发布记录](../.controller/source-foundation-wave.md#pure-codec-public-publication)保留具体命令及证据边界。调用结果显式区分 `available` 与 `unavailable`；available 的 `completeness: "incomplete"` 不能用于声称候选唯一。

`register` 的 13 组 registry 状态测试已通过实际公共包入口；[identity callable 发布记录](../.controller/source-foundation-wave.md#identity-callable-public-publication)区分这些结构替身检查与下文独立完成的真实页面验收。

iframe 导航后的旧 document 失效问题已修复并重新公开验证；[修正版与 publisher 发布记录](../.controller/source-foundation-wave.md#corrected-registry-and-publisher-publication)记录针对性检查和未改动输出。


## 实际 Browser 联合见证

[WS-C03](.controller/browser-integration.md#completion-and-return--2026-09-24)已完成实际 Chrome MV3 隔离世界与页面公共 registry/publisher 的联合验收：完整 A/B 与明确 B、旧选择真实失效、无 SDK/未知版本回退、畸形描述/跨观察拒绝及资源释放。15 组保留各自实际产物来源；最后 supplied-history 修正只重验受影响的历史/兼容组。精确版本、摘要、零业务写入和已销毁 realm 的限制见 [durable evidence](.docs/browser-integration-evidence.md)。这不提供身份认证、项目获取、持久历史或保存恢复。
