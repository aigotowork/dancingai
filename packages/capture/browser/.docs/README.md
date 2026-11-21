---
schema: "document"
description: "Browser 稳定设计与使用说明入口。"
---

# Scenario docs

> 当前使用与能力边界见本场景 [README](../README.md)及 [Capture 公共入口](../../README.md)。以下场景设计/实施规划/Task 记录保留原时点、候选调用与证据；当前精确签名由 public entry 拥有，执行只跟随实际绑定根 Task，历史主控不授予新任务。

原分片、公共入口推导及交接路线见 [实施规划](../../../../.docs/maintenance.md)；[本地 Module](../.xmeta.yaml)维护资料清单。原场景文档保留设计阶段与 Gate B 证据，不把旧的签名待定描述当作当前公共声明。

这里保存 Browser 场景的稳定设计和使用例；跨场景公共契约由 [Capture 公共声明](../../src/index.ts)维护。

- [页面审阅场景设计](browser-review-scenario.md)：正常/失败流程、候选公开调用、能力和领域映射、宿主限制、重试以及具体公共缺口。
- [Fixture 草案](fixtures/browser-review-fixtures.json)：N1 正常捕获、F1 截图失败与离线/歧义、F2 宿主受限区域降级。宿主图像为 test double 描述，不是实际浏览器截图。
- [执行任务与验证证据](../.controller/scenario.md)。
