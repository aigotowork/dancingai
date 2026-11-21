---
schema: "document"
description: "CLI 模块能力、使用方法与验收边界。"
---

# Sources CLI

资料与公开入口见 [Module 资料清单](.xmeta.yaml)。

当前消费者选择有限公共入口：

| 任务 | 入口 |
| --- | --- |
| native/text 本地预览，native inspect | `@icomment/sources/cli/preview` 的 `createCliSource`、`runSourcePreview(argv, SourcePreviewContext)` |
| 显式 native 整批原材料读取 | `@icomment/sources/cli/current-import` 的 `readCurrentNativeImport({rootDirectory,input,signal?})` |
| 固定 Packet 离线检查 | `@icomment/sources/cli/packet-bundle` 的 `inspectPacketBundle`、公开格式常量/types |
| 固定 Packet 创建式导出 | `@icomment/sources/cli/packet-export` 的 `exportPacketBundle`、公开请求/read-client/result types |

预览叶复用原 runner 的唯一纯预览实现，保留 `inspect`、`import --dry-run`、native/text、stdin、预算与诊断；`SourcePreviewContext` 可选 application read checks，不含 mutation/verifier。`--prepare/--apply-plan/--resume` 被原输入解析器拒绝，不能触发采集或导入；作为 `--body` 的字面值仍按正文解析。独立预览/Packet 入口不加载旧 runner/import-control/journal。显式 `--report` 仍会创建本地观察报告，但 `domainWrites:0` 不会被解释为保存了反馈。

当前整批导入使用 Feedback 原文件 owner 的 `importing.preview/submit`，详见[当前批量导入](../../feedback/application/.docs/current-importing.md)。native 读取保留全部条目与原 UTF-8 字节，不注册 Project/Actor/Source；缺失或变化的附件保留为 material unavailable。确认前重新读取原输入，完整批次版本改变后需重新预览并明确确认。

首个 callable 从 `@icomment/sources/cli` 导出 `createCliSource`、`runSourceCli`。本目录拥有文件/native 输入、本地预览以及固定计划 apply/resume；[Feedback CLI](../../../apps/feedback-cli/README.md)拥有顶层 executable、初始化及项目命令。开发使用 Node 24；此场景随父 Capture 包安装/构建，不独立维护 lock。下文 Product 是原组合层名称，实际应用/数据责任见[当前装配](../../feedback/application/.docs/.archive/composition.md)。

固定 Packet 便携包的 `exportPacketBundle` 与 Client-free `inspectPacketBundle` 用法见[使用指南](.docs/packet-bundle-usage.md)，格式见[bundle v1](.docs/packet-bundle-v1.md)，本机核验与发布证据见[CLI-C03](.controller/fixed-packet-bundle.md)。Product 顶层命令及真实双 provider 接线保持独立 finish 边界；已验收 C01/C02 不受影响。
