---
schema: document
description: 当前 Client 消费入口与原契约/阶段证据的导航。
links: [../README.md, ../src/index.ts]
---

# Clients 设计

当前方法、原结果校验、真实 bridge、来源登记、Review/Packet 发现和精确历史消费见 [README](../README.md)，唯一精确声明是 [public entry](../src/index.ts)。完整 ProjectClient 的业务实现与真实宿主选择见[应用装配](../../application/.docs/.archive/composition.md)。本模块不维护持久业务队列或 provider。

[原 ProjectClient 设计](../../../../.docs/maintenance.md)保留 ownership、失败恢复和跨模块映射的推导；[实施计划](../../../../.docs/maintenance.md)保留原阶段拆分。其“候选、下一阶段、未分派”等描述属于原时点。C04–C06 的实际 bridge、来源登记与历史边界已实现，证据分别见[配对会话](../.controller/host-client-session.md)、[来源登记](../.controller/source-registration-boundary.md)、[精确历史](../.controller/review-history-boundary.md)。这些历史 Task 不分派当前工作。
