# 本地文件模式

这是根 [Workbench](../README.md) 的内部实现目录，没有独立 package 或安装流程。

从根运行 `pnpm build:workbench`，然后 `pnpm workbench --config /absolute/config.json`。Node 在 `src/`，浏览器在 `ui/`；两者由根脚本一起构建。`pnpm check:workbench` 验证当前场景；详细历史副本设置见 [历史与恢复](docs/focused-history.md)。
