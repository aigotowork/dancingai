# Markdown 文件内讨论

`@dancingai/feedback/inline` 是纯文本入口。它不读写磁盘、不启动进程、不保存文件，也不依赖当前文件 provider。宿主提供实际 Markdown 文本与版本，应用完整 edit 计划。

```ts
import {parseInline, captureInline, createInline, applyInlinePlan} from '@dancingai/feedback/inline';

const document = parseInline(source);
const selector = captureInline(document, {start, end});
const plan = createInline(document, {
  id: 'c-example', templateId: 'r-example', body: '请补充依据。', selector,
});
const updated = applyInlinePlan(source, plan);
```

正式合同分别在 [Core](../../core/src/inline/index.ts)、[Storage](../../storage/src/inline/index.ts) 与 [Application](../src/inline/index.ts)。Storage 解析 CommonMark、front matter、GFM 表格和紧凑标记，保留 source range；Application 拥有创建、回复、状态、定位与旧文本检查。`InlinePlan` 的原始文本检查不代替宿主在编辑器应用阶段的版本保护。

```html
<!-- icomment:v1 id=c1 quote="保留七天" | 为什么是七天？ -->
<!-- icomment:v1 id=r1 reply=c1 by="" |  -->
```

正文为空的回复是预留模板，不计真实回复；`replyInline` 优先填唯一模板。短意见首次创建自动附模板；`statusInline` 可接收 `templateId`，在只有一条既有短意见时补模板。回复不更新父意见状态。缺省状态为 open，旧记录允许省略作者，插件新写消息默认填写 `by`。

超过 80 个 Unicode 码点的选区用 `head`/`tail` 各 24 个码点保存。`locateInline` 只在首尾确定唯一范围时返回 located + fragment；中间变化不会伪装成完整引用一致。省略号只是显示形式。所有评论范围均从定位材料中排除。

解析上限为 200 万 UTF-16 字符、500 个标记；定位最多检查 10000 次匹配；提交正文上限 64000 字符。不完整结果和坏块可读，但结构化写入先拒绝，要求修复原文。引用、状态、未知字段和正文按原范围修改；整篇 Markdown 不 roundtrip。旧快照、重复 ID、多空模板、孤立/循环回复均明确诊断或拒绝；reply 可以指向另一条回复，同一讨论按原文顺序展示。

运行聚焦验证：

```sh
node --test capabilities/feedback/application/test/inline.test.mjs
```

[产品设计](../../../../products/.docs/inline-feedback.md)与[实施证据](../../../../products/.controller/inline-feedback/task.md)分别拥有决策和实际完成范围；中央上报、目录扫描、TS/HTML 文件适配不包含在此入口的当前交付中。

原生 Settings 的 `icomment.files.author` 同时提供 inline 的 `by`，留空用系统用户名；可选 role 保存在同一行。消息级“回复这条消息”保留直接父消息 id，引用和状态仍属于根意见。完整讨论设计见[当前文件模型](../../../../products/.docs/file-feedback.md#2026-09-30紧凑存储与完整讨论关系当前实施)。
