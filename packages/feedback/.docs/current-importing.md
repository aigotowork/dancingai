# 外部资料批量导入

`@dancingai/feedback/node` 的原 `FileFeedback` owner 提供 `importing`。具体输入、预览和效果声明在 `@icomment/core/model/importing`；共同端口组合入口在 `@dancingai/feedback/importing`。显式外部 native 文件读取使用 `@icomment/sources/cli/current-import`，它复用现有 native parser 和受限文件 reader。

```ts
import {createFeedback} from '@dancingai/feedback/node';
import {readCurrentNativeImport} from '@icomment/sources/cli/current-import';

const files = await createFeedback({storage: {kind: 'files'}, cwd: workspaceRoot, workspaceRoot, configFile: false});
try {
  const batch = await readCurrentNativeImport({rootDirectory: externalRoot, input: 'batch.json'});
  const preview = await files.importing.preview({directory: 'reviews', batch});
  // 呈现整个 preview；只在用户明确确认 canSubmit 后消费原 version。
  // CLI 跨进程可以保存 version 字符串，不能替用户自动确认。
  if (preview.ok && preview.value.canSubmit && explicitlyConfirmed) {
    const currentBatch = await readCurrentNativeImport({rootDirectory: externalRoot, input: 'batch.json'});
    const result = await files.importing.submit({directory: 'reviews', batch: currentBatch,
      expectedVersion: preview.value.version});
    // 展示每项 steps、原 address/resource/file 与 effect；unknown/partial 不自动重试。
  }
} finally {await files.close();}
```

范围为明确选定的当前文件存放目录及 `provider/collection`。Annotation 路径由来源范围和 `externalRecordId` 确定；Resource 与原字节路径由来源范围、`resource.externalId` 和 `version.externalId` 确定，遵守 owner 原 placement。来源字段不从路径/同名/同文推断。不同目录是独立导入范围，不进行跨目录隐式查找。

| 旧 native 工作 | 当前承接 |
| --- | --- |
| 显式 Source/Project 与 provider/collection | 显式 workspace/目录及 provider/collection；不注册 Project/Actor/Source |
| 同 externalRecordId 重导 | 确定性反馈路径与当前 `imported` 来源签名；同源同材料为 existing，原键变化为 source_changed |
| 同 Resource 第二 Revision | 相同来源资源、新 version、新 externalRecordId 的新 Annotation/Resource；两版原材料均可读 |
| frozen 全文及文本选择 | 原 UTF-8 bytes/digest/length、Resource、指向原 Resource 的 target/text-quote；BOM/换行不改写 |
| 多条 prepare/confirm | 完整只读 preview + 明确 expectedVersion；submit 重读当前目的文件并比对输入/原 owner 配置 |
| 分步失败/丢回复 | bytes/resource/feedback 原目的地址与 none/saved/unknown/not_attempted；停止后续条目 |

`new/existing/source_changed/conflict/missing` 是本次完整预览的状态。反馈当前正文和 status 可以被人修改而仍识别原来源；重导不改这些字段。来源签名、原目标或关联改变会阻止覆盖。同 resource/version 声称另一份字节、描述被改、只有部分材料存在都不能自动修复。缺失/变化的外部附件保留为 material unavailable；缺原保存字节同样阻止整批提交。

预览与确认使用相同来源输入和原目录。`version` 绑定原解析 workspace 配置、完整有效输入及当前目的文件的语义内容/材料摘要；它不是写入许可、调用ID或历史回执。改变输入、目录或 owner 绑定后原版本不能继续使用。owner 原配置在创建/bind时解析，外部配置编辑需重新 bind；原 facade 随改变撤销。每一步写入前重新读原目的文件，create 必须不存在。人工外部编辑仍是普通文件并发：没有多文件事务或排他跨进程锁，最后重检后发生的外部竞争可导致 partial，绝不宣称回滚。

`submit` 对已保存且可核对的 existing 返回步骤 none。这只表示当前存在，不能补造旧 unknown 调用成功。任何 partial/unknown 都保留原结果并停止；没有 resume、自动重放或清理已保存文件。丢失原反馈文件也会失去该文件中的来源声明；本能力不是删除后仍有外部键账本的中央索引。

完整批次最多 1000 条、1MiB 生成 metadata、每个材料 8MiB、全部声明材料 64MiB（重复引用也计数），超限拒绝不截断。native manifest 最多1MiB，非法schema/重复外部键直接拒绝；附件路径仍限于显式 bundle root。当前目的文件预检合计65MiB接受预算，提交前最多三轮同等预算重检；材料读取按剩余预算限制，文档读取后计数，达到上限即拒绝并停止后续读取，最多额外读取一份原单文件reader所允许的文档。普通单文件 reader 预算仍生效。UTF-16 选择必须在原文内且不切断代理对。上游时间为显式 UTC 或 null，不生成虚假捕获时间。

低层 `composeCurrentImporting({placement, reader, writer, bytes})` 显式借用 placement、fresh reader、独占 create 和 bytes 端口；文件 placement 由 `@dancingai/feedback/node` 的 `createFileImportPlacement(workspace)` 提供，不自动从 workspace 补齐。调用方必须保证完整 submit 的串行 lane 与原生命周期。普通消费者使用原 owner，它在排队前 clone 输入，完整批次持有原 `currentFileWrite` lane，close 等待已接纳写入，rebind 撤销原 facade。只读 preview 不建立索引、不写任何领域文件。

验收：`application/test/current-importing/importing.test.mjs` 使用公开 native reader、owner 和真实 file provider，包含多条/重复键/第二版本、缺失材料、预览变化、partial/unknown、新进程读回、输入快照与生命周期。CLI实际命令的验收由应用 Task 记录。
