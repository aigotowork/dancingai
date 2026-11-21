> Historical Browser Journey evidence. Active composition was retired on 2026-10-30. Runnable source/configuration is retained at `../.archive/page-first-journey/journeyx-interface/`; commands below describe the original campaign, not current Browser support. Evidence and original records remain in place.

# 场景工具界面验收

2026-10-15 当前driver已迁移到native Storybook：relay v2、原生root Next/Run、完成状态与原操作lookup，无外部choice。此修改只做语法检查，未重跑安装型MV3；下列20261007截图、断言和结果均是原历史版本，不能作为本次原生迁移验收。

本轮统一Browser内录制、原Story执行与设计参考；[Task](../../../../tools/journeyx/.controller/browser-delivery/interface-browser.md)拥有范围和状态。旧[录制saved-320基线](../journeyx-recording/evidence-20261007-final/saved-320.png)及原B1/B2机制证据保持原样。

最终候选首次390截图右缘重复的[有限复核与采集步骤](surface-probe.md)另存。失败图保留；独立复测支持截图surface更新滞后，不作为产品布局修改或业务重验。

[最终真实MV3结果](evidence-20261007-final3/result.json)通过；[driver](browser.mjs)使用原UI Preview Pane/账户Story、真实JourneyX development application/录制provider、独立文件Feedback服务，所有根/端口/Chrome profile为本轮自有。没有替代runner或mock Feedback。

| 工作状态 | 实际呈现 |
| --- | --- |
| 首次录制 | [320截图](evidence-20261007-final3/recording-ready-320.png)：页面来源、连接准备、原图说明和开始动作 |
| 录制中 | [320](evidence-20261007-final3/recording-live-320.png) / [390](evidence-20261007-final3/recording-live-390.png)：当前片段、保存状态、采集/停止；命名局部编辑 |
| 返回反馈 | [录制中摘要](evidence-20261007-final3/recording-collapsed-320.png) / [原草稿保持](evidence-20261007-final3/feedback-return-390.png)：单入口与直接停止，领域模型不卸载 |
| 已保存 | [320](evidence-20261007-final3/saved-320.png) / [390](evidence-20261007-final3/saved-390.png)：工作台主入口、片段/资料/缺口摘要，[长标题展开](evidence-20261007-final3/saved-expanded-390.png) |
| 原Story执行 | [当前/下一步](evidence-20261007-final3/control-next-320.png)、[未知回执恢复](evidence-20261007-final3/control-unknown-390.png)、[未留存当前资料](evidence-20261007-final3/control-capture-320.png) |
| 参考背景 | [选中摘要](evidence-20261007-final3/reference-selected-320.png)：人工背景与原运行分开，更换时保留编辑内容 |
| 中断/错误 | [中断](evidence-20261007-final3/interrupted-320.png)、[开始回包未知](evidence-20261007-final3/unknown-start-320.png)、[停止未知](evidence-20261007-final3/unknown-stop-320.png)、[输入错误](evidence-20261007-final3/invalid-input-390.png) |
| 长来源 | [完整地址展开](evidence-20261007-final3/source-details-320.png)：可换行，未裁剪内容 |

每个检查点同名JSON含原Worker状态、AX、可见文字、视口及控件相对直接父容器的几何结果；[汇总](evidence-20261007-final3/layout-summary.json)记录320/390共19个检查点、185个可见元素、无边界越界。PNG均由实际Chrome捕获，关键场景已目视。键盘方向键切任务、返回焦点、任务滚动位置独立保存。

实际动作覆盖录制start→长片段命名→原PNG capture→stop→原工作台deep link。开始与停止回包在真实provider效果后丢失，只查原请求且各仅一次；原Story真实推进与选择、丢回包lookup无重发，跨录制/参考切换保留原借用。显式新录制要求重新native选页，导航产生真实中断。Chrome和写宿主关闭后，[独立reader](evidence-20261007-final3/offline-run.json)仍读到原封存运行和原PNG bytes。

完整Browser tsc与v2构建通过。recording view-model只读摘要回包保留dispose/原scope显示围栏；最终候选已再次真实MV3验证。早期a因driver错误要求工作台首屏显示runId失败，原deep link实际上正确；b/final/final2为较早通过版本，均保留。

重跑：先构建源码候选（JourneyX[使用说明](../../../../tools/journeyx/.docs/usage.md)定位当前目录），再从仓库根以新的`JOURNEYX_INTERFACE_EVIDENCE=路径 node apps/browser/test/journeyx-interface/browser.mjs`执行。必须用`JOURNEYX_INTERFACE_CANDIDATE=绝对路径`明确选择当前源码构建；原`apps/browser/.local/journeyx-b2`仅是历史候选，不再作为新协议默认输入。driver关闭自有Chrome、Preview、JourneyX/Feedback服务、proxy和cache/profile；证据workspace是保留资料，不是运行中宿主。final3使用当时自有临时候选，主控后来对保留B2构建另验了实际MV3加载与新录制入口。

边界：这是自动化真实MV3体验验证，不冒称真人录制。原账户Story使用owner本地认证样例；本轮不证明生产认证。录制保留原PNG，DOM事件不采字段值，原页面无network producer时明确缺失。Story当前现场只读原可用文字/值；没有可用图像时不伪造缩略图。原Feedback业务、Worker、SDK、历史run和用户4496等服务均未修改。
