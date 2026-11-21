# DancingAI CLI

一个应用包 `@dancingai/cli-host`，两个入口：正式入口 `dancingai`；兼容入口 `icomment` 继续执行相同本地文件/历史实现。

```sh
pnpm build:hosts cli
pnpm cli --help
pnpm cli file --help
pnpm cli local --help
pnpm cli runtime sessions --help
```

公共 API 命令保持原顶层命名空间：`feedback`、`context`、`runtime`、`catalog`、`discover` 等。`file` 执行当前文件命令；`packet`、`recover` 等原命令保持可用，`local` 显式选择完整原命令树。`service` 是公共合同命令的可选前缀。watch/receiver 和连接授权仍由原实现负责；未知写入结果不自动重发。

[本地文件](docs/current-files.md)、[历史/恢复](docs/intent-history.md)、[远程 API](docs/remote/README.md)。本地工作台属于仓库根应用，使用 `pnpm workbench --config /absolute/config.json`；不会随 CLI tarball 打包启动第二个工作台。

根安装/锁统一管理。`pnpm --filter @dancingai/cli-host test` 和 `test:remote` 分别选择本地与公共 API 场景。
