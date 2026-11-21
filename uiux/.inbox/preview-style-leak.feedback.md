---
schema: feedback
status: active
description: UIUX host input selectors leak into product scene controls and override canonical dark surfaces.
---

来源：实际观察 `uiux/evidence/feedback-dark.png` 发现输入白底浅字，随后通过CSSOM确认。当前UIUX工具 `uiux/systems/workbench/workbench.styles.css` 的 `.wb-system :is(input:not([type=checkbox]):not([type=range]),select,textarea)` 比产品 `.hui-root .hui-input` 更具体，将所有scene输入也应用`--wb-surface`、padding与border；并非产品暗色token错误。

本产品不修改已安装工具、不增加第二主题。`product.styles.css` 仅在三个scene根的适配边界把tool的input相关变量映射到同一canonical hui角色，避免host浅色重新映射产品暗色；控件实现仍由packages/ui维护。正式产品没有wb变量依赖。建议工具owner将宿主输入规则限到自身命名控件/字段，避免从工具容器递归着色任意消费者。工具修复后删除该局部适配，检查深色输入、invalid边框、焦点与草稿。
