# SQLite Feedback 存储

Node24 的 `@icomment/storage/sqlite` 保存普通 Feedback document 和原始附件字节。它实现 [Core 端口](../../../core/src/model/ports.ts)，供共享 Service 借用；不执行意见校验、回复分配或状态规则。精确类型见 [contracts.ts](contracts.ts)。

```ts
import {openSqliteFeedbackStore} from '@icomment/storage/sqlite';

const store = await openSqliteFeedbackStore({database: '/absolute/existing-parent/feedback.sqlite'});
try {
  const created = await store.create({address: 'notes/one', metadata: {schema: 'example', extension: [1, true]}, content: '正文'});
  if (!created.ok) throw new Error(created.error.message);
  const page = await store.list({prefix: 'notes', schema: 'example', limit: 100});
  // 每次查询观察一次 SQLite 快照；需要续页时使用 page.value.nextOffset。
} finally {
  await store.close();
}
```

地址是不解析路径、片段或扩展名的非空 Unicode key，最长 16384 UTF-8 字节；非法 UTF-16 surrogate 会被拒绝，避免编码改变身份。正文和 metadata 用 JSON 保存，未知字段保留；不可 JSON 编码的值明确失败。文档与附件是独立键空间，删除文档不隐式删除字节。普通 create 不覆盖，update/remove 要求存在；patch 只修改指定顶层字段，remove 后再 set，未给 content 保留正文，空串清空正文。

`list` 默认 100 条、最多 1000 条，先匹配 schema 和逻辑目录 prefix，再按 SQLite BINARY 地址顺序分页。prefix 是原 key 或其 `/` 子树，支持尾部 `/`；空 prefix 选择全部库存。它不扫描文件，不证明其他工作区完整，也不固定多页查询的共同快照。`observe` 的 document 与 SHA-256 fingerprint 来自同一次读取；指纹只用于比较观察，不提供写入并发控制。

`scanAnnotations` 是 Application 当前待办观察所需的有界 keyset 端口：exclusive `after`、
literal prefix（原 key、`/` 子树或 `#` 成员）、exact status（数组 JSON 最多8192 UTF-8字节）和最多 1001 个候选。
比较使用 BINARY/字节 prefix，不把 `%`、`_`、引号或 NUL 当模式或字符串终点。
`maxReadBytes`（最多 64 MiB）独立限制加载到 JavaScript 的 metadata/content JSON 字节；
匹配但超预算的项保留地址、matches 和 `read_budget`，不会阻止后续较小项。
它不是事件表或固定多页 snapshot，不解释 Host 授权；公共消费入口是 Feedback 的
`observeCurrent`，由 Application 维护 continuation、summary 与 coverage 语义。

数据库父目录必须已存在。新文件/明确零字节文件可以初始化；非空旧库只有独立 application_id、版本及精确 schema 都匹配才可打开。未知库和历史 provider 不会被迁移或覆盖。格式检查只在打开时执行；持有句柄时禁止通过其他 SQL 工具修改 schema。

每次写入用真实 SQLite transaction；失败在确认 rollback 后返回 `effect: none`，提交结果不确定时保留 `effect: unknown`。不要自动重放 unknown。字节读取在 SQLite 内检查实际 BLOB 长度，超预算时不把 BLOB 加载到 JavaScript。数据库绑定没有跨异步业务调用的事务承诺，完整 Service 用例仍遵守单写约定。

`DatabaseSync` 在返回 operation Promise 前完成同步 I/O；`close` 因此在此前接纳的操作完成后释放连接，重复调用返回同一个 Promise，此后各端口返回 `io_error`。打开失败直接拒绝 factory Promise。默认 busy timeout 为 5000ms，可显式设为 0；同步等待会阻塞当前 Node 线程。

验证命令：在已准备的开发输出上运行 `node --test capabilities/feedback/storage/test/sqlite.test.mjs`。也可用 `FEEDBACK_SQLITE_MODULE=file:///temporary-output/sqlite/index.js` 选择临时构建。测试只使用自建临时库，实际结果与限制归 [Task](../../../.controller/storage-composition/sqlite.md)。
