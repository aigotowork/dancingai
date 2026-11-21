# 共享呈现基础 @dancingai/ui

Inspection / Feedback 共用的普通 React 控件、scoped CSS 和布局模式。领域保留数据、请求、草稿和未知结果；宿主保留 DOM、连接、导航与生命周期；组件管理所属边界内的提示浮层。设计依据见[系统方向](../../../uiux/systems/product/product.design.md)。

## 准备与消费

根 workspace 拥有安装和构建；React/ReactDOM peer 为 `>=18`，准确依赖见 [package.json](../package.json)。不要把 React 打入下游共享库，宿主只保留一份 React。包只提供 ESM。

在仓库根运行：

```sh
node packages/ui/scripts/styles.mjs
pnpm exec tsc -p packages/ui/tsconfig.json --pretty false
node scripts/check-design-system.mjs
node packages/ui/test/semantic-system.mjs
node packages/ui/test/tooltip.mjs
```

样式生成器更新显式拥有的派生产物；全量 root 构建和发行命令见 [维护地图](../../../.docs/maintenance.md)。[现有 UIUX 目录](../../../uiux/README.md)提供组合与主题场景。公共 exports 的准确声明在 [src/index.ts](../src/index.ts)、[dom/index.ts](../src/dom/index.ts)、[styles/install.ts](../src/styles/install.ts)。`dist` 是生成结果，应用通过公开包入口消费。

```tsx
import { Surface, Button, Field, Textarea } from '@dancingai/ui';
import '@dancingai/ui/styles.css';

<Surface theme="light" density="compact">
  <Field label="反馈内容" hint="描述看到的情况" error={error}>
    {control => <Textarea {...control} value={draft} onChange={e => setDraft(e.target.value)} />}
  </Field>
  <Button variant="primary" pending={saving} onClick={save}>
    {saving ? '保存中…' : '保存反馈'}
  </Button>
</Surface>
```

`Surface` 定义局部字体/颜色/主题/密度/尺寸查询边界，没有全局 `body/:root/*` reset。scoped CSS 避免向外污染；任意高优先级宿主 CSS 仍可影响普通 DOM，需强隔离时用 ShadowRoot。`palette="sage"` 提供想法面板的暖白／苔绿色板，React `Surface` 与 DOM `createSurface` 使用同一份 token。默认 palette 为 `default`，仅在显式选择时采用 sage。默认浅色；`theme=dark|system` 与 `density=standard|compact` 只改变属性，不 key/remount 子树。自定义仅在此 Surface 上覆盖 `--hui-*`；嵌套 Surface 显式建立自身默认主题，跨浮层请保持同一个 Surface 祖先。

## ShadowRoot / 样式租约 / 弹层

```tsx
import { installStyles } from '@dancingai/ui/styles';
import { createRoot } from 'react-dom/client';

const shadow = host.attachShadow({ mode: 'closed' });
const lease = installStyles(shadow, { nonce: hostCspNonce });
const mount = host.ownerDocument.createElement('div');
shadow.append(mount);
const root = createRoot(mount);
root.render(<Surface theme={theme}><Feature /></Surface>);
// host teardown: unmount portals / React before releasing styles
root.unmount();
lease.release();
mount.remove();
```

CSS 字符串 `uiStyles` 与 `/styles.css` 从同一个 token + component CSS build 生成，没有手写第二份。`installStyles(Document | ShadowRoot, {nonce?})` 无隐式安装，在同一个 root/同一模块实例内引用计数；`release()` 幂等，最后一次仅删除自己创建的 style。不同 nonce 的同时租约会拒绝。不要在同一 root 同时 CSS import 和 install；闭合 ShadowRoot 由 host 显式传原 handle，不自行查找。撤回连接不等于卸载 UI；宿主按各自领域恢复语义处理。

Dialog 用浏览器 native `showModal()` 的 top layer/inert/focus containment，默认原地渲染，CSS 与继承仍在原 Surface 内。需要 portal 时，`portalTarget` 必须在同一 Surface、同一 Document/ShadowRoot 中，不默认 `document.body`。title 建立可访问名称，Escape/关闭按钮只请求 `onOpenChange(false)`，没有背景点击默认关闭。`returnFocus` 可指定原触发元素，否则记录所在 root 的 activeElement；关闭还原仍连接的原焦点。保持 Dialog 挂载能保留内部输入；跨对象卸载草稿由宿主负责。native Tab 可以进入浏览器自身 UI，但不会进入背景文档控件；不附加自制 focus trap。当前目标 Chrome/现代支持 dialog/container queries 的浏览器；不含 legacy polyfill。

## 组件索引与具名状态

| 组件 | 用途、状态与责任 | 同源示例 |
| --- | --- | --- |
| Surface | light/dark/system；standard/compact；无业务 state | 三种空间全部 |
| Button / IconButton | primary/secondary/quiet/danger；disabled/pending/pressed；pending 保留焦点且拦截激活，调用者提供可理解文字/可访问名 | matrix / 保存中 |
| Field / Input / Textarea / Select | 原生可控或非受控输入；Field render prop 接 id/describedby/invalid，验证由调用者持有 | 空正文校验 / 主题切换保留输入 |
| Badge / Notice | neutral/info/success/warning/danger；调用者提供状态意义。Notice 默认不直播；显式 role/aria-live 才播报 | 目标、连接、资料缺失 |
| Disclosure | 原生 details/summary；open/onToggle 属原生合同 | 原现场 / 预览控制 |
| Empty / Skeleton | 区分空范围说明和载入名称；不自动推断读取结果 | 检查 / matrix |
| Tabs / List / Trigger / Content | Radix roving focus；默认手动激活，Arrow/Home/End 移焦，Enter/Space 切换；Content 保留挂载并隐藏 inactive | 反馈 / 检查草稿保留 |
| Dialog | 受控 modal、焦点返回、可选明确 local portal；无服务效果 | 保存范围 |
| Tooltip / TooltipSurface | Tooltip统一hover/focus/Escape、长按与原主题容器portal；TooltipSurface是兼容已有组合的表面；11px短提示语义 | IconButton默认复用，Inspector/工具栏/圆圈同源 |
| ObjectHeader / CollectionToolbar | 对象、状态、主动作与筛选空间；不创建业务 DTO | 三端共同对象头 |
| ListDetail | 宽空间双栏，Surface <=760px 单栏；两栏保持挂载，host 控制 activePane 与返回焦点 | Workbench |
| EvidenceLayout | 宽空间正文和材料并排，窄空间按正文→材料排列 | 反馈与缺失材料 |
| AsyncResult | idle/pending/success/error/partial/unknown；polite status；不自动 retry 或丢弃原内容 | 预览状态控制 |

Popover通过下述DOM绑定共用。普通React短提示使用`<Tooltip content="短提示"><Button>动作</Button></Tooltip>`；IconButton默认使用Tooltip，`label`保留可访问名称，兼容`title`作为自定义提示文字，`title=""`明确关闭提示。Tooltip接收单个可传ref的原生控件，统一hover/focus/Escape、触屏短按/长按、取消和卸载清理；长按只显示提示，不执行原动作。最近的Surface、Dialog或`data-hui-tooltip-container`持有portal与主题继承，不默认挂body或ShadowRoot根。TooltipSurface保留给明确组合已有Radix的消费者。`--hui-font-tooltip`映射caption语义，其余`--hui-tooltip-*`定义表面、定位(px)、延迟(ms)；权威值在tokens.css。命令式DOM入口维持独立的无React实现，不隐式安装React。普通长说明用Disclosure；不靠title承载关键帮助。

在根工作区构建共享UI后运行`node packages/ui/test/tooltip.mjs`，使用真实Chrome验证公共入口的主题、窄屏、Dialog、closed ShadowRoot、键盘及触屏行为。完整语义与场景约束见[控件设计](../../../uiux/systems/product/controls.design.md)。

[preview/Scenes.tsx](preview/Scenes.tsx) 是 production exports 的普通 React 消费者；[foundation.preview.tsx](preview/foundation.preview.tsx) 可被 Preview 发现或 Story render 导入，独立构建也验证该入口。样本明确不访问后端，注入未知/失败是呈现检查，不能当真实保存验收。真实 consumer 接入与跨宿主证据见 [Foundation Task](../../products/.controller/inspection-feedback-experience/tasks/foundation.md)。

## 命令式 DOM 消费

`@dancingai/ui/dom` 提供与 React 控件同源的 `createSurface`、`createButton`、`createIconButton`、`createTextarea`、`createDisclosure`、`createBadge` 和 `createTabs`；[准确声明](../src/dom/index.ts)。此入口不导入 React 或领域模块，必须显式 `installStyles(root)`，并将控件放在 Surface 中。样式仍由同一 tokens/components.css 生成，不维护 DOM 专属主题。

Button 用原生 disabled，pending 保持焦点但阻止鼠标/键盘激活；通过 `setButtonState` 改 pending。IconButton 接收宿主既有 Lucide 的真实 SVG Node，统一可访问名/隐藏装饰节点。Tabs 接受 items/value/onValueChange，返回 element/list/setValue；Arrow/Home/End 仅移动焦点，Enter/Space 才激活，disabled 跳过，inactive panels 保留DOM且隐藏。setValue 是宿主确认状态，不触发回调。Disclosure 返回 element/summary/content 插槽，不拥有业务动作。

`npm run build` 后 `node test/dom.mjs` 使用真实 Chrome 验证 pending、手动 Tabs、inactive 输入保全、Disclosure、公共字体/尺寸及无 React closure。应用组成场景仍必须独立截图验收。

Disclosure（React 与 DOM）支持 `variant="plain"`，用于已由父区域分组的嵌套详情：无重复边框、summary/content 紧凑间距与常规字重。默认样式不变。消费者通过公开 variant 选择，不能复制边框覆盖主题。

浮动工具通过 `bindFloatingPanelDrag(panel, header, options?)` 共用标题拖动，返回 `{refresh(), dispose()}`。仅标题非交互区域接受主指针；按钮、输入框、链接与可编辑内容保持原操作。适配器只拥有 panel 的 CSS `translate`，保留原有布局/docking；每份绑定独立保留当前视口坐标，不读写草稿或选择。可选 `position` 恢复位置，`onPositionChange` 只在用户完成真实拖动时报告位置。宿主可用 `createPanelPreferences(document, namespace)` 保存经过验证的 `position/open/compact`；同域名路由共用，浏览器原有 origin 隔离及宿主 namespace 保留，存储不可用时回退到当前会话。拖动、窗口 resize 与尺寸变化后保持完整标题可达，隐藏时保留坐标并结束当前手势。宿主布局变化后可显式 `refresh()`（React 在 layout effect 中调用）；销毁时 `dispose()` 释放监听、观察与 pointer capture。原有 CSS transform/translate 不应由另一适配器同时写入。`node test/floating-panel.mjs` 使用真实 Chrome 指针及闭合 ShadowRoot 验证这些行为。

### 锚定弹层与短暂成功提示

`bindAnchoredPopover(trigger, panel, options?)` 返回 `open/close/refresh/dispose`，准确类型见 [anchored-popover.ts](../src/dom/anchored-popover.ts)。两元素须已挂载在同一 Document/root 的 Surface 下。panel 留在原 Surface/ShadowRoot 中，以 native `popover=auto` 进入 top layer，越过树的 overflow 裁切；没有 body portal。placement 为 `bottom-start|bottom-end|top-start|top-end`，默认 `bottom-end`，offset 默认6px；视口不足时翻转/夹紧，scroll/resize 自动重定位。宿主提供内容、可访问名称与 role，默认 dialog；菜单用 `role=menu` 与 `role=menuitem`。

点击切换，ArrowUp/Down 打开并聚焦；menu 支持 Arrow/Home/End。Escape 关闭并返回仍连接的触发元素；native 外点、菜单动作和焦点离开关闭。`onOpenChange` 只报告呈现状态，不授权领域动作。绑定借用 aria-expanded/controls/haspopup、panel popover/id/role/tabindex/hidden 与定位样式，dispose 恢复并释放监听/观察。宿主在真实撤回对象、关闭区域或卸载时 dispose；同一对象更新时保留触发器/panel 的 DOM 连续性。布局改变后可调用 refresh，仅重算已打开弹层的位置，不打开、不重聚焦；改变业务对象不由绑定推断。不要并行给同一触发器实现另一份点击切换或 CSS popup 定位。

`createTransientNotice(anchor, options?)` 返回 `show(message)/clear/dispose`，准确类型见 [transient-notice.ts](../src/dom/transient-notice.ts)。anchor 须在 Surface 中；提示在同一 Surface 内以 manual top layer 呈现，默认 top-end、2000ms、`role=status`/polite，不抢焦点。再次 show 替换文字并重启计时；clear/dispose 可在 anchor 移除后安全调用。只用于短暂成功反馈；错误、未知写入与恢复动作仍由宿主持久呈现。

React 用原 refs/effect 绑定同一实现，panel 保持挂载；例如已有 `triggerRef/panelRef`：

```tsx
import {bindAnchoredPopover, createTransientNotice} from '@dancingai/ui/dom';

useEffect(() => {
  const popover = bindAnchoredPopover(triggerRef.current!, panelRef.current!);
  const notice = createTransientNotice(triggerRef.current!);
  noticeRef.current = notice;
  return () => {popover.dispose(); notice.dispose(); noticeRef.current = null;};
}, []);
// 已有按钮通过 triggerRef 借入；panelRef 所在元素提供 aria-label 和 role。
// 领域动作确认成功后调用 noticeRef.current?.show('已复制')。
```

### 当前面板选择快捷键

`bindPanelShortcut(surface, {isActive, onTrigger})` 返回 `refresh/dispose`，固定 Alt+Shift+C；准确声明见 [panel-shortcut.ts](../src/dom/panel-shortcut.ts)。传实际 Inspection 面板内部 surface，保留其原 root handle；helper 将 active 与最近激活时间反映到最外层既有 Document 可见 Shadow host（普通 DOM 用 surface 本身）的 `data-hui-panel-shortcut-*` 属性。每个外部 host 只绑定一次。`isActive()` 由宿主确认当前 Inspection 可见/可操作，onTrigger 仍需宿主原有 admission，不带业务权限。

宿主在选择按钮旁显示紧凑的 `Alt+Shift+C` 提示，并同步 tooltip/`aria-keyshortcuts`；选择中显示 `Esc`。键盘启动保留原焦点，不移动指针或改变 hover。取消由原 picker/mode 的 Escape 生命周期处理，不由快捷键 helper 新建另一条选择通道。Ctrl+Shift+C 不作为页面别名。

打开/active 变化调用 refresh；active 打开、面板 pointerdown/focusin 更新先后顺序。各份模块实例通过同一 Document 的这些呈现属性选择最近 active 且可见的面板，时间相同时采用后出现的 DOM 元素，不创建跨宿主 broker。隐藏/卸载由调用者 refresh/dispose，并撤下键盘监听；React 用 active 依赖 effect 调 refresh，用 ref 提供最新回调。默认已消费事件、editable composedPath/本面板原 root 焦点、IME/repeat 及 Ctrl/Meta 组合均忽略；只有命中的当前面板 preventDefault/stopImmediatePropagation。其他任意 closed ShadowRoot 内的业务输入无法由外部读到，跨 Document/frame 不参与此比较。

构建公共产物后，`node test/anchored-popover.mjs` 使用真实 Chrome，覆盖闭合 ShadowRoot、底部裁切树的 top-layer 翻转/命中、键盘/外点/移焦关闭、滚动/resize、默认2秒成功提示与移除后清理，以及两份模块副本的面板快捷键排序/内部输入忽略。每次运行保留 `.local/anchored-popover-*/` 语义/几何、截图与结果；失败不覆盖。真实宿主仍由各宿主验收。

## 紧凑 Workbench 组合

认可原型的正式共享实现使用 `Surface variant="workbench" density="compact"` 显式选择，不更改默认消费者。入口仍是 `@dancingai/ui` 和 `@dancingai/ui/styles.css`。新增布局 `WorkbenchShell`、`TaskPage`、`WorkspaceLayout`、`SubjectLayout` 与 `Panel`、`NavigationItem`、`QueueItem`、`StatusIndicator`、`RelationLink`、`SearchField`、`Fact`、`ReplyComposer`；typed props 与所有同名Props由包根导出。

[产品 UIUX 入口](../../../uiux/README.md) 和 [当前设计](../../../uiux/systems/product/product.design.md) 维护方向、源码归属、场景和使用限制。组件只接命名slot/受控输入/意图回调，不导入领域模型/原型夹具/网络client。正式路由与业务消费由Workbench应用拥有。

## Studio 工具布局

Inspector、反馈和CSS检查器使用同一公开 `Surface variant="studio"`（DOM：`createSurface(document,{variant:'studio',density:'compact'})`）。共享 `ToolPanelLayout`、`ValueSummaryList` 的选择、slots、滚动/窄容器/详情合同与示例见 [工具布局](../../../uiux/systems/product/layout.design.md#有界工具面板与值摘要)，token和跨ShadowRoot主题规则见 [Studio主题](../../../uiux/systems/product/theme.design.md#studio-紧凑变体)。值内容、选取、编辑和提交仍归消费者，UI包不获取业务对象。

`hui-tool-column / hui-tool-mount / hui-tool-reader / hui-tool-actions / hui-tool-tabs` 是同源React/DOM布局类。几何由 `src/styles/tokens.css` 统一定义，`src/styles/tool-panel.css` 实现布局约束；`scripts/styles.mjs` 同时生成普通CSS、安装串和 `studioTokens` host投影。普通产品导入公共styles或installStyles即可，不导入UIUX或Page私有样式。

## 语义体系与组件选择

新增组件、变量及兼容迁移遵循[语义化呈现体系](semantic-system.md)。以公共类型为准确合同，现有UIUX资源演示真实实现。根工作区构建/检查命令以[维护入口](../../../.docs/maintenance.md)为准。


`createCompactId()` supplies 22 alphanumeric characters containing 128 random bits for opaque request/draft IDs, including ordinary HTTP where `randomUUID` is absent. It grants no authority. The existing `createBrowserId()` retains its UUIDv4 contract; callers requiring UUID syntax should keep that API. Feedback uses compact IDs for new requests/drafts; previously stored UUIDs remain accepted. `node --test packages/ui/test/identity.mjs` checks full-bit encoding and UUID compatibility.
