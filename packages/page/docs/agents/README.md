# 用 DancingAI 探索和操作页面

面向能执行 Playwright 或页面 JavaScript 的 Agent。先发现能力，再确定对象身份、读取结构与描述，按业务合同操作，最后重新观察效果。在 `page.evaluate` 内使用客户端和原生对象，在外部保留有界 JSON 观察结果。

| 要完成的任务 | 先读 |
| --- | --- |
| 发现对象来源和关系、用 describe 理解真实对象、直接执行 JS 并沿返回对象继续探索 | [全局 Inspection 门面](../../../../docs/guides/global-inspection.md)，入口 `window.dancingai.inspection` |
| 使用 JSON 合同读取页面、调用已有 React operation、采集图片或保存 Notes | [Page 对象句柄](object-handles.md)，入口 `window.dancingai.page` |

原生对象使用 `dancingai.inspection.objects`；Page JSON 使用 `dancingai.page.objects`。两套句柄不可互换。第三方 provider 可独立注册并被 Inspection 发现，不代表已自动接入 Page JSON、旧 UI 或 Notes。

本目录是 Page JSON 的详细使用入口，项目统一发现入口为 [docs/llms.txt](../../../../docs/llms.txt)：

- [统一对象句柄和能力使用](object-handles.md)：DOM、React、Canvas、状态来源和资源的统一发现、句柄、读取、采集与操作路由。
- [用全局 Inspection 门面探索页面对象](../../../../docs/guides/global-inspection.md)：统一来源发现、原生对象句柄、`describe`、对象关系探索、适配器注册及 Agent 的边界。
- [采集图片到想法与反馈](capturing-images.md)：HTML、React与四库Canvas独立图片、实际范围、原Notes保存及字节读取。
- [探索页面结构和定位目标](exploring-pages.md)：客户端接入、能力发现、HTML/React 结构、分页、同名组件与 Playwright。
- [读取状态和布局关系](state-and-layout.md)：已接入状态来源、版本、几何证据及冻结为 Notes。
- [调用组件公开方法](component-operations.md)：应用如何提供方法，agent 如何发现参数、调用、核对结果与 trace。
- [浏览器自动化、生命周期与恢复](automation-and-recovery.md)：浏览器输入、CSS 预览、导航/重连、未知结果和 Notes 保存。
- [用 curl 读取、处理和回复已发送的反馈](../../../../docs/guides/feedback-workflow.md)：从页面反馈交接到 HTTP，读取会话和独立 Annotation、下载截图/文件/Context、附材料回复、提交处理报告、审查和核对原请求。
- [客户端完整机制](../client.md)、[完整生成方法表](../../schema/page-capabilities.md)、[机器参数与结果 schema](../../schema/page-capabilities.json)。

Page 的 HTML/CSS/Notes 可在无服务页面使用。Page 的源码、具名 Hook、具名全局状态来源、布局关系和组件 operation 需要当前宿主提供相应插桩 Runtime；`runtime.local` 是独立的本地只读 React 观察入口。检查 Page describe 的 availability 和实际结果。Inspection 通过已注册来源提供对象能力，原生访问不受旧 operation 名称白名单限制，但需要真实公开对象和业务调用依据。客户端不会替 Agent 安装 Runtime 或推导业务方法的参数与权限。

Page 复现验证使用根 `pnpm verify:page-agent`（真实服务、WebSocket、插桩应用和 Chrome）；Inspection 使用独立公共包/脚本验证。各自命令、证据和范围见 [Agent 验收说明](verification.md)。前期仅凭 Page 文档和公开客户端完成任务的过程见 [独立探索记录](exploration-report.md)，不把它当作新增原生门面的独立验收。
