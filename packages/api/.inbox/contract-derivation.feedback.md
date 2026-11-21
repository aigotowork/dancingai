---
schema: document
description: 公共服务的 schema 与操作映射尚未完整支持契约派生的架构反馈。
---

# 公共契约派生的完整性

2026-11-04，用户要求走查 Inspection / Feedback 整套结构，并核对“共同 schema / Service 契约派生 SDK、CLI、MCP，本地和远端共享实现”的现状。产品结论与目标关系在[整套架构地图](../../../products/.docs/inspection-feedback-experience/consumer-matrix.md#contract-derivation)。本反馈记录 API owner 的具体接点；本次完成静态评估和文档更新，运行时与生成工具链尚未调整。

| 事实与来源 | 影响 |
| --- | --- |
| [type-schemas.mjs](../scripts/type-schemas.mjs) 把 TS string 抽取为 string schema；[generator](../scripts/generate-feedback-service.mjs) 对 title 另补约束，但 body / requestId 等仍由 [input.ts](../src/feedback-service/input.ts) 额外限制 | 当前 remote SDK 复用额外校验；仅消费 OpenAPI / JSON Schema 的新客户端无法得知全部有效输入范围 |
| Feedback 操作到输入/结果的映射在 generator，方法到结果 guard / 调用的映射又由 [HTTP client](../src/feedback-service/client.ts)、input 校验和 [remote SDK](../src/remote/index.ts) 分别维护 | 新增或调整一次公开操作需要同步多个手写列表，当前生成的 operation catalog 尚不能消除这些重复 |
| [remote catalog generator](../scripts/generate-remote-catalog.mjs) 派生目录，CLI 与 MCP 各自拥有适配范围 | 已生成目录不等于已生成完整 SDK / CLI，更不等于存在统一服务 MCP；产品文档已澄清范围 |

这是契约完整性与维护成本问题，尚未证明线上故障。现有共同 Service、公共 HTTP/Runtime 客户端、本地/部署相同应用和独立权限边界均有价值，应作为后续收敛基础。

用户随后明确选择 oRPC + Zod 作为契约源。建议由 API owner 与领域 owner 共同收敛可执行输入/结果 schema、操作与 metadata，派生校验、wire 描述、Client/SDK、CLI/MCP 结构。Provider 与调用分别建模，同进程 caller 和 remote client 满足共同调用接口；本机/远端是部署配置，原生同进程调用可直接复用实现。建议目录与升级顺序见[契约驱动目标](../../../products/.docs/inspection-feedback-experience/architecture/contract-driven.md)，运行时迁移尚未实施。

后续验证应覆盖同一输入的生成 schema、SDK 和服务端接纳结果，以及一次新增操作能否更新完整派生产物；还需保留 scope/auth、请求身份、unknown/部分效果和不自动重放的语义。CLI/MCP 的命令呈现、工具暴露与生命周期仍由各宿主负责。
