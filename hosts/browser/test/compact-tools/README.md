> Historical JourneyX compact-tools campaign. The former active runner is retained at `../.archive/page-first-journey/compact-tools/browser.mjs`; current Browser retention checks are in `../page-first/` and `../experience-browser.mjs`. Evidence below remains unchanged.

# 插件紧凑工具入口验收

[Task](../../../../tools/journeyx/.controller/browser-delivery/compact-browser.md)绑定dona #196307；[最终结果](evidence-20261008-final/result.json)通过。[driver](browser.mjs)使用真实MV3、独立Feedback普通文件根、正式JourneyX recording provider和动态静态页面；所有服务/profile均自有，无mock Feedback。

原目录配置与两行场景入口现在合为38px工具行；默认目录只显示短名/未连接状态，场景入口单行。目录按钮展开原根select、子目录和显式应用、完整已选路径；Escape/关闭回到触发按钮，点击外部收起。展示开关不发select/capture，不改原授权或草稿。

| 检查点 | 实际截图 |
| --- | --- |
| 未连接默认 | [320](evidence-20261008-final/disconnected-320.png)、[390](evidence-20261008-final/disconnected-390.png) |
| 已连接未选目录 | [320](evidence-20261008-final/unselected-320.png) |
| 配置长目录 | [320](evidence-20261008-final/long-directory-320.png)、[390](evidence-20261008-final/long-directory-390.png) |
| 目录收起、原草稿保留 | [320](evidence-20261008-final/configured-320.png)、[390](evidence-20261008-final/configured-390.png) |
| 录制中直接停止 | [320](evidence-20261008-final/recording-live-320.png)、[390](evidence-20261008-final/recording-live-390.png) |
| 停止结果未知 | [320](evidence-20261008-final/recording-unknown-320.png)、[390](evidence-20261008-final/recording-unknown-390.png) |
| 原请求核对后保存 | [320](evidence-20261008-final/recording-saved-320.png)、[独立文件读证据](evidence-20261008-final/sealed-run.json) |

12个检查点在320/390下工具行均38px；控件直接父容器及视口边界越界0。每张图同名JSON保留DOM/AX、录制状态与几何，首次截图另存`-first.png`；等待32RAF后采最终图，关键最终图已目视，无旧surface重复条带。原[此前界面](../journeyx-interface/evidence-20261007-final3/feedback-return-390.png)资料不覆盖。

真实行为包括根选择及长子目录应用、待应用目录输入跨Escape/外部关闭保留、原Feedback草稿跨JourneyX进入返回保留、返回焦点、场景工作区隐藏目录。正式录制start后从折叠行stop；proxy仅丢弃真实stop效果后的回包，摘要显示待核对，重新进入后`stop.lookup`核对原请求，实际stop仅一次，原文件运行已封存。目录仅收起/展开期间记录的Feedback命令无增加，scope/capture identity不变。

Browser全量`npm run typecheck`和独立v2构建通过；[build.log](build.log)保存原有bundle体积/use-client提示，没有构建失败。[源码哈希](source-sha256.json)对应最终验收。早期a/b/c为driver采样和遮挡点击修正，d为调整子目录label语义前通过版本；均保留，没有为测试改动业务合同。

从仓库根复用，先构建独立候选，选择尚不存在的新证据目录：

```sh
COMPACT_BROWSER_EVIDENCE=新证据目录 COMPACT_BROWSER_CANDIDATE=独立候选绝对路径 node apps/browser/test/compact-tools/browser.mjs
```

限制：自动化真实MV3与目视关键截图不等同用户人工接受；本轮只验证收纳及保留状态，未重跑Story执行/Feedback评论保存等无关完整域。没有修改Worker、SDK、Feedback business、用户安装/服务、历史run或examples。主控负责最终examples一键装配。

清理：每轮finally已关闭Chrome、静态页/Feedback/JourneyX/proxy并删除临时profile、扩展副本、反馈根及cache。独立构建`/tmp/jx-compact-dona-candidate`也已删除；证据中的新workspace与PNG是保留普通文件，不是运行宿主。
