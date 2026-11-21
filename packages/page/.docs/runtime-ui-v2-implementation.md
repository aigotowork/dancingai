# 页内 Runtime UI v2：功能拆解与实现

依据 [UI demo](runtime-ui-design-x.tsx) 与[功能说明](runtime-ui-design-y.md)实现。信息架构以说明稿为准：当前对象常驻，围绕它进入反馈、对象详情、检查、回看；视觉沿用 demo 的蓝色渐变工具条、浅蓝对象卡片、紧凑控件和证据卡片。

源码默认使用 v2。新代码位于 `src/v2/`；`mountInspectionPage(bridge, {...options, uiVersion: 'v1'})` 保留原展示组合，供已有消费者按原范围继续验证。`uiVersion` 不改变 Runtime 身份或业务权限。正式 examples 的当前 v1 选择属于另一条已接受交付，不能视作本 v2 已采用。

## 职责与数据流

```mermaid
flowchart TD
  C[Client：原 Document / 交互租约] --> H[应用 mount：专属连接和清理]
  H --> P[page-control：选择 / 草稿 / 提交状态机]
  H --> S[v2 session：原页面范围与能力]
  P --> W[v2 workspace：对象与任务编排]
  S --> W
  W --> F[反馈：证据计划 / 实际回执]
  W --> I[调查：状态 / 视觉 / 操作 / 结构]
  W --> A[检查：显式审计 / 原发现转反馈]
  W --> R[回看：历史 / 原图片 / 解决与重开]
  W --> Ctx[直接上下文：原 preview / 文本复制 / 单独附图]
  I --> B[公开 Workspace / Protocol 能力]
  A --> B
  R --> B
```

| 责任 | 实现 | 关键约束 |
| --- | --- | --- |
| 页面宿主 | `src/index.ts` | 原 Client 提供 bridge/closeHost；只移除自己创建的 DOM、连接和观察器 |
| 展示挂载 | `v2/root.tsx` | closed shadow、原 React peers、只建立自己的订阅；不安装第二个 Runtime |
| 任务编排 | `v2/workspace.tsx` | 对象、任务、收起、透视、键盘、停靠；已打开任务保留挂载以保存未知操作与 A/B 观察 |
| 当前读取范围 | `v2/session.ts` | 原 session/epoch/专属连接关联；等待期间替换即拒绝旧结果；索引启动时有限重读 |
| 当前对象 | `v2/objects.tsx`、`object-context.tsx` | 搜索筛选与游标；父级、子级、同名与最近；提交前核对对象，历史对象不能直接成为当前对象 |
| 组件布局 | `v2/component-layout.ts` | 显式开关才创建概览；通过原 scope 的 get_component_exploration 读取；拾取、范围撤销和卸载清除，不接管业务点击 |
| 草稿与偏好 | `v2/draft-storage.ts`、`preferences.ts`、`settings.tsx` | 文本存 sessionStorage，显示设置存 localStorage；存储失败可见；不保存凭证或图片字节，不恢复旧目标权限 |
| 人工反馈 | `v2/feedback.tsx` | page-control 为唯一提交者；参考图用公开编辑器；计划与回执分开；部分证据失败不否定已保存 |
| 对象详情 | `v2/investigation/` | 有界状态和相关 Store；视觉与来源；A/B；公开操作策略、确认与事后证据；分页结构 |
| 自动检查 | `investigation/checks*` | 用户显式触发；发现留在原审计；确认后调用 canonical promotion，保留原来源 |
| 保存记录 | `v2/history/` | 原 Issue、scope、时间和图片；只复制已加载内容；解决/重开使用当前 revision，未知不重放 |
| 外观 | `v2/styles.ts`、`icons.tsx` | shadow 内样式与本地 SVG；44px 控件、减少动态效果、窄屏底部抽屉 |

### 与 page-control 的兼容扩展

`startReview(mode?)` 支持 component / region / component-or-region；`selectComponent(id)` 验证实际组件且不申请拾取租约；`refreshCapturePlan()` 只读计划；`restoreDraft()` 只恢复文字字段；`cancelSubmissionWait()` 冻结未知结果并忽略迟到回复；`reconnect()` 只重建原 bridge 的连接准备。快照增加当前 selection、完整 component、capabilities 与 capturePlan。旧无参数调用和 Inspect 的 `componentId` 语义保留。

## 用户路径如何落地

1. 打开后可直接对整页写反馈；也可点选、框选或按名称搜索组件。对象头提供实际源码线索、同名实例和树导航。拾取期间业务点击被原交互租约拦截，Esc 退出。
2. 类别、正文与截图选择留在原控制器；切换任务、收起及原连接中断保留草稿。刷新恢复文本后需重新确认对象。无法确认组件仍存在时保留正文并禁用提交。
3. 证据计划按八条通道展示 requested/readiness/reason，仅截图有开关；提交后显示实际每项 captured/partial/缺失。参考图为用户提供，与现场截图分开保存和读取。
4. 已保存回执可打开原记录、复制交接或开始新草稿。超时、断线、取消等待均不等于失败；未知结果只读核对，不提供创建重放。
5. 状态/视觉读取由用户触发。操作复用公开 Workspace 的参数与风险策略；未知操作保留原尝试。检查发现经确认才转成反馈单，不伪造成无来源的人工反馈。
6. 回看保留原历史事实，截图按需读取，处理决定使用预期 revision；冲突重新读取，未知不重试。重新定位会再次验证当前组件；跨刷新找不到原实例时说明原因。
7. 未保存草稿可直接复制给 Agent；明确采集保留原 preview 事实、时间与覆盖，断线仍可复制文字。图片下载后单独附加，剪贴板拒绝时手工选择全文。录制功能已移除。
8. S/F 在业务输入区不触发；Ctrl/Cmd+Enter 提交；Esc 逐层退出；对象内 Alt+方向键导航。显示设置保留，拖动和高度可用键盘调整。

### 拾取与组件布局分离（后续调整）

“指 / 改选对象”只高亮鼠标下的实际组件；Client 不再随 Inspect 开启全页概览，也不再等待 300ms 或把命中的对象映射到概览筛选后的祖先。链路为 `elementFromPoint → 已有 React/DOM association → 当前组件根节点 getBoundingClientRect → 独立 fixed 高亮层`。高亮层不接收指针，不给业务元素套 div 或改 outline，因此不会改变 flex/grid 布局；Fragment 多根由同一组件的多个框表示。CSS 负责画框，组件身份仍由 Runtime 提供。

工具条的“布局”是独立查看开关，默认显示全部已读取节点（含小节点），可再过滤为业务/布局节点。概览按当前视口展示，显示节点、可测范围、边界数量和截断说明；“全部已读取”不代表页面所有组件都已测量。最多 1000 个节点、200 次组件几何读取、200 个绘制边界，后代合并外框用于理解布局，不改变精确截图或组件选择的范围。概览摘要仍可延迟 300ms 读取状态/事件，不影响普通拾取。

开始拾取或定位单个对象前先同步移除概览；Esc、关闭开关、session 变化和宿主卸载清除观察器/计时器，并作废迟到结果。关闭状态没有概览 DOM、监听器或 inventory 请求。真实验证与复现见[后续调整证据](../.controller/runtime-ui-v2/selection-layout-evidence/README.md)。

## 设计稿与实际合同的差异

- 未知创建不能因沿用 mutation ID 就当作安全重试。原 Runtime 去重缓存有生命周期，缺少只读原提交查询接口；当前提供核对列表与明确新草稿。
- 已卸载组件不能以“历史对象”作为新的实时 component target；可保留文字并改选或转为整页。
- 审计转反馈直接使用原 finding 的正式 promotion 确认流程，随后打开保存记录。普通草稿接口无法携带等价的审计来源。
- 服务端列表按当前 session 读取；跨刷新完整历史、同名同时高亮等限制及具体缺口见[独立问题文档](runtime-ui-v2-gaps.md)。

## 验证与复现

在 `apps/inspection-page` 运行 `./node_modules/.bin/tsc --noEmit` 和针对 `test/v2-*.test.*` / `test/context*.test.*` 的 Vitest。真实浏览器入口为 `test/v2-browser.mjs`：临时业务 fixture + Vite + 原 Runtime + local binding + Chrome；结束移除临时 fixture 并关闭浏览器和服务。

并发公共构建由原交付 owner 保管；本任务使用 `tsup src/index.ts src/screenshot-provider.ts --format esm --dts --out-dir dist-v2-vonu --clean`，浏览器 fixture 明确导入该独有目录。正式普通构建仍使用 package 的 `build`。运行证据和截图见[本任务 evidence](../.controller/runtime-ui-v2/evidence/README.md)。
