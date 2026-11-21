# Native Review navigation

Read the [parent host](../AGENTS.md), [canonical session contract](../experience/contracts.ts) and [navigation Task](../../../../../products/.controller/editor-review-experience/tasks/navigation.md).

`createReviewNavigation` is the private app composition entry. It owns one TreeView, native entry commands and UI context keys; `model.ts` only projects borrowed snapshots. Keep file/process/query authority in ReviewSession. Stable row IDs use scope plus address, while automatic refresh never calls reveal or focuses an editor. All-project reads require explicit expansion or a command and retain actual coverage/counts.

The actual [extension manifest](../../../extension/package.json) owns container, welcome, menu and command contributions; settings and Comments command handlers belong to their factories. Help is bundled in [getting-started.md](../../../extension/getting-started.md) and opened only explicitly. Do not add dependencies, webviews, polling or startup data access.
