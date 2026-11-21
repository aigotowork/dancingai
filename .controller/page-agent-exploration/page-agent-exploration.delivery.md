---
schema: delivery
status: completed
description: 用真实探索 agent 验证页面结构、状态、布局与公开组件操作，并交付可索引使用文档。
stages:
  capabilities:
    status: completed
    tasks: [./tasks/runtime-queries.task.md]
  acceptance:
    status: completed
    tasks: [./tasks/exploration.task.md]
    depends_on: [{stage: capabilities, condition: 独立查询可被真实宿主消费。}]
  documentation:
    status: completed
    tasks: [./tasks/docs.task.md]
---

来源为用户追加的真实探索、其他链路验收和专门 docs 要求，延续[原提案](../proposals/page-capabilities.md)与[当前模型](../../.docs/designs/page-capabilities.md)。lili 负责实现及整体整合，不修改其他并行工作。

完成边界：真实服务/WebSocket/插桩React页面中，agent仅依据文档及运行时describe发现组件、读取状态和布局、调用公开方法并核对UI/trace、采集进入原Notes并保存；导航、断连、双页面身份和旧目标拒绝有实际证据。补必要的原生查询，继续一条oRPC/Zod链。文档包含探索、组件方法供给/调用、结果恢复、Notes/资源及浏览器自动化边界，有稳定目录入口供未来llms.txt索引。测试使用自有临时端口/数据/页面，不碰5432或用户资料。

已完成上述同机消费边界：新增3个原生查询，当前135方法；标准Vite真实状态供给接通，独立agent完成结构/状态/布局→公开setValue→UI/Hook/store→原Notes保存及字节核对。真实Chrome自动化另验证业务按钮、source读取、非法参数、foreign session、主动断开重连、HMR、pushState旧client拒绝和完整reload恢复。当前模型、生成schema与[Agent文档](../../packages/page/docs/agents/README.md)一致；根generate --check通过。

证据与复现：[验收说明](../../packages/page/docs/agents/verification.md)、[独立探索原始报告](../../packages/page/docs/agents/exploration-report.md)。任务记录列出各自相关校验。临时服务/数据及自有浏览器已清理，没有生产发布或git提交。尚未验证跨机器部署/生产认证及所有宿主的SPA自动范围重建；没有交付HTML独立布局关系、订阅/diff或任意业务方法参数推断。
