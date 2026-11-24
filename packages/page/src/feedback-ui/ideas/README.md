# 草稿工作区

公共入口 `@dancingai/inspection-page/feedback-ui/ideas` 组合原 ContextComposer 和唯一“反馈记录”入口，记录层用“草稿 / 已发送”页签区分本地编辑与服务记录。原 `Idea` / `IdeaLibrary`、公开函数及存储key保留兼容名称，不再作为独立产品概念。Page 的 React 宿主和 Browser 的 DOM 宿主共用此实现；不另建第二套正文、引用、附件或提交逻辑。

```ts
import {mountIdeasWorkspace, createIdeaStore} from '@dancingai/inspection-page/feedback-ui/ideas';

const workspace = mountIdeasWorkspace({
  document,
  persistence: originalDraftPersistence,
  ideas: createIdeaStore(hostStorage),
  onBrowse: openOriginalInspection,
  copyText: hostClipboard,
});
await workspace.ready;
// Existing session owners can keep using the ContextComposer interface.
workspace.addLocalCapture(originalCapture);
// Host teardown flushes current edits before releasing presentation.
workspace.dispose();
```

宿主提供 `IdeaStorage.read/write`；跨上下文写入需提供 `exclusive`，或由一个 Worker 统一串行。事务存储可提供 `IdeaTransactionStorage.transact(decide)`：在同一原子事务中同步调用 decision，执行其可选 write，仅提交后 resolve；校验和 CAS 仍由原 `createIdeaStore` 执行。内存预览可使用 `createMemoryIdeaStore()`。组件不创建网络 Client，不从页面寻找其它 origin 的存储，也不为主体预览获取真实服务权限。

## 数据与组件

```text
IdeaLibrary(version, revision)
└─ ideas[]
   ├─ id, tags[], source?(url, title), createdAt, updatedAt
   └─ content: PromptDraft(title?, body, references[], resources?, images?, nextId, revision)
```

本地条目是反馈会话草稿，每份可含多条评论及各自材料；创建时不要求标题、标签、定位或服务连接。列表标题优先使用显式标题，其次使用正文首行。

| 组件 | 职责 |
| --- | --- |
| 工作区布局 | heading / navigation / list / quick / editor / footer / status 具名区域与浮动呈现 |
| 列表工具栏 | 草稿搜索、本站/全部与标签筛选；已发送使用当前宿主服务空间 |
| 草稿行 | 标题、摘要、标签、材料数、来源与单条复制 |
| 写作页 | 默认直接打开原编辑器，普通 Enter 换行；新建保留此前条目 |
| `IdeaMetadata` / `IdeaTagEditor` / `IdeaSource` | 可选局部展开：预设/已有自由标签选择、自定义输入、移除；每条最多 20 个。预设不是全局目录；移除只影响当前草稿 |
| ContextComposer | 原正文、标题、材料、定位、复制预览、JSON 导出及服务提交恢复 |
| 宿主 footer | 始终保留连接和原请求恢复入口，切换条目不会卸载它 |

`@dancingai/ui` 的 `variant="studio"` 同时支持 DOM 和 React；两者都从同一份 token CSS 生成。工作区通过 DOM 挂载接口供宿主复用；写作与元数据呈现使用 React JSX。标题在左、标签和来源图标在右侧同行，标签和来源通过局部展开操作。

## 交互与保存

- 首次空库在一次写入中兼容读入原单稿，保留原 key；读取失败不创建替代库。旧稿没有创建来源时保留为空，不用当前网页冒充原来源；必要时首次打开全部视图展示它。
- 每条草稿有独立内容修订和材料编号。新建不清空其它条目；切换和返回先 flush 原编辑器及标签写入。
- 本站按 hostname 精确匹配，忽略协议和端口，不合并子域。创建来源或显式材料关联本站即可进入本站列表。打开、编辑、复制外站草稿不改来源。
- 全部只表示当前存储／身份／服务空间范围内的全部。Page IndexedDB 仍限 origin；Browser 的 Chrome storage 可跨网站。
- 记录覆盖层保留同一个原编辑器及当前正文、引用、标签，背景暂时 inert；关闭返回入口焦点。Escape沿用共享组件的分层规则，先关闭已打开的按钮提示，再关闭记录。草稿列表使用原flush与未知提交守卫；已发送只读不flush、不切换当前草稿，取消/关闭拒绝晚到响应。
- 保存采用库 revision CAS。冲突、配额或未确认写入保留当前编辑内容；允许复制和导出。明确舍弃未保存修改后才加载权威库。
- 关闭／销毁会继续排完已经发起的本地保存。dispose 期间未完成的初始读取会立即把 ready 结算为 false。
- 从编辑器发起的 Inspection 绑定原条目。内部采集／保留未结束时不能切换；从旧条目打开的浏览器采集结果不会进入新条目。
- 复制使用当前条目的最新本地内容，附标签和原来源，再复用既有 AI 文本格式化；不依赖保存、服务提交或网络。剪贴板失败提供手动复制文本。
- 服务操作继续使用宿主原 journal。未知结果阻止切换和自动重发；`canSwitch` 可叠加宿主约束。已成功内容在同一工作区内切走再打开不会重复派发。

工作区标题栏拥有唯一新建和记录入口，嵌入 Composer 使用 `newDraftControl: 'host'`、`historyControl: 'host'`。已发送复用同一 `SentFeedbackReader`，宿主借用 `CompositionHistory`；服务正文提供原管理深链以查看回复/处理，不创建另一份历史存储。无连接时明确提示连接后查看，服务读失败可重读。

嵌入 Studio 时由外层 `ToolPanel` 拥有唯一“反馈”标题栏，反馈面板默认提供标题借用；实际 `ContextComposerPanel` 通过 `useToolPanelHeading` 将原新建/记录按钮交给同一标题栏，并隐藏内部标题。专注/关闭保留在同一行。独立 Ideas 挂载保留自身标题，不依据 DOM/CSS 猜测宿主。

原 ContextComposer 的默认词汇、单稿入口和旧持久化合同继续可用。集合通过 `noun`、`palette`、`metadata`、`formatText`、`onNewDraft`、`onReloadDraft` 组合它；不把集合数据写回旧单稿 key。

## 验证入口

当前定向验证：`node --test packages/page/src/feedback-ui/ideas/ideas.test.mjs packages/page/src/feedback-ui/context-composer/composer.test.mjs packages/page/test/message-history.test.mjs`；实际组件窄屏场景为 `node packages/page/test/experience/studio-responsive.browser.mjs`。以下旧路径为历史验收记录： `apps/inspection-page/test/ideas-browser.mjs` 和 `apps/browser/test/ideas-browser.mjs`：前者使用原 HTML Inspection、IndexedDB 事务和可选兼容 Web Locks；`apps/inspection-page/test/ideas-storage-browser.mjs` 独立覆盖无 Web Locks 时的实际事务提交/中止、两页 CAS、旧库字节保留及变化拒绝，后者使用原 Worker sender 校验及 Chrome storage，并打开两个不同域名。

场景依据：冷启动读取原库或纳入旧稿 → 原 owner 接纳采集 → 写作页显示原引用 → flush 后切查看页或关闭 → 重开/重载按原 ID 读回。两页竞争时只允许一个同 revision 写入提交；败方继续持有正文、引用和复制入口。事务 abort/存储不可用/格式损坏不创建替代库；旧库变化不自动合并。对应原生入口和 DOM 场景覆盖这些预期，实际执行与目标采用结果归 [当前修复 Task](../../../../../.controller/inspection-panel-repair/tasks/feedback.md)。测试仅操作临时浏览器 context 和测试页面。

Page 首次读取时用当前校验在一个 IndexedDB 事务内接受同源、同草稿范围的旧库，或在没有旧库条目时接收旧单稿；接收保留原 revision，不写回或清除 localStorage。旧版随后写入或删除时，「反馈记录 → 草稿」提示分歧，并提供分别下载旧草稿和当前草稿库的操作。首次打开时，若旧单稿与已有旧库或未登记单稿基准的 IndexedDB 库中的所有条目都不同，两份内容均保留并可分别下载，等待核对。存储损坏或不可用时继续保留原件；还能读取的旧草稿可以单独下载。下载不会读取连接设置。

运行 [草稿恢复 Chrome 场景](../../../test/ideas-storage-browser.mjs)：`node --test packages/page/test/ideas-storage-browser.mjs`。使用临时浏览器 context 测首次接收、两页 CAS、旧版并行写入、损坏和中止，以及 390px 页面内两个下载的实际字节。


## 就地意见

`presentation: 'inline'` 将集合工具收在显式记录入口，原正文与冻结材料保持不变。`setPresentation` 只改变呈现；`showLibrary()` 经原安全 flush／未知结果守卫后显示原集合，不新建条目。“添加”由集合串行保存当前草稿并准备下一条，成功后关闭并通知宿主；保存未确认或未知提交时保留原编辑器。宿主可继续借用原 picker。标准呈现保持原有入口。

## 发送后的草稿

单条由原 Composer 消费已确认成功的冻结内容；批量由集合在原成功回执后，使用同一CAS事务仅清空仍与发送版本完全相同的内容。服务失败、partial/unknown、本地冲突或后续修改均保留；批量unknown在同一挂载核对成功后也消费对应版本。刷新后没有可靠本地ID映射的旧批量原稿不猜测删除。未关联可靠回执的旧条目继续作为草稿可读；接收后，新建、关闭、刷新均不重复导入或删除旧原件。已发送以服务权威记录为准。
