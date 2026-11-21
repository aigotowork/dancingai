# 油猴注入

先构建项目并分别运行 `node examples/standalone/service.mjs` 和 `node examples/userscript/server.mjs`。在支持 `GM_addElement` 的油猴管理器中安装 [dancingai.user.js](dancingai.user.js)，访问 http://127.0.0.1:5437/。页面自己没有接入代码。替换 `@match`、脚本地址和 endpoint，并在服务端允许目标页面 origin，即可用于其他页面。

注入的脚本在页面环境运行，受页面 CSP 和 HTTPS 混合内容限制。未经框架插桩时提供 HTML 检查及反馈。浏览器插件同样可调用 `window.DancingAI.mount({endpoint})`；Chrome MV3 必须将构建出的 `packages/api/assets/browser/dancingai.js` 打包进扩展，通过 `chrome.scripting.executeScript` 的 `world: 'MAIN'` 执行，再在 MAIN world 调用 mount；不能从远端加载可执行代码。
