# 紧凑页面评审：实际 Browser 证据

2026-09-30，zola 完成 [Interface Task](../../../../products/.controller/browser-review-experience/tasks/interface.md) 的真实 consumer 检查。设计与发现见[体验模型](../review-experience.md)。最终 Admin／Reading Room 和 examples 安装目录仍由 [Integration Task](../../../../products/.controller/browser-review-experience/tasks/integration.md) 验收；本目录不替代那项产品证据。

候选：`apps/browser/dist-local-project`，10 个文件，共 845,485 字节。Node 24.21.0、Chrome 154.0.8037.58。完整源文件、依赖输出与候选 SHA-256 在 [provenance.json](provenance.json)；实际运行加载字节的哈希及结果在 [result.json](result.json)，已逐项与最终候选核对。

维护场景：[review-interface-browser.mjs](../../test/review-interface-browser.mjs)。它创建临时真实 multi-project API、项目数据、React/Vite producer、普通 HTML listener 和独立 Chrome profile；加载整个候选，使用原生扩展 action 和实际侧栏 CDP target。页面拾取用真实指针／键盘；表单操作通过实际 DOM，未替换 Chrome、Worker、Runtime 或保存服务。所有临时数据、listeners、provider、Vite 和 Chrome 均已关闭／删除。

| 实际场景 | 观察及截图 |
| --- | --- |
| 已连接首屏，360×620 | 项目／页面在顶栏；选择按钮 y78.09–118.09，首屏可见且可用；[首屏](connected-360.png) |
| 页面拾取 | 进入真实 picking、页面 Esc 退出、再次 hover/click 选中 `InspectionChild`；业务计数仍为 7；[组件概览](selected-component-360.png) 展示原 `src/App.tsx:24`，不自动采集状态 |
| 编辑与保存 | 原取证计划允许保存，真实 Issue 确认创建；短侧栏[编辑区](comment-editor-360.png)底部可见保存按钮，[结果](comment-saved-360.png)进入原评论 |
| 列表／详情／定位 | [已保存列表](comments-360.png)、[详情](comment-detail-360.png)、返回和刷新实际可用；原组件高亮状态可见，不宣称自动滚动 |
| 设置及另一个任务 | [连接设置](settings-360.png)往返保留详情；[文字评论](text-feedback-360.png)保留原 feature owner |
| 键盘与更窄内容 | Tab 从选择按钮进入刷新并显示[焦点](keyboard-focus-360.png)；[320px 详情](comment-detail-320.png)无横向溢出 |
| 无 Runtime | 实际普通 HTML 页中[选择不可用](no-runtime-320.png)，清楚提供[文字评论入口](ordinary-text-320.png)及已捕获文字 |
| 服务断线 | 停止真实 API 后重新核对，显示[中文恢复说明](service-offline-320.png)，不重发保存；仍可显式进入高级检查工作区 |

检查：Browser typecheck、4 个相关测试文件共 42 例通过，覆盖原目标／晚回复／取消／草稿和新增 picker UI 状态；见 [focused-tests.log](focused-tests.log)、[typecheck.log](typecheck.log)。[构建](build.log)成功；Vite 忽略 Lucide／Radix 的 `use client` 指令提示，不影响此浏览器构建。[真实场景](browser.log)通过，页面错误为空。

实际检查促成了两处行为修正：Source 返回回调只在真正退出来源视图时恢复焦点，避免抢走用户的新目标选择；首次 picker 请求多带字段导致证明超时，由 ravi 修正为原两字段 ContentIdentity。最终截图还验证了中文定位／离线提示及窄栏保存按钮。旧失败截图已移除，原因保留在 Task／模型中。

新增图标仅使用 Lucide React 1.31.0，许可证 [ISC](lucide-LICENSE.txt)。其余依赖与当前 pnpm lock 保持原 owner。没有提交、发布、用户 profile 安装、examples 服务或数据变更。

本场景没有重新建立完整 authenticated 授权会话，也不声称验证系统剪贴板。未知写入和 A→B→A 的原始边界由相关行为测试保留；最终真实双项目切换、完整 Workbench 跳转与用户 Admin 内容由 Integration Task 提供证据。普通文字保存仍消费原服务，本次只验证其入口和真实捕获展示。
