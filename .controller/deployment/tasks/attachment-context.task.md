---
schema: task
status: completed
agent: mutezo
---

# Context 图片引用和 Docker 字节切换

Context HTTP JSON 只接收已上传的资源引用，服务校验目标 project、actor 和图像类型；原图经既有授权读取。保留本地原生 capture 数据和离线导出能力。与 vibare 对齐 purpose 及上传入口，给 zonihe 和 vami 提供实际消费者入口。显式注入字节存储的 SQLite 组装只读写注入存储，删除旧 BLOB 回退；未注入的本地 SQLite 模式维持其独立文件边界。用干净数据验证当前路径，保留运行实例和私有数据。

`@dancingai/api/context` 的 HTTP 导入使用 `{capture:{snapshot,structure?,visual?:[{role?,basis,capturedAt,mediaType,resourceId}]}}`。同一 project/actor 先用统一上传 `purpose:"context-image"` 取得 `resourceId`；写清单前核对上传成功回执、图片 MIME/文件签名、原字节长度与摘要以及合计 8 MiB。读取通过 Context 清单授权后核对原图凭据，继续提供已留存 visual lane 和原图；原生本地捕获与导出保持内联格式，project 网络 RPC 拒绝内联图片。独立 Context HTTP 只有无图入口时不接受任何图像引用。SQLite 显式注入直接使用外部字节端口，没有旧 SQLite BLOB 回退和防撞，未注入仍使用本地原生 BLOB。

已对齐 Page 两处 retain 回调、Docker/Workbench/Worker 有图样本和 service access smoke 各所有者。[生成的 Context HTTP 协议](../../../packages/api/protocol/context.json)与[用法](../../../packages/api/docs/context.md)均按引用输入更新。验证使用源代码重定向/临时状态：40 项本地 Context、SQLite 注入、托管路径/HTTPS 代理、独立构建闭包、原生捕获回归通过。托管测试实际上传约 7 MiB PNG，原字节逐一比对、超过合计预算拒绝且零写入、跨项目/actor 和 MIME/用途校验、本地重启后原图可读。API 源码类型检查通过，Context 生成协议一致。

最终接线复验：托管原图/7 MiB、公共到令牌模式重启、根路径/子路径及 HTTPS 代理 6 项通过；四组挂载都实际走原生项目 RPC 读取同一上传图，并确认该 RPC 拒绝内联写。历史 `remote.test.mjs` TLS/CLI 综合测试在 Native Runtime ticket 阶段未稳定通过（后续未到 Context 断言）；托管 HTTP/原生读写与 SQLite 字节切换已有独立真实覆盖。未部署、未清理实际数据或运行实例。
