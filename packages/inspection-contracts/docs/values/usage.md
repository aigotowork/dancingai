---
scope: project-user-documentation
status: draft
owner: DancingAI maintainers
related:
  - ../../README.md
  - ../../docs/integration.md
  - "../README.md"
  - "component-identity.md"
  - "safe-serialization.md"
last_updated: 2026-09-14
---

# Shared：环境中立的值与安全预览

`@dancingai/shared` 是 DancingAI 各运行时共同使用的基础值层。它提供组件身份和值快照、浏览器与视觉证据记录、操作词汇，以及生成开发用 ID 和安全预览的工具。这个包不连接浏览器或 Server，也不保存运行时状态。

## 何时使用

在以下情况直接使用 Shared：

- 需要在两个 package 之间传递不依赖 React、DOM、Node 或网络环境的类型。
- 需要把任意 Hook、适配器或调试值转换成有限大小的 JSON 安全预览。
- 需要生成一个本地开发请求、实例或证据记录使用的透明 ID。

如果要定义 RPC 信封、方法名或校验器，请改读 [Protocol 指南](../../protocol/docs/usage.md)。如果要发现 React 组件、采集浏览器证据或管理快照生命周期，请从[集成工作流](../../docs/integration.md)进入对应 runtime 页面。

## 最小示例

```ts
import { createId, safeSerialize } from "@dancingai/shared";

const requestId = createId("request");
const preview = safeSerialize(value, { maxTotalNodes: 200 });

console.log(requestId, preview);
```

`createId` 返回带前缀的不透明开发 ID；`safeSerialize` 返回 `SerializedValue`，可安全放入日志、状态快照或后续协议映射。消费者应把预览当作不可变数据，在跨层传递前只序列化一次。

## 已实现事实

- 包根 `@dancingai/shared` 是唯一支持的导入入口；没有公共子路径或通配类型导出。
- 值契约覆盖组件身份与定义、组件/状态/操作、浏览器和视觉证据、时间线与 Issue 类别，以及 `SerializedValue`。
- 组件使用点 ID（`dus_` 加 32 位小写十六进制）与运行中实例 ID 是两种不同身份；前者关联源代码定义，后者表示一次挂载实例。
- `safeSerialize` 支持有限的 JSON 值、数组、普通记录、`Date`、`RegExp` 和 `Error`，并以标记表示函数、DOM、循环引用、不可读属性、敏感键和超出预算的值。
- 键名、深度、数组/对象宽度、字符串、总节点和输出大小都有上限；键按字典序输出，结果可重复。

完整字段、标记语法和身份不变量分别见[组件身份契约](component-identity.md)与[安全序列化契约](safe-serialization.md)。

## 边界与限制

**Shared 负责：** 稳定的环境中立值、有限预览和本地 ID 生成；调用结束后不保留快照、缓存、订阅或请求生命周期。

**Shared 不负责：** React Fiber/Hook 发现、DOM 或浏览器采集、RPC 信封与线协议、Server 会话、存储、UI 展示、适配器执行或 Issue 生命周期。JSON 形状的 Shared 类型不等于可直接发送的线协议；跨网络传输必须由 Protocol 定义和校验。

ID 只适合本地开发中的唯一性关联，不提供认证或授权。安全序列化会截断和标记值，不能恢复被省略的数据；代理对象的 `ownKeys` 可能先由平台物化，之后的遍历仍受包内预算约束。身份创建和挂载关联也不能由 Shared 根据源码、React key、DOM/Fiber 地址或 use-site ID 猜测。

## 按需深入

- [组件身份契约](component-identity.md)：定义、挂载记录、规范化和失败语义。
- [安全序列化契约](safe-serialization.md)：预算、标记、脱敏、循环与异常隔离。
- [Shared package README](../README.md)：公共导出、依赖方向和维护者检查。
- [集成工作流](../../docs/integration.md)：查看 Shared 在 Vite、Client、Runtime 和 Protocol 之间的位置。
