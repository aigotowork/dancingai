# 目录、阅读器与事实组合

材料、资源能力和原回执消费暴露相同呈现缺口：原QueueItem用于反馈button队列，不应代替原生href目录；Panel原children贴边，不足以说明facts/prose正文；连续ListDetail无法表达认可原型的分离目录/读者面板。本轮扩展现有canonical边界，不建立CatalogLayout或第二套主题。

目录/阅读用 `ListDetail variant="panels"`：290px目录、弹性reader、16px间距；自己的760px容器断点负责受控activePane。宽窄保持两个节点挂载，隐藏pane退出交互；caller必须提供显式“目录”与“返回”并在返回后focus原选项。布局不默认选对象、不重写路由、不给缺失显式标识自动fallback。默认continuous视觉保留，只将窄判定修为真正容器。

`Panel fit="container"`、`Tabs fit="container"`、`ReaderSurface`是受约束高度链。Panel头部固定；正文使用显式`PanelBody scroll`、应用的目录滚动区、或reader承担滚动。PanelBody有16px内边距，但不自动包所有children；表格/集合行可直接贴边，避免双padding。Reader toolbar/footer固定，阅读body滚动。六Tabs复用既有Radix手动激活和forceMount；缺失侧面仍可到达，展示缺失事实。

CollectionRow保留原生link/button、selection语义、14px标题/12px元信息，leading/meta/trailing只呈现非交互内容。CodeBlock显示转义原文并允许横向阅读；MediaFrame只框实际child，alt/来源/安全URL和原图动作归应用。ObjectHeader可选择h1/h2/h3并暴露headingRef，聚焦时机归调用方。Panel内identity统一用`variant="panel"`：自己拥有16px内距与16px主体字级，直接放Panel下，无需再包PanelBody；默认20px与TaskPage的24px页面标题保持。

`materials`是显式本地夹具；图像为既有UIUX场景的真实浏览器截图，仅验证图像承载，不冒充Context采集证据。`capabilities`展示事实/关系/方法三层；方法表属于本地场景Block，正式业务Block归workbench owner。资源分类、实际可用方法、Context侧面请求、Source/Space/Native和原回执数据及动作继续由应用/原生合同提供。

这些场景只建立共享能力和交互证据，不代表九入口正式页面已经还原原型，也不代替真实host高度/数据与产品接受。

`context-actual`、`context-summary`、`context-missing`补入实际产品消费：直接导入正式`ContextBrowser`（含`ContextDirectory/ContextReader/ContextReading`），使用`contexts/context-mock.ts#createContextMock`及同一`workbench-context-native-v2`。目录、选择、六侧面、放大图像和窄屏返回都走实际组件；scene只持有局部导航/显式reset并发意图，不劫持UIUX宿主hash、不调用生产服务。原有`materials`保留为公共primitive组合，不能用它冒充实际Context页面。同数据reference/candidate独立入口与专业对照见 [composition](workbench-composition.design.md)。

实际场景的暗色保留、390目录focus/同reader、缺source、摘要、图片Escape及reset等九项操作完成于 [场景观察](../../evidence/contexts-native-v2-catalogue-20261116-completed/observations.json)；[Context专业记录](../../evidence/contexts-native-v2-review-20261116.md)另有14状态配对判断和准确限度。UIUX保留未选中场景实例的状态，操作driver只定位当前可见scene。

观测标记：ListDetailProps支持可选`data-ui-layout`和`data-ui-block`，仅透传现有根div；默认无值、不增加wrapper、不改变布局/滚动/披露/寿命。语义ID与真实Layout/Block符号映射由消费应用及原型pilot拥有，不在canonical包硬编码领域名。标记用于定位可视区域，不能代替实际组件边界。
