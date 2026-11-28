# 把 DancingAI 反馈接到网页

已有 Workbench 项目？在「设置 → 项目接入」点「复制接入信息给 Agent」，把信息和目标网页一起发给 Agent。也可用下面的两步手动接入。这个流程不需要安装 CLI、SDK 或 Node.js。

<a id="submit"></a>
## 1. 添加反馈入口

已有入口时，更新它的项目地址。普通网页直接用托管脚本；React 项目要用组件式接入或显示源码位置时，见 [React / Vite 接入包](react-vite.md#react)及 [Next.js 接法](react-vite.md#nextjs)。

<a id="script"></a>
### 托管脚本

把脚本放到 HTML 的 `<body>` 内、应用入口脚本之前。单页应用在共享模板加一次。例如：

```html
<script src="https://feedback.example.com/projects/acme/dancingai.js"
        data-endpoint="https://feedback.example.com/projects/acme/"></script>
```

把示例里的项目地址替换为交接信息中的完整地址。两处使用同一个项目地址，`src` 末尾加上 `dancingai.js`。若页面已经挂载 `<DancingAI />` 或调用了 `mount()`，在原入口设置项目地址即可。

## 2. 打开网页并连接

1. 如果网页和项目不同源，在「项目接入 → 检查网页连接」填入目标网页地址，按需点「允许此网页来源」。
2. 刷新目标页，展开 Inspection 工具栏，打开「反馈 → 反馈连接」。
3. 确认项目地址，输入该项目的令牌，点「连接 / 重连」。界面出现「断开连接」就说明已连接。令牌只在这里输入。

需要验证写入且已获授权时，可以选一个元素，发送一条标明「接入验证」的反馈，再回该项目的 Workbench 查看。若发送结果不明，先在原页的「反馈记录」核对，避免重复提交。

工具栏没出现，先检查页面是否加载了 `dancingai.js`；能打开工具栏但连不上，先核对项目地址、令牌和网页来源。页面有内容安全策略（CSP）时，允许从项目服务加载脚本（`script-src`）和连接 API（`connect-src`）。

## 需要时再看

<a id="connection"></a><a id="cli"></a><a id="manage"></a>
- [给 Agent 或 CLI 接入](project-cli.md#cli)：给 Agent 的统一入口见[接入指引](agent-onboarding.md)。[处理报告与回执](project-cli.md#manage)有完整步骤。

<a id="sdk"></a><a id="http"></a>
- [用 Node SDK](project-cli.md#sdk)或[用 curl 排障](project-cli.md#http)。

<a id="reconnect"></a>
- [令牌丢失或轮换后怎么重连](project-cli.md#reconnect)。
<a id="react"></a><a id="inspect-source"></a><a id="nextjs"></a>
- [React / Vite 源码位置](react-vite.md#inspect-source)：点选组件时要显示原始文件和行列。
- [让线上反馈定位到源码](source-maps.md)：只有需要从生成的脚本坐标还原源码时，才需要发布对应构建的私有 Source Map。
