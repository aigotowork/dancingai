# Page 图片与公共附件实际证据

本增量实现来自 [resources-page Task](../../../../products/.controller/dancingai-file-feedback/tasks/resources-page.md) / [F10–F12](../../../../products/.controller/dancingai-file-feedback/scenarios.md)。原 [文件反馈证据](../file-feedback-evidence/README.md) 保留，不改写为通用附件验收。

最终实际 run：[2026-10-06T19-51-31.969Z/result.json](2026-10-06T19-51-31.969Z/result.json)，16个checkpoint全通过、`errors=[]`。使用 Node24.21.0、实际 Chrome、Inspection Runtime/Vite、API listener、公开 Feedback provider与正式CLI。每个同名JSON保留语义文字、控件、几何和原controller snapshot；PNG是当时渲染，`files/`保留真实字节/描述/消息。

| 场景 | 实际结果 / 原始证据 |
| --- | --- |
| 完全空草稿 + 自动画面 | [00-empty-blocked](2026-10-06T19-51-31.969Z/00-empty-blocked.png) 提交按钮disabled |
| 只添加参考图，正文为空 | [草稿](2026-10-06T19-51-31.969Z/01-selected-draft.png)、[保存](2026-10-06T19-51-31.969Z/02-saved.png)、[saved.json](2026-10-06T19-51-31.969Z/saved.json)：c100 content真正空字符串，原reference.png逐字节相等，Runtime截图也入canonical Resource；0条Inspection Issue |
| 关闭原页后 CLI 追加一般附件与图片回复 | [cli-resources.json](2026-10-06T19-51-31.969Z/cli-resources.json)：导入agent-report.bin→attach c100、导入agent-review.png→无正文reply r1；export字节与原7字节二进制完全一致；[实际YAML](2026-10-06T19-51-31.969Z/files/.icomments/comments.yaml) 保留 resources/outputs和两个空正文 |
| 新Page的canonical回看 | [一般文件](2026-10-06T19-51-31.969Z/04a-cli-general-file.png) 显示真实名/类型/长度，可读取与下载，无假图片；[图片回复](2026-10-06T19-51-31.969Z/04b-cli-image-reply.png) 显示r1真实bitmap；列表加载不读取bytes |
| 实际移走图片 | [04c-missing-image](2026-10-06T19-51-31.969Z/04c-missing-image.png) 重读返回真实缺文件错误并撤掉先前图片/下载；恢复文件并刷新后可再读 |
| 320px与当前文字回复 | [05b-narrow-reply](2026-10-06T19-51-31.969Z/05b-narrow-reply.png) 原回复仍可读、无水平溢出 |
| 原地址改名 / Document grant撤销 | [06b](2026-10-06T19-51-31.969Z/06b-missing-address.png)、[06c](2026-10-06T19-51-31.969Z/06c-refused-draft.png)：不猜新地址、正文保留；重新加载获得新grant才继续 |
| 原save成功但丢HTTP回包 | [08-unknown-after-reload](2026-10-06T19-51-31.969Z/08-unknown-after-reload.png)：c101实际已存、saveCount=1、reload无自动重发 |
| Runtime明确缺图仍有文字 | [partial.json](2026-10-06T19-51-31.969Z/partial.json)、[09](2026-10-06T19-51-31.969Z/09-partial-without-image.png)：c102保存文本，capture-unsupported明确显示 |
| 撤回目录读权 | [10](2026-10-06T19-51-31.969Z/10-revoked-bytes-released.png)：读出的bytes与列表清空，受跟踪object URLs从非零归零 |

已打开检查最终图片回复、缺图及撤销截图，并检查同构前次保存/一般文件视图。普通文字与未知提交的路径仍由这次实际场景执行。聚焦检查：`tsc --noEmit`、build通过；18项tests（7 submission、5 bytes生命周期、4历史UI、2session）通过。公开compact intent替代本地辅助后再跑7项submission与typecheck通过，并重建final dist。

运行：

```sh
cd apps/inspection-page
npm run build
./node_modules/.bin/tsc --noEmit
./node_modules/.bin/vitest run test/file-feedback.test.ts test/file-resource-bytes.test.tsx test/v2-history-ui.test.tsx test/v2-session.test.ts
node test/file-feedback-browser.mjs --resources
```

安装/锁由integration统一准备，本任务没有安装或sibling修改。当前dist与实际依赖摘要见 [build.json](2026-10-06T19-51-31.969Z/build.json)。[cleanup.json](2026-10-06T19-51-31.969Z/cleanup.json) 在browser关闭、Vite关闭、API drain以及fixture删除后写入；现无残留 `.native-page-*`。无用户profile、旧业务数据或候选进程修改。

本场景没有Journey录制，不证明服务重启或跨根（由API/集成验收）；Page的Context阻断仍有focused test。先行run `2026-10-06T19-50-07.782Z`保留failed-files/error/cleanup：最终runner误选外部URI项，正确无bytes按钮而timeout；后改为实际bytes按钮，产品没有改行为。该先行run不作为最终通过依据。
