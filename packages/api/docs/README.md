# 共同 Inspection / Feedback API

同一 listener 组合 Feedback、Context、持久 Inspection 与同版 Workbench。公共入口由 `package.json#exports` 定义；Node provider 与浏览器 SDK 分开。

- [开发启动](../../../.docs/development.md)、[生产服务](../../../service/README.md)
- [Hosted 组合](hosted/README.md)、[公共 SDK](sdk.md)
- [可移植 Feedback](feedback-service.md)、[Context](context.md)
- [当前文件反馈](current-feedback.md)、[本地反馈](local-feedback.md)

合同与存储由各 owning 模块维护，CLI 从原生合同派生命令。构建和生成见[维护地图](../../../.docs/maintenance.md)。
