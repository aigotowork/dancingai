# R05 快捷评论截图选择与原请求恢复

2026-10-05，`dai-browser-zome` 实施。[Task](../../../../products/.controller/dancingai-improvements/tasks/browser-evidence.md)拥有范围与完成状态；[维护场景](../../test/review-evidence-browser.mjs)覆盖真实 Chrome MV3、临时多项目 API 中的专用项目、真实 React/Vite Runtime 与隔离 Profile。当前代码默认不截图，显式请求时按原组件计划保存；截图结果与历史原图归档分开展示。

## 实际场景

| 用户结果 | 实际证据 | 判断与边界 |
| --- | --- | --- |
| 默认评论不采截图 | [最终运行](run-5-final/result.json)、[默认计划](run-5-final/01-default-plan.json)、[保存结果](run-5-final/02-default-saved.json) | plan 为 not-requested，真实 Issue 同状态，Provider 调用为 0 |
| 明确请求或撤回截图 | [明确计划](run-5-final/03-explicit-plan.json)、[保存与原字节](run-5-final/04-captured-saved.json)、[原 PNG](run-5-final/provider-1.png) | plan 请求/撤回都不取图；再次选择后真实 CDP 截取原组件，规范 `get_issue_screenshot` 重读字节的 SHA-256、尺寸与 Provider 输出一致 |
| Provider 在计划后拒绝 | [拒绝结果](run-5-final/06-denied.json) | 测试 Provider 在实际 Chrome 中受控返回 permission-denied；保存的 Issue 显示缺口，原 ready 计划仍可阅读。这不证明操作系统实际撤回了 Chrome 权限 |
| 保存已成功但 Panel 回复丢失 | [未知原请求](run-5-final/07-unknown.json)、[恢复](run-5-final/08-recovered.json)、[冻结 UI](run-5-final/07-unknown-evidence.png) | 真实 Worker commit 后受控丢 Panel 回复；保留选择、截图意图、mutation 与原计划；仅 private submission 读取原 receipt，create/capture 次数不增加 |
| Document 替换 | [草稿与原计划](run-5-final/09-document-replaced.json)、[界面](run-5-final/09-document-replaced-evidence.png) | 真实 reload 撤销原 admission，草稿不迁移，截图选项和保存禁用；未向新 Document create |
| 页面未安装截图 Provider | [无 Provider 运行](run-4-absent/result.json)、[计划](run-4-absent/03-provider-absent-plan.json)、[保存](run-4-absent/04-provider-absent-saved.json) | 真正省略 screenshotProviderEntry；显式请求仍被保留，plan 与 Issue 都显示 provider-not-registered，无 bitmap |

人工查看了默认/明确计划、保存、拒绝、unknown、Document 替换截图及原组件 PNG。360px 窄栏无横向溢出，原请求恢复和复制按钮可见；长证据说明可滚动阅读。每个 checkpoint JSON 保留 DOM/控件状态、相关真实输入/结果与同名 PNG；最终结果保留实际请求/回复和独立字节核对。截图中的评论 marker 属当时页面渲染；此 Provider 不保证排除工具 UI。

## 实现与使用

`common/workflow-contracts.ts` 的 create 与 submission 使用原 `CreateReviewIssueParams`。submission 只读原 Worker 的项目/session/mutation/完整参数收据，不向 Runtime 创建。Worker 没有收据或参数不一致时仍是 unknown。原 Document 或 Worker admission 丢失后不重新绑定该草稿，不把未知变成可重试。

公共计划使用 `GetReviewIssueCapturePlanParams.includeScreenshot?: boolean`（zino 的 [Task](../../../../products/.controller/dancingai-improvements/tasks/runtime-correctness.md)）；省略/false 是 not-requested，true 是 requested。计划是可用性观察，保存时才实际采集，既不冻结 PNG，也不声称计划后权限不会变化。

Browser 的源码候选需要先构建 Protocol、Client 及其已有依赖，再构建 Browser。维护 driver 要求 `BROWSER_R05_EVIDENCE` 为新的空目录，`BROWSER_R05_ARTIFACT` 为默认 MV3 候选；默认候选目录 `apps/browser/dist-r05`。`BROWSER_R05_PROVIDER=absent` 选择无 Provider 场景。支持模式使用 Vite 的公共 `screenshotProviderEntry` 配置 application-owned legacy Provider，通过独立测试 CDP 对原 fixture 页面采集 PNG；不是默认扩展自动注册的 native Provider、V1 host-authoritative manifest 验收或已安装用户 Profile 测试。

历史原图永久留存没有实现。UI 直接说明未归档，不建立不存在的目的地。dame #124069 已确认这是本轮范围边界；邻线 image-capture/image-feedback 仍另有 owner 与计划，不能作为本轮能力证据。

## 输入、检查与清理

[输入记录](inputs.json)记录独立 stage 的精确源摘要、Node 24.21.0 与检查结果；[构建记录](build.log)保留候选产物。Protocol、Client 公共构建，Browser typecheck 和 79 个 focused tests 通过。测试覆盖截图 boolean guard、未知原请求、缺失/参数变化 receipt 无 create、现有 Worker/Panel 生命周期。既有依赖只读借用；本次不安装依赖、不写共享 dist。

`run-5-final` 是最终支持模式验收并保留实际 driver。`run-4-absent` 验证同一产品候选的无 Provider 模式；后来只给 driver 增加自身输入保留和额外截图，不改变产品代码。`run-3` 是完整早期通过；`run-1` 因 driver 把 `references[]` 误读为单数 reference 失败，`run-2` 因字节核对误用 JSON-RPC envelope 超时失败，均保留原结果而不记作通过。

每次实际运行的 finally 关闭自己的 Chrome Profile、Vite、API/providers 并删除临时业务数据；结果中的 cleanup 给出原目录。独立编译 stage 和失败准备目录的最终释放见 [清理记录](cleanup.json)。原 examples、既有服务、固定发行与固定 evidence 未改。
