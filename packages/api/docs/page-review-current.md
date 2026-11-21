# 保留观察继续反馈与原操作只读核对

新反馈从 `@dancingai/api/page-review/current` 进入。`openRetainedFeedbackClient({origin})` 获取明确绑定的 Inspection reader，`prepare({retainedSessionId,issueId,expectedRevision})` 返回原 archive 的确切 UTF-8 文本、digest、身份与专业材料缺口。读取不触发采集，也不创建 Feedback Project 或当前 Document 授权。

宿主另行用 `openLocalFeedbackClient` 发现并明确选择保存目录，把该 client 和材料传给 `createRetainedContinuation({client,material,content,author?,retain})`。用户同意原缺口后调用一次 `execute(acceptGaps)`。该组合先 import 原 archive Resource，再创建以此 Resource 为目标且关联材料的 Annotation。每次效果前等待 `retain` 保存完整原 archive 文本/digest、scope/request IDs 和已知步骤；partial、unknown 与本地保存失败分别保留，返回后仅 `inspect()`，没有 resume/retry。取消等待、丢回复或改选目录不产生重放权限。宿主防止恢复后的未知原意图再次创建新 continuation。

Node 入口 `@dancingai/api/page-review/current/node` 的 `createRetainedFeedbackBinding({reader,catalog?,authorityId,projectId,instanceId,origin})` 借原 Inspection reader/catalog，由显式 specialist host 组合进同一 listener。组合者借同一 Inspection authority 注入 reader/catalog，并在 drain 后释放。统一产品默认由共同 hosted service 启动；根包不再导出默认 local factory。HTTP 路由 `/api/v1/retained-feedback/{session,prepare,sessions,issues,trace,screenshot,reference-image}` 只允许同源；extension root grant 不放开这些路由。

`client.sessions({limit?,cursor?}, signal?)`、`issues({retainedSessionId,limit?,cursor?,status?,severity?,componentId?}, signal?)` 返回原 Inspection canonical `ok/not-found/unavailable` 结果。分页默认25、上限100，保留 cursor/truncated、原项目和 session；目录是当前保留数据视图，非固定快照。`trace({retainedSessionId,issueId,expectedRevision?}, signal?)` 返回原 snapshot/content/digest，原 revision 不符为 `conflict`；未知/缺失不触发重新采集。client 与binding分别核对 canonical内容、范围、版本和原UTF-8 archive SHA。`prepare`仍要求确切修订，用于之后的明确继续反馈。

`screenshot` 和 `referenceImage` 接受 `{retainedSessionId,issueId,expectedRevision,referenceId}` 与可选 AbortSignal，只按需读原图。列表/trace只有元数据，不内嵌图片bytes；canonical `found/conflict/not-found/unavailable` 保留。session的可选 `catalog/screenshots/referenceImages` 表示宿主装配能力；未注入catalog或可选图片reader时相应方法返回 `not-configured`，已知Issue的trace/prepare仍可用。取消等待不撤销已取得的材料，也不授予写权限。host换代须重新打开client；HTTP拒绝通过 `RetainedReadingError.status` 与领域缺项区分。

旧 Browser 恢复使用同一 Node 入口的 `createBrowserRecoveryBinding`，portable client 为 `@dancingai/api/page-review/legacy-recovery`。host 显式提供 `extensionOrigins` 和 `{source:{sourceId,label,profileId,target},reader}` 列表；target 是原 backend/dataDir/projectId/full Actor，reader 来自明确原 provider 的闭合副本。完整身份是匹配条件，真正读权来自 host 配置。该 binding 放在 `browserRecovery` factory，提供 session/bind/receipt/read/evidence 五个有限 POST；不存在 execute、createProject 或重放。普通 root/client、其他 extension、另一 Actor 或 host generation 均不能借此替换原来源。

原 page-review journal 使用 `@dancingai/page-review/current/node` 的 `openPageReviewHistory({directory,target,limits,receipts})`。directory 是显式闭合副本，target.dataDir 保持原值；limits 指定 maxEntries/maxBytes/maxDatabaseBytes，receipts 借独立 FeedbackHistoryReader。其 list/inspect/observe/close 只读 Capture 的公共 history reader。`createPageReviewHistoryBinding({history,...scope})` 提供同源 `/api/v1/page-review-history/{session,list,inspect,observe}`，`openPageReviewHistoryClient` 消费。原 delivery 与副本 provider 观察分开，缺 key/凭据/一致副本时如实不可用。组合者在 HTTP drain 后关闭 reader；绑定不夺取借用 provider 寿命。

声明源为 `src/page-review/reading-contract.ts`、`current/catalogue-contract.ts` 与各领域 canonical declarations。`node scripts/generate-page-review-current.mjs` 生成 `protocol/page-review-current{,-schema}.json` 和 browser validators；`--check` 验证一致。目录读取请求使用生成验证器，canonical结果通过协议公开guards和 `current/catalogue-validation.ts` 校验；OpenAPI的 `x-canonical-type` 指向原领域类型，不另造trace结构。有限 JSON/body/并发预算与原 listener 的 Origin、stop/drain/dispose 保持一致。

新实际消费证据归 [A6 Task](../../../products/.controller/inspection-feedback-experience/tasks/browser-retirement.md)：真实离线 Inspection 原归档→HTTP→current 文件/原字节、丢回复与checkpoint失败、真实 Browser IDB→独立历史副本、原 journal/hash 不变。原[page-review](page-review.md)文档解释历史命令与资料，不作为新工作入口。
