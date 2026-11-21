---
schema: task
status: completed
agent: kanoza
description: 原 Notes/Ideas、Page、Workbench、SDK/CLI 消费统一会话和评论能力。
---

贡献于[交付](../unified-feedback.delivery.md)。实现原编辑器 owner 上的多评论/批量发送和会话读取、逐评论处理与回复；保留草稿、附件、资源引用、unknown 恢复和原 UI 行为。消费统一原生合同，禁止第二份状态/资源/请求存储；与其他活动 Agent 的页面改动保持边界。

已完成：Page Composer 在同一草稿内保留有序评论；Ideas 使用原提交端口批量发送，资源通过评论身份隔离编号。`ConversationDraft` 负责独立评论的有效构造、提交到有序草稿、修改与删除；原 Notes version/CAS、资料、复制、导出和持久化继续由现有 owner 提供。修复旧持久化映射漏掉 comments/commentId 的真实数据丢失点。单条请求恢复由原编辑器呈现，批量/重载原请求由集合层呈现，避免同一原请求重复出现恢复区。

| 验证情形 | 预期与不变量 | 层次 |
| --- | --- | --- |
| 第一条评论附材料后继续写，第二条使用相同 marker 数字 | 两份材料可分别读取；原资源 handle 继续指向原材料 | Notes → Page resources |
| 保留评论后修改/删除，携带旧版本或不存在的身份 | 旧版本冲突；不存在的评论拒绝；其余内容不变 | 原 Notes owner |
| 多评论保存/复制/提交、纯资源评论 | 次序和材料保留；一次会话包含独立意见，无正文也可提交实际材料 | Composer → service |
| 两个本地想法多选发送 | 同一 submitMany 调用、各想法成为会话；原稿保留可复制 | Ideas → 原 journal |
| partial 或 unknown 后再次发送/切换 | 不重派发已保存对象；保留并核对原始回执 | Composer/Ideas → 原 journal |

验证：根检查中 Composer、Ideas、Page client 均通过，Ideas 19/19；SDK 与合同派生 CLI 经真实 SQLite provider 提交/读取两会话三意见。真实 Chrome Page → HTTP → SQLite 完整链路通过：批量提交、各评论材料、Agent Response 自有材料、逐评论 addressed 和进度、响应正文丢失后刷新仅 lookup 恢复，最终四条 Annotation 无重复。原 Page client 浏览器回归通过，宽 1100 与窄 390 截图已核查（`/tmp/unified-feedback-page-{wide,narrow}.png`）。Workbench、Page service 和目录消费者的边界证据见相应 Task；完整构建和验收见 integration Task。
