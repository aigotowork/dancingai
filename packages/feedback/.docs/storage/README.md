---
schema: document
description: Storage 当前提供方用法、公共保证与原阶段设计入口。
links: [./local-providers.md, ./filesystem-backend.md, ./persistence-and-recovery.md]
---

# Storage 设计入口

当前双后端配置、公开工厂、打开/关闭和失败边界见[provider 用法](local-providers.md)及[目录/YAML 机制](filesystem-backend.md)。公共签名由 [Core ports](../../core/src/ports.ts)唯一声明；选择单一 provider、完整 scope 和进程生命周期见[应用装配](../../application/.docs/.archive/composition.md)。

[Persistence and recovery](persistence-and-recovery.md)保留持久化、历史、字节与恢复保证及原 Gate B 推导；[candidate.ts](../src/.archive/candidate.ts)仅为 Storage-local maintenance，不是第二套 public port。[原实施计划](../../../../.docs/maintenance.md)、[Gate C planning](../.controller/gate-c-plan.md)和[原 controller](../.controller/controller.md)保留阶段/验收来历，不分派当前工作。当前变更跟随实际绑定的根 Task。
