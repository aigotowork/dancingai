# VSCode 使用 HTTP Feedback

VSCode 的独立评论可选本地文件或远程 HTTP。两种实现共用 `@dancingai/feedback/contract` 的原生 `FeedbackClient`，评论查询、正文、资源、回复和状态通过同一个 `ContractReviewClient` 投影给 `ReviewSession`，原生 Comments 和导航不持有另一个服务。默认仍为本地文件。

## 配置和使用

在目标项目的 VSCode Settings 中设置：

```json
{
  "icomment.feedback.provider": "http",
  "icomment.feedback.endpoint": "https://example.com/dancingai/",
  "icomment.feedback.projectId": "my-project"
}
```

服务需要已经挂载原生项目 gateway：`<endpoint>/api/contracts/projects/<projectId>/...`，由服务检查调用者权限。公共 `@dancingai/api/sdk#openRemoteApiClient` 负责传输和原生输入输出校验，连接会先读取 `feedback.info` 确认入口可用。只有便携 `/api/v1/feedback-service/` 接口的服务不能替代这个 gateway；连接失败不会自动切回本地写入。

打开本地源码项目，将评审范围选为与远程项目对应的源码根目录。双方必须采用相同的相对路径，例如本地 `/checkout/app/docs/report.md` 对应远程项目中的 `docs/report.md`；双方绝对目录可以不同。可用现有 `icomment.files.reviewRoot` 显式设置本地范围。HTTP 模式不会把远程 `root`、数据库或记录载体当成本地文件打开，也不会根据目标引用猜测另一个源码根目录。

需要认证时，在命令面板执行 **iComment: 设置 Feedback HTTP 凭据**，输入 Bearer token。凭据按 endpoint 和项目保存在 VSCode SecretStorage 中；留空可删除，取消保持原值。凭据不写入 settings、日志或复制命令。无认证的显式开发服务可以不设置凭据。随后执行现有 **开始阅读与评论**；范围行显示 `HTTP · 项目 ID`。

创建选区、文件、目录或项目意见，保存原 buffer / Git 文字材料，回复以及更新状态的操作入口相同。选区引用保留原始文字，源文件的 dirty buffer 不会因提交评论保存到磁盘。资源关系与字节仍由服务端共同领域负责，回复材料属于 Response 的 `outputs`。

复制 Agent 读取命令时，生成器使用统一 CLI 的原生合同命令，例如：

```sh
# 在 Agent 所在终端配置同一服务认可的凭据；不会从 VSCode 导出 token。
export DANCINGAI_TOKEN='your-token'
dancingai service feedback records read \
  --connection remote \
  --endpoint 'https://example.com/dancingai/' \
  --project 'my-project' \
  --token-env DANCINGAI_TOKEN \
  --input '{"address":"docs/.icomments/comments.yaml#comments/c100"}'
```

`address` 是 provider 返回的完整身份；SQLite 与文件载体都按原字符串传递，不解析为本地路径。远程读取输出为原生 JSON，包括正文、原关系和读取质量。便携的多会话、Agent 处理报告与审查流程见[Feedback curl 工作流](../../../docs/guides/feedback-workflow.md)，其 server / space 身份与这里的 native project 入口分别遵守各自契约。

切回本地文件只需将 `icomment.feedback.provider` 设为 `files`。更换 provider、endpoint、项目、评审范围或已保存凭据会退役原连接；旧草稿仍保留，但不能发送到新目标。在途写入等待原结果，旧读取不能进入新范围；结果未知的写入不自动重发，应先读取原记录核对。切换本身不会复制或迁移服务端/本地资料。

## 能力边界

| 能力 | 本地文件 | HTTP 原生项目 |
| --- | --- | --- |
| 查询、正文、资源、回复、普通状态 | 同一原生契约 | 同一原生契约，服务端逐操作授权 |
| 源码定位 | provider 解析的相对目标 | 相同相对路径映射到显式本地源码范围 |
| 打开记录 | 本地原载体 | 远程正文快照；保存该文档仅导出本地副本 |
| 放置/扫描配置、详细 query input 页 | 本地文件能力 | 服务端维护；插件保留原返回的覆盖范围和诊断 |
| 独立 Node child | 需要 Node `>=24.21.0 <25` | 不启动本地 Feedback child |
| Markdown 文件内评论 | 原 TextDocument / inline 模型 | 仍由原 TextDocument 保存，独立于外部评论 provider |

当前 UI 是逐条意见与回复，尚未提供多 Conversation 批量编辑或 DecisionBasis 的完整 handling 面板。HTTP 不会自动把页面 URL / Inspection Context 转成本地源码定位。两种模式都仍受当前宿主的受信任本地桌面窗口限制；没有新增 Web extension / Remote SSH 承诺。

实现入口：[provider 契约](../src/file-feedback/review-provider.ts)、[共同原生 client 投影](../src/file-feedback/review-client.ts)、[本地实现](../src/file-feedback/local-provider.ts)、[HTTP 实现](../src/file-feedback/http-provider.ts)。交付与实际 VSCode 证据见[兼容性说明](feedback-compatibility.md)。
