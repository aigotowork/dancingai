# 处理与人工核对

`composeCurrentFeedbackDecisions` 借用所选存储的 reader、create writer、资料读取、引用策略和状态用例，执行同一套 observe/read/compare/report/decide。创建和状态修改各有明确结果，不构成跨调用事务；调用方串行执行完整动作。精确端口见 [contracts.ts](contracts.ts)。

宿主可注入同步 `validateDestination(address): boolean`。Core 先检查地址结构，绑定策略再决定可用目的地；省略时保留原 standalone YAML/Markdown 文件约束。SQLite 组合注入规范逻辑 key 策略，无需添加文件扩展名。新目的地不授权未知动作重试，且不得覆盖原依据。

材料依据保留原 Resource 描述与有限字节观察。原文件形态为 `{state: 'verified', file, digest, byteLength}`，数据库形态为 `{state: 'verified', key, digest, byteLength}`。Core 要求 file/key 恰一且对应 Resource location 种类；比较时同时比较种类、原地址/key、摘要和长度。外部 URI 和不可用材料仍分别保留，不伪装为已核对字节；字节本身不存入 basis。

人工确认必须显式选择先前处理说明并给出解释。普通回复不产生人工核对，处理记录保存也不证明状态已经修改；partial/unknown 结果保留各步事实。compare/read 不自动补写，不根据后来的当前状态重构原动作成功。

真实文件/SQLite 测试归 [storage.test.mjs](../../../test/current-decisions/storage.test.mjs)，原文件故障与宿主寿命归同目录既有测试。此次实际检查和集成边界见 [Task](../../../../.controller/storage-composition/decisions.md)。
