---
schema: "document"
description: "Core fixtures、检查入口与证据适用边界。"
links: ["../src/fixtures.ts", "../.controller/phase-0-core-contracts.md", "../.controller/gate-b-contract-promotion.md"]
---

# Core fixtures 与检查

可调用样本统一从 [`src/fixtures.ts`](../src/fixtures.ts) 或包入口 `@icomment/core/fixtures` 导入。每个样本保留 input、expected/invariant 和 limitations；所有 ID、时间、代码、URL 和提交引用都是合成数据，没有真实宿主、用户数据或外部读取。

| 样本导出 | 输入 / 预期 | 失败路径与限制 |
| --- | --- | --- |
| unsavedFileFixture | disk 为 total=1，buffer 为 total=2；modified FileRevision 引用实际 buffer Evidence | resource/revision/contentRef 不匹配拒绝；不运行 VSCode 或磁盘读取 |
| deletedDiffFixture | base/head、base side、旧路径、删除 hunk；当前 not-found 使 locationStatus=stale | 原 Target/旧证据/workflow 不变；完整 base 不存在但有具体 gap；不运行 Git |
| dynamicElementFixture | 重复网页组件、两个完整候选、text/environment、missing screenshot | 正文保存且无 fake image/digest；选择 row-B 后不隐式解决；不运行 DOM/screenshot/Open |
| crossSourceReviewFixture | 同项目的三个来源与原 Review 输入，保留 Capture 图和历史语义 | 不执行已删除的 Review/Packet producer；不证明真实存储事务 |
| editorCandidateFixture | 同文件新观测的两个 line-range 完整候选 | 重排候选后 line-B 仍是第 24 行；不证明 editor generation 仍有效 |
| textCoordinateFixture | emoji/CRLF 固定表示、UTF-16 行列/offset、整行范围 | 缺一个列端点被拒；Core 不检查实际宿主边界 |
| byteIntegrityFixtures | empty/emoji/CRLF/BOM、脱敏前后、两种 JSON serialization、unsaved buffer 的合成 bytes 和真实 manifest | test-only Node crypto 重算；格式/长度/关系检查不证明实际 provider bytes |
| headContextGraphFixture | 同 Resource 的 base Target + head context + 两个 Revision | D-009 接受同资源显式 context，拒绝错资源/项目/缺 revision/其他角色；应用持久化仍属 I-014 |

`fixtureContext()` 只把合成输入转成 graph 校验所需映射，没有存储行为。`buildCaptureDraft` 继续检验捕获图；固定 Packet reader 使用 `test/fixtures/packet.json` 中的原闭合资料，来源为 Application history-reading 的 filesystem fixture，不在测试中重建旧 producer。

## 可重复执行

仓库根目录运行：

```sh
npm ci --prefix capabilities/feedback/core --ignore-scripts --no-audit --no-fund
npm run check --prefix capabilities/feedback/core
```

第一次命令只安装锁定的开发依赖 TypeScript；没有运行时第三方依赖或服务启动。检查脚本构建 ESM + declarations，通过包的 self-reference 验证实际 exports，再执行 consumer 类型负例及 Node tests。编译类型负例位于 [`contracts.typecheck.ts`](../test/contracts.typecheck.ts)，行为用例位于 [`core.test.mjs`](../test/core.test.mjs)；D-013–D-015 的新增值/签名检查位于 [`integrity.test.mjs`](../test/integrity.test.mjs)，应用 consumer/负例位于 [`application.typecheck.ts`](../test/application.typecheck.ts)。

检查覆盖 ID 不可互换、readonly、无旧状态 alias、JSON 边界；Revision/Evidence 图；正常和非法 lifecycle；独立定位；无验收依据拒绝；expectedVersion；固定 Packet 的权限/过期、缺项的原版本/target/gap 依据，以及旧 writer 出口不可用；D-007 基数、候选重排、未知/错尝试候选、资源/版本错配和历史不变；D-008 坐标及 D-009 双版本 context 和拒绝路径。

D-021 的纯向量位于 [`source-registration.test.mjs`](../test/source-registration.test.mjs)，公共 consumer 位于 [`source-registration.typecheck.ts`](../test/source-registration.typecheck.ts)，由已有 application typecheck 入口纳入。覆盖 active 输入、版本独立、精确身份、批内重复/冲突、成员完整性及 latest-state 的来源/资源保留；后者仅是顺序纯向量，不是并发存储证明。受影响的初始化回归使用现有 bootstrap tests。

```sh
npm run build --prefix capabilities/feedback/core
npm run check:types --prefix capabilities/feedback/core
node --test capabilities/feedback/core/test/source-registration.test.mjs capabilities/feedback/core/test/bootstrap.test.mjs
```

实际命令、结果和消费交接分别由 [CORE-N01](../.controller/source-registration-contract.md)及历史 [Gate B 任务](../.controller/gate-b-contract-promotion.md)拥有；[Gate A 历史证据](../.controller/phase-0-core-contracts.md)不重写。这里不维护第二份进度状态。

## 证据不能证明的事情

纯检查不能证明数据库原子性、进程竞争、持久幂等、上传恢复、真实权限、真实 provider 字节摘要真实性、浏览器/VSCode 的真实定位，或 AI/HTTP 集成。Sources 负责宿主 validity/Open 场景；Storage 负责竞争与恢复；Clients/Product 负责错误映射、Packet 分页、权限编排和系统消费测试。Gate A 输出使这些模块能引用一份真实 callable contract，不等于其适配器已经完成。
