# 查看 redesign-ui.tsx

本目录的原始页面可直接使用独立的 [UI Preview 工作台](../../../../tools/ui-preview/README.md)，内置 React、Tailwind 和 Lucide。

在当前目录运行：

```sh
# 工具首次使用需要安装依赖
npm --prefix ../../../../tools/ui-preview ci --ignore-scripts

# 本目录和子目录中的页面自动列入管理页
node ../../../../tools/ui-preview/cli.mjs .
```

打开 http://127.0.0.1:4318，点击 `redesign-ui` 查看。可单独打开，也可左右对比；原文件修改后自动更新。

从仓库根目录运行 `npm --prefix tools/ui-preview run demo`，会同时连接 Browser 的 `.sketches` 目录和工具自带的交互示例。完整配置和可接收文件范围见工具说明。
