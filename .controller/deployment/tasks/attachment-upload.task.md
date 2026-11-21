---
schema: task
status: completed
---

# 对象上传与反馈提交分开

[部署设计](../../../.docs/designs/deployment.md)的附件后续：普通截图继续保存原件。导入二进制取得项目范围的资源引用，随后仅用引用发起提交；D1 保存资源元数据和原反馈回执，R2 保存对象，Docker 的对应对象存储是本地文件。沿用一套服务合同、鉴权和资源读。使用者要求一次切换：create、reply、submit、独立材料发布不再接受 inline Base64；删除大请求兼容桥、条件能力分支与旧请求兼容读取。相同请求核对不产生重复评论。不得迁移、部署或删除未指定的真实数据。

API/对象入口责任人维护这一 Task；及时发布可消费的签名、能力位和错误/未知规则给 Page 消费者。范围 API、共享 Feedback 的必要接入与 Worker/Node HTTP 组合、协议生成、本地端到端验证；现有脏改动保留。Page 自动走新路径属并行客户端 Task。首期验证普通批次提交（含 512 KiB 和接近 8 MiB 文件）；若可复用 native reply 的 outputs，也覆盖同样的回复路径。保留稳定 actor、精确 project 认证、资源所有权与跨项目拒绝；不要把 R2 bucket/key 作为浏览器授权。上传和业务提交有各自请求身份和可查询结果；读取不到不许自动重复提交业务。文件 MIME/大小/摘要应受服务校验；不假定 SQL/R2 有共同事务，不承诺自动清理悬挂资源，明确弃置策略。禁止实际外部部署。

API 已实现 v5 二进制 POST 与原上传 GET 回执，SDK 和 discovery 已同步 Page/Workbench。云端反馈请求仅接受不含附件正文的 JSON，预算为 1 MiB；单附件上传上限 8 MiB。旧附件大 JSON 过渡已删除；超 200,000 字节的普通请求 JSON 由 R2 私有保留。Context 图片使用同一上传入口和独立用途。Project 绑定保证同 actor/资源/回执后才允许引用。
验收：`node --test deploy/cloudflare/e2e.test.mjs` 通过 Wrangler 4.166.0 真本地 D1/R2/DO 和 Chrome。512 KiB 与近 8 MiB PNG 单独上传，批次只留引用；覆盖并发同一请求、冲突（包括同一项目上传 ID 与反馈 ID 冲突）、同项目异 actor 和跨项目拒绝、旧 JSON 拒绝、回复引用、Context 原图和进程重启。重启后两图与原请求可精确读回。Worker 停止后查询实际 D1，发现 0 条正文含 `bytesBase64`，项目回执小于 8 KiB；测试还验证大普通文本请求的 R2 回存。Chrome 用同版 Workbench 登录并打开保存的原反馈。

API/Worker 类型、OpenAPI 生成与挂载测试、Node 文件/SQLite 二进制上传和恢复、Node managed 项目隔离通过。并行高负载时文件用例曾超时，文件二进制测试隔离重跑通过。[云端操作与弃置限制](../../../deploy/cloudflare/README.md)。未外部部署或修改真实数据。
