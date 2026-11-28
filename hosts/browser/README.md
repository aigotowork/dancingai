# DancingAI 浏览器入口

点击扩展图标，直接打开当前页面的 DancingAI，无 popup。

- 页面已有 DancingAI：展开工具栏；插件配置了服务地址时，显式连接原本地工作区，保留观察能力、草稿和材料。
- 页面没有 DancingAI：注入公共 Page，展开同一套工具栏。
- 服务地址默认留空，使用无服务模式（`service: false`），不探测默认服务、不提交反馈。
- 右键扩展图标选择“选项”，可配置服务地址；保存后点击扩展生效；清空后只唤起已有工作区，新页面默认使用无服务模式。
- 普通页面支持 HTML 选择；真实 Runtime 的接入沿用公共 Page 的能力。
- 再次点击复用已有面板；刷新页面后可再次点击注入。

页面工具栏可收起到圆圈，想法面板完整展开。插件不提供 Sidebar、文件工作区、独立检查界面或网络代理。服务连接仍遵循页面来源、CORS、认证和页面策略；打开工具不代表服务已连接。打开失败时扩展图标显示 `!`，悬停可查看错误；再次成功打开会清除提示。

## 下载并安装

在云端工作台顶栏点击「下载浏览器插件」，或[下载 dev ZIP](https://dancingai-dev.aigotowork.work/tools/dancingai-browser-extension.zip)。解压后打开 Chrome 的 `chrome://extensions/`（Edge 用 `edge://extensions/`），启用开发者模式，点击「加载已解压的扩展程序」，选择含 `manifest.json` 的目录。更新时下载新 ZIP，解压到原目录，再点「重新加载」。

## 跨站本机参考

1. 在已接入的项目页起草反馈，保留原对象和已有材料。
2. 在来源页点击 DancingAI 扩展图标。用 HTML Inspection 选取元素，打开「截图并预览」，点「存为本机参考」，在扩展页确认。
3. 回到原项目页。点击一次 DancingAI 扩展图标，然后从原草稿的加号选择「从本机参考添加」。在扩展页勾选素材并确认。加入后可照常编辑，需要发送时使用项目原来的提交按钮。

库在同一浏览器 profile 内，最多保留 50 条，总量 16 MiB。元素 JSON 保留来源页面的路径和采集时间，省略网址凭据、查询和片段。可从扩展选项打开「管理本机参考」下载或删除原件。草稿中的副本可独立保留。若插件不可用，使用截图或已有元素原件，通过项目草稿的附件或粘贴加入。刷新或打开新标签页后，请在新页面点击一次扩展图标。切换项目页内视图或插件后台休眠不会要求重新启用；若一次选择中断，重新打开选择器即可。

## 构建与使用

从根 workspace 构建：

```sh
node scripts/build.mjs page
pnpm build:hosts browser
```

在 `chrome://extensions` 启用开发者模式，加载 `hosts/browser/dist`；更新后重新加载扩展。构建不修改已安装扩展或用户 profile。

```sh
pnpm --dir hosts/browser typecheck
pnpm --dir hosts/browser test
pnpm --dir hosts/browser test:browser
```

必需权限为 `activeTab`、`scripting`、`storage` 和用于扩展图标菜单的 `contextMenus`。注入只在浏览器手势后发生。每次注入绑定所选标签页原始 Document，导航失效时不跟随新页面。浏览器测试通过原生 Chrome action 验证无服务注入、设置保存/清空、复用和 HTML 选择，使用临时 profile 和自有服务，不提交反馈。

设置页沿用公共 UI tokens，只提供可选服务地址；显示从清单读取的扩展版本，以及读取、未保存、保存中、已保存和失败状态。模式徽标依据已保存地址，不代表服务已连通。保存成功更新基线，失败保留输入以便重试。非空地址在点击扩展时连接已有本地工作区；留空仅唤起，不断开原连接。不提供手填 iframe 网站或申请权限的表单。

Sidebar 和旧文件工作台材料保留为历史。需要独立采样预览、本机文件反馈或原 Native 工作只读恢复时，使用[独立 profile 构建](docs/feedback-host-build.md)。这两个 profile 不随默认下载 ZIP 提供。

## iframe

点击扩展后，会使用同一个 Page 产物检查浏览器允许访问的 frame，每一步绑定原 documentId，导航后不跟进替换文档。已有工作区保留原服务与草稿，同源 iframe 通常自动接入。

默认 activeTab 不授权任意第三方 frame。插件仅接入浏览器当前允许访问的文档，不要求用户手填 iframe 网站。历史已授权且可注入的文档仍会配置精确 origin 协作；未授权、浏览器限制页和无可执行环境的 frame 不会绕过浏览器限制。油猴也需要匹配内部页面。参考 [iframe 示例](../../examples/iframes/README.md)。

根目录运行 `node hosts/browser/test/frames-browser.mjs` 验证实际跨域注入、原选取器、业务点击抑制及重复接入。使用临时扩展和 profile 中已授予的网站权限，不自动操作原生授权弹窗，不修改已安装扩展。

## 用插件连接已有本地工作区

在选项页保存服务地址后，回到网页点击扩展图标。新版 Page 通过公开 `DancingAI.connectService(endpoint)` 在原本地 owner 上启用或切换 HTTP 反馈服务，不新建面板、编辑器或 Runtime，不自动发送正文和材料。重复点击同一地址复用已准入连接。

原提交结果待核对或操作进行中时不能换目的地；失败通过扩展图标提示，原草稿保留。页面仍遵循原 CORS/认证规则，插件不代理请求。带有自定义凭据/传输的宿主连接，以及完整 Runtime 已绑定的项目通道，需要从原宿主修改，不由此操作重定向；旧 Page 需更新接入并刷新网页。

`node hosts/browser/test/service-activation-browser.mjs` 默认对 6216 当前真实入口做临时 Chrome/临时服务验证；`STUDIO_ACTIVATION_ORIGIN` 可选择兼容的已有本地 Studio。不会修改已安装扩展配置，也不向用户服务发送反馈。
