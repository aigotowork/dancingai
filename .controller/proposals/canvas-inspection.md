---
schema: proposal
status: accepted
description: 通过绘图库场景适配复用现有检查与反馈，逐步支持 Canvas、React 自定义渲染器及原生绘制场景。
models: [../../.docs/designs/canvas-inspection.md]
deliveries: [../canvas-inspection/canvas-inspection.delivery.md, ../canvas-inspection/pixi-three.delivery.md]
---

用户授权整体方向规划并首先实施 Konva/Fabric。现有检查依赖 DOM/React；目标新增真实场景对象的数据来源，保持原检查交互、原反馈 owner、本地存储和可选服务提交。

接受：显式注册借用实例、按需适配器、真实命中与有界快照；首批通过原资源入口保存对象材料。后续选定顺序为 Pixi/Three、React 关联、原生 Canvas；其自动发现、版本覆盖和具体合同尚待各批验证。无源码证据不提供源码定位；无稳定身份不承诺跨刷新定位。
