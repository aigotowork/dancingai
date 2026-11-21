# 紧凑控件

遵循 [系统方向](product.design.md)。正式权威 [workbench-controls.tsx](../../../packages/ui/src/patterns/workbench-controls.tsx)，public imports为 `@dancingai/ui`。复用Button/Input/Textarea/Notice，不建立第二套基础控件。

QueueItem是原生button，Tab/Enter/Space与aria-pressed明确选择，不冒充listbox。状态以文字+图形/颜色呈现。RelationLink接收href或button props，长身份换行；Fact放在dl内。ReplyComposer受控value，拒绝空白、pending、readOnly或disabled提交；pending保留焦点与冻结输入。onSubmit只表达意图，失败和未知不自动清空。caller根据原生能力传readOnly/disabled，UI限制不能替代服务授权。

场景演示错误字段、不可写、进行中、error/partial/unknown、关系和受控输入。所有夹具留scenes；没有保存模拟器。

NavigationGroup用label/children为原生导航链接提供工作、留存交接、管理等任务分组；不推断路由或权限。组名11px，链接继承紧凑控件，品牌/范围由Shell navigation slot提供。

提示文字用`--hui-font-tooltip`，默认映射`--hui-font-caption`（11px）；独立于body（14px）、control（13px）、meta（12px）。这是非交互短提示的文字角色，不用于正文或错误恢复说明。行高、字重、180px最大宽、4/8px内距、圆角、箭头、阴影和层级均归canonical tokens.css的`--hui-tooltip-*`。背景/前景映射当前主题的text/surface，保持不透明和对比度。正式样式只消费变量，不在业务页面写第二套字号/尺寸。长说明用Disclosure/Popover；关键操作信息不能只放hover。

## Tooltip职责收敛

问题来源：业务Page各自组合Radix和原生title；共享包缺少统一的短提示入口，无法保证所有入口的交互、挂载和主题继承。仅缩小局部CSS不能建立稳定边界。

```mermaid
flowchart LR
    Tokens[共享语义 tokens] --> Hint[共享 Tooltip]
    Radix[已采用 Radix 行为] --> Hint
    Hint --> Icon[共享 IconButton]
    Icon --> Panel[Inspector面板与工具栏]
    Hint --> Link[原生链接]
```

共享Tooltip拥有hover/focus/Escape、触屏长按、定时器清理和原主题容器内portal；通用IconButton默认使用它，保留label作为可访问名称，title只作为兼容的提示文字输入（空字符串明确关闭提示），不再写原生title。Page仅组合图标、文字、状态和动作，StudioTool不再维护第二套状态。TooltipSurface保留给明确组合既有Radix的消费者。短提示只承载非交互辅助文字，丰富材料阅读仍走原Disclosure/Popover。

| 场景 | 必须保持的结果 |
| --- | --- |
| 面板、工具栏、圆圈、链接 | 同一短提示字号/表面；业务动作只执行一次 |
| 普通DOM与closed ShadowRoot | portal留在最近Surface/显式tooltip容器或dialog；变量与可访问关联可用 |
| hover、focus与Escape | 提示可发现且可关闭；保持触发器可访问名称和原焦点 |
| 触屏短按/长按/取消/卸载 | 短按执行；长按仅提示；取消和卸载不留下定时器 |
| 宽窄屏、长短文本、明暗主题 | 11px提示语义、不透明背景、在视口内；不改变控件和草稿身份 |

## 统一语义与兼容迁移

文字、间距、浮层、小型选择与旧Feedback适配的完整用法见[共享语义体系](../../../packages/ui/docs/semantic-system.md)。Workbench实际标题、面板、搜索、事实、状态、关系已改为公共组件组合；丰富资料使用Preview。设计系统不拥有业务状态、采集或提交。

字段简单组合使用Field自动关联；compound slots用于兼容/复杂组合，label/control/hint的id由调用方拥有。FieldGroup建立容器，FieldFrame responsive在480px起并列、窄空间纵向，保持同一输入节点；没有分组容器时保持纵向。状态scene同源演示，准确合同和示例见[语义体系](../../../packages/ui/docs/semantic-system.md)。

## 从反馈原型提炼的集合与对象结构

6213原型的筛选、队列项、对象身份现在消费相同公共实现。`ChoiceGroup variant="filters"`用于筛选同一个集合，`Choice.count`呈现调用方给出的数量（含0），不替调用方查询或计算覆盖范围。保留radio与方向键/Home/End单选合同；完整面板切换继续用Tabs。

`QueueItem`按meta（编号/状态/时间）、title、description（目标）、footer（作者/标签/回复数量）组织非交互内容。选择与导航属于调用方，槽内不能嵌入按钮或链接。`responsive`显式启用最近Surface在580px以下的紧凑横向项：只视觉保留标题，其他信息继续在详情提供；父布局拥有横向滚动，不根据队列自身290px宽度错误触发。

`ObjectHeader variant="subject"`在独立行呈现identity、标题、metadata和主actions，menu留给次级操作；长标题换行，动作独立且允许换行。沿用subject/meta/control/caption字级和共享间距。`--hui-filter-gap`与`--hui-subject-heading-padding`只控制对应组件边界。默认ObjectHeader及ChoiceGroup保留原语义。Controls scene演示零计数、长标题、作者、标签和独立动作；业务草稿、样本和服务效果仍由原owner拥有。
