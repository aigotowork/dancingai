---
schema: task
status: completed
agents: [{"scope":"/home/long/works/longwork/dancingai/.agentx","generation":"037ed251-09f3-4f72-ada7-9b152f0b25df","participant":{"canonical_name":"vami","incarnation_bits":4745316585773406786}}]
---

# Docker 部署配方与本地文件字节适配

[首期范围、约束与验收](../../../.docs/designs/deployment.md)。拥有 deploy/docker、service（尤其 run/admin/compose 有未提交工作，务必保留）及新增 Feedback filesystem bytes provider。把 Docker 源配置移入 deploy，现有 pnpm service:prepare NEW_DIRECTORY 继续生成布局稳定的自包含候选。复用现有 SQLite 记录与 Native Inspection SQLite+filesystem、健康、停止和备份。新部署显式注入本地卷上的 Feedback 原字节；兼容旧 SQLite BLOB（如文件优先、旧库只读回退，新文件不得覆盖历史值，无自动搬迁）。与 shared owner 对接组装入口，不动 Feedback manifest 或共享组合；与 Worker owner/mapu 协调必要 API 注入点。保持身份、授权和持久路径，用隔离 Docker 候选验证 build、服务和持久数据；条件不足如实记录。不要接管现有容器、改私有配置、部署或再分派。

已对齐注入：`createHostedApi({feedbackBytes: projectId => …})`（vibare）按项目向 `createFeedback(input, {bytes})`（zonihe）传同一端口。SQLite 层统一处理只读旧 BLOB 回退和排他。当前托管模式使用每项目 `/data/projects/<projectId>/feedback.sqlite` 和 `bytes/`，原字节与记录数据库同置、同备份；启动不搬迁历史 SQLite BLOB。Docker 源配方迁至 deploy/docker，`service:prepare` 从 deploy 构建根级自包含候选。

工作树同步加入 managed projects 并明确独立服务直接切换到项目地址、无旧路由/旧数据迁移。Docker runner、原生 handler 与运行验证已按此正式方向实现；不保留旧 hosted.json/configure-portable 启动分支。验证记录：隔离源码图中的公开包和 Workbench 构建，Node24.21 / SQLite13 Docker build 与原生 ABI check，候选准备闭包测试，文件 provider 排他/限额/符号链接用例，进程级 managed 产品烟测，以及隔离 Compose 中的项目授权、Feedback/Context 图片字节、回复/状态、原请求回执、真实 SQLite BLOB 缺文件回退、重启、SIGTERM 和停止备份。Docker Hub DNS 不通，固定 Node 24.21.0 由 docker.m.daocloud.io 镜像拉取；编译显式使用官方 Node 镜像自带头文件。无外部部署。

边界：共享树 `pnpm build` 的后续 Workbench 本地 UI TypeScript 阶段仍有既存错误（首次独立完整构建时观察到）；Docker 所需 API、Workbench bundle 和公开 tarball 在隔离源码图分别构建成功。项目管理负责人随后编辑 service/run.mjs 与 Compose 并切换入口；最终候选同步这些当前源文件，没有恢复旧路由。备份包含新的 projects 树和可选 Native `service.sqlite`。

二进制上传直切后，旧 BLOB fallback 只属于此前候选的历史验证；当前交付从独立 Compose 项目、空数据卷和新私有配置开始，旧部署的镜像、卷与配置原样保留。当前 Docker 验证使用正式 SDK 上传普通附件和 Context 原图，再提交引用并核对上传与反馈各自的原请求。
