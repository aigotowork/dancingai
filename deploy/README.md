# 部署 DancingAI

部署配置集中在这里。开发仍从仓库根目录运行，选择部署方式时可以按现有运行环境和能力需求来定。

| 方案 | 记录 | 原始附件与上下文 | 能力 |
| --- | --- | --- | --- |
| Docker | SQLite | 本地持久卷 | Feedback、Workbench、Native Inspection |
| Cloudflare Workers | D1 | 私有 R2 桶 | Feedback、Workbench 和私有 Source Map；不提供 Native Inspection 的实时连接与宿主文件访问 |

两种部署的构建环境都需要系统 `zip` 来打包 React/Vite 接入包。先从根仓 `pnpm build:deploy` 编译共享 API、Page 和同版 Workbench。之后 Docker 打包并准备自包含镜像上下文；Cloudflare 整理静态资源并用 Wrangler 打包 Worker。完整命令与配置见 [Docker](docker/README.md) 和 [Cloudflare](cloudflare/README.md)。共用的存储端口与附件流程见[设计](../.docs/designs/deployment.md)。

独立部署可通过私有环境变量 `DANCINGAI_ADMIN_PASSWORD` 首次启用账户模式。在 `/ui/` 以 `admin` 登录即可创建用户、管理所有项目；普通用户在同一入口创建和管理自己的项目。首次启用会保留清单内的项目地址和 token，之后在项目设置中轮换凭据、修改来源或启停项目。操作步骤见[项目管理](../service/docs/projects.md)。

沿用清单模式的使用者从 `/ui/` 连接项目；Page、SDK 和 CLI 使用明确的 `/projects/<projectId>/` 地址。Docker 的注册与轮换见[项目管理](../service/docs/projects.md)，Cloudflare 的项目清单和秘密注入见 [Worker 指南](cloudflare/README.md)。

切换到新附件协议时，使用同一版本的服务、Workbench、Page SDK 和调用样例。验证和首次部署使用空存储：Docker 使用新候选目录、独立 Compose 项目及其数据卷；Cloudflare 绑定空 D1 和 R2 并应用迁移，本地 Wrangler 指定新的 `--persist-to`。旧数据不进入新环境。已有实例、卷和云资源独立管理。

当前正式域名 `https://dancingai.aigotowork.work` 的非机密配置见 [项目清单](projects.production.json)。每个项目需要稳定的 `id`、显示名称和各自的 `submit`、`manage` 凭据名。Reading Room 和 Playground 都设置 `"allowedOrigins": ["*"]`，因此任何网页来源都可发起请求，请求仍须持有该项目的令牌。域名和挂载是服务级配置。实际凭据通过 Worker secrets 或 Docker 的私有文件提供；两个项目的令牌和数据独立。

对 Cloudflare 已部署版本可运行[只读验收](cloudflare/README.md#github-actions-deployments)，可选指定一个预期保持活动的项目来检查脚本和 CLI 下载。`node deploy/verify-live.mjs PROJECTS_JSON PRIVATE_SECRETS_JSON` 是另一个会写入数据的检查：它会在第一个活动项目留下明确标记的测试反馈及小附件，并核对原字节和原请求回执。
