# 插件注入工具的用户流程

插件和 Runtime 使用同一组 `StandardLauncher`、`LightweightLauncher`、
`TwoPanelLayout` 和 `ToolPanel`。Browser 借用 Page 的公开
`mountToolWorkspaceHost`，提供原生面板内容、关闭和选择回调；Chrome 的权限、
Worker、Document 证明、反馈保存及 Runtime 连接仍由原模块负责。

在新的临时 Chrome 配置中加载完整候选扩展，运行：

```sh
INSPECTION_EXTENSION_DIRECTORY=/absolute/candidate-extension \
EXPERIENCE_EVIDENCE_DIR=/absolute/new-evidence \
node apps/browser/test/page-tools/injected-workspace-browser.mjs
```

已有独立 Playwright 安装时设置 `INSPECTION_BROWSER_PACKAGE=/absolute/package.json`。
`PLAYWRIGHT_CHROME_EXECUTABLE` 可指定支持 `--load-extension` 的 Chromium。
运行器使用生产 Worker、生产注入脚本和真实 Chrome storage；仅通过 CDP 读取
原 closed ShadowRoot，再用鼠标／键盘操作，不修改根模式或模拟扩展权限。

| 场景 | 操作 | 预期 |
| --- | --- | --- |
| 想法开关 | 写草稿 → 再点工具栏 → 重开 → 标题栏关闭 | 同一草稿保留，按钮状态同步 |
| HTML、CSS | 打开 → 收起／展开 → 工具栏关闭 → 标题栏关闭 | 使用共同标题栏，内容不重复挂载 |
| 选择与退出 | 开始选择 → Esc → 重选页面按钮 → 关闭 | 原选择状态结束，没有残留选择遮罩 |
| 模式往返 | 精简 → 评论开关 → 收起圆环 → 重开 → 标准 | 工具始终可达，草稿保留 |
| 手机宽度 | 390px → 精简收起／重开 | 圆环和评论在视口内 |
| 再次注入 | 关闭工具 → 原生脚本再次注入 | 只有一个工具宿主，草稿保留 |

每步保存 PNG，`result.json` 保存执行结果和页面错误。当前实际结果及截图：
`/home/long/.cache/inspection-self-feedback-lan/tool-workspace/injected-journey-shared-reader/`。
7 项通过，页面错误为空；临时浏览器、HTTP 夹具和配置目录已关闭／清理。

普通 HTML 场景不能证明真实 Runtime grant 或远程提交；对应原权限／恢复合同由
受控源码检查保留，Runtime 页面开关由
[Page 的实际浏览器场景](../../../inspection-page/test/experience/README.md)验证。
这里不会修改已安装扩展或现有反馈数据。

`shared-shell.mjs` 是新流程和原 `compact-tools-browser.mjs` 共用的只读 CDP 观察器。原完整 CSS 场景的标题栏、模式与窄屏定位已迁移到共用壳，语法检查通过；本轮未重跑整套颜色预览矩阵。
