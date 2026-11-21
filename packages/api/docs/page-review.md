# 将保留的 Inspection 观察保存为共享反馈

本文保留原 Project 工作流、命令和固定发行资料的历史用法。当前源码已撤销 `@dancingai/api/page-review`、`harness-page-review`、旧 `/api/v1/page-review/*` 路由及相应 writer 构建；下文仅适用于其原固定发行。当前新工作使用[目录反馈继续入口及独立原操作读取](page-review-current.md)，无需旧 Project 初始化；原 journal 只读核对不调用下文 execute/recover。

Workbench 和 `harness-page-review` 连接同一个本地 API，把明确选中的历史 Issue 和新写的反馈正文保存为普通 Annotation，并继续读取其证据、参与 Thread 讨论。两个入口都只访问公共 HTTP；现有 API 继续拥有两个领域的存储。

## 配置入口

使用 [API 配置](usage.md) 的原始项目、完整用户 Actor 和 Inspection 存储。在启用入口前，通过普通 Feedback `registerSource` 命令显式注册 `@dancingai/page-review` 的 `pageReviewSource({sourceId, projectId, authorityId, createdAt})`；源身份与 authorityId 应稳定保存。注册结果必须成功，配置不会自动创建或更换来源。

在 API JSON 配置中增加：

```json
{
  "pageReview": {
    "sourceId": "registered-inspection-source",
    "authorityId": "original-inspection-authority",
    "journalDirectory": "/absolute/page-review-intents"
  }
}
```

该对象可省略，省略时不开放工作流。三个字段均必需。journal 使用独立目录，默认最多 1024 条意图、64 MiB；可设置 `maxEntries`（1..4096）和 `maxBytes`（1..268435456）。达到限制会明确失败，不会自动删除尚需恢复的意图。相对路径遵循 API 配置文件目录。

API 启动后，`GET /api/v1/session` 的 `pageReview.sessionPath` 宣告入口。程序调用使用浏览器安全的 `@dancingai/api/page-review`：`await openPageReviewClient({baseUrl})`，随后调用 `listRetainedSessions/listRetainedIssues` 选择观察，或调用 `prepare/inspect/execute/recover` 审查和恢复。公开 HTTP 定义与生成链在原固定发行的 `protocol/openapi.json`。POST 必须携带当前会话实例和精确 Origin；已配置的浏览器扩展不因此获得此入口权限。

## Workbench 与保留目录

启用上述配置并装载 [Workbench](../../workbench/README.md) 后，从 **观察 → 保留的观察** 选择记录批次和具体 Issue，填写正文、核对归档和缺口、明确确认，再进入普通反馈讨论。未启用时会说明配置状态，并保留当前连接视图。

SDK 的 `listRetainedSessions({limit?, cursor?})` 对应 `POST /api/v1/page-review/sessions`；`listRetainedIssues({retainedSessionId, limit?, cursor?})` 对应 `POST /api/v1/page-review/issues`。每页默认 25、最多 100，返回可继续翻页的 `nextCursor`。目录受当前项目与 Inspection authority 约束，只是当前保留数据视图，不是固定快照或在线页面证明；记录清理后可刷新第一页。Issue 摘要携带真实修订，prepare 会再次检查该修订，不能以新修订悄悄替换用户选择。

## 一次审查

从 Inspection 取得明确保留的 session ID、Issue ID 和当前 Issue revision。先生成并记录一个 UUID，贯穿本次操作；不要从 URL 或当前连接列表推断历史观察身份。将新反馈正文写入 UTF-8 文件，例如 `feedback.txt`。

```sh
node apps/api/dist/page-review/cli.js prepare \
  --origin http://127.0.0.1:6300 \
  --reference 3c89deae-52ce-44b2-bd91-3b1c876af640 \
  --session ORIGINAL_SESSION --issue ORIGINAL_ISSUE --revision 1 \
  --body-file ./feedback.txt --review EXISTING_REVIEW
```

检查返回的 `preview.archiveContent`、正文和每一项 `gaps`。归档是原始 Issue、Timeline 摘要及引用的精确 JSON；不包含无法取得的专业截图或状态载荷。缺失载荷会保留为显式缺口。归档保留旧作者、时间与解决状态，新反馈由当前绑定用户创建；旧 Issue 的 `resolved` 不会变成反馈验收。

确认后，用刚返回的完整 `preview.digest` 执行：

```sh
node apps/api/dist/page-review/cli.js execute \
  --origin http://127.0.0.1:6300 \
  --reference 3c89deae-52ce-44b2-bd91-3b1c876af640 \
  --digest sha256:THE_EXACT_PREVIEW_DIGEST --accept-gaps
```

有缺口时必须显式提供 `--accept-gaps`；无缺口时可省略。`outcome.annotationId` 是普通共享反馈身份。相同观察和内容的重复意图复用原 Annotation；正文、Review、观察修订、归档内容或同意的缺口发生变化时产生冲突，不会静默创建第二条反馈。

## 输入与恢复

| 命令 / 输入 | 默认与约束 |
| --- | --- |
| 无命令、`--help`、任一命令 `--help` | 仅显示帮助，不读文件或访问网络 |
| `--origin URL` | 默认 `HARNESS_PAGE_REVIEW_ORIGIN`；CLI 优先；必须是精确 `http://127.0.0.1:PORT` |
| 每个操作 `--reference UUID` | 必需；没有自动生成或 ENV 默认 |
| `prepare --session ID --issue ID --revision N` | 全部必需；N 为正整数 |
| `prepare --body-file FILE` | 必需；普通 UTF-8 文件，正文最多 64 KiB |
| `prepare --review ID` | 默认省略；选入已有 Review |
| `execute --digest VALUE` | 必需；原 preview 的完整 SHA-256 摘要 |
| `execute --accept-gaps` | 默认 false；仅本次显式确认，不读取 ENV/config |
| `inspect` / `recover` | 只需 origin 与原 reference |

选项可位于命令前后。除 origin 的 ENV 默认外，观察选择、正文、reference 和确认材料均必须明确提供；CLI 不读取配置文件。stdout 输出 JSON，错误写 stderr。退出码：0 表示 prepared/committed/reconciled，2 表示拒绝、未派发或输入错误，3 表示未知、不可用或无效响应。

丢失响应、取消或关闭超时不代表回滚。保留同一 reference：

```sh
node apps/api/dist/page-review/cli.js inspect --origin http://127.0.0.1:6300 --reference ORIGINAL_UUID
node apps/api/dist/page-review/cli.js recover --origin http://127.0.0.1:6300 --reference ORIGINAL_UUID
```

`committed` 表示原始回执通过验证；`reconciled` 表示永久外部关联的完整内容指纹一致，可确认 Annotation 身份，但不声称恢复了原始命令回执。`unknown` 保留原操作等待核对，绝不自动重发。恢复不再读取 Inspection，因此已经归档的 JSON 不会因 Runtime 消失而改变。重启后 CLI 会明确取得新实例；浏览器客户端需重新 `openPageReviewClient`，保持旧 reference。

该入口归档保留观察，不采集当前网页。Workbench 的[交互与恢复模型](../../workbench/.docs/page-review.md)及[真实浏览器验收](../../workbench/.docs/evidence/page-review/README.md)记录已交付的选择、预览、同意和讨论路径。

## Read retained Issue history

The configured local-project session also exposes `POST /api/v1/page-review/trace` through `client.readRetainedTrace({retainedSessionId, issueId, expectedRevision?}, signal?)`. It returns canonical `IssueTrace` with original project/session/Issue/revision and configured authority, using the same retained reader as preparation. It creates no intent/archive/Feedback record and collects no evidence. Absent Issue is `not-found`, revision mismatch is `stale-observation`, unavailable storage is `unavailable`; same-origin and current instance admission remain mandatory. Original Runtime liveness is irrelevant to this deliberately configured local binding. This does not alter legacy current-session RPC or authenticated Console access.

`listRetainedIssues` accepts canonical status/severity/component filters and each existing summary now contains its canonical `record: IssueSummary`. OpenAPI owns HTTP envelopes; `x-canonical-type` references Protocol's public `IssueSummary`/`IssueTrace` types and runtime guards. The generated SDK validates canonical scope/query/revision correlation and page shape in addition to generated envelope validation. Trace references do not imply available context/screenshot bytes. The common Workbench uses these reads in its existing retained catalogue, followed by explicit original workflow preparation when the user chooses to write Feedback.

### Read an original retained screenshot

`openPageReviewClient().readRetainedScreenshot({retainedSessionId, issueId,
expectedRevision, referenceId}, signal?)` calls `POST /api/v1/page-review/screenshot`
under the same current project/instance/Origin admission as retained trace reading.
The expected revision is required; a mismatch returns `stale-observation` (409).
The canonical `GetIssueScreenshotResult` returns `found` with original PNG/WebP
base64, dimensions, capture time and exact project/session/Issue/reference, or
`not-found` / `unavailable`. Base64 is bounded to 262,144 characters (196,608 decoded
bytes); dimensions to 4096 and pixels to 4,194,304. Decode only `found`.

Local FileStorage retains new original images in the same atomic Issue storage
mutation. Reads work after Runtime/API restart and never call a live producer.
Old `captured` references without archived bytes remain `unavailable`; this route
neither captures replacement images nor changes the saved comment or its evidence.

`readRetainedReferenceImage({retainedSessionId, issueId, expectedRevision, referenceId}, signal?)` calls `POST /api/v1/page-review/reference-image` under the same project/instance admission. It returns Protocol `GetIssueReferenceImageResult`; `found.image` holds original user-reference metadata and base64, while conflict/not-found/unavailable remain explicit. This on-demand read does not sample or write. Metadata in list/trace results never embeds these bytes.
