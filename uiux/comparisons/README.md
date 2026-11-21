# Workbench UI 对照

通用方法与工具用法只在 UIUX 的 `docs/` 维护：

- `uiux docs design-system/visual-comparison`
- `uiux docs design-system/prototype-data`
- `uiux docs compare`

历史产品配置：[contexts区域映射](workbench-contexts.json)。原试点运行：

```sh
uiux compare uiux/comparisons/workbench-contexts.json --out uiux/evidence/NEW_RUN
```

此旧配置地址6198/6202为原试点原型和独立候选，运行前核对；原型静态构建缺标记，配置保留显式选择器。该版本两侧为8条原型记录与1条候选材料，文字和图片不同，没有同源展示fixture，不能据像素比例验收。旧试点及运行资产保留，新的同源闭环使用下方独立配置。

证据：[原试点](../evidence/layout-block-pilot/2026-11-16/index.html)、[正式CLI首次采集](../evidence/compare-cli-contexts-20261116/index.html)。二者仅覆盖contexts的三个区域，不代表全页面/窄屏验收。目录中的旧scripts保留为历史试点，工具实现由UIUX拥有。

## 当前Context同fixture闭环

[native-v2配置](workbench-contexts-native-v2.json)使用隔离6210的`/reference`与`/candidate`；双方经同一typed Mock实际list/read，八条native投影及PNG字节一致。初始`contexts/CTX-0086 / visual`，query与reset见 [preview README](../../workbench/context-preview/README.md)，供给原证据在 [final runtime](../../workbench/context-preview/evidence/final/runtime.json)。配置声明不代替该供给证明。

14状态包含六个wide侧面、DOM缺source/state、搜索空、390图像/目录/摘要、320图像及图像Dialog；保留父Layout和三主Block几何。完整原件分 [refined](../evidence/contexts-native-v2-refined-20261116/index.html) 的前六状态与 [remaining](../evidence/contexts-native-v2-remaining-20261116/index.html) 的剩余八状态。refined总体仍incomplete，remaining为review/exit2，未造合并绿报告。[专业记录](../evidence/contexts-native-v2-review-20261116.md)接受本轮canonical适配和三项修正，明确结构JSON与原型树差异、320 tab局部横滚、隔离预览及非全站同数据范围。

后续确有变更时运行到新的任务证据目录，保留原件：

```sh
uiux compare uiux/comparisons/workbench-contexts-native-v2.json --out uiux/evidence/NEW_RUN
```


## Feedback native-v2整页闭环

[当前配置](workbench-feedback-native-v2.json)在6212完整WorkbenchFrame内比较`/reference`与`/candidate`，同owner Mock实际供给，13状态覆盖1440/390和默认隐藏的材料/处理/更多/创建。[最终供给](../../workbench/feedback-preview/evidence/final-supply/supply.json)与[运行读取](../../workbench/feedback-preview/evidence/final-supply/runtime.json)独立于declared-match声明。

[final报告](../evidence/feedback-native-v2-final-20261116/index.html)有完整前四状态，总体incomplete；[completed报告](../evidence/feedback-native-v2-completed-20261116/index.html)覆盖其余九状态，总体review/exit2。全部13对已专业读图，不合并伪绿。[专业报告](../evidence/feedback-native-v2-review-20261116.md)接受实际native呈现及最终Dialog修正，区分独立原型部分与共享披露的同实现证据。v1及中断/驱动失败全保留；后续变更另开证据目录。真实6211业务效果、最终e构建和UIUX场景观察均由报告分别链接，不从配对阈值推导。

## 原型母体新UI

[首批配置](workbench-prototype-ui-first.json)以6198原型和6215同组件native Mock演示比较Feedback/Context宽窄；没有第二套正式参考实现。原型临时记录与native-v2投影不完全相同，明确声明data mismatch，不以像素数证明同fixture。[首报](../evidence/prototype-ui-core-20261116/index.html)有两Feedback完整review，Context在旧固定候选缺query准备而incomplete；[Context补采](../evidence/prototype-ui-context-final-20261116/index.html)两状态完整review/exit2。原件均保留，候选修正和最终专业边界见[新UI专业报告](../evidence/prototype-ui-review-20261116.md)。实际新UI与演示共同消费`workbench/src/product/presentation`，不同真实数据另按实际provider判断。
