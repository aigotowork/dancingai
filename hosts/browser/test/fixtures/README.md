# Browser 原资料样本

`original-browser/` 是一次真实 Chrome DOM Capture → 原 MV3 IDB → 旧 provider 已提交但回复丢失的闭合记录。生成时使用独立临时 profile/页面/provider，成功提交一次；原 local delivery 保持 unknown。`expected.json` 保存实际 IDB schema、完整原 record、target/full Actor/profile/key、原 producer extension ID 和 page origin。原路径和身份保持原值，不因为日常复制或新扩展 ID 而重写。

`manifest.json` 记录原命令、recipe SHA256、Node、原 profile/provider 路径及每个文件的长度/SHA256。manifest 固定摘要为 `35ad17ad62d49a9421e21850239f436d99633af4e37bcba3098eaee5f578d5a9`，日常 driver 在复制前核验。所有原生成资源已经关闭/清理；store 是逐字节闭合副本，没有伪造 receipt。该次 Capture 只有原文字，没有 bitmap。

当前 [browser-retirement.mjs](../browser-retirement.mjs) 只复制固定 provider，canonical 纯校验通过后在自有 profile 植入完整原 IDB record，再运行实际恢复界面/只读原 receipt 与原材料/后台重启。植入只发生于测试临时库，不调用旧业务 store opener、dispatch 或 writable provider。当前保存/native grant 跨host验收仍归 chrome-9，日常恢复检查不重复该场景。

[原producer快照](../.archive/original-browser-producer.recipe.mjs)已归档，保留原字节与生成出处，不是当前测试依赖。最终[证据入口](../../../../products/.controller/inspection-feedback-experience/evidence/browser-retirement/README.md)记录第一次真实固化和随后只有只读 reader 的复验。
