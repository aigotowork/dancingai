---
schema: roadmap
status: active
description: 当前项目选定的产品维护能力。
items:
  deployment:
    description: 统一 Docker 与 Cloudflare 的部署入口及反馈存储组装。
    status: selected
    horizon: now
    proposals: [./proposals/deployment.md]
  page-feedback:
    description: 顶层页面与原生 DOM ID 的精准反馈状态及回看入口。
    status: selected
    horizon: now
    proposals: [./proposals/page-feedback.md]
  unified-feedback:
    description: 页面、文件、Inspection 与 Agent 共用反馈领域，支持多评论会话及批量提交。
    status: selected
    horizon: now
    proposals: [./proposals/unified-feedback.md]
  canvas-inspection:
    description: 检查画布中的真实对象并反馈，先交付 Konva/Fabric，再扩展其他场景库、React关联和原生Canvas。
    status: selected
    horizon: now
    proposals: [./proposals/canvas-inspection.md]
  page-capabilities:
    description: 页面面板、脚本与浏览器 agent 复用可发现、可验证的原生能力合同。
    status: selected
    horizon: now
    proposals: [./proposals/page-capabilities.md]
  inspection-feedback:
    description: 在本项目独立维护结构简洁的 Inspection / Feedback 产品与接入能力。
    status: selected
    horizon: now
    proposals: [./proposals/inspection-feedback-migration.md]
  workbench-workspaces:
    description: 让 Workbench 导航按真实工作流和宿主能力开放，优先打通反馈、源码与检查。
    status: selected
    horizon: now
    proposals: [./proposals/workbench-workspaces.md]
---

用户已授权完成规划、设计并推进迁移。优先降低日常开发与外部接入复杂度，保留有效功能、数据语义与运行环境边界。源码迁移不自动更新现有部署或迁移用户数据。

统一反馈已完成当前[交付](./unified-feedback/unified-feedback.delivery.md)：会话多评论、批量发送、独立资源/回复/处理状态和 Inspection 共用领域，实际消费者与兼容边界见[当前模型](../.docs/designs/unified-feedback.md)。
