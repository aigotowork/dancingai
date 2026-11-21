---
schema: delivery
status: completed
description: 统一对象洞察文档、隔离实验与正式内核/现有runtime接入。
stages:
  prototype:
    status: completed
    description: 独立合同、内核、两种provider与同一consumer验证。
    tasks: [./tasks/prototype.task.md]
  interface:
    status: completed
    description: 统一对象工作区与图像材料能力补齐，仍保持独立实验边界。
    tasks: [./tasks/interface.task.md, ./tasks/completeness.task.md, ./tasks/object-methods.task.md, ./tasks/native-access.task.md]
  formal-core:
    status: completed
    description: 正式objects内核、现有runtime无UI接入与公共包验证。
    tasks: [./tasks/formal-core.task.md]
  global-registration:
    status: completed
    description: 统一全局门面、类型化描述与第三方注册发现，含脚本和Page-only接入。
    tasks: [./tasks/global-registration.task.md]
---

依据[已接受方向](../proposals/object-inspection.md)。完成边界是用户可阅读设计、运行独立示例、检查可视角色和不可视地图、导航关系并执行实际可用能力；原项目接口和活动实例不被替换。对抗性检查覆盖旧句柄、注销和异步失效。

已完成上述隔离边界。Konva桥接与地图数据通过同一consumer，实际对照和失效验证见Task及模型；后续按用户新优先级完成正式objects内核与现有DOM/React/四库Canvas/公开扩展对象接入；准确范围、证据和剩余视觉能力见formal-core Task。Page/Notes及UI协议迁移不在本轮范围。
