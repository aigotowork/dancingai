# 平台宿主

根 workspace 统一安装依赖。当前只保留五个有独立交付边界的宿主：

| 目录 | 责任 |
| --- | --- |
| cli | 统一 `dancingai` 命令；本地文件、公共 API、watch/receiver、历史与交接；`icomment` 是兼容入口 |
| browser | 浏览器扩展与页内反馈 |
| vscode | Editor 集成、桌面反馈与恢复 |
| feedback-native | 浏览器本机文件模式与 Native Messaging 生命周期 |
| inspection-design-browser | 静态页面、离线单文件和 iframe 设计阅读 |

从根执行 `pnpm build:hosts [cli browser ...]`；不传名称构建以上五项。`pnpm pack:hosts` / `pnpm verify:hosts` 检查包外交付，不进行系统注册。

原 Feedback/Governance 工作台已并入根 [Workbench](../workbench/README.md) 的本地文件模式，不再是独立 host/package。统一命令见 [CLI](cli/README.md)，维护边界见[维护地图](../.docs/maintenance.md)。
