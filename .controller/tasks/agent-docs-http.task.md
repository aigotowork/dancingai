---
schema: task
status: completed
agent: lazu
description: 随Workbench挂载公开llms.txt与有限docs文档，含打包和真实HTTP验收。
---

用户授权：服务BASE/llms.txt发现，BASE/docs/...正文和OpenAPI，挂载/dancingai时保留该前缀。沿用agent-facing-systems的有限文件发布方法；既有共享binding与hosted composition消费同一包内资产，不增加业务权限或第二个监听器。

实现：scripts/build-agent-docs.mjs显式发布21个产品说明/合同文件，生成API assets/agent-docs/manifest.json，改写可发布相对链接；源码/内部设计/测试路径转具名仓库参考，不开放任意文件读取。API build与根generate准备同一包，checker检查漂移。共享binding静态槽接llms/docs路由；非portable hosted路径复用同一资产。既有API files包含assets，无需运行时checkout。

场景：根/前缀挂载GET/HEAD、正文/JSON MIME及nosniff、全链接递归、未列文件/编码路径拒绝、POST拒绝、公开文档与401业务API独立。测试用临时files owner和回环监听器，不重启用户实例。

交付验证：21个有限公开文档随API assets交付；根generate/API build准备，check:agent-docs检查包漂移。`node --test packages/api/test/hosted/agent-docs.test.mjs`通过正式@dancingai/api/binding验证根与/dancingai/挂载、递归链接、公开文本而业务401、包外资产迁移。3项通过。另与既有binding.test.mjs合跑8项通过，覆盖files/SQLite挂载认证、宿主转交、两挂载独立寿命及失败退出释放。静态语法检查通过；check:agent-docs通过9文档69引用及生成包漂移。

仅原子更新owned dist/hosted/binding/service.mjs与hosted/composition.mjs，未重建或清理其他共享输出。未启动/停止用户实例；当前5432无监听，原LAN地址请求无法连接，因此不宣称该地址已在线生效。非portable hosted消费同一包的静态映射已接入且语法检查通过，本轮真实HTTP用例聚焦正式共享binding；没有重做完整生产TLS/native hosted验收。旧文档中的“只在仓库”描述已更新为当前发布合同。
