---
schema: document
description: Feedback 文件与 SQLite 绑定、共用固定分享字节，以及原历史配置纯类型。
---

# Storage

`@icomment/storage/files` 提供 YAML/Markdown reader/writer、工作区配置和纯路径/放置能力，见[使用合同](.docs/current-files.md)。文件路径就是身份，读写不需要旧 Project provider 初始化。[有界直接 reader](.docs/current-files.md#有界直接读取)借入 Application 的精确路径准入，在 `close()` 排空释放，不创建索引。单写约定、未知效果与配置语义保持不变。

`@icomment/storage/sqlite` 的 `openSqliteFeedbackStore({database})` 在 Node24 打开一个明确的新/已识别数据库，保存真实记录行与 BLOB；见 [SQLite 用法](src/sqlite/README.md)。逻辑 key 不要求文件载体，`close()` 停止接纳并排空连接。历史库不会自动升级为这一格式。

`@icomment/storage/sharing` 的 `createFeedbackShareStore({bytes})` 在任一选定的字节存储上保存固定 manifest 和资产，校验摘要并保留逐步 partial/unknown 结果。它不打开文件或数据库。`/files/sharing` 提供文件场景使用的 `createFileFeedbackShareStore`；文件读写和配置通过 `/files` 消费。

`@icomment/storage/inline` 提供纯 Markdown 内嵌解析/编码，见[公共用法](../application/.docs/inline.md)。应用通常通过 `@dancingai/feedback/node` 的 `createFeedback` 显式选择 files/sqlite，领域用例不在 Storage 复制。

`@icomment/storage/options` 与根入口仅保留原 `LocalMetadataOptions`、`LocalStorageOptions`、`StorageOptions`、`LocalStorageHandle` 类型。它们描述原配置和历史目标，不打开 provider。原 SQLite/目录 YAML 的写工厂已退出公共导出、正常编译和测试选择。历史资料由 [`@dancingai/feedback/history-reading/node`](../application/src/history-reading/node.ts) 在显式原来源上独立读取，原 plan/receipt 核对见 [intent-history](../application/src/intent-history/README.md)。不移动原用户数据、不生成替代历史。

从仓库根运行 `npm run build --workspace @icomment/storage --prefix capabilities/feedback`、`npm test --workspace @icomment/storage --prefix capabilities/feedback` 和 `npm run test:types --workspace @icomment/storage --prefix capabilities/feedback`。使用 Feedback 已准备的独立 npm 工作区，跨包 install/lock 由绑定 Task 的集成 owner 协调。构建选择 files/sqlite/sharing/inline/纯 options；旧文件绑定 development dist 只在对应新叶存在后准确备份和清理，不扫描 `.archive` 或改固定发行。

当前测试覆盖文件配置、分配、读写、直接读取、SQLite 行/BLOB、重开、失败与关闭。共同导入/固定分享的真实双后端验收见 [扩展 Task](../.controller/storage-composition/extensions.md)。旧 provider tests/fixtures 是历史 recipe，不属于现役入口；原迁移证据保留在[历史 Task](../../../.controller/tasks/v1-migration/feedback-services.md)，原公共退出证据见[交接](../../../products/.controller/inspection-feedback-experience/handoffs/feedback-public-retirement.md)。
