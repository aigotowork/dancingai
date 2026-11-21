# Runtime Playground

Runtime Inspection / 反馈体验的新候选见 [Inspection Studio 交互原型](prototypes/inspection-studio/README.md)：独立 `6216` 预览，覆盖紧凑浮层、整页/当前结构多边界、外部标签及父子关系、连续深度上下文、图片粘贴与直接收集、三范围截图、CSS Tokens 编辑及作用范围。它使用本地样本，与下述正式 Runtime 自开发应用分开运行。

开发 DancingAI 自身的默认 React/Vite 应用。`pnpm dev` 从根 workspace 启动；不在此目录独立安装依赖。默认监听 `0.0.0.0:5432`，使用启动日志中的本机局域网地址访问；API、Runtime 和反馈管理共用 `/dancingai/`。`DANCINGAI_DEV_HOST` 覆盖监听地址，`DANCINGAI_DEV_PORT` 指定固定端口。多网卡时可用 `DANCINGAI_DEV_ORIGIN=http://192.168.2.178:5432` 选择浏览器访问地址；默认选择第一个外部私网 IPv4，没有时回退到回环地址。监听地址和服务访问 origin 分开，HTTP/WebSocket 仍校验实际访问 origin。

想验证中央发布流程时，可用 [Source Map 发布示例](../examples/source-build-demo/README.md) 向同一实例发布真实构建。发布凭据由服务环境或本机 `playground/.env.local` 提供，私有映射留在反馈数据目录。

## 开发闭环

新版 Workbench 直接由同一个 Vite 实例加载 `workbench/product.html` 和 `workbench/src/main-product.tsx` 源码，管理面板统一使用 `/dancingai/ui/`；侧栏和 Inspector 均进入此路径，浏览器不会跳到内部 HTML 文件路径。工作台、Playground 和检查工具共用当前 `/dancingai/` 原生服务及 `dancingai-development` 项目，无需额外静态资源进程、工作台打包或 `DANCINGAI_WORKBENCH_ORIGIN`。修改工作台源码后手动刷新即可生效；修改启动配置后重启当前开发进程。默认关闭自动热更新以保留草稿，显式开启方式见下文。

中间区域通过 `@dancingai/inspection-page/experience-source` 的 `mountDancingAIDevelopment` 展示正式 Page 源码，包括嵌套想法工作区和编辑器；这些内容位于普通 Document，可直接选取。外层检查工具仍使用正式浮层。同一 Runtime 和一个 Page Host 组合两套呈现，两者拥有独立控制器、草稿和清理；场景切换及重置只替换中间对象，外层反馈草稿继续保留。

Runtime 来源可用性探测通过只读 observer 的 `excludeRoot` 跳过开发 subject 根，防止检查器展开后自身组件超过探测上限、反复撤销来源。此过滤仅属于来源探测；subject 不加入全局工具节点排除规则，外层仍可选取中间 Inspector 并读取源码。`node playground/test/inspection-isolation.browser.mjs URL` 在现有实例验证外层选中 Inspector、内层选中样例及跨轮询保留面板，不提交反馈。

在外层工具打开 React / Runtime，选取中间组件、查看源码与 Hook 信息、添加到反馈，再提交。反馈管理通过左侧入口进入。React/Vite 插桩包含 `playground/src`、`workbench/src`、`packages/page/src` 和 `packages/ui/src`；写想法的标题、编辑器、材料、动作与标签/来源均有具名 JSX 组件，可直接选取并查看源码；保留的原生 DOM 区域仍提供 HTML 信息。

默认关闭 HMR 和源码变更引起的自动刷新：修改代码时保留当前页面、选取和反馈草稿，手动刷新浏览器后才加载新版本。根开发入口在页面导航时清除服务端模块转换缓存；Workbench 的 Page React 与反馈 UI 也直接读取源码，避免缓存旧构建结果。需要即时热更新时，显式使用 `DANCINGAI_DEV_HMR=1 pnpm dev` 启动。Runtime 面板默认读取当前位置；偶尔使用的「本轮位置观察」位于工具栏「高级诊断」弹层中，启用后入口显示「位置观察」，可在同处明确切回当前位置。

普通 DOM 样式使用浏览器原生 CSS `@scope`，在嵌套表面处停止，要求支持该能力的现代浏览器。独立和正式浮层的 Shadow DOM 默认行为保留。每个 HTML provider 排除自己的开发表面，避免结构树递归读取自身；外层 provider 仍能读取它。

组件概览的名称只在组件附近两行高度内避让；密集处暂时省略放不下的名称，仍可通过悬停或结构树查看。选中 Runtime 组件后可用「截图到反馈」直接添加选中对象图片；也可先「读取截图」，再使用各图片旁的添加按钮。引用展开可预览，未取得图片时提示原因且不添加无图截图，再次点击会重新采集。截图忽略观察工具自身的显隐变化；被检查页面发生实际变化时仍会拒绝失效的图片。点击「添加页面截图」成功后，引用显示「页面截图」，展开可预览图片；失败会提示原因并保留草稿与已有材料。

## 场景

| URL | 开发对象 |
| --- | --- |
| `/?scene=runtime` | React / Runtime 面板及真实组件样例，默认场景 |
| `/?scene=feedback` | 正式想法、Context 与反馈流程 |
| `/?scene=html` | HTML 选取和结构检查 |
| `/?scene=css` | 元素/组件的 CSS 调试 |

顶部视口默认 390px，可切换为自适应；另支持长内容和重置，浏览器前进后退恢复 URL 中的场景。样例计数、名称和内部开发草稿重置不会删除保存的反馈。默认开发数据位于仓库 `.local/playground/dancingai`；测试通过 `DANCINGAI_PLAYGROUND_DATA` 指向独立临时目录。

连接失败时会释放本次挂载，恢复服务后点击「重新连接」即可重试。外层工具可以收起，以便操作场景导航和开发对象。

Read [root guidance](../AGENTS.md) before changing this application. Page and UI packages own the actual components; `src/app.tsx` owns scene selection/lifetime, `src/layouts` owns layout, `src/sample.tsx` owns testable sample state, and `vite.config.mjs` owns source selection and embedded service configuration. Keep the observer Runtime unique and preserve running instances and private data.

## 验证

`pnpm check:playground` 使用同一应用进行实际 Chrome 场景检查，启动自己的端口和临时反馈服务，不写入运行中的用户实例。首次使用先完成根开发准备。`CHROME_EXECUTABLE` 可指定 Chrome 路径。

`node --test scripts/dev-refresh.test.mjs` 用隔离 Vite/Chrome 验证文件删除重建且未收到 watcher 通知时，当前页面与输入不变，手动刷新后读取新模块。

`pnpm exec vitest run --config playground/test/vitest.config.ts` 验证普通 DOM、嵌套编辑器、旧 Shadow 挂载和独立清理。JSDOM 不支持 CSS scope；样式与几何由 Chrome 场景验证。

浏览器检查覆盖默认场景、高级诊断的展开/采样/返回和键盘操作、真实组件选取与具名 Hook、Context 和反馈提交/回读、场景与历史、源码变更后保持页面与反馈直至手动刷新、重置、390px 和长内容、连接失败及重试。结果与截图保存到 `.local/playground-check`；反馈服务使用独立临时目录并在结束时清理。手动刷新检查会短暂修改并恢复本项目拥有的 `src/sample.tsx`。

`node playground/test/feedback.browser.mjs` 单独验证密集名称、默认 390px、截图失败恢复、图片预览与提交回读，以及写想法 JSX 子组件选取、紧凑元数据和选中组件截图提交回读，证据保存在 `.local/playground-feedback`。设置 `C100_ORIGIN` 可在指定的现有 Playground 实例检查，此模式只在独立浏览器草稿中采集，不提交服务反馈。

Reading Room 仍可使用 `pnpm dev:reading-room` 显式启动；原数据路径保持不变。
