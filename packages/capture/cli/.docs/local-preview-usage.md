---
schema: "document"
description: "CLI-C01 callable 用法。"
---

# CLI-C01 callable 用法

公开入口是 `@icomment/sources/cli`，源码入口是 [`src/index.ts`](../src/index.ts)。实际实现/验证状态只维护在[任务](../.controller/local-preview.md)。本页的 dry-run/inspect 路径返回 JSON-ready 报告和 exitCode，不调用初始化、stage 或提交，不维护持久队列。另有 [CLI-C02 prepare/apply/resume](apply-and-resume-usage.md) 显式持久计划/交付路径；共用 runner 不调用 process.exit，也不创建 Client/daemon。

## 无项目本地预览

```js
import { createCliSource, runSourceCli } from '@icomment/sources/cli';

const host = { externalIdentity: 'native:team-a', rootDirectory: '/explicit/allowed/root' };
const source = createCliSource(host);
const descriptor = await source.profile();
// profile.version = cli-profile/1；sdkContractVersion = 1；
// sourceVersion 来自实际 Sources package metadata，不能用上述两个值代替。
const report = await runSourceCli([
  'import', '--dry-run', '--input', '/explicit/allowed/root/manifest.json',
], { source, input: { rootDirectory: host.rootDirectory } });
// report.exitCode 交给 Product 顶层进程；report.domainWrites 始终为 0。
```

factory 必须显式得到非空 externalIdentity 和绝对 rootDirectory。profile 不读文件、注册来源或要求项目存在；root 真正不可读时仅 capture/runner 失败。它返回 Core SourceProfile 加共享 SourceDescriptor，后续 capture 使用同一 metadata。此片 profile 的 resolve/open 为 unsupported，不能将 inspect 输出冒充已导航或已定位。

## 参数与 IO

| 命令 / 参数 | 行为 |
| --- | --- |
| `import --dry-run --input FILE` | 按 native manifest 逐项捕获；不写业务数据 |
| `inspect --input FILE` | 强制离线解析已有 native bundle，忽略注入 Client |
| `--format native`（默认） | 格式/允许字段见[native 说明](native-input.md) |
| `--input - --bundle-root /ABS/DIR` | 从注入的字节 stdin 读 native manifest；附件根必须明确 |
| `--format text --input FILE` 或 `-` | UTF-8 文件/字节；另需 `--provider`、`--collection`、`--record-id`、`--resource-key`、`--revision-key`、`--label`、`--body` |
| text `--start N --end N` | 成对 UTF-16 半开选区；省略表示整资源；空/反向/越界或截断 surrogate 拒绝 |
| text `--captured-at UTC` | 原始源时间；省略明确映射为 null，不补观察时钟 |
| text `--expect-digest sha256:… --expect-bytes N` | 成对校验精确原字节；改变则拒绝 |
| `--offline` | 不调用可选 Client 的任何在线核对 |
| `--report /PATH/new.json` | 只在用户明确指定时发布报告；独占新文件，不覆盖既有报告、输入或 journal；本次临时文件均清理 |

命令不读取全局 process.argv/process.stdin/process.stdout；Product 传已分派 argv。`input.stdin` 可为 Node Readable 或其他 `AsyncIterable<Uint8Array>`，没有 TTY 或提示前置。可选 `output.stdout/stderr` 分别接机器 JSON 与诊断；未传输出函数时仅返回 report。`signal` 可取消文件/流等待；取消退出 130，不发布新的报告。Caller 自己拥有输入流的进程生命周期。

可选 `client` 仅需 projectId/getProject/previewCapture/lookupExternalRecord，加 `sourceBinding` 后执行只读核对；图绑定走共享 `bindCaptureFacts`。检查不到项目/来源、查询失败或异常时保留成功本地捕获，将 applicationChecks 改为 unavailable；不写“可安全应用”。即使 checked 也只是本次读取，不是锁或保存承诺。离线状态明确列出项目/资源身份/重复记录均未确认。

报告逐项带 captured/rejected、Target/Revision/Evidence facts、manifest 摘要与长度、正文、stable external facts 和 upstream 时间/null、gap 与 applicationChecks；acquired 字节不序列化进报告，公开 SourceAdapter.capture 的返回值仍携带它们。CaptureFacts 的本机 capture/time/local keys 不是规范领域 ID。当前 native v1 文件缺失是阻塞项；captured-but-not-retained 的共享 budget gap 则可在报告中呈现。

退出码：0=本地预览完整完成；2=部分项/捕获 gap/在线核对不可用或需选择；1=全部拒绝、格式/用法/报告发布错误；130=取消。零退出不代表已经保存。旧 design 中的 apply、queue、export 参数不属于 CLI-C01 的已实现命令。

## profile → 显式初始化 → 同一 adapter

[可类型核对的 Product 消费示例](../test/profile-consumer.typecheck.ts)通过真实 package exports 完成以下顺序：createCliSource → profile → Product 以显式用户配置及 descriptor 构造完整 CommandRequest → Product 持久化原请求 → initializeProject → committed 后将同一 source/client/sourceBinding 注入 runner。示例的初始化构造和持久化是 Product 注入能力，没有用 fake provider 声称项目已初始化。

恢复已有初始化时必须重用原持久化计划中的 descriptor/runtime version 和原命令，不重探 profile 后替换原请求。C01 不解释 Product 初始化日志。

## 有限验证

运行 `npm run build --workspace @icomment/sources` 后，执行 `node --test --test-timeout=10000 modules/sources/cli/test/local-preview.test.mjs`。测试从公开 package exports 读取真实版本，使用实际临时文件/目录、symlink、stdin、报告输出和 cancellation；Client 的读/写触达仅由 spy 检查，不证明服务端行为。临时目录自动清理。

文件读前后核对实际 regular-file 的大小/mtime/ctime，native 声明还核对 digest/byteLength；没有文件锁，不声称任意恶意并发目录替换下的事务隔离。报告是独占发布的预览资料，不是崩溃耐久恢复 journal。原样保留 UTF-8 BOM/CRLF/Unicode；BOM-bearing 内容由共享捕获保留为实际 acquired bytes。
