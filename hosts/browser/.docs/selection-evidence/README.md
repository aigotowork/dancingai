# 选中时采集与图片预览

当前 examples 已采用本次 Browser v2、公开 Runtime/Client/Server 和匹配协议的 Workbench 产物。原页面工具继续使用 v2。重新加载 `examples/extensions/browser/dist`，再刷新已有示例页面，即可使用新流程。日常服务已恢复到 5430 / 5432，API 为 6430；独立场景保留 5434 / 6434。

## 已实现

- 组件树选择或页面点选立即采集原状态、布局、时间线，以及组件 / 直接父组件 / 可见页面截图；区域和整页使用对应范围。预览不创建意见。保存携带原 `previewId`，保存原事实、图片字节与采集时间；填写期间改变页面不覆盖它们。「重新采集」才更新现场。
- 已存意见默认读取原截图和参考图。无角色标记的历史截图仍标为原现场截图。图片区可折叠，缩略图高度不超过 180px；详情支持适应窗口、2×、Esc 关闭和焦点返回。
- 非阻塞缺口收进黄色小提示，不再增加勾选步骤。身份/目标等真正阻塞、已发出但未确认的原请求仍保留对应恢复动作，未知保存只查询原回执。

原 SidebarGroupLabel 的「Other」确实是 224×32 截图里的标题文字，不是错误枚举。原截图与两张参考图都在；该组件状态缺失来自既有采集能力。新父组件截图可补充 Settings/Help 上下文。历史记录不伪造事后截图。

预览受 Runtime 原会话与 Document 约束，最多保留五分钟，也可能因有限内存淘汰。过期等明确拒绝后保留正文/参考图，用户可重新采集。图片取实际可见范围；父组件不存在或无法采集时用小提示说明。原页面工具和其他不传 `previewId` 的客户端保持原采集语义。

## 实际验证

| 场景 | 结果 / 证据 |
| --- | --- |
| 双真实示例选中 → 改变现场 → 保存 | [isolated-6/result.json](isolated-6/result.json) 通过。Admin 选 SidebarGroupLabel 后改标题，Reading Room 选 ArticleReader 后修改 React draft；两例都仅一次预览，保存后的 state/visual/timeline 与原预览相同，三图字节与原时间完全一致。 |
| 原图范围 | Admin 组件 224×32、父组件 240×116、页面 1054×905；Reading Room 组件 613×471、父组件 1039×905、页面 1054×905。见两个 `*-preview.json` / `*-retained.json` 及对应图片。 |
| 已存图片与跨入口阅读 | 每例添加两张 120×1800 参考图；保存后五图自动显示，320px 无横向溢出，详情、Esc/焦点返回和折叠通过；同一记录在实际 Workbench 原历史路由打开。见 `isolated-6/*-opinion-images.png`、`*-image-detail.png`、`*-workbench-original-record.png`。 |
| 正式 examples 与原用户记录 | [live-1/result.json](live-1/result.json) 通过。正式双网站及独立场景均为 Runtime v2；最终目录扩展 v2 实际加载。原 SidebarGroupLabel 的一张截图和两张参考图自动解码；1080×3302 长图显示约 180px 高。[原图尺寸](live-1/original-sidebar-images.json)、[实际意见画面](live-1/original-sidebar-opinion.png)。全过程只读原记录。 |
| 完整 v2 功能回归 | [full-v2-1/result.json](full-v2-1/result.json) 通过。实际 MV3 下普通页面反馈、草稿、组件状态、比较、操作、Audit、原保存丢回复后的无重放恢复、解决/重开、区域选择、无 Runtime 历史读取均通过，无页面错误。 |
| Browser 检查 | [449 tests / 56 files](browser-tests.log)、[类型检查](browser-typecheck.log)、[v2 构建](browser-build.log)通过。 |
| 公开能力检查 | Protocol / Core / Client / Server [654 tests](domain-tests.json)通过；类型、NodeNext 声明和 728 导出一致性见[生产者任务](../../.controller/extension-v2/capture-preview-runtime.md)。 |
| 独立图片组件 | 真实 Chrome 长/宽图、窄面板、键盘模态验证见[图片任务](../../.controller/extension-v2/image-detail.md)。 |

`isolated-1` 至 `isolated-5` 保留驱动调试失败：参考图编辑器含缩略/原图两个 img、原生 close 事件需等待焦点返回、注入脚本引号、跨项目需显式完成上一条已保存草稿、复用 Sidepanel 时不得重复包装通信日志。未为绕过驱动而放宽产品权限、尺寸或恢复限制；最终 `isolated-6` 使用最终安装目录完整通过。

## 产物与数据

- 最终 Browser：`examples/extensions/browser/dist`，sourceBuildId `sha256:7c315baa0b9909665272a050459744649cb823dcd89e04712d9c5a467827a0af`。[公开 owner 构建 provenance](browser-package/browser-provenance.json)、[装配核对](assemble.log)。原扩展由 assembler 归档，Editor 原包保留。
- 当前 Server/Workbench：`sha256:6a6bb78377dacd15f6f3d4c6c4503b857a81deb166fd1895c99405c195b18dd5`。[采用记录](adoption.json)。新 Workbench 仅重建协议依赖，未修改其 UI 源码；旧选择与独立场景旧 assets 均保留。原 Workbench 内嵌旧严格 guard，必须重建才能读取新事实/截图元数据。
- 使用原 launcher 排空后备份，[原清单](original-before.json)中的 34 个文件在构建、采用、重启、验收后逐字节不变，见[最终核对](original-final.json)。14 个既有 Inspection Issue 与既有 Feedback 均通过公共 API 核对，见[Issue](retained-after.json) / [Feedback](feedback-after.json)。未重初始化项目。
- 原始构建和数据备份在 ignored `examples/harness/.local/selection-preview-before`。测试拥有的临时项目/Chrome profile 已关闭清理；用户 Chrome profile 未修改。正式服务保持运行，见[最终状态](final-status.log)。用户需在自己的 Chrome 重新加载扩展并刷新页面。

复跑：`EXAMPLES_CANDIDATE=<prepared candidate> EXAMPLES_EVIDENCE=<new directory> node examples/harness/test/selection-preview-browser.mjs` 只写隔离双例；`EXAMPLES_V2_LIVE=1 EXAMPLES_V2_ORIGINAL=1 EXAMPLES_EVIDENCE=<new directory> node examples/harness/test/v2-adoption-browser.mjs` 只读当前正式例子及原 SidebarGroupLabel 意见。
