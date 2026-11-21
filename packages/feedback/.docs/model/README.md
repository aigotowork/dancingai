---
schema: "document"
description: "Core 模块设计、消费契约与检查资料索引。"
links: ["./core-contract.md", "./application-contracts.md", "./fixtures-and-checks.md"]
---

# Core 文档入口

- [模块设计与 callable contract](core-contract.md)：公开入口、所有权、边界/状态、不完整证据、Review/Packet、幂等和端口。
- [fixtures 与检查](fixtures-and-checks.md)：可导入样本、运行命令和证据限制。
- [共享应用合同](application-contracts.md)：完整性值、应用端口与初始化消费映射。
- [实施计划](../../../../.docs/maintenance.md)：原阶段拆分与交接条件的历史记录；不分派当前工作。

字段定义只在 [Core 源码声明](../src/types.ts) 中维护；用户语义见[当前领域模型](../../.docs/.archive/domain-model.md)，组合边界见[当前装配](../../application/.docs/.archive/composition.md)。[原接口议题](../../../../v1/icomment/.docs/designs/phase-0-interface-issues.md)与[本地 Controller](../.controller/README.md)仅保留决定/验证来历；当前执行以实际绑定的根 Task 为准。
