---
schema: task
status: completed
agent: lazu
description: 在5462隔离实验实现统一对象工作区的导航、能力详情、状态与窄屏返回。
---

依据用户接受的[界面方向](../../../.docs/designs/object-inspection/interface.md)。范围是统一点选/候选、搜索/来源过滤、数据/关系/方法、前进后退、按对象保留参数与截图、失效保留最后观察；复用原Konva桥接，不修改Page或正式runtime。本批不另建反馈存储，原Notes桥接仍留后续。

交互状态：对象历史与各对象阅读状态独立；关系跳转不清空输入/图片；读live刷新不改变正在编辑的参数；失效保留最后事实并禁用能力；窄屏目录返回保留筛选和滚动。截图等待中切换不展示在其他对象上。

已完成统一工作区实现，独立tsc与真实Chrome验证通过。源码新增workspace.tsx，main仅组合真实场景与workspace，沿用原Konva适配器/独立内核。浏览器覆盖：原id/属性与PNG一致、真实移动、关系前进后退、参数/页签/截图恢复、筛选不改选择、多来源同点候选、窄屏返回、失效保留最后观察与禁用、新代次隔离；原browser入口指向当前workspace验收，避免保留旧选择器脚本假可运行。

桌面/390px已观察布局：桌面场景、目录、属性并列，属性主读者替代整块JSON；窄屏目录/详情切换并保留输入，关系标签和对象名可读。截图材料在详情内可滚动读取，原图Dialog打开/返回正常。来源注销后的选中筛选有明确结束项，仍可切回其他来源。Tab支持方向键/Home/End。

证据.local/object-inspection/workspace-report.json及workspace-desktop/mobile.png；运行实例5462保留，未触及5432、5460或正式Page/frames。原Notes桥接、复杂schema表单、结构树与浮动/停靠宿主适配仍留后续，本批不宣称完成整个UI方向。


用户反馈默认截图错误覆盖整场景：根因Konva桥接的capture仅转发原adapter.screenshot，虽scope标scene但对象操作入口含混。已拆分默认capture（选中对象外框裁剪）与可选captureScene（显式整画布）；内核按所请求能力派发，不将缺少对象截图的来源偷偷降级为整图。裁剪用截图天然尺寸/画布CSS范围换算，保留背景遮挡并裁去超出画布部分，采集后重验对象属性/范围。对象完全在画布外拒绝。实际Chrome像素检查覆盖78×66角色、旋转、group、stage/CSS变换、边界与画布外，默认/整图UI均通过。
