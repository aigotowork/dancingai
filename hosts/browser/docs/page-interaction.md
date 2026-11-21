# 页面选择与打开工作台

当前行为由[交互 Task](../../../products/.controller/browser-review-experience/tasks/interactions.md)和[体验模型](../.docs/review-experience.md)绑定。

本轮修复与实际证据见 [反馈闭环 Browser Task](../../../products/.controller/dancingai-feedback-loop/tasks/browser.md)。此前移动时退出的真实失败已定位到 React capture 刷新窗口的 `association-invalidated`：Client 点查询等待已调度 capture 结束，再核对原 connection；不重连、不自动重放、不沿用旧索引。单个 hover 几何不可用会清边界并提示，仍可继续点选；Document、目标或读取权限撤回仍结束。

点击“选择组件”后，移动指针显示真实 Runtime 组件边框，点击把组件交给侧栏。页面顶部提示只在选择期间出现，“取消（Esc）”可操作；退出后业务按钮恢复原行为。选择最多持续 60 秒，页面离开、目标／项目／Runtime 更换、Worker 清理或侧栏销毁会撤回原选择。Worker 消失时页面自身的期限仍释放输入拦截。

主动点选先取得 Runtime 的 `bounded-interaction-control` 租约（`ttlMs: 60000`），与页内 Review/Pick 互斥。已被另一工具占有时明确要求先取消另一工具，工具 UI 本身不被点选拦截。Runtime 以本地期限回收租约，即使 Worker 消失也不需刷新才能再次控制；旧 Runtime 缺能力明确要求更新，不能降级为无限租约。重复原 mutation 不延长期限。

“显示组件”是独立的只读概览：读取 Runtime inventory 前 30 项，绘制当前视口内可用边界。未观测、离屏、缺几何与截断均明确显示；重叠标签合并为首名与数量，展开列表读取完整名称。“在侧栏浏览组件树”结束概览并进入公共树 reader，按分支有界读取其余已观测组件（每次最多 50 项）。它不声称遍历所有 DOM 或一次展示完整项目。概览事件穿透，业务输入仍可用；滚动/布局改变撤回旧几何后重读，Escape/60 秒/原 Document 撤回结束。

侧栏顶栏的当前位置来自已选原 tab 的 Chrome URL/title 观察，SPA 导航随 `tabs.onUpdated` 更新，不继续显示首次目录快照的旧 route。延迟的初始读取不能盖过较新的事件；原范围更换时撤掉监听。此观察只用于显示，不选择前台 tab、不授予 Runtime 权限，也不改已保存评论的原始位置。

公共 `@dancingai/overlay-agent` 负责 hover、点击和 Escape；公共 Protocol `get_component_at_point` 与 Client `component-at-point` 能力负责点坐标到挂载身份的只读映射。Browser 不读取 Fiber、不把 DOM 标记当组件。每次查询重新获得原精确 Document 证明；最终选择重新读取规范 ComponentSummary。没有此能力的旧 Runtime 给出更新开发 Runtime／刷新页面的说明，不产生假选择。

```text
侧栏 start(original CommandRef)
  → Worker 原 Document 证明 + Runtime 能力
  → Content 有期限选择层（暂隐保存标记）
  → 原 sender / Document / generation / pickId + 新证明
  → Runtime 公共点查询、几何和规范 summary
  → 侧栏 selected(original ref, canonical component)
取消 / Escape / 过期 / 切换 → 清除选择层、恢复标记
```

保存标记仍由原 marker owner 保留，选择期间只暂停 UI／轮询；退出时恢复当前标记读取。点选不保存 Issue、不执行组件操作、不重发未知写入。

`common/page-interaction.ts` 是 UI 端口，提供 `synchronize/start/overview/cancel/subscribe/getSnapshot/dispose`；真实源接收和发送分别位于 Worker `page-picker.ts`、Content `page-picker.ts`，由原宿主接线。旧 DOM-only Review mode 的启用被明确拒绝。

多项目本机连接由 composition root 传入 Workbench origin，打开 `/#/projects/<projectId>/inspection?session=<runtime>&component=<id>&view=components`；保存 Issue 保留原 `issue` 参数与列表视图。Workbench 独立核对当前项目／实例／Runtime，等待初始树读取后用原组件 reader 应用一次链接选择。独立 Console 保留 `/devtools?dai-*`，认证模式仍明确拒绝不具备授权的本机导航。链接是读取意图，不转移 Document 或变更权限。

源码集成需要更新 Protocol、Client 与 Workbench 构建输出；认证 Server 的只读权限分类也已更新。最终示例进程、扩展候选产物和真实 Chrome 验收由 integration Task 持有。

## Source-backed exploration

Inspect now combines the finite picker with the shared Overlay component overview. The Worker admits only the original Document/grant and calls `get_component_exploration`; it no longer labels an alphabetical 30-result search as the page inventory. Hover requests one bounded read after 300ms and never invokes operations or creates feedback. Independent overview keeps normal page input. The sidepanel tree retains roots and expanded branches, reads direct children lazily, and continues original generation-bound pages. Selection and tree expansion are independent; changing Worker/Runtime admission withdraws both.
