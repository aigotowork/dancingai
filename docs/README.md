# DancingAI Agent 文档

从 [llms.txt](llms.txt) 开始按任务选择文档。这里维护产品调用指南；项目内部设计仍归 `.docs/`，维护者规则仍归 `.agent-guides/`，不要求调用者先理解仓库结构。

| 任务 | 入口 | 前提 |
| --- | --- | --- |
| 在网页接入反馈 | [网页接入快速入门](guides/project-quickstart.md) | 从项目设置复制网页脚本，用 submit 令牌连接 |
| 给 Agent 接入项目 | [Agent 接入指引](guides/agent-onboarding.md) | 项目地址和用户要完成的任务 |
| 用 CLI / SDK / curl 连接项目 | [项目 CLI 与自动化](guides/project-cli.md) | 项目地址及对应角色的令牌 |
| 实现 Canvas/Cocos/业务对象的适配器并接入面板 | [自定义适配器接入](guides/custom-adapters.md) | 应用真实实例、目标浏览器 Document、同版 SDK；UI 可选 |
| 探索页面与业务对象、执行原生 JS | [全局对象指南](guides/global-inspection.md) | 能在目标 Document 执行 JS；已有 Runtime/Page 或适配器注入 |
| 读取、处理、回复和审查已发送反馈 | [Feedback 工作流](guides/feedback-workflow.md) | 真实 endpoint、space、持久对象身份及宿主要求的 HTTP 权限 |
| 按精确字段集成 HTTP API | [API 说明](api/feedback.md) → [操作索引](api/feedback-operations.md) → [OpenAPI](api/feedback.openapi.json) | 明确服务挂载路径；先 discovery，保留原请求身份 |

完整任务指南以本目录为正文源，旧 package 文档路径保留跳转。OpenAPI 与操作索引由原生合同生成，不手工编辑。精确的页面原生接口仍归 Inspection 类型，Feedback 字段仍归服务的可执行 schema。

维护方式与项目方法见 [Maintaining Agent documentation](maintaining-agent-docs.md)。根目录运行 `pnpm generate` 更新生成内容，`pnpm check:agent-docs` 检查文档链接与 Feedback 投影漂移；原生合同变更后先按根维护命令准备构建。

Workbench 服务现在随挂载路径公开文档：根挂载提供 `/llms.txt`，挂载到 `/dancingai/` 时提供 `/dancingai/llms.txt`；正文与机器合同在同一挂载下的 `docs/`。无需另外启动文档服务器，公开说明也不要求 Feedback 登录；业务 API 的认证保持原合同。

构建时通过有限清单将文档打包进 API 的 assets；入口与正文的相对链接在同一挂载内可达。未发布的源码和内部设计链接会变成具名仓库参考，不提供服务器文件读取。运行时不依赖项目 checkout。详见[发布与维护](maintaining-agent-docs.md#publication-boundary)。
