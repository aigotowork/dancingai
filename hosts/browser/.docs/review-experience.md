# 浏览器侧栏页面评审

## 日常评论改进（2026-10-06）

当前实施入口是 [Browser usability Task](../../../products/.controller/browser-product-usability/tasks/browser.md)，对应共享 brief 的 U1/U3/U4/U5；以下历史设计保留为演进背景。本轮主场景是「选组件或整页 → 直接写正文 → 自动附图保存 → 已保存，可继续或查阅」。

信息层级：顶部项目、页面名称和可用状态，历史评论以头部图标打开；主操作为选择组件/评论整页；页内面板为轻量图标入口。组件与评论列表保留，在评论编辑时收起列表工具条以留出正文空间。已保存页首先呈现名称、位置、正文和图片是否可用，技术 ID、采集错误、计划、时间线与原请求统一按需展开。主导航「页面意见」用于组件/整页视觉意见，「选文批注」用于引用文字；无Runtime也可「给网页留言」。移除独立历史行、重复底栏及文字编辑器的竞争性「使用整页」按钮。历史入口只是「项目评论」，不解释刷新治理。

复制采用 identity owner 的 `@dancingai/shared` 唯一无损codec：`inspection2:<encoded compact project>:<encoded compact session>:<encoded compact issue>:revision`；旧完整引用继续由reader兼容。短token保留完整128位，不能截取前几位当唯一ID。

本轮新增原历史标记入口：`subscribeMarkerSelection` 的独立 historical callback 仅借当前准入项目的origin打开原session/Issue/revision工作台页面；不送入当前session Issue reader。当前Document改变后丢弃迟到地址。保存结果的「复制评论引用」使用Shared公共可逆codec和`inspection2`语法，保留全部ID位数与revision；人端不显示长技术树，Agent reader仍可解回原完整身份。

页面标记只表示本次有限读取中可定位的原评论。评论列表明确说明此范围，并指向顶部项目历史；没有标记不能推断项目没有评论。完整跨刷新/Worker恢复链由identity、connection和examples负责，其接受状态见各Task。

| 场景/状态 | 可见行为与下一步 | 不变量 |
| --- | --- | --- |
| 列表为空 | 选择组件，或直接评论整页；评论页可读取当前页面评论 | 整页使用真实 Page selection，无伪造组件 |
| 编辑 | 正文自动聚焦；一行说明保存时附上可见页面截图；无逐条截图开关 | 草稿与原精确 ref/selection/mutation 绑定，界面更新或场景切换不重置 |
| 核对失败 | 显示尚不能保存，提供重新核对；保留正文 | 未取得计划不发 create |
| 保存中 | 保留正文，按钮禁用，显示正在保存 | 一次明确提交，仅原 mutation |
| 正文已保存 | 显示已保存与原正文；截图/状态采集缺失独立说明；查看评论或继续 | 部分取证失败不能吞正文或伪装为成功图片 |
| 结果未知 | 显示正在核对/待确认，原结果查询与复制可用 | 无自动/手动重发 create；原 receipt 查询不改变 mutation |
| 页面变化 | 保留草稿，显示原目标不可用；可复制正文 | 不自动搬到新页面或新 Runtime |
| 服务/页面不可用 | 分别显示服务断开、页面检查中、未接入或连接失败；设置/重新连接为下一步 | 服务 connected 不等于页面可操作 |

普通文字批注在显式进入时将原native text-only预览升级为含图采集；连接重新绑定只重新预览已冻结facts，不自动重截图片。保存成功后正文/缩略图与本次评论优先，冗余对象说明收起；明确rejected显示未保存并保留正文，用户显式重新准备才生成新观察，unknown仍只能查询原提交。

当前实现验收与产物见[最终本域证据](../../../products/.docs/browser-product-usability/browser/README.md)，最终examples采用由其Task负责。

实际验收使用独立 dist、临时 profile/API/data；检查 320/360px、键盘焦点、场景返回、保存 pending/部分失败以及真实 screenshot byte 回读。最终 Admin/Reading 和正式包采用由 examples owner 负责，证据落 [本轮 Browser 目录](../../../products/.docs/browser-product-usability/browser/)。

本轮 [Interface Task](../../../products/.controller/browser-review-experience/tasks/interface.md)依据[用户反馈与产品 brief](../../../products/.docs/browser-review-experience.md)实施。本文拥有页面结构和交互投影；Worker 的精确 Document、真实选择、操作和草稿合同仍由各源码 owner 管理。

## 已观察的问题

当前 `sidepanel/index.ts` 默认显示文字 Feedback，上方依次是品牌、完整 Server 表单、项目配置、两大功能切换；检查区又有第二个品牌栏和高级目标。`app.ts` 的 Review mode 藏在 More tools，无法从首屏发现选择。`workflow-view.tsx` 的组件名只高亮，必须另找 View state 才能进入详情并写 Issue；每条组件用大段按钮堆叠。主要操作英语与中文 marker 提示混用。源码观察与用户实际 Admin 反馈一致；未把旧截图当作本轮完成证据。

## 用户任务与界面职责

```text
┌ 当前项目               [设置] ┐
│ 页面标题 / 路径 · 可检查       │
│ [↖ 选择组件] [刷新] [工作台 ↗] │
│ 组件               评论      │
├ 搜索已加载组件                 ┤
│ ◇ OrderReview       3 子组件 › │
│ ◇ OrderSummary      1 子组件 › │
│                               │
└ 普通网页文字评论               ┘
         ↓ 点击列表 / 页面拾取
┌ ← 组件列表                    ┐
│ ◇ OrderReview                 │
│ src/features/orders:…         │
│ [写评论] [页面定位]             │
│ 概览 / 状态与源码（明确读取）   │
└───────────────────────────────┘
         ↓ 写评论
┌ ← 返回组件（保留草稿）         ┐
│ 评论 OrderReview              │
│ 正文 / 类型                   │
│ 未请求截图 · 保存时按计划取证  │
│ [取消草稿]       [保存评论]    │
└ 保存结果 → 原评论详情 / 定位   ┘
```

| 层 | 职责与权威 |
| --- | --- |
| `sidepanel/index.ts` 宿主 | 单个紧凑 shell；检查／文字评论／设置视图切换；隐藏不卸载既有草稿 owner；Local state 只决定入口可用性，不自己授予 Document 权限 |
| `local/view.ts` | Worker 状态、地址/项目选择与重连；默认只显示项目/页面摘要，表单放设置；未连接时直接提供地址表单 |
| `app.ts` | 一个主工具栏与原 TargetSession；真实 picker contract 接线；高级 audit/capture/目标移至工具设置；不改业务效果或发明选择 |
| `workflow-view.tsx` | 原 public components/issues reader；组件列表→详情→状态/源码，评论列表→详情→定位；编辑固定在原 ref/component，结果未知只查原记录 |
| `feedback/view.ts` | 独立普通文字捕获、证据同意、保存与原收据恢复；无 Runtime 可进入，不伪装组件评论 |

## 状态与返回

```mermaid
stateDiagram-v2
  [*] --> NotReady
  NotReady --> Ready: Worker 确认精确页面
  Ready --> Picking: 用户选择组件
  Picking --> Ready: Esc 或取消
  Picking --> Selected: Worker 确认真实组件
  Ready --> Selected: 选择已加载组件
  Selected --> Commenting: 写评论
  Commenting --> Selected: 返回并保留草稿
  Commenting --> Saved: 原创建确认
  Commenting --> Unknown: 已发送但结果未知
  Saved --> Detail: 读取同一评论
  Detail --> List: 返回原列表位置
  Selected --> NotReady: 项目或 Document 权限撤回
  Picking --> NotReady: 项目或 Document 权限撤回
```

选择状态以 ravi 的真实 picker port 为准，UI 不把 DOM 标记当组件。列表搜索只过滤当前已加载的有界行，明确范围；不宣称全项目检索。点击组件进入概览，不自动采集 state；显式打开状态才读取。列表/详情保留筛选、分支与焦点；设置切换不重建 feature。稿件和原请求绑定原范围，切换时可读恢复说明，禁止自动重发。

## 视觉与资源选择

沿用 Browser 的暖灰底、深绿主色和系统字体，统一到 `sidepanel/style.css`；去掉重叠卡片/品牌层。顶栏与工具栏 36–40px，列表采用紧凑单行主信息与辅助位置；详情逐层展开。使用现有开发图中的 Lucide React 图标族（1.31.0），主操作图标+中文文字，独立图标都有中文可访问名称/title/可见焦点。共享 React/Radix Tabs 保留；不引入新 UI 框架或图片素材。

## 验证与当前边界

实现已完成。[模块证据](review-experience-evidence/README.md)覆盖真实隔离 consumer/Chrome 的初次进入、拾取/取消、评论往返、设置、无 Runtime 和断线；[最终产品证据](../../../products/.docs/browser-review-experience-evidence/README.md)覆盖安装目录下的实际 Admin/Reading Room、正确工作台对象、评论标记及草稿范围。两者分别保留截图与准确构建身份。当前会话评论首次进入需明确读取；源位置可用不代表每个组件都支持 Hook state；标记不自动滚动，旧会话不能自动重贴。

## 实际检查后的修正

- 360×620 原生面板的选择按钮位于 y78–118；已连接首屏直接呈现当前项目、页面和组件/评论，不再堆叠配置。
- 实际点选发现 Worker 证明请求多带字段导致超时，交互 owner 修正为原 ContentIdentity 两字段；页面 Esc、重新选择和业务点击拦截随后通过。
- 原 Source 返回回调在没有来源视图时也恢复焦点，可能抢走新选择器焦点；只在实际退出来源视图时恢复。原目标/晚回复测试保留。
- 新组件概览展示已读取的源位置，不新增状态采集；状态与源码保持显式动作。保存区域在短视口中固定于编辑区底部；保存结果与列表正文优先，记录 ID 折叠。
- 定位、服务离线说明改为中文。高级连接有独立“进入高级检查工作区”入口，避免本地项目空状态挡住原认证流程；此入口不是认证许可。

