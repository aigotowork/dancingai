---
schema: task
status: completed
agents: [{"scope":"/home/long/works/longwork/dancingai/.agentx","generation":"037ed251-09f3-4f72-ada7-9b152f0b25df","participant":{"canonical_name":"zonihe","incarnation_bits":4745316585605705547}}]
---

# 将现行 Feedback 组合迁移到注入端口

[首期范围、约束与验收](../../../.docs/designs/deployment.md)。拥有 packages/feedback 中共享组合、SQLite Node 接入、公开的组装入口与 Feedback manifest。基于 bindings/sqlite/node.ts 和已有业务函数，提取不读 Node 文件系统或原生 SQLite 的数据库 Feedback 组装；注入文档与字节端口及查询所需 list/observe/scan 最小结构。现有 SQLite 继续复用查询、workspace targets、lane/lifetime 和外部契约。为 Docker 提供显式本地字节注入边界、为 Cloudflare 提供 Worker 兼容组装入口。优先把签名/入口及依赖情况反馈给 mapu，再完成实现。Docker owner 负责 filesystem byte provider，Cloudflare storage owner 负责 D1/R2，Worker owner 负责 API 和 deploy Worker。保留 SQLite 默认字节存储和既有格式，与 Docker owner 协调旧 BLOB 的兼容和生效路径。保留筛选、未知效果、资源生命周期和授权语义；以 scoped SQLite/合约验证。仅改指定范围，独立本地验证，不再分派或部署。

[数据库组合入口](../../../packages/feedback/src/database.ts)和 [Node 注入类型](../../../packages/feedback/src/composition/contracts.ts)已同步给 @mapu、@vibare、@mutezo 和 @vami。现行 SQLite 使用相同的共享查询、资源和会话，实现保留 workspace targets、原有存储配置和同数据库进程内写入顺序。显式注入后的备份与兼容行为见 [Feedback 用法](../../../packages/feedback/docs/README.md)：新写走注入端口，只有未找到才回读 SQLite，旧 BLOB 不迁移也不覆盖。

隔离输出完整 Feedback TypeScript 构建通过；73 项 scoped 测试覆盖 SQLite 存储、查询、合同、会话、观察、导入与固定分享，并验证[注入路径](../../../packages/feedback/test/database-composition.test.mjs)的兼容读取、拒绝不回落、未知不重放和关闭排空。同一组装入口以浏览器目标打包，无 Node 存储依赖；关闭 SQLite 支持并移除全局 Buffer 后，原字节写入、校验读取与 materials 冒烟通过。Worker 跨请求串行、Cloudflare/Docker 本地端到端验收归对应任务；本任务未部署。
