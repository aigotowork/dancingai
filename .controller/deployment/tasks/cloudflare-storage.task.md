---
schema: task
status: completed
agents: [{"scope":"/home/long/works/longwork/dancingai/.agentx","generation":"037ed251-09f3-4f72-ada7-9b152f0b25df","participant":{"canonical_name":"mutezo","incarnation_bits":4745316585604659402}}]
---

# D1 文档与 R2 字节适配

[首期范围、约束与验收](../../../.docs/designs/deployment.md)。拥有 packages/feedback/src/storage/cloudflare（或对等独立目录）、deploy/cloudflare/migrations 和存储专属测试。复用现有领域端口和 SQLite 查询语义，完成真实 D1 异步文档 CRUD、稳定有限查询、按需 observe/scan，R2 私有字节读和原子排他 create。优先与 mapu、shared 和 Worker owner 定工厂、最小端口和绑定名，Feedback manifest 由 shared owner 编辑。覆盖 D1 CAS、大小上限、筛选分页和 unknown；尽早指出完整用例有何跨请求协调要求，Worker owner 负责放置该边界。与 Worker owner 确实迁移路径；用隔离本地 D1/R2 验证，遵循本项目 Cloudflare 指引，不创建远端资源或再分派。

两个工厂同接 `{serverId, spaceId}`；D1 以逻辑空间和原地址为联合主键，R2 以空间和地址派生私有对象键。已与 Worker owner 对齐 `FEEDBACK_DB` / `FEEDBACK_BYTES` 及 `deploy/cloudflare/migrations`。文档 CAS 只保护单文档；完整用例从核对原请求到最后写入由 Worker 在同一权威空间串行，写入效果不明时保留 unknown。D1 单点指纹和有限 scan 不构成跨请求观察世代。

[存储工厂](../../../packages/feedback/src/storage/cloudflare/index.ts)已由 shared owner 注册为 `@dancingai/feedback/storage/cloudflare`；[初始迁移](../../../deploy/cloudflare/migrations/0001_feedback_documents.sql)由 Worker 配置选用。文档元数据与正文合计上限 1,000,000 UTF-8 编码字节，R2 以调用预算和 32 MiB 的较小值限制读写；Worker 整请求采用更严的限制并由 Worker owner 说明。

`pnpm exec tsc -p packages/feedback/tsconfig.json --noEmit` 通过。运行 [存储测试](../../../packages/feedback/test/storage/cloudflare.test.mjs)（`node --test packages/feedback/test/storage/cloudflare.test.mjs`），Wrangler 4.166.0 对临时目录执行真实 `d1 migrations apply --local`，隔离 workerd D1/R2 用例全部通过（5 个子用例、6 个测试报告项）。已验证同空间排他/跨空间隔离、并发 CAS 保留不相关字段、模拟提交后丢失应答保留 unknown、字节边界、先筛选后分页、扫描预算以及本地重启后原字节与 D1 记录仍可读。独立临时状态随测试清理；未动运行实例或远端。完整 HTTP 用例与 Durable Object 串行验收归 Worker Task。
