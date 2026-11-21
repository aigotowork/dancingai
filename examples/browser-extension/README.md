# 浏览器插件注入

先 `pnpm build`，再执行 `node examples/browser-extension/prepare.mjs`，将同一个自包含浏览器脚本复制到扩展目录。Chrome 的扩展管理页启用开发者模式，加载本目录为未打包扩展。

运行独立服务和 `node examples/userscript/server.mjs`，访问 http://127.0.0.1:5437/，点击扩展按钮即可注入。示例使用 activeTab 权限、MAIN world 和扩展内本地文件；不远程执行代码。真实使用需修改 background.js 中的 endpoint、服务端允许的页面 origin；HTTPS 页面需 HTTPS endpoint。未经框架插桩时提供 HTML 检查和反馈。

自动化验证覆盖同一脚本在页面环境的注入、反馈提交和回读；扩展安装及按钮操作需要在 Chrome 手动验证。
