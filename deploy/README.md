# 部署 DancingAI

部署配置集中在这里。开发仍从仓库根目录运行，选择部署方式时可以按现有运行环境和能力需求来定。

| 方案 | 记录 | 原始附件与上下文 | 能力 |
| --- | --- | --- | --- |
| Docker | SQLite | 本地持久卷 | Feedback、Workbench、Native Inspection |
| Cloudflare Workers | D1 | 私有 R2 桶 | Feedback 和 Workbench；首期不提供 Native Inspection 的实时连接、宿主文件访问或源码发布 |

两种部署都先从根仓 `pnpm build:deploy` 编译共享 API、Page 和同版 Workbench。之后 Docker 打包并准备自包含镜像上下文；Cloudflare 整理静态资源并用 Wrangler 打包 Worker。完整命令与配置见 [Docker](docker/README.md) 和 [Cloudflare](cloudflare/README.md)。共用的存储端口与附件流程见[设计](../.docs/designs/deployment.md)。

独立部署的使用者从 `/ui/` 连接项目；Page、SDK 和 CLI 使用明确的 `/projects/<projectId>/` 地址。Docker 的注册与轮换见[项目管理](../service/docs/projects.md)，Cloudflare 的项目清单和秘密注入见 [Worker 指南](cloudflare/README.md)。

切换到新附件协议时，使用同一版本的服务、Workbench、Page SDK 和调用样例。验证和首次部署使用空存储：Docker 使用新候选目录、独立 Compose 项目及其数据卷；Cloudflare 绑定空 D1 和 R2 并应用迁移，本地 Wrangler 指定新的 `--persist-to`。旧数据不进入新环境。已有实例、卷和云资源独立管理。
