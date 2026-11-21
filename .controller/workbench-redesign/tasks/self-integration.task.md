---
schema: task
status: completed
agent: workbench-uiux-consumer-zelamo
description: 让Workbench自身实际接入DancingAI，完成检查当前页面、采集材料和提交反馈回读，而不是仅内置可选开关或Runtime脚本。
---

用户在Feedback完整流程交付后明确要求“workbench本身要接入dancingai”。本任务直接实现这一必要应用接入，继承已完成[Feedback流程](../feedback-flow.delivery.md)与[工作台当前说明](../../../workbench/README.md)，不重做既有业务主链或Inspector新视觉。

贡献：用户打开正式Workbench即可发现并使用canonical DancingAI工具，检查的目标是Workbench当前Document及其真实组件，能采集该页面的Context/图片并提交关于Workbench自身的反馈，随后从工作台读回原反馈和原材料。不能用受控Mock、采集独立sample或只有安装symbol来声称接入完成。

由zelamo作为本任务唯一coder执行，不子委派。拥有Workbench service/local应用实际接入、必要preview host API/Runtime配置和受影响检查；复用公开`dancingAI()`插件、`DancingAI` React组件及现有binding，禁止第二inspection壳或新的业务协议。当前`workbench/vite.config.ts`已有includeInBuild，`experience/SelfInspection.tsx`仍默认关闭且仅在连接页打开；6211独立host提供Feedback/Context但未配置local Runtime，6212只有受控service shell，这些是起点观察，不预设具体补法。请先确立端到端责任/endpoint/生命周期，再做一批修正。

实际接入包含可发现的默认工具入口/就绪和错误反馈、真实页面树/选中组件与原身份、当前Workbench截图/Context、关于当前页面的真实Feedback提交及独立回读、路由切换与关闭/重开不重复安装、不损坏原会话/草稿。复用canonical收起工具呈现，保持主体操作可用；service/local按其实际供给与权限区分，不能默默向其他endpoint发送反馈或赋予新权限。服务中现有的只读准入保持只读；controlled host可清楚使用本地工具/明确服务，不让Mock效果冒充保存。

继续保留6211数据根NDfc7c及原seed/后续全部业务资料、原request identity，必要更新自有host沿REUSE_PREVIEW_STATE，不自动重写seed。原6199/6198/6202/6196/6210和6237由其owner保持；不切换用户其他运行资产或清`.local`/私有恢复文件。可用自有新临时数据根作检查写入，当前6211本任务接入与可操作交付需落实。共享Inspection/Page正在bamoze独立任务中改造，直接与其协调输入稳定和有限文件写入，避免覆盖其Inspector；不能为接入去自行重写Page已提供能力。

你拥有必要类型/隔离构建与有限浏览器主链验证，自己执行UI观察（先说明设计问题）；lope消费记录不代看截图。验证应实际从Workbench组件发起、在真实服务保存并另client读回原Context/图片/反馈关系，检查hash返回及窄屏入口不遮挡主要操作。复用已通过的业务检查，不重复13组/19项或真实六类写入suite。遇到原生合同缺口先说明实际原因与owner，普通接入配置/调用修复自行推进无需逐步请示。

完成时更新Workbench拥有说明及本Task，交付实际入口/启动配置/精确PID和产物、可访问工具入口、执行的检查/回读原件及能力边界。程序启动、Runtime symbol或可选开关存在均不足以接收。

## 接线批次 · zelamo

已按公开plugin/Page/binding确立责任链：生产WorkBench插件`includeInBuild`提供早期组件/源码身份与单Runtime；`SelfInspection`默认挂载原`DancingAI` canonical收起工具。只有本Document验证后的public inspection bootstrap可给其原endpoint，且不随“连接服务”选择切到其他endpoint；未配置/只读/local/controlled明确`service=false`本地工具，不静默上传或新增写权限。正式Frame头部提供compact关闭/重开及就绪/错误可访问状态；canonical工具本身是实际进入检查/材料/反馈的入口。local实际应用与controlled整页已复用同owner默认本地挂载。

owned6211 host配置同listener `inspection:{kind:'local',projectId:'workbench-self'}`，原Feedback files provider/root/seed/原操作保留；readonly mount仍无Runtime/写grant，未动6237/6216或原6199等。Page、Inspector视觉与业务状态机不另造。第一批整套接线后集中执行service/preview/local types、隔离生产构建及有限当前Document自用操作，不重跑Feedback既有suite。

## 生产初始化根因与必要公共修复

zelamo实际生产观察：插件source存在，但React DevTools hook的renderer为空；浏览器诊断仅将同形hook提前安装后，原公共链立即出现真实Workbench组件树。公共ESM chunk使ReactDOM先于`install()`执行，hook在最后lease释放时还会被删除，重开会丢renderer。lope的6213原型从开发切到固定生产preview也独立复现无组件记录，说明并非6211业务服务缺数据。

据此本Task包含必要的Inspection/Vite公共初始化修复：复用原minimal hook实现，提供无React依赖的持久early-hook，并由公共插件在模块之前注入独立classic prelude；真实服务和公开组件继续沿原链。zelamo拥有该最小修复、相关包构建与有限生产/关闭重开回归，先与bamoze协调共享文件和dist窗口。不得把诊断initScript当正式接入或退为本地假树，不扩大到Inspector视觉或原生业务协议。原型owner等公共产物稳定后只重建自有输出。

随后收窄方案：不增加Inspection公开入口，Vite插件单独注入classic renderer-registration prelude，早于任何模块执行；原bridge接管现有hook并保留其生命周期。改动限定在插件client-entry/HTML注入及相关回归。bamoze已确认Page共享最终构建完整并释放窗口；双方避免清理共享dist。


## 交付 · zelamo

已落实默认canonical工具、真实当前Document组件/源码/状态、Context留存、原截图附件、一次native自反馈及独立回读。公共插件补齐生产renderer先行注册与standalone projectId；关闭/重开与hash往返维持单owner/真实树，原会话与未发回复草稿保留。服务边界实际HTTP/WS观察通过，readonly不借主Runtime/写endpoint，local/controlled无silent writes。

当前6211 PID2938460、固定d产物及原NDfc7c数据根，6212 PID2953539；必要types/build/3项回归及有限UI/SDK证据详见[接入报告](../../../uiux/evidence/workbench-self-integration-20261116.md)。原图片为provider实际WebP，PNG为观察截图；未虚称visual lane或真实Files/History供给。390核心操作可用、无横向溢出，但canonical工具顶部遮挡和收起环/保存回复右缘重叠作为视觉剩余项，已直接同步lope/bamoze，未冒称完整专业视觉验收。lope #35770已消费lifecycle/boundaries通过并接收有界集成效果；按其要求仅收尾记录，不新增检查/提交。
