---
schema: task
status: completed
agents: [{"scope":"/home/long/works/longwork/dancingai/.agentx","generation":"037ed251-09f3-4f72-ada7-9b152f0b25df","participant":{"canonical_name":"vibare","incarnation_bits":4745316585599453414}}]
---

# Workers Fetch 服务、同版 Workbench 和配置

[首期范围、约束与验收](../../../.docs/designs/deployment.md)。拥有 deploy/cloudflare（除 migrations）、API Worker/共用 HTTP 抽取和 API manifest。Worker 使用现有 Portable Feedback provider/合同、同版 Workbench 资源、真实 D1/R2；让现有客户端支持 bearer 鉴权、发现、提交、读取、原请求查验、附件/上下文和回复或状态。发现信息明确不开放 Node Native、源码和不具备的观察能力。现有 provider 通过 source-builds.ts 间接导入 fs，把纯逻辑分离；抽取真正共用的 HTTP 规则，不能复制应用业务。尽早给出所需共享 adapter 入口；与 D1/R2 owner 协商跨请求完整写入用例的协调，单 isolate lane 不是全局锁；与 Docker owner 协调必要 Hosted API 注入。保留现有未提交改动。Wrangler/构建沿用根安装治理，root lock 如涉及由 mapu 协调；文档含本地预览、生产绑定/迁移、密钥及能力限制。用本地真 D1/R2 跑端到端。读 .agent-guides/domains/cloudflare/AGENTS.md。不部署外部环境、不再分派。


Worker 与 Node 共用 Portable Feedback / Context HTTP 投影；Node 保留 listener、Native 与来源文件 registry。Worker 用项目 bearer 角色和服务/项目命名空间接入 D1/R2，所有写入经对应 Durable Object 的有界队列。静态资源由同版 Workbench 生成，未发布源码或 map。Docker 的可选 `HostedApiOptions.feedbackBytes` 已接到项目存储组装。

批次提交预算为 1 MiB JSON（可容纳 512 KiB PNG）；大批次原请求由私有 R2 不可变保留，D1 保存排他声明、引用及步骤。无法还原的原请求保持 unknown，不重放。其他 Feedback 写入保留 200,000 字节预算。

验收：`node --test deploy/cloudflare/e2e.test.mjs` 通过。Wrangler 4.166.0 打包后在隔离状态应用 D1 迁移，以真实本地 D1/R2/DO 检查项目鉴权和隔离、CORS、并发原请求和冲突、限额拒绝、图片与 Context 原字节、回复和状态，以及完整进程重启后原请求查验；Chrome 用管理令牌连接 Workbench，并打开原会话及反馈。API 与 Worker TypeScript 检查、Node SQLite 核心 HTTP 路径通过。旧 Node 扩展测试并非全绿：代理固定外部地址、Hosted 停机期间读预期及旧 v3 fixture 有失败，未改这些测试。

[预览、生产配置、迁移及能力限制](../../../deploy/cloudflare/README.md)。未外部部署，未接管已有实例。

交接：AgentX 拒绝向已停止的 `@mapu` 发送；本记录保留完整交付与验收信息。
