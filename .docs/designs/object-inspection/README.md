---
schema: document
status: active
description: 对象洞察的统一方向、方法和实验入口；现有运行实现保持兼容。
---

# 对象洞察

Inspection标准化UI检查与原生业务对象开放分开；通用describe描述对象，AI取得原生对象后直接使用JS。

Inspection 的主体是有身份、有状态、存在关系的对象。DOM、React Fiber、游戏角色、地图配置、资源和状态容器都可能成为检查对象；是否可见、是否有树形父子关系不决定对象能否被检查。选取、高亮、截图和方法调用是按对象发现的可选能力。

这是持续实现的方向性基础。现有[页面能力](../page-capabilities.md)和[Canvas适配](../canvas-inspection.md)仍拥有已交付行为；本目录不宣称已替换现有协议。早期首版保留为独立实验。当前正式入口为 `@dancingai/inspection/objects`，复用原有来源并提供无UI的原生对象访问。[Inspection Studio](../inspection-studio.md)的对象与数据面板借用该正式门面，按来源、观察、关系和实际能力呈现；原 Page JSON/Notes 协议及反馈 owner 保留。

## 阅读路径

- [源码定位与 Source Map](source-locations.md)：对象创建/绘制位置标记、Vite自动注入、诊断构建映射及验证边界。
- [Agent 全局对象探索](../../../docs/guides/global-inspection.md)：面向调用者的发现、describe、原生 JS 与返回对象保留流程；项目 llms.txt 使用入口。
- [全局门面与第三方注册](global.md)：统一inspection入口、版本校验、类型约束描述、独立扩展寿命及Page别名边界。

- [正式内核与接入](core.md)：公共接口、Runtime懒加载入口、Document借用、自定义扩展和当前真实能力边界。

- [整体能力与缺口](completeness.md)：当前闭环、三种图像语义、正式接入与后续验证的边界。
- [对象自身协议](object-protocol.md)：通用describe、原生JS对象开放与可选跨次句柄保留；AI无需read/invoke。
- [模型与不变量](model.md)：对象、关系、能力、身份、观察与操作的共同语义。
- [适配器方法](adapters.md)：如何建立适配、发现能力、验证真实供给和处理失效。
- [界面设计建议](interface.md)：对象导航、关系跳转、按能力呈现与反馈衔接；提案状态，尚未实现。
- [首版及演进](implementation.md)：当前实验、验证证据、限制和正式收敛路径。
- [可运行实验](../../../examples/object-inspection/README.md)：Konva角色与独立地图数据provider；[原生类型](../../../examples/object-inspection/core/contracts.ts)拥有实验的准确签名。

## 工作方法

1. 先确定应用中真实对象及其owner，不从DOM树或工具按钮倒推领域模型。
2. 列出身份、生存期、重要数据和关系；区分包含、引用、渲染为与空间位置，保留原关系类型。
3. 为每个对象列出真实可供给的能力与前提。没有坐标或截图能力仍是有效对象；未知与空集合不同。
4. 通过adapter借用应用已有API，显式注册并取得可撤销lease；不以扫描任意全局、反射任意方法或拦截所有绘制命令代替协议。
5. 从统一对象协议派生树、列表、关系跳转、属性、视觉和操作入口。选择后按对象能力显示；来源发现与每次调用的有效性校验分开。
6. 用实际consumer完成发现→对象→关系→能力→冻结观察，覆盖删除、注销、重注册、等待中失效；把结果与限制写回当前模型。

```mermaid
flowchart LR
  Application[应用对象及原生API] --> Adapter[显式适配器]
  Adapter --> Registry[可撤销来源注册]
  Registry --> Object[对象身份 / 数据 / 关系 / 能力]
  Object --> UI[树 / 搜索 / 属性 / 关系导航]
  Object --> Visual[命中 / 高亮 / 截图]
  Object --> Actions[显式方法]
  Object --> Snapshot[冻结观察]
  Snapshot -. 后续桥接 .-> Notes[原Notes与资源owner]
```

## 设计取舍

复用现有Canvas适配器、对象句柄和Notes的生命周期思想，但不扩写现有Page领域分支作为“插件机制”。现有oRPC/Zod合同仍是正式对外协议基础；实验先用同源TypeScript接口验证对象语义，不承诺外部JSON输入或跨进程调用。无需引入图数据库、通用图UI或新依赖：查询有界对象与带类型关系足以验证当前假设。形成真实跨进程consumer时，再将确认的语义纳入原生Zod/oRPC合同及生成链，避免同时维护两套正式协议。
