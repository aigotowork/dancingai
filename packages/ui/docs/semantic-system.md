# 语义化呈现体系

公共消费入口是 `@dancingai/ui`，样式入口为 `@dancingai/ui/styles.css` 或显式 `installStyles(root)`。所有共享值由 [tokens.css](../src/styles/tokens.css) 拥有；生成器派生 CSS、React/DOM 安装串与 Studio host 投影。页面不得另建同义主题。

## 值、角色和布局

值沿“基础值 → 语义角色 → 组件角色 → 消费者”解析。`font-body/control/meta/caption` 分别用于正文、控件、辅助信息、紧凑注释；`font-tooltip` 引用 caption，默认 11px。Preview 多行资料使用 meta，默认 12px；不得把资料预览和动作短提示混为同一内容角色。字级、行距、字重独立，组件通过具体职责选择。

共享间距角色表达阅读节奏。`button-padding-*`、`input-padding-*`、`notice-*`、`dialog-*`、`tree-*` 等组件角色表达可覆盖边界。默认值的 px/ms 单位保留在 token 定义中。Workbench 变体由同一组件和 `workbench-*` 视觉角色保留认可原型的外观，Studio 变体服务有界检查面板。主题、变体、密度是独立轴，切换不重建子树。

仅属于一个任务的列宽、图示和响应式几何留在业务模块的具名定义：Workbench `presentation/geometry.css`，Page `v2/layouts/metrics.ts`。页面消费名称表达对象和用途，禁止 `--wb-12` 这类纯数字 API。`0`、比例、SVG 资产路径、领域数量和运行测量不机械升格为全局 token。媒体查询不能读取 CSS 变量，断点保留在所属布局的原生查询；有生命周期的切换读取共享 px token。

## 组件家族

| 任务 | 公共能力 | 调用方保留 |
| --- | --- | --- |
| 页面/对象身份 | PageHeading、ObjectHeader、Panel、Fact、StatusIndicator、SearchField、RelationLink | 对象名称、图标、状态事实、动作 |
| 局部动作 | Button、IconButton、IconLink | 准入、异步效果和确认；链接保留 href/download |
| 短提示/资料预览 | Tooltip、Preview | 可见关键说明；Preview 内容只含非交互事实 |
| 交互浮层/动作菜单 | Popover `role=dialog/menu` | 原触发 ref、内容、业务动作；复用 DOM binder |
| 模态和自适应披露 | Dialog、ResponsiveDisclosure | open/关闭意图、对象、草稿 |
| 阅读 | ReaderSurface、CodeBlock、MediaFrame、MediaReader、ImagePreview、DetailDisclosure、ValueSummaryList | 原字节、序列化、采集、取消、复制、下载 |
| 字段与组合 slots | Field、FieldGroup/FieldFrame/FieldLabel/FieldDescription/FieldMessage、Separator、Spinner | 控件 id、验证和表单状态；自定义组合保留可访问关联 |
| 状态 | Notice、Empty、Skeleton、AsyncResult | pending/error/partial/unknown 的真实含义及恢复命令 |
| 集合队列 | QueueItem（meta/title/description/footer）、ChoiceGroup filters（count） | 过滤、计数、选择、导航和滚动区域；responsive显式启用Surface窄屏紧凑项 |
| 小型选择模式 | ChoiceGroup、NumberStepper、TreeRow | 单选值、深度范围、父子关系和高亮租约 |

`ChoiceGroup` 是单选侧面，用 radiogroup/radio 与方向键/Home/End；Tab 只进入选中项，禁用项被跳过。Tabs 用于完整 tab/panel 组合，保持已有手动激活策略。TreeRow 是带层级缩进的原生选择按钮，不宣称完整 ARIA tree 键盘合同。NumberStepper 接有限 min/max/step；无限深度是业务语义，由 StudioDepthControl 额外提供并记住最近有限值。

`ResponsiveDisclosure` 保持同一个 Dialog 和内容，宽空间作为 region，窄空间作为 native modal。默认测量自身容器，viewport 模式只用于视口拥有的 shell；`breakpoint` 为 px token 名。关闭和 Escape 请求调用方更新 open，返回仍连接的触发器。默认宽空间始终显示；`expanded` 可明确控制宽空间收纳。Workbench 使用 `--hui-product-evidence-breakpoint` 1270px，保留原型行为。应用仍拥有页面滚动和正文/编辑器 slots。

`FieldFrame` 的 responsive 方向以最近 `FieldGroup` 的命名容器为依据：480px 起并列，否则纵向；没有分组容器时保持纵向。

`Popover` 通过 `triggerRef` 借用同根真实元素，默认非受控点击切换；显式 open 则接收外部状态。`active=false` 撤销原生绑定并隐藏面板，同时保留内容身份。原地 native top layer 保留 Surface/ShadowRoot 主题，不挂 body。Escape、焦点返回、碰撞与监听清理由既有 DOM binder 统一管理。Tooltip/Preview 同样选择最近 Surface、Dialog 或声明的浮层边界。

`MediaReader` 的 toolbar、滚动媒体 body 和 footer 只拥有空间。错误/空/重试由调用方显式供给，不能据缺图推断采集成功。DetailDisclosure 在首次打开时挂载详情、关闭后卸载，返回原触发器；它不转换值，运行时 `$type` 标记与 JSON 序列化仍归原数据能力。

## 状态与兼容

空态仅用于已确认的空数据；失败、缺能力、未配置、部分完成和结果未知分别呈现原事实。Notice 默认不直播，由调用者明确 role；AsyncResult 的已有 polite status 合同不变。短暂成功用 TransientNotice，关键错误和未知结果持续显示，不自动重发。

Feedback 的 `design-system/ui/*` 保留原公开 names、variant、size、compound slots 与 asChild，但适配到同一 UI 实现/样式。旧 default/outline/ghost/destructive 映射 primary/secondary/quiet/danger，不维护第二份 Tailwind 控件几何。旧 tokens.css 将 Tailwind 名称映射到 `.hui-root`，使用时必须放入 Surface；ReviewWorkspaceFrame 自带此边界。新消费直接使用共享入口。

## 发现与验证

现有 UIUX [控件](../../../uiux/systems/product/controls.design.md)、[布局](../../../uiux/systems/product/layout.design.md)与主题资源保留单一目录，演示导入正式 exports。没有额外组件清单或复制实现。

根目录运行 `node scripts/check-design-system.mjs` 检查维护范围内的语义引用、直接尺寸、变量自引用、重复实现和兼容边界；它不代替设计判断。`node packages/ui/test/semantic-system.mjs` 用真实 Chrome 检查 closed ShadowRoot 中的键盘选择、步进边界、主题/密度、宽窄 reader/滚动连续性、Popover、Preview 和详情焦点返回。Tooltip 的专门触屏回归仍由 `test/tooltip.mjs` 覆盖。Page 测试 mock 的只是 native top layer 适配，真实浏览器负责该合同。

## 公共组合示例

简单字段优先使用 Field 的 render props，它自动建立 label/hint/error 的关联。需要兼容或复杂组合时使用 compound slots，并由调用方明确提供 id。

```tsx
import {Surface, FieldGroup, FieldFrame, FieldLabel, FieldDescription, Input} from '@dancingai/ui';
import '@dancingai/ui/styles.css';

<Surface variant="workbench" theme="light" density="compact">
  <FieldGroup>
    <FieldFrame orientation="responsive">
      <FieldLabel htmlFor="material-name">材料名称</FieldLabel>
      <div className="hui-field-content">
        <Input id="material-name" aria-describedby="material-hint" value={name} onChange={event => setName(event.target.value)}/>
        <FieldDescription id="material-hint">名称随原材料保存。</FieldDescription>
      </div>
    </FieldFrame>
  </FieldGroup>
</Surface>
```

NoticeSurface/NoticeTitle/NoticeDescription 和 EmptySurface/EmptyTitle 是相同基础组件的 compound slots，用于旧公开入口和需要独立内容结构的组合。新业务优先使用 Notice/Empty 的 title、actions 等具名 props。真实类型统一从 `@dancingai/ui` 导入，业务不复制 primitive CSS。

反馈集合组合使用 `ChoiceGroup variant="filters"`，在choices中提供count；这仍是单选过滤，不是tab/panel。队列行使用 `QueueItem` 的meta、description、footer非交互槽，`responsive`在Surface窄屏下显示紧凑标题。详情使用 `ObjectHeader variant="subject"` 的eyebrow、menu、metadata、actions；主操作不与长标题竞争宽度。可运行例子见UIUX controls scene，设计取舍见[控件设计](../../../uiux/systems/product/controls.design.md#从反馈原型提炼的集合与对象结构)。
