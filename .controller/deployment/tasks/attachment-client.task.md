---
schema: task
status: completed
---

# Page 在提交时上传原件并使用引用

用户真实路径是 Page 的截图、剪贴板图片和文件加入反馈，然后提交并从原请求回看。以[部署设计](../../../.docs/designs/deployment.md)和[上传任务](./attachment-upload.task.md)为准，拥有 packages/page 的相关消费者和浏览器/本地 UI 测试；WorkBench 回复只有在 API 已明确支持并能在同一提交体验复用时才接入，与原 workbench 负责人协调。保留草稿、关联材料和仅在用户提交时上传；上传中断不得偷偷重发反馈，保留可核对身份、未知状态和失败后的继续路径。所有当前 Page 服务入口使用二进制上传和引用，删除旧服务回退。既有本地模式和草稿仍保留本地原件。尽早与 API owner 对齐 SDK 方法、附件引用与上传回执；等签名时先梳理草稿/原请求保留和重复响应行为。不要编辑 API/Feedback 合同或运行外部部署。

[Page 组装](../../../packages/page/src/service-feedback/controller.ts)在 IndexedDB 按标签页与 endpoint / server / actor / space 记录原稿、逐附件上传身份和只含读回 ID 的最终批次。用户提交前不传原件；上传核对与 Feedback 原请求核对分开。只有再次明确点击提交才继续，已发批次始终只读核对。旧 inline 入口不再使用，旧数据保持原样。复制使用 SDK 回执里的读取 URL，私有项目的链接仍受同一项目权限控制；HTTP Context 的视觉材料也以统一 binary 上传取得引用，本地草稿与离线导出保留原件。

[验收入口](../../../packages/page/test/service-feedback/README.md)使用隔离的实际 Page、不写共享 dist。整包无输出类型检查、源码约束检查、能力投影检查与 panel distribution 通过。修改后的原请求/SDK 消费测试 24 项通过；计划、复制、HTTP Context 组装的 13 项隔离测试也通过。真实 Chromium 用本地 HTTP 夹具验证 Page 截图、剪贴板 PNG 和近 8 MiB 文件原字节一致；提交前无写入，上传回执丢失后刷新只核对原 ID，显式继续只发一次引用批次，再按独立批次 ID 核对丢失的 Feedback 回执。未部署、未改现有运行实例。
