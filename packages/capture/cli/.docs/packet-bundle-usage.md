---
schema: document
description: 固定 Packet 导出与离线包核验的公共 helper 用法、结果和恢复。
links: [../src/packet-bundle.ts, ../src/packet-export.ts, ./packet-bundle-v1.md, ../.controller/fixed-packet-bundle.md, ../../../product/.controller/tasks/packet-bundle-cli-integration.md]
---

# 固定 Packet 包用法

当你要带走一个已经创建的固定 Packet，或在没有项目配置和 Client 的机器上核对同一个包时，使用 `@icomment/sources/cli` 的两个入口。运行基线为 Node 24、本机 macOS 文件系统和现有工作区公共包。Product 的 `packet export` / `packet inspect` 命令、ENV/help 和真实双 provider 接线由[独立任务](../../../../v1/icomment/modules/product/.controller/tasks/packet-bundle-cli-integration.md)负责；本文只给出已经实现的 helper 调用，不宣称这些顶层命令已发布。

## 选择入口

| 需要 | 调用 | 输入与结果 |
| --- | --- | --- |
| 导出完整固定审阅包 | `exportPacketBundle({packetId, outputDirectory}, {client})` | 借入已绑定项目的 Client；新绝对目录；默认拒绝缺口；不写领域对象 |
| 显式保留历史或读取缺口 | `exportPacketBundle({packetId, outputDirectory, allowPartial: true}, {client})` | 保留所有原位 slots 和各自的 evidence revision；成功 partial 返回 2 |
| 离线核对并读取 | `inspectPacketBundle({bundleDirectory})` | 绝对包目录；不需要 config、session、Client、SourceAdapter 或网络 |

## 常见流程

导出调用方先通过已有 Product 流程取得明确的既有 `packetId` 和 scoped Client。helper 不创建 Review/Packet，不查询当前 annotation/thread，也不关闭借入的 Client。

```ts
import { exportPacketBundle, inspectPacketBundle } from '@icomment/sources/cli';

const result = await exportPacketBundle({
  packetId,
  outputDirectory: '/absolute/path/new-packet',
  pageSize: 50,
  allowPartial: false,
}, { client, signal: abortController.signal });
// Product 负责输出 result.report、映射 result.exitCode，并关闭自己取得的 provider。
```

收件人可以在无在线配置的进程中核验：

```ts
import { inspectPacketBundle } from '@icomment/sources/cli';

const result = await inspectPacketBundle({ bundleDirectory: '/absolute/path/copied-packet' });
if (result.report.integrity === 'verified') {
  const { manifest, slots, evidence } = result.report;
  // slots 包括原位 gap；manifest.packet 是当时固定版本；evidence 保留独立读取结果。
}
```

核验通过后可阅读 `REVIEW.md` 和本地附件；JSON 是机器事实。正文和 URI 按不可执行文本呈现，外部引用从不自动下载。这里的 complete 只表示 Packet read-view 范围已归档且核验通过，不意味着整个项目、完整 Revision lineage 或完整 provenance 已备份。包内 SHA-256 校验不提供作者认证。

## 参数与配置

helper 不读取 ENV/config、不解析 argv、不处理 stdout/exit，也不安装 SIGINT handler。Product 传入已经解析的值及可选 `AbortSignal`。

| 参数 | 默认 | 约束 |
| --- | --- | --- |
| `packetId` | 必填 | 既有固定 Packet；Client.projectId 必须匹配 |
| `outputDirectory` / `bundleDirectory` | 必填 | 绝对目录；导出目标必须不存在，包括空目录 |
| `allowPartial` | `false` | 只接受 boolean；false 不回退成 true |
| `pageSize` | `50` | 整数 1–500 |
| `maxBytes` | `67108864` | 正整数，最多 64 MiB；覆盖全部实际包文件 |

单 JSON 最多 8 MiB、嵌套 64 层，单附件最多 16 MiB，slots 最多 10,000，payload 清单最多 100,000 项。超限拒绝，不截断。Envelope 仅支持 `icomment.packet-export/1`；内层仅支持当前 Product 产出的 `packet/1`。旧测试用 `0.1` 不被隐式解释。

## 结果与恢复

| 结果 | exitCode | 行动 |
| --- | --- | --- |
| published-complete / inspect complete | 0 | 完整且核验通过 |
| published-partial / inspect partial | 2 | 文件完整性通过；查看 `gaps` 或逐 evidence 状态 |
| strict 模式发现缺口 | 1 | `partial-not-allowed`，不创建输出；确认后以新目录显式允许 partial |
| `output-exists` | 1 | 原目录不变；先 inspect 或选择新目录，不覆盖/追加 |
| corrupt / unsupported / incomplete | 1 | 不消费内容；要求合法完整副本；无 marker 的目录不是已发布包 |
| `publication-unconfirmed` | 1 | 可能已经发布；保留目标并离线 inspect，不自动删除 |
| 发布前取消 | 130 | 清理本次已知未发布文件；已发布后取消不伪称回滚 |

`read-failed` 与 captured-missing、unavailable、forbidden、external-unarchived 不混同。单 evidence 的运输/不可用错误可在 allowPartial 下保留；错 ref/hash/mediaType、坏响应、整包拒绝/过期或分页失败不能降格成 partial。重试从同一个明确 Packet 的第一页开始，不持久化 cursor 或建立导出恢复队列。

如报告含 `cleanupPending`，检查这些本次资源；不要删除别人的包、现有 import journal 或可能已发布的目录。崩溃可留下 `.icomment-packet-*` staging 与没有 marker 的目标；inspector 只报告、不接管或修复。Windows、网络盘、恶意同机目录替换、硬件掉电没有被此次本机证据覆盖。

[版本化样本](../examples/packet/v1)包含 normal（0）、gap（2）和故意改坏附件的 corrupt（1）。这些是合成公开合同值，用于离线演示；真实 Product 命令/provider 证据仍由其独立任务提供。
