# 原 page-review 闭合资料

`original-page-review/{unknown,committed}/` 分别是一次真实 Inspection Runtime 创建原 Issue、持久化离线 archive、旧 page-review producer 提交后冻结的 journal/provider。unknown 组在 provider 已真实提交后故意丢失回复并拒绝外部关联查询；committed 组保留原已验证回执。每组只提交一次，完整原 target、reference、archive JSON/digest、delivery 与生成事实在 expected.json，不修改原 dataDir 来适配副本。

| 样本 | 固定 manifest SHA256 |
| --- | --- |
| unknown | `14e60c0f83630b0cc4a5b81a3a93683b9f8e60de839c104edf1da691436177cb` |
| committed | `84cf2e42d7df588288f0fc9fbd0ae1cfae6a436e6acc2c8a8fffe608ec837146` |

各 manifest 记录生成命令、recipe 与旧 fixture 源 SHA、原生成目录、Node、逐文件长度与 SHA256。producer 正常关闭后复制，原/副本清单及 hash 完全一致；临时 producer 资源随后清理。这里没有手写或重建回执。

[closed-history-fixture.mjs](../closed-history-fixture.mjs) 只验证 pin 并复制，复用 Feedback 的 repository test-only mechanical helper；不加载领域 producer。workflow current-history 测试使用 unknown 组，API page-review-history 使用 committed 组。两者都检查原身份、原 JSON、独立 receipt 观察、错误原目标或generation拒绝，以及副本清单/hash不变。

[原producer快照](../.archive/original-history-producer.recipe.mjs)已归档，原manifest中的生成路径/SHA不改。旧fixture仍待Workbench历史脚本准确退出；正常测试不导入它们。使用 `node --import ./test/deny-legacy-producers.mjs --test test/current-history.test.mjs` 可在模块加载前拒绝旧业务 producer 及 .archive；API 相应用例也在此拒绝探针下通过。
