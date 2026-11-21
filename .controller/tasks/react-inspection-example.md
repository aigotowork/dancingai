---
schema: task
status: completed
description: 诊断并修复局域网示例React inspection不可见或不可用。
---

> 历史记录：其中的 HTTPS/CA/Caddy/浏览器 token 启动步骤已由[现行 HTTP 直连 LAN 方案](../../README.md)替代。当前实现与证据见[工具栏与 HTTP 任务](toolbar-mode-visibility.md)。下文仅保留当时事实，不作为现行操作步骤。


用户当前实际反馈：示例仅看到HTML inspection，React inspection为什么没有接入。Controller lome；新coder独立负责诊断、修复与真实浏览器验证，不再委派。原免token/样式Task已completed，相关进程仍提供用户实例。

既有基线：examples/reading-room/vite.config.mjs通过createRemoteDevelopmentHost注入Runtime；inspection-page-host.mjs挂载公开完整mountInspectionPage、uiVersion v2；先前测试能读ReadingRoom/ArticleReader不能代替当前用户看到可用React inspection。packages/page/src/host/tool-workspace.tsx基于runtime可用性条件展示Runtime工具。先查运行实例和页面实际工具模式、能力供给、动态导入、bridge与React provider/Fiber数据、样式隐藏，而非猜测只是用户没点击按钮。检查以前验证脚本是否修改过隐藏配置造成与用户默认体验不同。

写入范围：与此缺陷相关Page、Runtime/Vite接入、示例、运行脚本及必要文档/本Task。可修专业接入模型，按本项目coder/Web/interface指南选方法。实例.local/lan-example，主URL https://192.168.2.178:5432/?dancingai=true，Workbench https://192.168.2.178:8823/ui/，meha已完成默认免token、跨源回执及窄屏修复。保留这些结果、原数据/证书及用户草稿；必要时协调重启自身实例，不改活动部署。不得恢复人工token要求。

目标：新浏览器打开默认示例即可发现并使用React inspection，实际选中ReadingRoom/ArticleReader看到组件层级、props/state/hooks等当前真实支持的数据，区分HTML与React观察。名称/工具可发现性若导致误解，做最小清晰修正，避免让用户以为只有HTML。不伪造组件支持，不自动执行会修改业务的操作。

完成证据：从默认URL无localStorage/无人工token开始，打开React入口→选真实业务React组件→读取实际属性/状态→一次正常业务操作后的对应观察，必要刷新验证。截图实际查看以判断入口是否明显、展开面板是否有正确样式和有效内容。记录根因、修复与实际支持/限制；服务保持可访问，报告lome链接与简单操作。无需重跑全迁移套件。

执行者 rafa。诊断方法：按当前 Document→Runtime session→Page transport→scope→工具入口/组件树→详情读取分层复现；直接源码为准（CBM 索引仍指旧 xpm 根目录，未用于推断）。干净 Chromium context 无人工 token、无 localStorage 注入、无 acquireLocalComponents；仅留 closed ShadowRoot 引用作自动化定位，不改 shadow 模式。当前 provider/index ready、两业务组件真实存在，标准模式 onRuntime 已供给；默认 lightweight 无组件树入口，标准 Runtime 图标也无文字。既有 verify-lan.mjs 额外 acquireLocalComponents，原证据不作为本次验收。

修正模型：复用原 scope.isCurrent 准入与 openInspection，给默认精简工具增加明确组件入口（直接打开详情层），标准入口加“组件”文字；面板标记 React / Runtime Inspection，保留通用 Runtime 语义。不得创建假 provider 或另起注册表。

验收用例：新浏览器默认 URL→直接组件入口→展开 ReadingRoom→ArticleReader→实际 Props 与 Hook 状态；业务标记已读/保存笔记→重新读取验证对应变化；刷新并重开验证；390px 窄屏组件入口、树、详情可操作。另跑 Page 构建/类型检查。原反馈/免token不变；不运行完整迁移套件。

视觉检查结论：初轮截图暴露收起态仍只有圆环、脚本刷新后读取隐藏详情的问题；修正为收起态也直接显示 React / Runtime，验收使用可见控件矩形 + Playwright 原生鼠标点击，不点击隐藏 DOM。当前图显示已连接、ReadingRoom→ArticleReader 两层、真实 Props 和 Hook 行；窄屏保留树/详情上下滚动和底部入口，宽度390/scrollWidth390。初轮读取发生在状态快照250ms默认TTL内，UI如实标记“缓存观察”；业务操作后等待TTL再显式读取，按现有状态契约验证，不承诺自动流式状态。源码 native TTL：packages/inspection/src/runtime/core/state/state-contracts.ts，Page 显示采集时间与缓存标记。


最终交付（rafa，2026-11-15）：

- 根因在 Page 工具可发现性与默认模式接线：实际 React provider/Fiber/bridge/index 均已工作；默认 lightweight 缺少组件树的独立入口，collapsed 只有通用圆环，standard 使用无文字 Runtime 图标。修复 owning shared launcher + 两种宿主的回调，标题明确 React / Runtime Inspection；未改业务 provider/注册表、身份准入或服务持久化。
- 代码：packages/page/src/v2/lightweight/controls.tsx、packages/page/src/v2/workspace.tsx、packages/page/src/host/tool-workspace.tsx；实际说明在 examples/reading-room/README.md。
- 验证：node scripts/build.mjs page 成功（完整 Page 类型检查/emit）；node --check examples/reading-room/src/inspection-page-host.mjs 成功；最终真实 Chromium 原生 ElementHandle.click 场景通过，无 localStorage 预设、人工 token、acquireLocalComponents 或伪造 globals。仅保存 closed ShadowRoot 引用以供自动化查找，模式仍 closed。初始模式 lightweight，只有宿主自己写入 dancingai.pageTools.enabled，密码输入0。
- 真实业务：ReadingRoom→ArticleReader；Props read=false→true，note="React inspection current UI evidence"；Hook draft同该笔记，saved=false→true；父组件显示 selectedId/query/readIds Array(1)/notes；刷新后业务内存按原契约恢复 read=false、空笔记，重新选组件仍可查看。collapsed 直接入口再次打开、standard 入口、HTML 独立工具均通过。浏览器 pageErrors=[]。
- 先前状态验收失败最终查明为自动化按滚动前矩形点击偏移，未真正点击到刷新按钮；原生 ElementHandle.click 处理滚动/actionability后通过，不能把该失败归因于 provider 或缓存。250ms TTL 是既有契约，刷新展示采集时间和缓存来源，不保证持续自动更新。
- 截图已实际查看：.local/lan-example/react-default.png（默认文字入口）、react-article-before.png/after.png（真实层级与Props）、react-article-hooks.png（draft/saved）、react-parent-state.png、react-narrow.png、react-reload.png、react-collapsed.png、react-standard.png。两层结构树、选中组件标题、属性行与Hook值有正常样式；详情在面板内部滚动，底部动作和树保持可见；390px viewport/scrollWidth均390，launcher右边界374，面板16..374。标准模式窄屏工具栏自然折成两行仍可操作。
- 功能证据：.local/lan-example/react-evidence.json；可重现脚本 react-verify.mjs，最终日志 react-verify.log；构建 react-build.log。部分初轮/失败截图与日志仍保留以诚实记录诊断，不作为最终通过证据。
- 用户入口：https://192.168.2.178:5432/?dancingai=true → 右下 React / Runtime → ReadingRoom左侧展开 → ArticleReader → 资料；状态位于属性/渲染内容下方，滚动可见。业务改变后点属性或状态旁刷新按钮。HTML 检查仍在标准模式独立入口。
- 服务保持原进程：Caddy696797 / scripts/dev.mjs1161061，无需重启；Vite读取更新后的Page构建。Reading Room及 https://192.168.2.178:8823/ui/ 最终HTTP200。未清理/覆盖data、证书、反馈记录或用户草稿；免token、样式和提交修复保留。验收浏览器已关闭；未重跑完整迁移套件、未在另一台物理设备验证网络/证书信任。函数属性仅标记，内部use-site脱敏，DOM语义非原生AX树，截图不证明这三项以外的provider支持。
