# React + Vite：基础检查与点选源码

根目录构建公共包后执行：

```sh
pnpm exec vite examples/react-browser
```

访问 http://127.0.0.1:5439/。本例 Vite 仅配置普通 `react()` 插件；接入为：

```tsx
import {DancingAI} from '@dancingai/inspection-page/react';
<DancingAI />
```

局域网运行可用 `EXAMPLE_HOST=192.168.2.178 pnpm exec vite examples/react-browser`，按实际私网 IP 替换。

没有预装 DancingAI Runtime、也没有指定 endpoint 时，自动进入纯浏览器检查。不创建服务，不连接 WebSocket，也不做服务发现。若有完整插桩 Runtime，默认复用；`service={false}` 显式选择本地模式，`endpoint` 可单独指定反馈服务。

展开工具栏并打开 React / Runtime Inspection，复用原有组件浏览器（层级、深度、收起、页面选择）和组件详情，可查看 props、函数组件状态槽位和 class 状态。接入方式改变数据来源，不另设简化界面；未提供的检查、操作能力保持禁用。点击“添加到反馈”会将当前只读快照加入原想法编辑器，可复制、下载或在显式配置反馈服务后提交。快照作为 JSON 材料保存，不冒充带源码身份的组件引用。

没有插桩时不提供 Hook 变量名、精确源码位置和稳定源码定位。普通 dev 页面通常已经加载 React DOM，检查器未必能获得 renderer 注册信息，此时显示“结构探测”，仅按槽位展示可读取的值，不声称槽位等于源码中的 Hook 调用。结构不兼容时明确显示不可读，HTML 工具仍可使用。

要对照点选源码，在同一应用开启源码标记：

```sh
EXAMPLE_HOST=192.168.2.178 EXAMPLE_OBJECT_SOURCES=1 pnpm exec vite examples/react-browser
```

按本机 IP 调整 `EXAMPLE_HOST`。打开页面，进入「React / Runtime Inspection → 选择 Runtime 组件」，点「Count 0」。`Counter` 的 `source` 指向 `src/main.tsx:4`；对应 `<section>` 的 JSX 在第 7 行。配置只调用 [`objectSources`](../../docs/guides/project-quickstart.md#inspect-source)，组件入口和反馈连接方式不变。自动检查：保持示例运行，在仓库根执行 `REACT_BROWSER_ORIGIN=http://192.168.2.178:5439 node examples/test/verify-react-sources.mjs`。

检查面板激活时每 500ms 重新读取 committed Fiber，因此没有 DOM 变化的状态更新也能被观察；关闭、收起、切换面板或隐藏标签页时停止轮询。观察器跟随页面工具释放，保留面板切换前的组件身份，重新激活时核对当前挂载。单次最多遍历 20,000 个 Fiber、展示 1,000 个组件，Hook 槽位最多 100 个；超限或结构异常不输出混合快照。

`/?inject=true` 不渲染 DancingAI，供后加载脚本／浏览器注入验收使用。`node examples/test/verify-react-browser.mjs` 覆盖组件接入和后注入，含默认结构深度下的选中高亮、预览和导航期间保留选中范围、页面点选高亮、StrictMode、props、无 DOM 变化的状态更新、React 快照 JSON 导出、组件卸载与重建，以及没有 DancingAI 服务流量。当前真实验收环境为 React / React DOM 19.3.0、Vite 8.3.1；不能据此宣称所有 React 版本均已验证。
