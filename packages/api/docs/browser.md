# 当前 Browser 接入

[Browser v2 工作区](../../browser/README.md)默认连接统一 Feedback/Context 服务。用户在设置中明确选择服务地址与已准入空间，通过公开 `/feedback`、`/context` Client 读写正文、讨论、附件和原 Context。浏览器安全的共同调用接口是 [`@dancingai/api/sdk`](sdk.md)；宿主连接、凭据保存和未知请求恢复以 [Browser 服务合同](../../browser/docs/feedback-service.md)为准。API 启动与存储装配见[共同服务](../hosted/README.md)。

服务访问使用精确 HTTPS 或 loopback HTTP origin；浏览器来源须由服务明确允许。Feedback/Context bearer、原生 Inspection 项目凭据与当前 Chrome Document 证明分别承担各自准入。服务或空间连接成功不授予原生票据、Runtime 操作或页面采集权限。导航、Document 更换、断开与 Worker 重启后的重新准入由 Browser 宿主负责。

独立文件创作使用 [`/local-feedback`](local-feedback.md) 的原保存根、目录和 Document grant，具体交互见[文件原生 Browser 反馈](../../browser/docs/file-feedback.md)。根 handle 与 host generation 是临时授权；服务重启或切根后重新绑定。未知写入保留原输入与请求，只核对原结果，不自动重发。

## 原截图、参考图与历史目录

[Browser 图片与分页适配器](../../browser/src/comments/AGENTS.md)的调用类型直接来自 `@dancingai/api/page-review/current`。适配器接收已经准入的 Client，本身不连接服务、不选择 provider，也不表示当前产品自动挂载了独立 reader。

确有原 Inspection reader 的 specialist host 可用 `/page-review/current/node` 的 `createRetainedFeedbackBinding({reader,catalog?,authorityId,projectId,instanceId,origin})` 组合到同一 listener。reader/catalog 由宿主明确选择，保留原 authority、project 和资源身份；宿主排空读取后再关闭借用的 provider。已获同源读取权限的调用方用 `openRetainedFeedbackClient({origin})` 打开该 reader。

| Client 操作 | 原选择与结果 |
| --- | --- |
| `sessions({limit?,cursor?})` | 有界原会话目录，保留分页与覆盖缺口 |
| `issues({retainedSessionId,...})` | 原会话的 Issue 摘要，可显式传分页和过滤条件 |
| `trace({retainedSessionId,issueId,expectedRevision?})` | 原归档与确切身份；指定修订不符时返回 conflict |
| `screenshot(selection)` / `referenceImage(selection)` | selection 必须含原 `retainedSessionId`、`issueId`、`expectedRevision`、`referenceId`；按需读原图 |

这些 `/api/v1/retained-feedback/*` 路由只允许同源读取。配置扩展 Origin 或取得文件根 grant 不会为它们开放跨域访问；原生项目凭据也不能替代该 reader 的宿主准入。每次读取核对原 host instance、项目、会话与修订；host 换代后重新打开 Client。

session 的 `catalog`、`screenshots`、`referenceImages` 表示实际注入能力；缺少可选 reader 时返回 `not-configured`。`not-found`、`unavailable`、`conflict` 和 HTTP 拒绝保持区别。列表和 trace 不内嵌图片 bytes，图片读取不重新采集或替换证据，也不创建新的写授权。需要把原材料用于新反馈时，另行选择保存目录和写入 grant，见[保留观察继续反馈](page-review-current.md)。

独立原资料恢复的 provider 与准入同样见[原操作只读核对](page-review-current.md)；当前 Browser 构建是否安装该入口以[宿主说明](../../browser/README.md)为准。旧 Project writer 的固定发行行为与验收从[原 Task](../../../products/.controller/browser-product-usability/tasks/project-comments.md)及其证据读取，不作为当前 API 使用步骤。
