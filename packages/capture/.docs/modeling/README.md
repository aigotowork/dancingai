---
schema: document
description: Capture 的独立领域理解入口，连接冻结来源、定位导航与明确交付
---

# Capture：取得并交付源事实

2026-10-13 维护说明：本研究引用的 Inspection 解释基线已[归档](../../../inspection/.docs/.archive/modeling/README.md)，日常使用其[当前模型](../../../inspection/docs/system-model.md)。本文普通链接随迁移修复；原 `system-index.json` 等固定来源与摘要保留研究身份，不作为当前源码检查结论。

开发者评论一段尚未保存的代码，审阅者框选网页的一块区域，或把此前保留的 Inspection 问题交给同伴时，都需要说明“我指的是哪一份内容，实际保留了什么”。Capture 解决的是这个来源问题：在宿主允许的范围内取得事实和精确字节，保留定位线索、缺口及当时条件，再把这份固定内容交给拥有业务权限的应用。当前代码包名是 `@icomment/sources`，目录 owner 是 `capabilities/capture`。

一次临时预览不需要 Project，也没有规范 Resource/Revision/Annotation ID。后来选择项目并保存时，宿主显式提供已登记 Source、完整 Actor 和原数据目标，Feedback 分配业务身份并返回回执。浏览器当前页面、编辑器 dirty buffer、Git 两侧和磁盘文件的取得方式不同，不能仅凭它们都输出 `CaptureFacts` 就抹去各自的权限和时效。

| 想理解的问题 | 阅读入口 |
| --- | --- |
| 事实、字节、定位和当前观察怎样区分 | [事实与导航](facts-and-navigation.md) |
| Browser、Web SDK、Editor/Git、CLI/native 各自能做什么 | [宿主适配](host-adapters.md) |
| 保存、回执、未知结果和相邻领域由谁负责 | [交付与跨域](delivery-and-boundaries.md) |
| 正常、失败、过期和恢复在用户场景中如何发生 | [场景地图](scenarios.md) |
| 在 DancingAI 总览中引用概念、接口、场景和来源 | [结构化索引](system-index.json) |

```mermaid
flowchart LR
  U[用户明确选择与允许范围] --> H[宿主适配器]
  H --> F[冻结 CaptureFacts 与附件字节]
  H --> O[当前定位观察与本机候选]
  O --> N[再次校验后明确打开]
  F --> B[应用绑定 Source 与资源选择]
  B --> I[固定原交付意图]
  I --> D[Capture delivery 与本机 journal]
  D --> C[Feedback Client]
  C --> P[规范图与原 mutation receipt]
  P --> R[原回执恢复]
  W[page-review 工作流] --> I
  X[Inspection 保留观察] --> W
```

理解本域需要区分三条时间线。**冻结事实**在取得后保持原内容，后来页面或文件变化不替换它；**定位观察**只在当时 document/buffer/session/generation 有效，重新打开前仍要检查；**交付意图**固定原项目、完整 Actor、请求和字节，即使用户切换当前选择也不能改写。临时事实可以被释放，过期候选可以重新观察；已经派发但结果未知的意图必须保留原身份。

本模型按当前工作区核读公共声明和关键实现，不另造 Source/Feedback 规范。Source SDK 操作合同当前为 `1.1`；adapter `sourceVersion`、Core `SourceProfile.version` 与 Web identity schema version 是不同版本轴。公开环境子路径以 [package exports](../../package.json) 为准；精确签名以 [Source entry](../../src/index.ts#L6)、[delivery ports](../../delivery/contracts.ts#L6) 为准。

证据使用 **D**（当前声明）、**I**（已核读实现）、**E**（已有历史执行记录）、**N**（本次文档/索引检查）、**U**（未核查）区分。当前 I 不继承历史 E 的运行通过；source 摘要只用于识别字节漂移，不是可恢复源码快照。

| 证据 | 本模型怎样使用 | 限制 |
| --- | --- | --- |
| [Capture 迁移记录](../../../../.controller/tasks/v1-migration/capture-capabilities.md) | E：共享冻结交付、两 provider、原回执恢复和公开消费的历史执行 | 不重跑，迁移时的应用位置与当前装配另行核对 |
| [Browser 截图记录](../../browser/.controller/screenshot-region.md) | E：许可截图、区域遮挡和坐标的原宿主验证 | 不代表当前默认 sidepanel 已接入截图 |
| [Web SDK/Browser 联合记录](../../web-sdk/.controller/browser-integration.md) | E：真实页面 registry 与扩展隔离世界描述交换 | 不证明身份认证或项目保存 |
| [Git 两侧记录](../../vscode/.controller/git-comparison.md) | E：明确比较、原侧历史及两个 provider 的原宿主结果 | macOS 本机范围，含明确的受控缺口注入；不扩张为任意 diff |
| [索引中的 validation](system-index.json) | N：JSON、ID/引用、路径/行号/摘要和 Markdown 链接检查 | 未运行产品、业务测试或 Mermaid 渲染器 |

本轮只写本目录及[绑定 Task](../../../../products/.controller/dancingai-modeling/capture.md)，不安装、构建、启动服务或浏览器，不改源码、原模型和固定证据。逐行视觉验收、所有 native UI 命令、后端存储内部和跨浏览器支持不在本轮范围。Feedback 与 Inspection 的完整独立语义分别回到[Feedback 原模型](../../../feedback/.sketches/reverse-modeling/README.md)和[Inspection 原模型](../../../inspection/.docs/.archive/modeling/README.md)。
