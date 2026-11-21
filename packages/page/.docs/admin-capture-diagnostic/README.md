# Admin capture-invalidated 定位

[有限Task](../../../../products/.controller/dancingai-file-feedback/tasks/resources-page.md)由zuni #186308重新绑定，原Page16点验收不改变。diagnostic只借biro持有的5530/6530服务创建一次性Chrome，每次save均由浏览器route前置403拒绝；没有Annotation或独立文件provider写入，也没有重启/停止共享服务。

结论：Admin业务 `NavigationProgress`（`examples/admin/src/components/navigation-progress.tsx`）在router非pending时调用`react-top-loading-bar.complete()`。该组件仍有延迟fade/reset的React commit。networkidle/fonts.ready只表示网络与字体完成，不能代表业务loading bar已复位。两次#root commit使Client registry generation在约1秒capture内变化，Runtime和screenshot freshness正确拒绝；不是Page shadow UI、Document错配或没有await preview。

| 证据 | 观察 |
| --- | --- |
| [20-06-57/diagnosis](2026-10-06T20-06-57.452Z/diagnosis.json) | 第一次CDP：generation8→9，scope/current=true、session/epoch/port不变、aborted=false、922ms；早于integration的production build |
| [20-10-51/diagnosis](2026-10-06T20-10-51.627Z/diagnosis.json) | 实际commit root为Admin业务#root，loading bar先100%/opacity0再0%/opacity1；2次commit、generation7→9，stale-capture |
| [20-11-47/ready](2026-10-06T20-11-47.008Z/ready.json) 与 [diagnosis](2026-10-06T20-11-47.008Z/diagnosis.json) | 等明确reset状态后单次capture：generation10→10、0commit、931ms、page bitmap captured（base64长245540） |
| 同目录cleanup.json | 各自Chrome已关闭，原shared host未动 |

[精确driver条件](ready-handoff.md)已交biro：Page ready后等现有`#root > div`顶部loading bar的width0%、opacity1、transition为空。条件来自真实完成语义，不是固定等待或重试写入。Page不能内建Admin组件知识；长期明确aria/data busy标记可由examples owner承担。本次无需改Page、Runtime或Capture实现，也不弱化原generation检查。

脚本：`node apps/inspection-page/test/admin-capture-diagnostic.mjs --settled`。它依赖biro当前借用的Admin5530/API6530；CDP条件断点仅记录局部值、不暂停或改变identity。前期source discovery与变量名探查的run均保留，不当作完整结论。各`sources.json`保留当时URL、源码片段、SHA256与长度，未收录整份重复bundle。实际最终保存、bitmap bytes/CLI/Page回看属于biro集成验证。

最终集成已完成：[Admin result](../../../../examples/harness/.local/file-feedback/admin-resources-final/result.json) 的新c103含真实1440×1000 PNG、previewId与零gaps，正式CLI导出/API物理文件/390px新Page bitmap逐字节相等、回复可见、errors=[]、Chrome关闭。已读取并打开最终bitmap截图核对。之前c100/c101/c102 partial保留。无需Page/Inspection代码修改；本有限诊断关闭。
