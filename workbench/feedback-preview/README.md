# 当前 Feedback 受控场景

使用正式 Workbench 的 Frame、Feedback、Context 和 Recovery，供给来自 `workbench-feedback-native-v2` 的类型化 Mock。场景提供默认、只读、部分结果和未知回执，不写真实服务。真实接口由 Docker 和 Worker 验收，生产包不包含场景和 Mock。

从根 workspace 构建依赖并运行：

```sh
pnpm build:deploy
pnpm exec vite workbench/feedback-preview --config workbench/feedback-preview/vite.config.ts
CONTROLLED_ORIGIN=http://127.0.0.1:6267 EVIDENCE_DIR=/tmp/workbench-feedback-check node workbench/feedback-preview/verify.mjs
```

受控入口为 `/candidate`，默认端口 6267；若需选择空闲端口，用 Vite 的 `--port`，并在 UIUX 场景的 `previewOrigin` 设置同源地址。真实服务上的 [Workbench](../README.md) 是正式产品入口。原 6211/6212 证据和脚本见[归档](../../.archived/workbench/feedback-preview/README.md)。
