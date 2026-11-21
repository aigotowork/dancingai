---
schema: task
status: completed
agent: kanoza
description: 全部消费者、数据迁移路径、构建生成和端到端验收。
---

贡献于[交付](../unified-feedback.delivery.md)。整合领域/API/Inspection/产品工作，更新 manifest/build/根模型与发现入口；完成根构建、生成一致性、定向跨层及浏览器验证。保留用户运行数据，记录真实支持和材料限制；不把兼容投影或单测通过表述为全迁移完成。

当前进度：已将 inspection-contracts 对 Feedback 的依赖与构建顺序显式化，并更新 lockfile。最终主包/默认 Workbench、local Workbench、Reading Room、嵌入样本已成功构建；合同投影生成及 `--check` 一致性通过（Page 当前 156 方法）。构建中暴露的 JsonValue 边界和 local read/list 声明可移植性已在各自 owning adapter 修复，未通过类型断言绕过。

消费者证据：公开 dist 稳定后，先前因并行构建缺产物而未加载的 Page service 两套测试补验 22/22。真实 Chrome → Page Notes/Ideas → HTTP → 临时 SQLite 已通过多会话/独立评论材料、Response 自有资源、addressed 进度，以及丢失响应后的刷新 lookup；仅两次业务提交，最后四条 Annotation。Chrome 对连接重置可能透明重试同一请求，原生 journal 复用原回执；验收采用截断 JSON 明确进入 unknown，恢复只读原请求。宽/窄屏截图已核查，并修正单条原请求重复恢复区。原 Page client 浏览器回归也通过；旧 picker fixture 已按原生 `{active,kind}` 事件修正，不改变产品拾取行为。

集成覆盖：根构建、生成一致性、核心 check 纳入新 native/provider/HTTP/Notes/Ideas 测试；SDK/原生合同派生 CLI 实际 SQLite 会话提交/读取；隔离浏览器使用真实临时 Feedback 服务跑 Page 批量链路；Workbench 宽/窄屏与恢复路径由 scoped 浏览器提供证据。运行数据、用户实例和部署不在写入范围。

最终执行：

- 主图 `node scripts/build.mjs --development` 成功；最后 Page 界面修正用 `node scripts/build.mjs page` 补建，当前 Workbench 从同一公开产物构建到 `/tmp/unified-feedback-final-assets` 后同步到原 API owned assets。其构建同时检查 `workbench/tsconfig.current.json`。
- `node scripts/build-workbench.mjs`、Reading Room Vite build、Inspection service build 均成功。`pnpm build:hosts` 五宿主成功；最后 Page 修正后重建受影响 browser/feedback-native，日志 `/tmp/unified-feedback-hosts-final.log`。
- `pnpm generate` 及最终 `pnpm generate -- --check` 通过；日志 `/tmp/unified-feedback-generation-final.log`，精确合同由原声明生成。
- `pnpm check` 通过：168/168 Node + 5 files/34 Vitest，日志 `/tmp/unified-feedback-root-check-final.log`。新增 native、portable/local HTTP、SDK/CLI 与 Notes/Ideas 已纳入根维护检查。第一次 root 发现的 CLI fixture 错用 URI 作为存储目标、React DOM setup/事件冒泡和旧控件文字均已按真实合同修正；没有放宽业务校验。
- 新真实服务浏览器验收通过（`/tmp/unified-feedback-browser-final.log` 中对应独立场景）；原 client 浏览器在修正过时事件 fixture 后单独通过（`/tmp/unified-feedback-client-browser-final.log`）。两者均为临时 HTTP 服务和独立浏览器，无用户 profile/数据库写入。
- 各域额外 scoped 证据见 domain/API/Inspection/Page service/local-files/Workbench Task。Local owner 的历史 API suite 27/29 中，已删除 feedback-cli 路径和旧 WS403 两个历史 fixture 未修；不属于根当前检查，也未表述为全仓历史 suite 全通过。

迁移结果：已有独立 Annotation、固定分享和历史回执保留原身份；Inspection 旧文件/SQLite 行无写入读取、下次成功写入 canonical，新旧行并存由 owning adapter 支持。未运行用户数据改写或实例部署。partial/unknown 原效果核对可用，安全自动续写、跨记录事务及跨进程 CAS 不是当前保证；模型和用户文档已说明。
