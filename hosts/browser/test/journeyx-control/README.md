> Historical Browser Journey evidence. Active composition was retired on 2026-10-30. Runnable source/configuration is retained at `../.archive/page-first-journey/journeyx-control/`; commands below describe the original campaign, not current Browser support. Evidence and original records remain in place.

# 当前 Native Storybook 控制采用

2026-10-15 当前 Browser v2 源码构建在隔离 Chrome 155.0.8059.40 实际加载通过，见 [SU5 当前证据](../../../../tools/ui-preview/.evidence/storybook-workbench/adoption/README.md)。原生扩展按钮 → 场景工具 → 执行 → 页面 Story 使用 v2 facade、story root position 和 native play；认证请求/成功各一次，陈旧拒绝、未知回执只读恢复、Reset/Document 撤销均通过。当前安装证据限本次隔离 profile，不代表用户私人 profile。

一条命令从当前源码构建并执行的入口见 [采用说明](../../../../tools/ui-preview/test/storybook-workbench/adoption/README.md)。SDK原control入口+relay+recording冷读属于已完成的 [SB5](../../../../tools/ui-preview/.controller/storybook-migration/tasks/consumers.md)，本批未重复运行录制 campaign。

# 原 Story 插件控制证据

[早期真实 MV3 结果](evidence-20261007-final2/result.json)由当时的浏览器驱动产生；完整执行、范围与清理归[历史实施 Task](../../../../tools/journeyx/.controller/browser-delivery/browser-control.md)。下方资料保留原 DSL 时期的行为，不用于说明当前原生版本。

- [已连接与当前动作](evidence-20261007-final2/connected-320.png)：320 像素宽，显式选择原 Story，设计参考独立。
- [未知操作回执](evidence-20261007-final2/unknown-submit-320.png)：真实原请求已发出，回包丢失后只查询，跨侧栏重载保留原 ID。
- [当前现场](evidence-20261007-final2/capture-320.png)：只读原 DOM/控件/原 state，明确未留存，不活跃渲染 HTML。
- [真实账户页面](evidence-20261007-final2/original-account.png)：原 Story 改变实际表单和账户组件；原样例使用本地 900ms 认证 fixture，不证明生产认证。
- [导航撤回](evidence-20261007-final2/navigation-revoked.png)：旧控制及现场消失，原回执保留且不转移到新连接。

各 PNG 同名 JSON 含 AX、可见文字、原 session/位置/状态与请求；`result.json`保留原生工具栏竞争、操作发生数、前后状态和清理。`evidence-20261007-a`与`final`为较早通过版本，未覆盖最终显示修正；diagnostics保留早期驱动等待错误，不能作为最终功能失败或成功依据。

重跑须先从 apps/browser 以 `BROWSER_UI=v2 node_modules/.bin/vite build --outDir /tmp/自有候选目录` 构建，然后设置新的 `JOURNEYX_CONTROL_EVIDENCE` 目录及 `JOURNEYX_CONTROL_CANDIDATE` 路径执行 `node apps/browser/test/journeyx-control/browser.mjs`。驱动自行分配 Preview 端口并清理临时 Chrome/profile/候选副本和自有 Vite cache；构建候选由调用方清理。不要操作用户 Chrome、现有服务或历史 run。

本验收不创建 JourneyX Run，不写 Feedback，不证明 B2b 录制或旧系统退役。原 Story facade 的总寿命 5 分钟、外部空闲 12 秒及采集传输预算由 UI Preview 公共 SDK 拥有；插件每秒读当前状态，过期不自动连接。

当前driver必须显式设置`JOURNEYX_CONTROL_CANDIDATE`为当前源码构建；旧临时候选没有relay v2，不再默认选用。
