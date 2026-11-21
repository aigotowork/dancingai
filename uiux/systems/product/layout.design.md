# 可连续操作的三栏布局

遵循 [系统方向](product.design.md)。权威 [workbench-layout.tsx](../../../packages/ui/src/patterns/workbench-layout.tsx)，公开 `WorkbenchShell / TaskPage / WorkspaceLayout / SubjectLayout`。

输入是命名slots，不是业务client或万能数据表。Shell由调用方供应nav/header/footer；菜单在窄容器使用同一native Dialog。WorkspaceLayout要求queueLabel/detailLabel，queue直接放QueueItem；中间用SubjectLayout的header/body/editor。高度充足时body独立滚动；主体容器低于500px时header+body共享本地滚动，editor始终固定。窄Shell的TaskPage折叠重复eyebrow/description并收紧标题间距；身份/准入事实应放Shell header或对象头。长标识wrap；纯空槽不伪造占位数据。UIUX empty场景的编辑标记aria-hidden，仅用于布局观察。

证据可选，提供时必须由caller管理evidenceOpen/onEvidenceOpenChange。窄屏自带触发器；reader挂在同一个Dialog中，mode inline/modal切换不remount。关闭请求不代表业务取消，不重试任何操作。Dialog清理只关闭自己并在modal关闭时返回原触发器。场景/集成应覆盖宽窄切换、Escape、draft与同一reader节点、短屏和局部滚动。

宿主高度合同：`WorkbenchShell fit="container"` 填充父级明确的剩余高度；父级应有约束且main区域min-height:0。`fit="viewport"`（兼容默认）独占100dvh，不能与外置连接摘要相加后仍声称在视口内。TaskPage放固定heading和flex剩余content，再放WorkspaceLayout；不在同一个任务里叠加重复scope/filter标题。正式host几何由应用验收，场景几何不替代它。

## 有界工具面板与值摘要

`@dancingai/ui` 的 `ToolPanelLayout` 用于 Inspector、反馈等有固定标题/操作和局部阅读区的工具；全页队列仍用 `WorkspaceLayout`，不拿浮层替代产品导航。源码与精确 props 归 [tool-panel.tsx](../../../packages/ui/src/patterns/tool-panel.tsx)，公共 CSS 归 [tool-panel.css](../../../packages/ui/src/styles/tool-panel.css)。

```tsx
import {Surface, ToolPanelLayout, ValueSummaryList, Button} from '@dancingai/ui';
<Surface variant="studio" density="compact">
  <ToolPanelLayout heading={<header>Inspector</header>}
    actions={<Button>加入上下文</Button>}>
    <ValueSummaryList items={items} onSelect={openOriginalValue}/>
  </ToolPanelLayout>
</Surface>
```

`heading` 必填、`actions` 可选，均由调用者供应实际语义和交互；主体默认独立滚动。已有 tabs/editor 自己拥有阅读滚动时选择 `scroll="nested"`，子内容按 `hui-tool-column / hui-tool-mount / hui-tool-reader` 命名布局组合；这些公共 classes 也供命令式 DOM 使用。挂载层填充可用宽度且可收缩，长数据不能以自身最小内容宽度撑开面板。`hui-tool-actions` 保留操作区且允许必要换行，`hui-tool-tabs` 在自身区域滚动。高度由外层分配，浮层拖动/缩放仍由原宿主负责。

`ValueSummaryList` 接收已格式化的 `name / summary / actionLabel / kind`，完整值与详情效果留给调用者。两列均可收缩；`variant="compact"` 保留紧凑概览对齐，长名称可折行、长值摘要省略，按钮仍可键盘操作。`onSelect(item, trigger)` 传原触发器，以便详情关闭后返回焦点。不得把省略文本当作复制/提交数据。

目录中的“Inspector · 有界工具面板”场景演示空选择/长值、详情、主题与草稿；真实 Page/嵌套 DOM Composer 集成由 [响应式检查](../../../packages/page/test/experience/studio-responsive.browser.mjs)覆盖，使用明确样本且不请求反馈服务。场景/几何检查不是正式服务数据验收。

## 同一阅读器的自适应披露

ResponsiveDisclosure在同一Dialog上切换inline/modal，slots保持挂载。容器测量为默认；视口拥有的Workbench证据栏显式选择viewport和1270px token。MediaReader统一媒体toolbar/body/footer，只有正文滚动。实际消费与准确props见[语义体系](../../../packages/ui/docs/semantic-system.md)及公共源码；continuity场景可操作宽窄披露与草稿。
