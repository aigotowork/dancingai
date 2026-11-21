---
schema: controller
scope: ../../
agent: lope
deliveries: [./workbench-redesign.delivery.md, ./uiux-alignment.delivery.md, ./feedback-flow.delivery.md, ./prototype-ui.delivery.md, ./workflow-audit.delivery.md]
tasks: [./tasks/self-integration.task.md, ./tasks/prototype-integration.task.md]
---

本协调范围只拥有用户已认可原型到正式 Workbench 的设计系统、合同与组装交付。完整目标、职责边界与依赖见 Delivery；分派与状态见三个 Task，不接管历史迁移 Controller 或其他会话的独立交付。

## 用户纠正的实现方向 · 原型工程化

用户明确指出：已接受的原型应成为新Workbench的UI结构基础，应抽取原型React组件并对齐真实SDK/client，旧Workbench只提供可复用领域能力；继续在旧UI壳内修补不能满足重构目标。采用此方向，停止把旧页面局部样式修正或自用DancingAI接入视为产品重构完成。

实现基线为`workbench/prototype`的导航、Layout、Block、紧凑操作与往返状态；先从其页面代码抽取可共享的实际React组合，再以原生类型和实际provider供给连接真实数据。原型演示和正式页面应消费同一套呈现组件，避免再次形成参考/实现双份布局。旧`workbench/src/service-feedback`中准入、读取、提交、处理、原请求恢复与草稿记忆等已验证能力可按责任抽取复用，不能整体嵌入旧页面替代原型结构。保留真实身份、会话/独立意见、权限与partial/unknown语义，不为适配样本扭曲领域合同。

首个工程化切片评估为原型Feedback↔Context完整路径；zelamo负责给出组件/数据边界与旧逻辑复用评估，尚未开始新批代码重构。后续交付按原型结构与真实操作同时接受；原6198/6213、6211和数据保护继续生效。此前Feedback及自接入的完成仅限其实际记录的功能范围，不代表本次要求的新UI母体迁移完成。

2026-11-16追加[UIUX方法对齐](./uiux-alignment.delivery.md)：补全九入口设计结构和契约映射，先落地Context同源数据的实际消费闭环。原Delivery保持已完成的准确范围；本轮执行和剩余工作由追加Delivery及三个uiux Task拥有。

用户明确要求继续快速实现后，启动[Feedback完整流程](./feedback-flow.delivery.md)：tipi/vune/zelamo按新Task继续绑定，完成整页实际消费、Context往返、提交/处理/复核与原回执恢复。旧交付保留其准确完成范围，不将本批进度反写为旧范围未完成；lope继续拥有依赖/入口/完整性，专业判断和实际实现由各owner负责。

本批已completed：三位Task均完成，真实6211最终e、受控6212、完整主链效果/独立回读与最终专业报告已接收；正式Sitemap/组件责任及当前模型已同步。Scope为Feedback/Context/原请求恢复，未切6199，未把Source/History/Native缺provider写作已实现；后续选定顺序仍沿UIUX对齐Delivery，不据此自动声称下一批已启动。

用户追加要求Workbench自身接入DancingAI，启动[自接入Task](./tasks/self-integration.task.md)，zelamo继续新绑定作为唯一实现者，补应用实际检查/采集/反馈自用闭环。沿公开Page/Runtime能力接入，与bamoze独立Inspector工作协调共享产物，未授权改其视觉或运行实例；原Feedback交付保持准确已完成范围。

用户再追加完整产品原型运行与DancingAI接入，启动[原型接入Task](./tasks/prototype-integration.task.md)，lope直接补原型公共接线及独立6213评审服务。原6198保持静态对照，原型业务仍模拟；真实工具使用独立项目与数据，不与6211混用。

原型接入Task已完成：6213固定生产、真实85组件树、页面图像/JSON一次提交和独立回读、原请求查询、同服务原反馈UI及路由/窄屏入口均有界通过；原6198及其资产保持。

正式Workbench自接入效果也已独立接收：6211固定d/PID2938460，沿原NDfc7c/root与seed；真实FeedbackSubject Context含snapshot/source/原页面hash、页面WebP及一次native submit均独立SDK读回，request `83cea19684d0d8835a1ef09a0d15a707` found，原八Annotation及首Review五成员保留。`workbench/feedback-preview/evidence/self/readback.json`、`lifecycle.json`、`boundaries.json`通过：UI打开原反馈的Context和原图、关闭重开/路由后真实树、草稿与390px入口、readonly/controlled/local目的地和权限均有实际记录。lope消费结构化结果，不代看截图；原型通过没有替代这组独立正式效果。根因修正包括公共插件先行renderer注册与显式projectId对齐，未放宽Runtime scope守卫。自接入Task已completed，Workbench与feedback-preview的README及[自接入交付记录](../../uiux/evidence/workbench-self-integration-20261116.md)已同步；service固定d构建、local/preview strict types、插件增量types与3项bootstrap/lease/projectId回归均通过。原6199及其他保护实例未切换。两批均未将未选的整站业务或视觉还原评审计为完成。

视觉接受保留项（zelamo专业实施自检#35778）：390px收起圆环局部压住保存回复右缘，展开工具条覆盖顶栏部分连接/导航；主操作仍可执行，且无页面横向溢出。原提交已记录顶栏遮挡。本轮接受实际接入、材料闭环与权限范围，不建立“完全无遮挡”或视觉还原完成结论；canonical placement仍需沿该真实反馈由设计owner判断。

用户已授权实现整套新UI，已启动[原型工程化新UI交付](./prototype-ui.delivery.md)及其三个active Task。tipi/vune/zelamo各自沿Task明确绑定，原只读评估直接成为实施输入；产品结构以原型为基础，先完成真实Feedback↔Context后持续覆盖整套九入口，不据首个切片提前关闭总交付。

原型工程化新UI交付现已completed：三个Task均完成，原型提取的共享React呈现覆盖九入口，真实application消费原生model/SDK和抽离controller，独立showcase消费同组件。6215最终固定候选已包含最后三项CSS修正，tipi有界专业报告已接受，真实业务独立读回/原请求恢复证据和宽窄路由检查已归档。入口`http://192.168.2.178:6215/product.html`、监听0.0.0.0，运行说明见`workbench/product-preview/README.md`。保留Context review/declared-mismatch、局部几何与滚动限制，Source/History未配置、Native独立准入；本批完成不意味着用户最终接受或6199生产切换。专业结论见`uiux/evidence/prototype-ui-review-20261116.md`。

用户进一步要求真实项目/服务的整体流程、UI和数据审查，启动[流程审查交付](./workflow-audit.delivery.md)。沿三位原owner绑定新Task，zelamo唯一综合运行/集成，vune审查原生数据链，tipi亲自审查真实操作与视觉。可逆问题修复已授权；本轮实际配置代表provider并暴露未闭环流程，不将上一轮未配置边界自动当本轮完成，不覆盖已有实例。

流程审查已completed：两真实项目和配置Source/固定History的A–F路径、回复自有材料、显式受托核对及项目服务往返已取得实施/独立数据/专业体验结论。最后长basis裁切已修并复读通过；6237以宿主专属project构建接入新UI的只读结果通过。新候选6240，项目6241/6242，本机阅读6244（loopback），6243保留原回执instance，6215及旧资料未动。完整修复、验证与限制由该Delivery及其三报告拥有；保留每宿主构建、双层滚动、固定History来源、受托身份与CSF声明类型限制，不重复业务suite。
