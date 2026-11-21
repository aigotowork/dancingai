# 共同服务启动与恢复

本地和服务器使用同一个 [产品运行入口](../../../products/inspection-central/docs/local.md) 与 [createHostedApi](../hosted/README.md#common-workbench-application)，传入同一份 Workbench build、明确的 Inspection/Feedback providers 和访问配置。harness-api --config、local-api.json 目录 registry 默认产品入口已经退出 package bin/start 与当前 CLI source。

本地地址是精确 loopback HTTP，服务器地址是精确 HTTPS；原生 Inspection 凭据与 Feedback 服务 token 各自独立。Origin 必须显式准入同一服务和原生项目；地址相同不意味着自动同步数据。启动不会推断或重建项目/space。

资源、讨论、处理与人工核对都使用 [当前 portable Feedback client](feedback-service.md)；Context 使用 [公开 Context client](context.md)，原生检查使用 discovery 的同一 space/project 映射和单次票据。未知效果保留原请求并独立核对，不自动重放。

关闭先停止准入、排空已接受请求，再关闭原生 authority 和 Feedback providers；备份/部署由产品拥有。源代码 build/typecheck 不建立上线验收。

文件路径、source broker、Document grant、项目 descriptor 是专门能力；其 [file-native public seam](local-feedback.md) 与 [项目接缝](projects.md) 不作为普通管理 UI 的另一启动路径。仍存活的专门消费者未退出前，不删除这些领域能力。
