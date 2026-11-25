# DancingAI CLI

安装应用包 `@dancingai/cli-host` 后，使用 `dancingai` 运行当前文件反馈、服务命令和原历史读取。

```sh
pnpm build:hosts cli
pnpm cli --help
pnpm cli file --help
pnpm cli local --help
pnpm cli runtime sessions --help
```

公共 API 命令保持原顶层命名空间：`feedback`、`context`、`runtime`、`catalog`、`discover` 等。`file` 执行当前文件命令；`packet`、`recover` 等原命令保持可用，规范示例使用 `dancingai local` 读取原历史；原本地参数布局可直接放在 `local` 后。`service` 是公共合同命令的可选前缀。watch/receiver 和连接授权仍由原实现负责；未知写入结果不自动重发。

[本地文件](docs/current-files.md)、[历史/恢复](docs/intent-history.md)、[远程 API](docs/remote/README.md)。本地工作台属于仓库根应用，使用 `pnpm workbench --config /absolute/config.json`；不会随 CLI tarball 打包启动第二个工作台。

根安装/锁统一管理。`pnpm --filter @dancingai/cli-host test` 和 `test:remote` 分别选择本地与公共 API 场景。
