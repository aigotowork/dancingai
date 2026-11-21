# Source Map 发布示例

一个可反馈的计数器。HTML、JS 和 CSS 由现有 Playground Vite 服务提供；同一个服务接收 CI 发布、解析反馈中的位置，并在 Workbench 显示版本记录。不需要为示例起另一个服务。

在 Playground 的服务器环境配置 `DANCINGAI_SOURCE_BUILD_TOKEN`，或将同名变量写入 Git 忽略的 `playground/.env.local`。凭据至少 32 个字符，仅用于 Node 发布脚本。让现有开发进程重新加载 Vite 配置后，从仓库根运行：

```sh
node examples/source-build-demo/publish.mjs http://192.168.2.178:6237/dancingai/
```

脚本构建真实压缩产物，在临时目录生成 hidden Source Map，向所选项目发布，再读取目录确认。只有页面和静态资源会放入 `playground/public/source-build-demo/`；map 不进入该目录。命令输出的两个链接分别打开示例页面和该版本的发布记录。可传入项目 ID、版本 ID 覆盖默认值；要发布变化的产物，请使用新版本 ID。

在示例页面，点「选取元素并反馈」，选中「计数 +1」再提交。后台对应反馈的「源码定位」应显示 `main.js` 的行列。服务端用页面初始化中的项目 ID、构建 ID 和实际部署的脚本 URL 对应发布记录。
