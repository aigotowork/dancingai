# SDK 服务与共享编辑器检查

从仓库根目录运行：

```sh
pnpm exec vitest run --config packages/page/test/service-feedback/vitest.config.ts
pnpm exec tsc -p packages/page/test/service-feedback/tsconfig.json --pretty false
node packages/page/test/service-feedback/attachment-browser.mjs
```

当前迁移检查通过显式 source aliases 消费原生 API 合同和共享 Composer/Ideas 源码；其余依赖使用根 workspace 安装。检查不写共享 dist，也不要求先运行根 build。

| 场景 | 入口 | 预期 |
| --- | --- | --- |
| 发现服务 | `../local-location.test.ts`，5 项 | 默认路径有界；401、403、不兼容、多个实例分别保持真实状态 |
| SDK 接入 | `../local-service.test.ts`，9 项 | 配置自动连接；明确目标；撤权保留正文；断开真正撤回 HTTP；重连核对原请求，不重发 |
| 请求恢复 | `../service-feedback.test.ts` | 原件只在提交时上传，未确认的上传与已发送批次各自核对，旧请求不重放 |
| 会话适配 | `../service-feedback-adapter.test.ts` | 多评论独立关联，最终只发送资源引用，核对必须对应完整收据 |
| Runtime 编辑器 | `../service-feedback-composer.test.tsx`，6 项 | 原共享编辑器保留各目标草稿；成功后新建或修改正文可再次提交；相同内容不重复发送 |

SDK 不再有自己的连接卡片、设置面板或服务专属 DOM 容器。`service.spaceId`
指定多空间目标；`autoConnect:false` 仅发现。默认和 `refreshService()` 都只做一次
发现及准入，发送始终由用户点击共享编辑器的主操作触发。

上一条请求得到确定结果后，下一次显式提交先结束它的请求记录，再创建新请求。
正在发送、部分保存或结果未知的记录不能被跳过。每个新请求均使用 submitFeedback 批量合同，一个想法对应一个会话。新版在 IndexedDB 保留原稿、上传阶段和最终批次。上传结果丢失时核对原附件，再显式继续；批次结果丢失时只核对，不重发。旧远程记录不迁移，原本地草稿仍可编辑或导出。

[真实浏览器旅程](../experience/README.md)覆盖在线发送、管理后台回读、离线保存和重连；
单元测试不替代截图审阅、发布产物或 Browser 注入界面的验收。
