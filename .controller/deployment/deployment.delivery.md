---
schema: delivery
status: active
description: 通过 Docker 和 Cloudflare 交付共用 Feedback 的两种部署路径。
stages:
  implementation:
    description: 共享 Feedback 组装、Docker 配方、D1/R2 adapter 和 Worker 部署并行实现。
    tasks: [./tasks/feedback-composition.task.md, ./tasks/docker.task.md, ./tasks/cloudflare-storage.task.md, ./tasks/cloudflare-worker.task.md]
  attachment-upload:
    description: 大对象先走二进制上传，反馈只提交资源引用。
    tasks: [./tasks/attachment-upload.task.md, ./tasks/attachment-client.task.md, ./tasks/attachment-workbench.task.md, ./tasks/attachment-context.task.md]
---

[首期范围、约束与验收](../../.docs/designs/deployment.md)。mapu 负责共享签名交接、部署总览、项目索引及集中集成验证。当前工作树有大量其他工作，保留用户改动、运行实例及私有数据。各 Agent 只改指定责任范围；避免重复改同一文件或同时发布 dist，用独立临时输出或与 mapu 协调。所有任务均用本地隔离数据，不部署、不再分派。

已启动的责任人：zonihe（共享 Feedback 组合）、vami（Docker）、mutezo（D1/R2）、vibare（Worker）。共享入口由 zonihe 定义；Cloudflare 两位责任人直接交接 binding 和迁移路径；vami 与 zonihe/vibare 对接 Docker 字节注入。验收状态仍由实际本地持久化流程决定。

基础工具已就绪：Docker daemon / Compose 可用；根仓已锁定 Wrangler 4.166.0，CLI 版本验证通过，隔离的 Miniflare Worker 实测 D1 SELECT 和 R2 put/get。以上是环境验证，产品端到端验收仍待两种部署实现完成。

第一批完成：四个任务均已闭合。Docker 的独立 Compose 实测 SQLite 与本地字节、重启、备份及 Native Inspection；Cloudflare 的隔离 Wrangler 加 Chrome 实测 D1/R2、WorkBench 和重启后原请求恢复，含 512 KiB PNG 的兼容请求。该路径在超过 D1 预算时把完整原请求另存 R2，仍承担 Base64 和同图重复保存。验证和已知独立测试限制见原 Task。无外部部署。

用户选择一次切换：旧 inline 协议、回执桥和 Docker 的旧 BLOB 回退一起移除，不迁移既有数据。vibare 负责对象上传及宿主；zonihe 负责 Page；vami 负责 Workbench；mutezo 负责 Context 与 SQLite 字节边界；mapu 负责公共调用样例、总验收和合并。用空环境、真实大图、重启查验，检查新 D1 回执不包含对象正文。
