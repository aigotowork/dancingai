---
schema: "document"
description: "CLI-C01 原生文本输入与 Product 映射。"
---

# CLI-C01 原生文本输入与 Product 映射

本页描述本轮实现的输入格式。解析声明与校验在 [`native-input.ts`](../src/native-input.ts)；它是 CLI 私有 parser，不是另一份 Source capture/Client 合同。`schemaVersion = icomment.native/1`，`mappingVersion = icomment.cli.text/1`。仅支持 UTF-8 文本和这一 native JSON manifest，不接受旧 scenario fixture JSON、压缩包、W3C 或 GitHub 格式。

## 原生 manifest

文件和 stdin 均可提供 manifest；附件以 manifest 所在目录为根，stdin manifest 必须显式指定附件根。根字段严格为 `schemaVersion`、`provider`、`collection`、`records`。每个 record 必须提供如下数据；只有 `selection` 可省略，表示整资源目标。

```json
{
  "schemaVersion": "icomment.native/1",
  "provider": "native.notes",
  "collection": "team-a",
  "records": [{
    "externalRecordId": "note-1",
    "resource": { "externalId": "doc-42", "label": "Resource identity note" },
    "revision": { "externalId": "rev-7", "capturedAt": null },
    "text": {
      "path": "resource.txt",
      "digest": "sha256:cfde111d7c3c60ffd358ab1ebbaed94303b6e39a07592816d889b4ff2fca6c4a",
      "byteLength": 68
    },
    "selection": { "start": 9, "end": 48 },
    "body": "Preserve the resource link when renaming the file."
  }]
}
```

对应 `resource.txt` 的精确 UTF-8 内容为 `# Review\nStable resource IDs survive file moves.\nNext step: import.\n`。`selection` 是对未正规化文本的 0-based UTF-16 半开区间，BOM/CRLF 不被丢弃；边界是否合法由共享文本 capture 核验。`revision.capturedAt` 必须是源端 UTC 时间或显式 null，不能省略后用导入时钟补值。所有非空字符串保持原值，不 trim 或 Unicode 正规化。未知字段/版本、重复 externalRecordId、绝对/逃逸/异平台根路径、大小超限、文件摘要/长度变化均拒绝。

## Product external-import/1 allowlist

这是 `veni` 的 P2 实际映射输入；Sources 不计算权威 fingerprint，也不依赖 Product 的私有实现。

| Client 字段 | 本轮固定映射 / 校验 |
| --- | --- |
| external.key | 项目 ID 只从已显式绑定的 Client 取得；provider/collection 来自 manifest；externalRecordId 来自 record |
| signatureProfile / mappingVersion | `external-import/1` / `icomment.cli.text/1` |
| provenance 唯一许可字段 | `provider`、`collection`、`revisionExternalId`；前两者必须和 external.key 一致，后者是 record.revision.externalId；都是原始非空字符串 |
| resourceIdentity 唯一许可字段 | `externalResourceId`；等于 record.resource.externalId，原始非空字符串 |
| ResourceHint.stableSourceIdentity | 等于 `externalResourceId`；不使用路径、label、URL 或 digest 代替稳定资源身份；作用域由明确的来源连接/collection 决定 |
| upstreamCaptureTimes | 每个实际 revisionKey 与 evidenceKey 恰好有一项；都由该 record.revision.capturedAt 填入原时间或 null，绝不使用导入观察时钟补缺 |
| Source 捕获时间 | 是本次文件观察时间，和 upstreamCaptureTimes 独立；capture-local keys 及观察时钟不是 external fingerprint 的稳定事实 |
| 表示/正文 | 原文件 UTF-8 bytes 与摘要、selector、body 原值；正文不从文件名推导；native metadata JSON 本身不是正文快照 |

同外部资源键与版本键的来源事实仍须由 Product 按已接受政策验证；CLI 字符串检查不证明外部真实性。SourceConnection.externalIdentity 与 workspace/root 由用户显式配置给 Product 初始化，不从 manifest/cwd 自动初始化。

## 本地限制

默认 manifest 1 MiB、单附件 16 MiB、累计附件 64 MiB、每包 10,000 项、JSON 深度 64；超限报错，不截断。附件路径用 `/`，禁止 `.`/`..`/空段、反斜杠、绝对路径与越界 symlink；不同大小写名称发生可移植性冲突时拒绝。重复引用同一路径用于不同意见合法，但每条记录仍核验声明摘要。

Native v1 要求附件真实存在且摘要正确；缺失/不可读附件是本地阻塞项，不在本片以缺证据确认绕过。远程 URL 不会被抓取。完整可迁移导出、永久队列、apply/resume 属后续 CLI-C02/导出切片，不由此 parser 假实现。
