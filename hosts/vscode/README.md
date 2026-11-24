# Editor

当前文件模式从实际选中文字创建普通 Markdown / YAML 意见，并读取当前回复；参见[当前文件使用说明](docs/current-files.md)。它通过独立 User Node 设置启用，无需历史项目配置。

独立评论已支持以同一原生 Feedback 契约切换本地文件与远程 HTTP，配置和权限边界见 [HTTP 接入](docs/http-feedback.md)。HTTP 模式使用公共 SDK，不启动本地 Feedback 子进程。

统一 Feedback 模型调整后的功能范围、实际 VSCode 验证、刷新竞态修正，以及 host tarball 与 VSIX 的交付边界，见[兼容性说明](docs/feedback-compatibility.md)。

Markdown 文件内评论已提供：见[使用说明](docs/inline.md)，无需独立 Node，评论与回复随原文保存；[设计与后续范围](../../products/.docs/inline-feedback.md)。

当前公共入口为 `@dancingai/editor/current`（默认根同义）与 `@dancingai/editor/recovery`。在命令面板选择「iComment 原工作: 读取原未决工作」，可[只读恢复原队列或计划](docs/original-work.md)。查看新工作入口可选择「新工作与历史去向」。

原 composition、旧计划助手和专属测试已按精确历史源码快照清单归档，已退出当前build/test；历史流程见 [desktop-session](docs/desktop-session.md)。原固定发行与原样本字节保留，当前恢复只读取已冻结的真实资料。

当前开发从根 workspace 安装和构建，命令归属见[维护地图](../../.docs/maintenance.md)。旧独立安装说明属于历史入口。

```sh
# 从仓库根目录安装并准备公共依赖。
pnpm install --frozen-lockfile
pnpm build
pnpm build:hosts vscode
# 本轮定向回归；不安装或注册用户扩展。
node --test hosts/vscode/test/file-feedback/file-native.test.mjs hosts/vscode/test/review-experience/inline-documents.test.mjs hosts/vscode/test/review-experience/direct-discussion.test.mjs hosts/vscode/test/review-experience/session-alias.test.mjs
node --test hosts/vscode/test/review-experience/http-provider.test.mjs packages/cli/test/reading-recipe.test.mjs hosts/cli/test/application/current-files-recipe.test.mjs
```

原生验收复用 `test/review-experience/acceptance.mjs`，只使用临时 workspace/profile。其历史场景仍有旧平台和 CLI 路径，本轮按包外候选做了临时适配；实际执行范围及未完成的 VSIX 验收见上述兼容性说明。

`extension/` 保留 `icomment.icomment-desktop-local` 身份及现有私有持久目录。本地文件 provider 需要外部 Node `>=24.21.0 <25`；HTTP client 运行在 VSCode extension host 中。源码与本地 development-host 入口已提供，安装包/Marketplace 分发不在本次范围内。不要同时加载 Capture 的开发预览扩展，因为命令相同。
