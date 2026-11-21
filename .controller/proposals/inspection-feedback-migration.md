---
schema: proposal
status: accepted
description: 将 Inspection / Feedback 当前维护源码迁入本项目，并收敛目录、package 与开发边界。
deliveries: [../deliveries/inspection-feedback-migration.md]
---

# 迁移与结构收敛

用户选择：由本项目维护 `../my-harness` 中 Inspection 与 Feedback 相关的现行产品；目录按职责组织，只有实际安装、运行环境或发布需求才能支持独立 package。用户进一步授权规划、设计与实施。

保留当前有效领域规则、oRPC/Zod 契约来源、反馈持久化和未知结果恢复、浏览器/Node 隔离、开发期插桩与生产排除。现行页内轻量/完整接入、统一服务和工作台都是迁移消费者。可选平台应有明确归属与支持说明，不能将“非中央首页”当成退役。

具体包合并、源码位置和构建机制由[专业设计](../../.docs/designs/inspection-feedback-migration.md)确定，并随实施证据修正；这些是本次授权内的工程决定。外部 xschema 维持独立维护边界。

不将历史发行、原用户数据、私密配置、node_modules 和旧 dist 搬作当前源码。现有部署和系统安装不因源码迁移自动升级。不重写产品体验或新增业务能力。旧入口的退役需在新消费者可用后进行，保留真实历史与必要溯源。
