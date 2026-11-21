# 主题资源

遵循 [系统方向](product.design.md)。权威源码为 [canonical CSS tokens](../../../packages/ui/src/styles/tokens.css)，UIUX的Provider只传 Surface theme/density/variant。基础值与workspace尺度集中在该文件；所有新组件CSS使用语义变量。默认消费者不启用workbench变体；场景通过同一组件观察light/dark/system与compact/standard，不key或重置草稿。generated.js和dist CSS由共享生成器派生。

## Studio 紧凑变体

`Surface variant="studio" density="compact"` 是同一 `@dancingai/ui` 的工具浮层变体，React 与 `createSurface(document,{variant:'studio'})` 等价。保留确认原型的26px操作、34px标题、38px操作区与紫色主操作；粗指针统一调整为32/38/40px。变体与light/dark/system独立，主题切换不重建组件或清空草稿。默认与Workbench消费者不自动改变。

`tokens.css` 内的 Studio roles 是唯一规格源：`--hui-studio-*` 对颜色、字体、间距等已有角色使用 `--hui-*` 引用，工具独有的几何在同一拥有者声明。消费者可有业务语义class和局部运行时分区变量，不再各自定义颜色/尺寸表。`--hui-studio-split` 是经过边界处理的当前分区比例，`--hui-studio-composer-action-inset` 是给缩放角让位的派生布局值；两者由实际布局绑定，不是第二套主题。

`@dancingai/ui/styles` 的 `studioTokens` 是生成器从该原始role块投影的声明串，仅用于普通DOM/ShadowRoot外层host的几何；其值不得在Page/Inspection中手工复制。最终颜色仍由内层Surface决定。嵌入Composer/Ideas/CSS的独立Surface使用 `bindSurfaceTheme(surface,hostOrContainer)` 跨ShadowRoot跟随上层theme；销毁时dispose，不改变自己的变体、密度、草稿或选择。独立宿主没有上层Surface时保留明确的默认主题。

## 语义变量覆盖

共享控件直接字级/内距/圆角已收敛到canonical token。Workbench原型色值成为具名workbench视觉角色，页面不再消费数字刻度变量；局部任务几何留在有含义的geometry定义。Page基础样式消费同源字体/主题，原局部几何集中到metrics。字级选择、变量单位、局部覆盖和验证见[语义体系](../../../packages/ui/docs/semantic-system.md)。
