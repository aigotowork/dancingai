---
scope: project-user-documentation
status: draft
owner: DancingAI maintainers
related:
  - ../../README.md
  - ../../docs/integration.md
  - "../README.md"
  - "architecture.md"
  - "wire-contracts.md"
  - "operation-wire-lifecycle.md"
last_updated: 2026-09-14
---

# Protocol：RPC 线协议与校验

`@dancingai/protocol` 是 DancingAI 的传输中立线协议层。它定义版本、角色、RPC 方法和事件名称、JSON 安全的信封、领域 DTO、错误以及请求和结果校验，让浏览器运行时、Server、DevTools 与外部客户端对同一条消息有一致解释。它是纯函数包，不建立连接，也不执行运行时行为。

## 何时使用

在以下情况使用 Protocol：

- 编写 RPC 调用方或处理方，需要构造、解析或校验消息。
- 新增或调整必须跨进程传递的方法、参数、结果、错误或兼容性规则。
- 需要确认一个结果是否仍对应原始请求、会话、限制和证据范围。

如果问题是如何连接 Server、注册运行时或转发会话，请先读[集成工作流](../../docs/integration.md)和对应的 Client/Server 页面。Protocol 不替代这些模块的生命周期与授权逻辑。

## 最小示例

```ts
import { PROTOCOL_VERSION, RPC_METHODS, parseRpcMessage } from "@dancingai/protocol";

const parsed = parseRpcMessage(receivedText);
if (parsed.ok && parsed.message.type === "request") {
  // 按 RPC_METHODS 选择该方法的公开 request/result validator。
  // 转发请求还须具备 v5 预算与当前连接授权。
  console.log(PROTOCOL_VERSION, RPC_METHODS.getPageSnapshot, parsed.message.method);
}
```

生产代码还应根据连接角色和当前会话完成 Server 侧授权，并在请求过期、断线或会话替换时丢弃迟到结果。上例展示的是协议层的形状检查，不是完整的传输实现。

## 已实现事实

- 包根 `@dancingai/protocol` 是唯一支持的导入入口；内部文件不是公共子路径。
- 当前线协议版本为 5（以 [catalog](../src/transport/catalog.ts) 为准）。`RPC_METHODS` 是方法目录，`RuntimeInfo.capabilities` 才表示某个运行时当前确实广告了可调用处理器。
- 校验分层进行：`parseRpcMessage` 只检查有界 JSON 和通用信封；对应的 `validate*Request` 再检查方法、精确参数、会话范围和请求上限；结果 guard 负责关联请求事实后才可接受成功结果。
- 方法族覆盖基础注册、组件查询、Overlay、状态、操作、Review/Issue、视觉证据、适配器健康和文档关联等公共 DTO。
- 预期失败通过 `RpcError` 和稳定错误码表达；空、不可用、错误和截断等结果状态保持区分，不用 `null` 或伪造的空成功替代。

字段、精确键集合、边界常量和兼容性要求以源码和稳定协议文档为准；本页只提供使用入口。

## 边界与限制

**Protocol 负责：** 可序列化的名字、信封、DTO、规范化、请求/结果校验、错误和跨字段关联。它依赖 Shared 的环境中立值，但不拥有这些值的采集生命周期。

**Protocol 不负责：** WebSocket 或 HTTP、Server 会话分配与授权、运行时注册和证据采集、操作执行、存储、重试协调或 DevTools UI。通过 guard 只说明数据形状可信，不说明处理器已注册、会话仍存活或浏览器证据确实存在。

边界是公共契约的一部分：请求不能借参数伪造项目权限，结果不能把自身携带的 scope 当成授权依据；新增方法需要同时具备 DTO、guard、分发集成和运行时能力广告。修改必填字段、判别值、界限、错误语义或严格键策略可能是不兼容变更，必须先更新协议版本决定。不要在消费者中复制数值限制或散落线协议字符串。

## 按需深入

- [Protocol Architecture](architecture.md)：模块职责、依赖方向和扩展顺序。
- [Wire Contracts](wire-contracts.md)：分层校验、方法状态、失败语义、Review/Issue 与视觉证据。
- [Operation Wire Lifecycle](operation-wire-lifecycle.md)：操作发现、确认、终态、trace 与证据关联。
- [Document Association](document-association.md)：固定挑战桥接和文档证明方法。
- [Protocol package README](../README.md)：已交付契约族与 当前版本与请求预算迁移说明。
- [集成工作流](../../docs/integration.md)：查看 Client、Runtime WS、Server 和 DevTools 如何使用 Protocol。
