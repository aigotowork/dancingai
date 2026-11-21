---
schema: "document"
description: "Web SDK 稳定设计与使用说明入口。"
---

# Scenario docs

> 当前使用与能力边界见本场景 [README](../README.md)及 [Capture 公共入口](../../README.md)。以下场景设计/实施规划/Task 记录保留原时点、候选调用与证据；当前精确签名由 public entry 拥有，执行只跟随实际绑定根 Task，历史主控不授予新任务。

这里保存该来源场景的稳定设计和调用示例；跨场景公共契约链接 Sources 模块文档。

查原阶段规划时读[历史实施路线](../../../../.docs/maintenance.md)；具体资源与任务用途由[本场景 Module](../.xmeta.yaml)维护。历史场景中的旧候选调用以当前 Sources public entry 为准。

- [场景设计](scenario-design.md)：用户流程、候选调用、生命周期、领域映射和宿主限制。
- [场景 fixtures](fixtures.json)：正常/失败离线主样本与八个变体；不是公共 DTO 或已执行浏览器测试。
- [任务、公共议题与检查证据](../.controller/scenario.md)。
