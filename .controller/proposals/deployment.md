---
schema: proposal
status: accepted
description: 交付 Docker/SQLite/本地文件和 Cloudflare Workers/D1/R2 两种部署方式。
models: [../../.docs/designs/deployment.md]
deliveries: [../deployment/deployment.delivery.md]
---

两种部署共用 Feedback 业务、合同和 Workbench，由宿主显式注入记录与字节存储。保持 Docker 生产候选和运维接口。Cloudflare 首期支持无 Node 依赖的便携反馈。完整范围见设计。
