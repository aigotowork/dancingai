---
schema: task
status: active
agent: vami
---

# Workbench 切换到统一对象上传

将服务 Workbench 的实际创建、回复和材料动作接到 [新上传合同](./attachment-upload.task.md)，通过用户确认的操作先保存原件，再写资源引用。迁移真实 consumer、当前 mock 与测试样本，去掉远程 inline 分支；保留本地文件工作台的原件和原有授权、草稿及原请求回看。Docker 使用新数据卷，本任务同步 Docker 配方文档和隔离验证，不迁移或删除旧实例。公共 API 归 vibare，Context HTTP 归 mutezo，Page 归 zonihe。

Workbench 的新建、回帖及源码材料草稿保存二进制和独立上传 ID；只在显式提交时调用 SDK 上传，业务请求及原回执只保存资源引用。上传失联时可核对原上传；未查到保持原草稿，查到已保存也需用户再次选择提交。受控 Mock、现行 Workbench 预览和浏览器种子都改用上传引用，旧 inline 和 `publishMaterials` 支路移除。

当前源码的 `node workbench/test/service-feedback/run-unified.mjs` 10 项全通过，覆盖 Mock 实际写入与回读、未知上传只核对、无重发、拒绝 inline、原始回执匹配及多评论材料归属。v5 生产候选用隔离源码快照重建、打包，再通过 Compose 空卷验收；旧部署及其数据保持原样。
