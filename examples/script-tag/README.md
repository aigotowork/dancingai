# HTML 脚本直引

先在仓库根目录执行 `pnpm build`，然后分别运行：

```sh
node examples/standalone/service.mjs
node examples/script-tag/server.mjs
```

访问 http://127.0.0.1:5436/，后台为 http://127.0.0.1:8834/dancingai/ui/。接入内容就是 [index.html](index.html) 末尾的一行脚本；换成实际服务地址即可。跨源服务需要允许该页面 origin。该方式可用于普通 HTML 和 React 页面；未经框架插桩时使用 HTML 检查及反馈。
