---
schema: task
status: completed
agent: workbench-uiux-design-tipi
description: 以原型为母体提取真实可复用React布局和组件，维护九入口设计结构并对实际新UI做专业还原判断。
---

本任务贡献与完成边界见[新UI交付](../prototype-ui.delivery.md)。当前用户授权明确，三位各自直接执行，不子委派。

拥有已接受原型的呈现结构，依据当前UIUX方法将导航/壳、Layout、Block及业务呈现组件实际工程化，优先Feedback和Context并覆盖其余九入口。保留原型信息密度、层级、主动作位置、局部披露、滚动和窄屏恢复；复用canonical UI和tokens。和zelamo先确定共享呈现home及具体文件所有权，建议你拥有`workbench/src/product/presentation`，coder拥有装配/数据，vune拥有类型映射。允许按专业判断调整home但必须直接告知两位与lope。

禁止新造一套仅供对照而正式不消费的组件。可操作场景和真实页面必须实际消费所提取组件，保留原6198/6213可用对照资产。先整批完成骨架与关键Block，再集中修正；不对每个按钮建立流程。专业截图由你读取、比较并判定，先说明设计问题，基于实际候选及同源代表数据比较；Coder承担实现自检。更新已有composition/Sitemap source映射和一份有界新UI接受记录，不把旧同fixture接受当新UI已还原。交付可直接导入的组件和明确props/slots，而非只有文档。

## 整批实施进度

已向lope确认身份/接收，与zelamo/vune锁定`workbench/src/product/{presentation,model,application}`。已读取当前UIUX design-system/docs/storybook-practices/prototype-workflow及迁移评估；保留全部旧实例/资料。实际整批完成presentation的Frame、原型作用域CSS、九入口Layout、核心业务呈现Block及全部Feedback披露slots，index直接可导入，native-blocks消费vune原生派生view。zelamo已开始消费装配。对应[当前composition](../../../uiux/systems/product/workbench-composition.design.md#原型母体新ui工程化批次)和[呈现设计](../../../workbench/src/product/presentation/presentation.design.md)记录实际source、props/slots与边界。

已实际读原型1440/390图：母体侧栏/顶栏/标题区、队列/主体/证据、固定回复和窄屏局部选择/证据Dialog作为本轮还原依据。尚需候选同源实际渲染与专业图像比较，不能把已写代码或前批旧UI接受当新UI完成。整合运行/类型由zelamo集中执行，本owner未启动/覆盖任何现有实例。

## 专业审查与集中修正

[本轮报告](../../../uiux/evidence/prototype-ui-review-20261116.md)已形成。原型九入口18图和真实候选就绪后18图已专业阅读，另外最终受影响页已复读；原型→同组件native展示两Feedback及两Context完整对照分首报/补采保留，工具review/declared-mismatch不伪绿。本人已操作390处理/材料/更多/创建四披露，Escape均回trigger、无pageerror/横溢出。真实业务效果引用coder独立SDK回读和原请求证据，不重复提交。

集中修正已包括：长ID限宽/完整title、native时间紧凑显示、Overview标题不受hash挤压、Native窄准入换行、连接内距、资源目录2列/搜索/可导航关系。最终三处修正（390长标题queue限制两行、More文字按钮解除图标宽度、Resources关系紧凑wrap）已交coder，等待共享产物稳定后的单次固定build和仅受影响处复读；在这一步完成前本Task仍active。


## 最终完成

最终固定6215构建发布后，tipi已直接读取css-final-feedback-390.png和css-final-resources-390.png并核对原始几何，接受两行queue chip、60px More按钮和53.88px紧凑关系条三项集中修正；Resources reader于y638.88进入窄屏首屏。queue边缘7px逻辑越界但无文字/动作遮叠，明确保留在[最终专业报告](../../../uiux/evidence/prototype-ui-review-20261116.md#最终影响面)，不伪称几何全绿。无剩余实质设计阻塞，Task completed。未扩跑全站/业务检查；原数据差异、Context review、provider缺配置和用户最终接受界限均保留。
