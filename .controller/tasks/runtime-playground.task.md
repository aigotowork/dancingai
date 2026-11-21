---
schema: task
status: completed
agent: rune
description: 将真实 runtime UI 作为普通页面组件开发、检查和反馈，并设为默认开发入口。
---

后续 c100 与默认390px已在[反馈修复任务](runtime-c100.task.md)完成：局部名称避让、真实页面截图及失败反馈/预览。自有5542因包入口缓存刷新而重启，当前PID **4064348**，原数据和局域网监听保留；下文早期PID为当时验收记录。

后续使用反馈：将位置模式收进「高级诊断」，主工具栏仅保留小入口；默认 fresh，显式采样后显示「位置观察」，可明确切回 fresh。弹层采用现有 anchored popover，关闭不重置模式，面板失活/开始拾取时释放弹层。用户另要求默认关闭 HMR/自动刷新，修改源码时保持页面与反馈，手动刷新加载新版本，保留 `DANCINGAI_DEV_HMR=1` 显式开启。

本次检查：原观察模式/失效/返回/拾取保证的现有 portable 用例共 62 项通过（interactions 39、inventory-observation 23）；Page 源码隔离编译通过，输出 `/tmp/dancingai-playground-rune-page-diagnostics`，未清理或发布共享 dist。实际 Chrome 9 组通过，包括高级诊断键盘展开、原采样与明确返回、Esc 焦点、390px 弹层边界，以及源码修改后旧页面/计数/反馈草稿稳定、手动刷新后新代码可见；报告 `.local/playground-check/1794769045762/report.json`，临时服务和数据已清理，样例源码已恢复。

本次界面观察：390px 下弹层在视口内，位置选择和说明集中于小弹层，关闭后主工具栏只留下诊断图标；启用观察时入口有明确文字状态。截图支持该状态的布局观察，操作行为由浏览器检查确认。自有 LAN 5542 实例已加载关闭 HMR 的配置；用户手动刷新即可使用最新 UI。需要热更新时显式使用 `DANCINGAI_DEV_HMR=1` 启动。

用户补充：默认及本次预览应监听 `0.0.0.0`，供局域网使用。已将监听地址与服务 publicOrigin 分开，保留原有地址校验。Playground 默认监听所有 IPv4 网卡，自动选择外部私网 IPv4，可用 `DANCINGAI_DEV_ORIGIN` 覆盖多网卡选择。

LAN 补充交付：插件 `DancingAIServiceOptions.publicOrigin` 明确浏览器访问 origin，wildcard 监听无需把 `0.0.0.0` 当作访问地址。插件隔离源编译通过；同一真实 Vite 服务的 `0.0.0.0` dev/preview、Runtime WebSocket、反馈持久化、重启/关闭检查通过。实际 Chrome 经 `http://192.168.2.178:5542/` 打开 Runtime 场景就绪，工具根唯一，local Inspection 可发现，无 pageerror。`ss` 确认自有 PID 3874567 监听 `0.0.0.0:5542`；进程独立保留，PID 文件为 `/tmp/dancingai-playground-rune-dev.pid`，继续使用原自有预览数据目录。默认启动文档和日志使用真实局域网访问地址。原 5432 实例未改。

用户已批准实现讨论中的 playground。实现范围：Page 的普通 DOM 挂载及内部想法/编辑器、同一 Runtime 的开发对象与检查工具组合、Vite 源码插桩、根启动入口、场景与实际浏览器检查。保留已有 Reading Room 数据和活动实例。

当前设计与使用说明由 `playground/README.md` 拥有；精确合同在 Page、Vite 原生声明。源码检查已确认：现有 experience 复用正式 Workspace，但仍挂 open ShadowRoot；内部 ideas/composer 同样挂 ShadowRoot；基础 UI 支持 Document 样式；Runtime Page Host 是单例；底层插桩已有 sourceRoot/include，简易插件尚未暴露。

不变量：一个 Runtime、一个 Page Host；工具根排除，普通开发对象可检查；不同 UI 的控制器、草稿和卸载分开；普通 DOM CSS 不污染外部或嵌套表面；卸载不关闭借用的 Runtime；场景切换明确重置开发对象，检查工具保留。

检查设计：

| 场景 | 预期及层次 |
| --- | --- |
| 普通 DOM 展示实际 Workspace/ideas/composer | 普通 querySelector 可达，编辑与焦点正常；单元和浏览器 |
| 原工具与普通开发对象同页 | 只排除工具根，独立草稿/样式/清理；单元和浏览器 |
| 浏览器选取真实组件 | 正确 packages/page/src 源码及 Hook 元数据、附加 Context、实际服务提交与回读；独立临时数据 |
| 场景 URL、窄屏、重置与热更新 | 同一场景供人工和自动化使用，无重复 host/runtime；浏览器 |
| 默认启动 | 根 pnpm dev 指向 playground，保留 Reading Room 显式入口；源码、启动检查 |

已交付：根 `pnpm dev` 默认启动 `playground`，正式 Page/ideas/composer 支持普通 DOM；`mountDancingAIDevelopment` 复用插件提供的单 Runtime 和 Page Host，分别管理开发对象和外层工具。四个 URL 场景、历史、窄屏、长内容、重置、连接失败/重试可用；`pnpm dev:reading-room` 保留原例子。Vite 简易插件暴露 workspace sourceRoot/include/exclude，开发 sourcemap 使用真实文件路径，源码身份仍相对仓库。

首轮检查结果（默认 HMR 已由上述用户反馈调整为手动刷新）：

- Page 普通 DOM 回归 3 项通过（`playground/test/vitest.config.ts`）；包括嵌套编辑器可选取/焦点、Shadow 兼容/独立清理、初始任务不读取反馈草稿。
- Page 完整源编译通过，输出隔离到 `/tmp/dancingai-playground-rune-page`；Playground 严格类型检查通过。Vite 插件源编译通过，输出隔离到 `/tmp/dancingai-playground-rune-plugin`。
- Vite 插件 lifecycle、component-runtime、frameworks、source-map-sanitizer 共 33 项通过。framework 测试原来同步读取异步 transform 的返回值，已按原生 Vite Promise 合同修正；增加跨 workspace 开发 sourcemap 的真实路径断言。
- 实际 Chrome 浏览器 8 组检查通过：默认 Runtime、普通嵌套 DOM/样式作用域、原生指针选取 ToolPanel/源码/具名 Hook、Context/反馈提交与 SDK 回读、四场景及历史/草稿保留、HMR 保留计数/重置/唯一工具根、390px/长内容、503 连接拒绝清理与重试。无 pageerror。报告：`.local/playground-check/1794767344620/report.json`。

界面设计检查：桌面场景导航、样例和开发对象各有空间，正式外层工具可以覆盖开发对象并收起；窄屏改为顶部横向场景导航，场景与样例纵向排列，无横向文档溢出。截图只支持这两种状态的布局观察，具体行为依据上述浏览器检查。

边界与资源：普通 DOM CSS 要求支持原生 `@scope` 的现代浏览器；本次未验证其他浏览器或完整生产发行构建。浏览器测试启动的服务和临时反馈数据已清理，源码 HMR 改动已恢复。自有预览已由回环监听改为上文 LAN 监听，独立 `/tmp/dancingai-playground-rune-dev` 数据保留；原 `192.168.2.178:5432` 活动实例和原数据未切换或删除。早期一次根构建触及共享输出后已停止，并与 Page owner 协调恢复；之后只做隔离编译和非破坏性 staging，未再运行全仓/in-place build。
