# 两种部署，共用反馈服务

独立部署从私有清单登记项目，以 `/projects/<projectId>/` 定位项目；提交、管理和源码发布凭据分别授权。Feedback、Context、Workbench 深链接和原生连接从该项目获得各自的作用域。Vite 嵌入使用由宿主选定的隐式本地项目。配置与运维见[独立项目管理](../../service/docs/projects.md)。

API `service` 模块统一拥有项目地址、服务布局、公开描述和 Workbench 引导。Node 与 Workers 各自负责传输和持久化。Feedback 原生操作声明同时提供项目访问级别和 HTTP GET 投影，供运行时校验与 OpenAPI 生成。Workbench 项目连接控件保留原生标签和角色；浏览器验收通过 `project-controls.ts` 的稳定 ID 操作，业务结果仍从界面与实际数据判断。

从根目录 deploy 选择宿主。同一版 Workbench / Page 客户端提交反馈与附件，重启后依然能读取反馈、讨论、状态和原始附件，并核对原请求。业务仍归 Feedback、API 包。

| 层 | Docker | Cloudflare |
| --- | --- | --- |
| 运行入口 | deploy/docker 管理 Dockerfile 和 Compose；现有 Node24 服务和 Workbench | deploy/cloudflare 管理 Worker Fetch、Workers Assets、Wrangler 和迁移 |
| 记录与查询 | 项目 SQLite，首次部署用空库 | D1，版本化迁移，分隔空间/记录键 |
| 附件和上下文原始字节 | 本地挂载目录，和 SQLite 一同备份 | 经鉴权访问的私有 R2，原子排他存入，读取有大小上限 |
| Native Inspection | 保留现有 SQLite + BlobStore、WebSocket 和运维 | 首期不开放实时检查、宿主文件访问或源码发布，发现信息反映实际能力 |

根 service 保持 Node 运行、管理、准备候选及嵌入入口。Docker 配方归 deploy；候选保持 Dockerfile、Compose 和锁定依赖的自包含布局。数据和秘密保留原挂载边界。

复用 Feedback 的 [文档与字节端口](../../packages/feedback/src/model/model/ports.ts) 和既有有限查询语义，提取数据库 Feedback 的共享组装；注入记录、有限查询/观察、字节与生命周期。SQLite 继续使用 Node workspace 适配；Worker 仅有逻辑地址。复用 [Portable Feedback provider](../../packages/api/src/feedback-service/provider.ts) 和现有合同，Fetch/Node 各自处理运行时与准入，业务不依赖平台。

两个部署都把 `DatabaseFeedbackDocuments`（记录和有限查询）及 `CurrentBytesStore`（有界读取和排他写入）注入 [同一个 Feedback 组装](../../packages/feedback/src/composition/database.ts)。[Docker 入口](../../service/run.mjs)选择 SQLite/文件，[Worker 入口](../../deploy/cloudflare/worker.ts)选择 D1/R2。两者的传输适配都调用 [同一个 Feedback HTTP 实现](../../packages/api/src/feedback-service/http.ts)和 [Context HTTP 实现](../../packages/api/src/context/http.ts)。上传、评论、回复、状态和请求查验的规则不在部署入口实现；平台差异限于数据实例、传输、资源预算、写入协调和按能力启用的 Node 专属服务。

文档 create 排他；update 保留无关字段。D1 读改写用条件写或有明确作用域的协调，单 Worker isolate 的 Map 无法提供完整用例的全局互斥。D1 筛选先于有限分页；R2 原子条件写，不能用 HEAD+PUT 实现排他。保留 unknown 和原请求恢复语义，不承诺 SQL 和对象存储之间的事务。按 [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) / [R2 Worker API](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/) 约束尺寸，能预先判定的拒绝应在写入前。未实现跨请求的稳定观察世代等能力时避免声明。

Cloudflare 以 server/space 为 D1/R2 命名空间，并让该空间的完整变更请求通过同一个 Durable Object 的写入队列。队列负责执行顺序，D1/R2 仍持有事实和原请求回执，进程或对象重启不会把 pending 请求当作可重放。外部存储 I/O 不占用 Durable Object 的初始化屏障。

## 分离对象上传和反馈提交

旧协议把截图和本地上下文材料作为 Base64 放进 Feedback JSON，原请求回执又保留同一份数据。附件因此重复占用存储，且对象大小受数据库记录预算约束。这是本次拆分上传和业务提交的原因。

新客户端先在选定项目授权下上传二进制原件，完成后取得稳定的资源 ID，再在原 Feedback 提交中写入资源引用。数据库保存反馈正文、附件归属、名称、类型、大小、摘要、对象定位和请求状态；原字节仅由存储端口写入 R2 或本地文件。对象地址和私有桶不作为客户端权限。先沿用项目 API 处理有界二进制上传，等上传体量确实需要直连对象存储时再考虑临时签名 URL。

上传与业务提交分别核对原请求；上传成功不表示已创建反馈。租户、项目、原作者与附件引用必须在提交时重新查验。未知结果保留原身份和草稿，不能由于响应丢失自动提交第二条反馈；无法确认原对象时不生成可用引用。客户端在明确提交或独立分享材料时上传。独立上传后未关联的对象也可能存在，先明确保留和治理路径；不凭时间或前端弃稿直接删除可能正被提交的对象。

本次直接切换。当前 Page、Workbench 和调用样例都使用新上传接口；旧 inline 附件、旧原请求回读桥和早先 Docker 生产配方的 BLOB 回退一起移除。反馈、回复、材料分享、Context HTTP 都使用上传结果里的资源引用。新部署从空存储开始，不迁移旧数据库或对象。删除旧运行环境属于单独的、有明确目标的维护操作。

完成证据是实际 Page 选取或粘贴截图、上传并提交，反馈请求和 D1 回执无对象正文，重启后按原请求读取相同资源并下载同样的字节。还要覆盖跨项目/作者引用和旧 inline 输入拒绝、上传或提交响应丢失以及大小限制独立于反馈 JSON。

验证用独立 SQLite/文件卷和 Wrangler 本地 D1/R2，覆盖鉴权、反馈提交、附件原字节、读取、回复或状态、核对原请求及重启持久性。保留现有运行实例和数据。范围不含外部资源创建、线上发布或历史数据迁移。
