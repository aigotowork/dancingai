# 纯浏览器本地模式

不需要 DancingAI API、Runtime WebSocket 或账号。构建项目后把自包含脚本放到页面本地：

```sh
node examples/local-only/prepare.mjs
node examples/local-only/server.mjs
```

访问 http://127.0.0.1:5438/。这个 server 仅提供 HTML 和脚本静态文件，没有 DancingAI 后端。接入代码只有：

```html
<script src="./dancingai.js" data-service="false"></script>
```

也可以在加载脚本后手动调用 `DancingAI.mount({service: false})`。React 项目可以直接渲染 `<DancingAI service={false} />`，从 `@dancingai/inspection-page/react` 导入，不需要 Vite 插件。该模式不会借用远程 Runtime；React 页面还可使用本地只读组件树、props 和状态槽位检查，不提供源码位置或 Hook 变量名。见 [React 无插件示例](../react-browser/README.md)。

使用流程：展开工具 → 选择 HTML 元素或打开“想法” → 新建想法 → 输入描述，按需加入页面结构、截图或本地文件 → 复制给 AI，或下载上下文 JSON。想法自动保存在当前站点的浏览器存储中；刷新后可从想法列表打开继续编辑。

- 文本复制包含正文、引用身份和有长度限制的上下文摘要；图片、原文件字节不会塞入文本。
- 检查结果中的图片可单独复制（需要浏览器图片剪贴板能力），也可下载原图后上传给 AI。
- 下载上下文 JSON 包含已采集的结构和已加入的图片、附件字节，适合完整备份；不是所有 AI 对话框都能直接解析这种文件。
- 不发送反馈，也不进行服务发现。页面和脚本加载完后，断网仍可编辑、保存、复制和导出。离线刷新整个页面还需要宿主自身的离线缓存，这个示例不安装 Service Worker。

使用 HTTP(S) 页面；建议 localhost 或 HTTPS，以获得剪贴板和可靠持久化能力。不承诺直接双击 `file://` 使用。不同域名或端口的本地数据相互隔离；清理站点数据会删除本地记录。空间不足或存储被禁用时应按界面提示先复制／导出，不能把未确认保存当成成功。

运行 `node examples/test/verify-local.mjs` 验证纯浏览器流程，包括脚本与 React 入口、动态注入、页面结构、图片字节导出、文本剪贴板、断网编辑、刷新恢复及无服务请求。需要系统 Chrome 或 `CHROME_EXECUTABLE`。
