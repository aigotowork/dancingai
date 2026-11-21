> 2026-10-30 当前范围更新：本文录制/Journey 部分保留为原调查依据，相关 Page 功能和 mount 合同已移除。当前直接上下文路径见 [页面体验](inspection-feedback-experience.md)，不需要保存或 CLI。

# 页内 Runtime UI v2：问题定位与仍需补齐的合同

本文件对应[本次实现](runtime-ui-v2-implementation.md)，更新到 2026-10-06。它区分已经修复的实现问题、底层合同缺口和明确的范围限制；不把按钮存在当作能力闭环。此前的[源码调查](runtime-ui-capability-gaps.md)保留原调查时点，参考图等后续进展以这里的实际验证为准。

## 已定位并修复

| 问题 | 确切原因 | 修正与验证 |
| --- | --- | --- |
| 重选对象清掉正文或恢复后没有可用草稿 | page-control 原任务重置把目标生命周期与用户输入绑在一起 | 目标重置保留 scratch；新增 restoreDraft/selectComponent；原控制器 19 项针对性测试及 27 项既有测试 |
| 取消等待后可能把迟到回复当作新结果 | 等待状态与创建效果需要不同代际 | cancelSubmissionWait 保留冻结未知输入，作废等待代际；不撤销服务端、不重放创建 |
| 真实反馈的上下文总被判为“不是当前反馈单” | history 传给 isGetReviewContextResult 的是带 url/route 的 Issue scope；该 guard 的关联输入只允许 projectId/sessionId | 显式投影窄 scope，保留原历史 URL；加入失败前可复现的回归，真实 Chrome 回看已读上下文 |
| 搜索关闭后出现残留搜索节点 | 搜索区和任务区作为兄弟元素复用了同一个 scope.key | 分别采用 picker/task key；浏览器验证关闭搜索及控制台重复 key 检查 |
| 输入或计划更新让任务跳回反馈 | controller 每次快照复制 selection 对象；界面比较了引用而非 selectionId | 使用稳定 selectionId 检测真正重选；任务切换/输入/检查后继续写反馈实证 |
| closed shadow 内输入 s/f 会误触快捷键 | Document listener 看到的是 shadow host，composedPath 隐去了真实输入框 | 从自有 root 读取 activeElement；真实浏览器逐字输入 sf 验证业务表单和工具表单均不触发 |
| 普通状态刷新可能忘记未知操作 | 强制 session 刷新产生新 scope，子任务的原尝试状态随之丢失 | 同一有效 scope 只重读索引，保持 task lifetime；真实换代才撤销范围 |
| 页面刷新保留旧组件会误当成当前对象 | 存储目标只是一段历史描述，不能恢复当前会话资格 | sessionStorage 仅保存 scratch 与旧目标标签；新页面明确确认对象，提交前重读当前 component |
| 选择时全页高亮、响应慢且边界没显示全 | Client setInspectMode 自动开启探索 inventory，强制 hoverDelayMs=300，并通过过滤后的边界重映射命中；原概览还过滤小节点且最多画 100 个 | 已移除拾取与探索的耦合及延迟；v2 提供独立布局开关，默认全部已读节点并画最多 200 个，明确截断。实证见 selection-layout Task |
| 鼠标移入工具面板仍残留上一悬停框 | 工具目标过滤直接 return，没有撤销尚未完成的 hover lookup | pointermove 进入工具时清除 hover 并作废原查找；交互回归与真实浏览器验证 |

## 尚未被 UI 重构解决的缺口

### G03：创建结果未知时没有原 mutation 的只读回执查询

断点位于 `protocol/src/issue/queries.ts` 与 `page-control/src/controller.ts#checkSubmission`。当前查询只返回有界列表；IssueSummary 不带创建 mutation，不能可靠判断某条是不是刚才的创建。原创建的去重缓存不是无限有效的只读查询服务。

当前行为：保存冻结文本、明确未知、读列表核对；不展示“再次提交原请求”，不把条目数当作成功回执。用户核对后可以明确开始另一条草稿。

补齐条件：Protocol/Core/Server 提供关联原 scope + mutation 的无副作用 receipt 查询，并覆盖响应丢失、服务重启、缓存过期和同文多次提交。详见旧调查 G03。

### V2-01：回看列表按当前 session，跨刷新不能直接列完同一路由历史

`get_issues` 的参数只有 componentId/status/severity/cursor/limit；实时调用绑定当前 session，URL/route 不是独立查询权。刷新后 old session 与当前 session 不能用同一个 ID 代替。

当前行为：列表明确称当前页面会话；刷新前未知输入继续保留，但当前列表不足以确认原 session 的创建。可由已有外部导航进入宿主历史阅读；没有导航时不拼地址。

补齐条件：宿主给页内历史读取单独提供已准入的 retained catalog/reader，与当前 Runtime authority 分开。不能靠客户端按 URL 搜索后直接认领另一 session。

### V2-02：同名实例可分页读取和逐个定位，缺少一次同时高亮多个对象的公开 overlay 合同

`protocol/src/component/overlay.ts#HighlightComponentParams` 只接收一个 componentId；`overlay-agent/src/model/overlay-agent.ts#highlightComponent` 保存单个 pinnedComponentId，下一次会替换前一个。多个调用并行不会得到“同时高亮全部”。

当前行为：对象头显示实际已读同名数量（截断时不宣称总数），支持选择实例、树导航、最近对象与单对象定位；不伪造一组 DOM 覆盖层绕过 Runtime。

补齐条件：Overlay/Protocol 设计有界集合、颜色/标签、更新和清除生命周期，明确多个工具的视觉优先级。已有探索 inventory 不等于此集合高亮合同。

### V2-03：Issue 没有结构化 Journey Run 关联字段

`CreateReviewIssueParams` 和 `IssueRecord` 没有 Journey Run reference。PageJourneyOptions 提供的记录权限也不是 Inspection 创建合同的一部分。

当前行为：记录可复制原 run 引用，用户显式放入正文；不会自动关联，也不会把录制结束当成反馈保存。

补齐条件：Inspection/Journey 共同定义可留存、可验证、可导航的关系和跨应用读取权。仅插入一个 URL 不足以建立类型化关联。

### V2-04：宿主署名没有接入页内控制器的正式输入

IssueAnnotation 已有 author，但页内 Controller 当前提交只设置 content/severity，mount options 没有独立评审者身份来源。Journey 的 actor 属于另一条记录合同。

当前行为：新反馈不虚构署名；历史中有 author 时如实显示。补齐需要宿主显式提供评审署名与信任边界，不从浏览器登录页面、localStorage 或录制 actor 猜测。

### G01 / G02：独立全局状态与独立布局关系 RPC 仍不完整

本重构使用 get_component_state 的 relatedGlobalState 和已有视觉 box/style/anomaly/A-B 合同。没有添加任意 Store 浏览器或虚构 get_layout_relations 返回值。断点、责任和关闭条件见原调查 G01/G02。

## 已接通但有范围限制

- **布局覆盖 L01**：精确位置在 `client/src/page/component-exploration.ts#readComponentExploration`：广度遍历最多 1000 节点/200 页，只测前 200 个组件；无直接根节点时只能合并已测后代。它不是按视口分页的测量 API，因此大树中后面的可见组件也可能未测到；UI 明示截断，不能声称完整页面。普通拾取已绕开该路径。完整覆盖需要可取消的按视口/分批几何读取与明确 missing/truncated 原因，不能只去掉 DOM 绘制上限。
- **布局外框 L02**：一个组件或后代的多个 DOM 根在概览中合并成包围盒，空隙也在框内；这用于理解布局，不是元素占用面积。普通拾取保留原多个根框（最多 32），不增加业务 wrapper。现有契约未逐组件返回所有缺失/裁剪原因。
- **参考图 Q01**：此次真实浏览器已验证文件添加 → 原 Issue 创建 → 服务端保留元数据 → 原参考图读取。最多 4 张/每张 2 MiB/总 6 MiB 由公共编辑器和协议共同限制。旧调查中“控制器未接 referenceImages”的时点已过，不再是当前缺口。
- **刷新恢复**：文字、类别、截图选项和未知标记保留在本标签页；参考图字节不写 sessionStorage，刷新明确提示重新添加。标签页存储受阻时显示提示，不声称已经备份。
- **历史重新定位**：当前按原 component ID 重新验证；跨刷新 ID 消失即说明未找到，不根据同名猜中一个新实例。locator 匹配需要另一个明确的候选与确认合同。
- **视觉比较**：是有界几何/样式/异常比较；未得到位图时不声称逐像素比较。没有新增长截图。
- **加载反馈**：主要动作已有局部等待，提交/审计有“取消等待”；所有只读子项尚未统一实现说明稿的“超过三秒提示并取消”交互。取消网络请求也不能替代结果代际校验；后者已实现并测试。
- **移动端**：底部抽屉可调整高度、收起和透视；它仍可能遮住目标。现有遮挡提示按对象 box 提供移位建议，不承诺在任意小屏下同时完整显示对象和全部工具内容。
- **记录**：仅装配宿主连接时启用；本轮验证增加了标题和已确认节点/暂停间隙的控制器测试，未把另一个任务的 Journey HTTP/browser 证据冒充本 v2 录制 UI 的端到端验证。

每项关闭必须有真实协议/宿主或实际消费者的证据。仅改文案、增加入口或通过受控 mock，不足以关闭服务端留存、跨刷新历史和多对象 overlay 的缺口。
