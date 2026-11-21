---
schema: delivery
status: completed
description: 在本项目交付可独立开发、构建、接入的 Inspection / Feedback 维护源码。
stages:
  design:
    description: 依据真实消费者确定精简结构与迁移方案。
    tasks: [../tasks/inspection-feedback-migration-design.md]
  migration:
    description: 完成源码迁移、package收敛、消费者接入与必要验证。
    tasks: [../tasks/inspection-feedback-migration.md]
    depends_on: [{stage: design, condition: 目标结构、公开入口、迁移映射和验收可用于实施。}]
---

源变更见[提案](../proposals/inspection-feedback-migration.md)。Controller lome 接收完整结果；nori 已交付设计，由新的 domain-contracts 实施会话接收可用基线并持续负责设计修正、源码、构建与消费者接入。原会话限定只读，不将其改写为实施会话；新实施Task有用户的明确授权，无需额外批准。

交付判断：新项目的实际维护源码和统一开发入口可用，主要产品与外部接入闭包能独立构建运行，必要资源/契约/测试与当前文档同迁。可选宿主的迁移范围、现有消费者切换、旧维护入口处置必须明确，不得从主链通过推断全部完成。包数减少不是单独验收标准。

域内设计和具体测试由专业 owner 负责。Controller 接收其证据并判断是否覆盖用户目标，不重复其事实检查。源码迁移与生产发布分开，未运行的环境及仍留旧仓库的现行能力需明确保留为缺口。

## 接收结果（2026-11-15）

lome 接收 kira 的完整迁移交付。十个公共包、九个宿主、统一根开发入口及实际消费者切换覆盖本次源码维护迁移目标；当前实现与原路径摘要、资源和169公开入口映射由设计/source map维护。根README提供实际安装、开发、构建和分发路径；旧owner已明确为历史快照。

实施Task的持久证据建立干净构建/生成、仓外主包与宿主安装、SSR/浏览器依赖隔离、files/SQLite及未知请求恢复、Page/Runtime/HMR/撤回、嵌入listener→SDK→Workbench同记录，以及Linux生产镜像/重启回读。开发SQLite12与生产SQLite13、独立xschema tarball供给已明确，临时资源已清理。接收采用专业owner的有界证据，不重复执行测试。

保留限制：旧示例UX suite有两条过时selector失败，当前真实主链另有通过证据；完整Next应用、用户平台安装注册/旧版升级、复杂UI性能及线上发布不在本次已接受范围。未发布或部署，现有用户数据与固定发行未改。本Delivery完成指源码维护迁移及约定接入可用，不意味着上述环境已获验证。
