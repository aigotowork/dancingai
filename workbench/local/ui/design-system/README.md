---
schema: document
description: 工作台共享视觉与交互规则、组件消费、Storybook 和上游来源。
links: [./.xmeta.yaml, ../../../../v1/icomment/modules/product/.controller/tasks/workbench-design-system.md]
---

# 工作台设计系统

当前默认应用与开发预览采用 `@dancingai/ui` 的公共组件和 `styles.css`；当前公共 Feedback feature 自有领域呈现。Storybook 在 `storybook/main.ts` 精确选择 `src/current-preview` 六个场景，命令与有限 Chrome 验证见 [用法](../README.md)。下文保留旧 Workbench design-system 的历史设计说明及上游来源，不再选择旧 Page/feature stories，也不定义当前组件 API。

工作台服务于持续阅读、对照与处理意见。视觉上采用安静的浅色分栏：背景区分工作区与内容，细线区分相邻职责，选中项用左侧强调线、浅底和文字共同表示。页面首先显示项目与轮次，然后是意见、历史依据和下一步操作。不使用装饰图片、渐变背景或指标卡片；内容本身承担重点。

可用资源由 [Module 清单](.xmeta.yaml) 统一定位；[公开出口](../../../../capabilities/feedback/ui/src/design-system/index.ts) 是组件合同来源。生产 Page/Block 和 Storybook 共用同一实现。未连接服务的故事始终标为模拟，不能作为应用持久化验收。

## 基础表达

| 关注点 | 规则及理由 |
| --- | --- |
| 层级 | 项目/意见标题 18px，区域标题 14px，正文 14px、1.6–1.75 行高，辅助信息 12px。核心意见优先于来源路径和元信息。 |
| 中英混排 | 使用系统字体，中文回退 PingFang SC/Microsoft YaHei；无需外部字体请求。代码使用系统等宽字体 13px；长路径 12px 可换行，代码块保留横向滚动。 |
| 密度 | 4px 基础节奏，相关元素 8/12px，区域间 24px。普通动作至少 36px 高，紧凑动作 32px；列表行随内容增高。 |
| 语义色 | primary 表示主要动作/选择；muted 表示辅助信息；warning 是缺口或待核对；destructive 是明确错误；success 是已确认结果。不得仅凭颜色判断状态。 |
| 表面 | 一个完整浅色主题；细边界优先于阴影。没有对暗色完整性的承诺。 |
| 图标 | 仅 Lucide，辅助文字的图标 aria-hidden；纯图标操作必须有明确名称。组件控制内部图标大小。 |
| 动效 | 只保留控件颜色反馈和等待指示，不用动作动画影响流程。reduced-motion 下停止循环/过渡，等待文字继续存在。 |

所有值以 [tokens.css](../../../../capabilities/feedback/ui/src/design-system/tokens.css) 为准；表中规则解释目的，不维护第二份主题。业务组件使用语义颜色，不把原始色值散落进 JSX。单个控件的 className 只承担布局；颜色和字体变化应进入具有明确意义的组件 variant。

## 组件与交互合同

按 [源码出口](../../../../capabilities/feedback/ui/src/design-system/index.ts) 使用控件，源码 JSDoc 说明每个组合的职责。Button 继承 Radix Slot 的 asChild；普通按钮默认 type=button，表单提交显式写 type=submit。pending 用 disabled、Spinner、明确等待文字组合，控件不生成命令或解释结果。

队列行使用 Button 的 row variant/size：有语义的按钮列表，Tab 聚焦、Enter/Space 选择，当前项标 aria-current。它不是 listbox，也不暗示方向键或虚拟化行为。选择颜色、聚焦轮廓和悬停必须能同时区分。导航链接由 Page 负责真实目的地，控件不持有 Router。

表单使用 FieldGroup → Field → FieldLabel/control/FieldDescription；htmlFor、aria-describedby 与稳定 ID 关联。校验时同时设置 Field 的 data-invalid 和输入的 aria-invalid，错误贴近输入。等待/未知时可用 readOnly 保留复制能力；仅阻止会重复提交的动作。清空草稿、冲突处理和恢复原命令由业务 Block 决定。

Alert 是结果与缺口容器：即时明确失败可用 alert，静态历史缺口或不紧急反馈使用 role=status 或普通区域。Empty 只表达已经确认的空结果；读取失败、加载中和已知部分内容不能折叠为 Empty。workflow、定位、证据完整性各自保留文字，不合并为一个绿色/红色状态点。

## Frame：稳定内容与受控切栏

可编译 props 见 [ReviewWorkspaceFrame](../../../../capabilities/feedback/ui/src/design-system/review-workspace-frame.tsx)。Page 提供区域插槽、activePane、返回事件和可选焦点引用；Frame 不读取 Client、修改 URL 或选择批注。

```mermaid
flowchart LR
  Page[Page：选择 / URL / 草稿归属] -->|slots + activePane| Frame[Frame：分栏 / 滚动 / 焦点]
  Frame -->|onBackToQueue| Page
  Queue[队列 Block] -->|选择事件| Page
  Detail[详情 Block] -->|业务请求| Page
  Frame --> Queue
  Frame --> Detail
```

桌面导航、列表、详情并列，列表和详情各自滚动。Page 可通过 queueRegionRef 和 onQueueScroll 记录/恢复历史条目的列表位置，无需查询 Frame 私有 DOM。低于 60rem 导航横排，列表与详情按 activePane 二选一；隐藏区使用 display:none 退出键盘及辅助技术树，但组件继续挂载，布局变化不重置输入。缩放或窗口尺寸变化不主动移动焦点。

仅显式切入详情时，在窄屏聚焦 detailFocusRef（可指向 tabIndex=-1 的详情标题），未提供则聚焦详情 region。返回优先 returnFocusRef，其次最近在列表聚焦的触发控件；控件消失时聚焦列表 region。Page 负责删除后选择与公告，Frame 不猜测为何消失。区域名默认「批注列表 / 批注详情」，可由消费场景替换。

## 操作示例

从仓库根执行：

```sh
npm run storybook --prefix workbench/local/ui
npm run build-storybook --prefix workbench/local/ui
```

开发地址为 `http://127.0.0.1:6197`，只在本机可达。当前故事 `?path=/story/current-feedback-collection--loaded` 可操作搜索、筛选、分页和详情返回；`--empty`、`--loading`、`--error`、`--partial` 保留不同读取状态。`?path=/story/shared-ui-controls--interactive` 展示共享 Dialog/表单/结果状态与主题密度。

当前配置只发现 `src/current-preview/current-feedback.stories.tsx` 和 `foundation.stories.tsx`；不会递归发现旧故事。组件与样式来自公共 owner，无单独主题或外部视觉服务。实际检查和截图见 [当前Task](../../../../products/.controller/inspection-feedback-experience/tasks/history-adoption.md)。

## 来源、许可与适配

2026-09-25 通过 shadcn CLI **4.21.0** 的 info/search/docs/view 检查官方 **radix-nova** registry，并读取当前 [组件文档](https://ui.shadcn.com/docs/components/radix/button)。源代码通过 CLI payload 导入，经本地适配后由 Product 维护；不创建额外 registry。完整上游 MIT 许可保留在 [LICENSE.shadcn](LICENSE.shadcn)。

实际安装版本以 [package.json](../package.json) 与根锁文件为准：Radix UI 1.6.7（MIT）、Lucide React 1.48.0（ISC）、class-variance-authority 0.7.1（Apache-2.0）、clsx 2.1.1（MIT）、tailwind-merge 3.7.0（MIT）、Tailwind 4.3.3（MIT）、Storybook/React Vite 10.6.0（MIT）。React/Vite 与包依赖由架构 owner 统一维护。

本地偏差：删除未验证的暗色分支；采用产品浅色语义 tokens；放大常用动作高度；增加 selected-row、warning、success 语义；默认非提交按钮；替换 registry 图标占位为 Lucide；使用实际 Radix data-orientation 标记；补齐文件/组件合同。升级先检查差异，不能覆盖这些决定。

实际检查、预览进程与剩余限制只记录在 [所属 Task](../../../../v1/icomment/modules/product/.controller/tasks/workbench-design-system.md)，本入口不承担第二份进度表。

共享控件、主题与 shadcn 配置的维护者现为 [feedback/ui](../../../../capabilities/feedback/ui/README.md)，本目录保留 V1 Storybook 宿主和消费侧体验说明。不要在旧源码路径重新生成控件。
