---
schema: task
status: completed
agent: workbench-redesign-nime
description: 使用认可的原型、组件和领域合同组装真实 Workbench，并验证完整使用场景。
---

启动条件已满足：toga的公开组件/Props已落地并通过UI类型检查，nuza的领域调用模型已可消费。由lope启动新的coder执行组装。原型、组件及合同的结果各有 owner，coder 不自行复制业务模型或视觉控件。主目标与保留边界见 [交付](../workbench-redesign.delivery.md)。用户已授权实施，无需再次请求权限。

预期写入为 workbench 正式 service/local 应用组合、路由、数据适配、必要公共 Page 组合/样式接点与受影响检查；共享 UI/原生领域变更先交给对应专员。保持根安装/构建、原身份/准入、当前读写、未知请求及 source 规则；保留私有数据与运行服务。

完成以真实 product host 为边界：九入口按实际 profile/能力可用，原型重点的紧凑视觉、就近主次操作、反馈/证据/复核与返回、文件/历史/恢复可操作且无模拟成功。执行必要 type/build 与代表性真实端到端，给出0.0.0.0的独立产品预览、宽窄屏视觉原件和操作结果。组件/合同专业已有有效证据不机械重跑；由toga拥有正式产品专业设计接受，lope接收目标/证据与整体交付完整性。

## 已确认的组装起点

## 当前组装切片

唯一执行者 nime，2026-11-16：正式九入口组装与service/local真实集成完成。coder逐入口Layout/Block自检已完成，toga在#18423及其product-acceptance-2026-11-16/review.md正式接受service-v22/local-v21，5项专业差异闭环且无设计阻塞。最终6199/0.0.0.0/PID362960供应受接受的不可变资产，原root/local45785/runtime6201保留；6202/PID339095/local34409候选继续保留。最终service严格声明/browser闭包build、local严格type/build、2应用边界/无环检查通过；10+6+3+4组真实路径及5项只读增量按准确版本/状态保留，不重复绿色领域写入。最终21份实际HTTP资产匹配，原23份authoritative业务原件逐字节保留，14份Native缓存另记（3份正常变化）。原Feedback回读、显式Context宽/390图像/目录焦点、用户裸contexts地址、local真实Source文本均通过，0pageerror。原5432/PID3240431和6198/PID3657943仍HTTP200，未替换。结果/运行state/限制见coverage-repair/README.md、final-host-v22-results.json与preview-final.json；Delivery完整性由lope收口。
- service 当前入口 `workbench/src/App.tsx` → `experience/WorkbenchFrame.tsx` → `service-feedback/ServiceWorkbench.tsx`；唯一 `ServiceBoundary` 拥有 client/准入，换 generation/namespace 撤回旧视图。不能以新外壳重复建client。
- `service-feedback/navigation.ts` 的旧 hash/原locator需保留：`#/feedback?space=...&feedback=...`、`#/contexts?...&fromFeedback=...`、`#/service-inspection?...`；原地址含query/fragment时仍走URLSearchParams。新增九入口属于导航扩展，不能把prototype路径及样例ID作为领域身份。
- local 当前入口 `workbench/local/ui/src/app/main.tsx` → `focused/FocusedWorkbench.tsx`；`/current`、`/reviews`、`/history`、`/projects/...`、`/recovery`各有现成组合与配置前提。跟随实际Session/current/history/recovery供应，不将未配置能力做成空白假页面。
- `workbench/scripts/build-current.mjs --out /absolute/new-empty-output` 可构建声明+浏览器闭包到新独立目录；不能清理共享dist。完整根构建/资产安装与并行任务协调；最终预览用隔离候选输出和新端口，不覆盖运行的5432、6198实例。

## 文件评审能力补齐决定

2026-11-16：已核实原型的文件编辑保存不只是Feedback载体；当前local Source缺少任意已配置来源内的文本读取/条件保存合同。由nuza补齐最小原生Zod/oRPC与provider，复用source身份/相对路径/准入；明确UTF-8边界、只读拒绝、路径/软链接边界、原版本冲突、保存效果。coder消费该合同，不自行实现Node文件存储，也不以假保存代替。此新接口不阻止已有Feedback/Context/Native/历史/恢复的组装开始，待接口到位再完成文件编辑切片。

## 可消费接口（已确认）

- UI从 `@dancingai/ui` 导入 `WorkbenchShell/WorkspaceLayout/SubjectLayout/TaskPage/Panel/NavigationItem/QueueItem/StatusIndicator/RelationLink/SearchField/Fact/ReplyComposer` 与同名Props；`Surface variant="workbench" density="compact" theme="light"` 显式选择产品视觉。类型权威在 `packages/ui/src/patterns/workbench-{layout,controls}.tsx`。`WorkspaceLayout` 自带窄屏证据触发器和受控`evidenceOpen/onEvidenceOpenChange`；`SubjectLayout`的header/body/editor保持同主体。不要复制prototype CSS/创建第二组件体系，缺组件直接找toga。
- [领域与调用模型](../../../workbench/.docs/domain-model.md) 已覆盖稳定公用imports、九入口profile、原生字段到组件props及完整输入结果链。FeedbackClient/localFeedbackClient/native/history/lookup 均复用当前正式链；文件新合同由nuza追加，不阻塞其余组装。
- toga继续CSS/UIUX/真实宽窄组件场景；nuza继续文件原生合同/provider。coder与两位直接对齐消费接口，只有跨边界选择或集成阻碍报告lope，避免逐条转发。


## 历史候选与局部接收（用户拒收全入口）

service-v7：唯一Boundary继续持有准入/client/设置Dialog，连接与范围收拢到Shell header；显式fit=container与Viewport根约束，TaskPage灰画布内白Workspace，三组导航、单套搜索/状态、16px主体题名和Lucide主次动作。原图放大/下载使用原字节与canonical Dialog；嵌套Escape修复由toga拥有。自检查canonical DancingAI默认关闭，可从连接设置/权限页明确启动，未改Runtime UI或playground入口。

local-v9：通过原CurrentFilesProvider.button槽接canonical Button，保留Page原业务和recovery；窄屏次要队列操作在Dialog中，搜索/状态一直可达。反馈短屏原34% editor上限实际截断已保留原件并修正组合；最终检查包含完整editor/按钮、中心命中、原草稿与菜单焦点。

- service正式声明与browser闭包构建：`/tmp/workbench-redesign-nime-service-v7`；8条真实产品路径结果见[service-results](../../../workbench/evidence/assembly/service-results.json)，原独立实例运行状态保留在preview-service-final-v7.json。当前本地新候选仅改变应用组合，不重复原生合同专业套件。
- local原10条真实Source条件保存/冲突/unknown、Feedback/handling/Review/固定share、历史/恢复及profile路径见[local-results](../../../workbench/evidence/assembly/local-results.json)。历史/原操作资料来自明确选择的真实producer关闭字节：local/test/fixtures/original-focused/manifest.json，recordedAt=2026-10-10T17:28:42.234Z；本轮证明当前reader/HTTP/UI读取与原回执观察，不证明本轮新生成legacy历史或生产用户资料；不进产品默认配置、不恢复退役producer。
- 共享组件/原生合同专业已有绿色证据不重跑；应用边界/旧历史路由/原回执校验7项通过，local类型检查与独立build通过。受影响几何原件位于[final-geometry](../../../workbench/evidence/assembly/final-geometry/)，含v8实际短屏截断留档。最终local-v9受影响检查与lope体验接收均已完成（接收消息#13106），Task completed。


## 上一候选的局部接收记录（不构成当前完成）

lope在消息#13106实际读取并接收local最终宽/320/390×600初态及滚动后原件，确认单行54px工具条、canonical按钮、就近主体动作、完整137px editor/保存命中和短屏局部正文滚动；service-v7已有接收保持。Task由唯一owner nime置为completed，Delivery由lope关闭。

- [完整验收汇总](../../../workbench/evidence/assembly/README.md) / [构建与类型结果](../../../workbench/evidence/assembly/build-checks.json)：service-v7严格声明+browser闭包生产构建通过；local当前TypeScript检查与local-v9独立生产构建通过，应用边界/原历史locator/原回执校验7项通过。现有大chunk提示保留；未清共享dist，不重复专业绿色原生合同/UI套件。
- [service 8条真实路径](../../../workbench/evidence/assembly/service-results.json)，[原local 10条](../../../workbench/evidence/assembly/local-results.json)，[local-v9受影响6条与0错误](../../../workbench/evidence/assembly/final-geometry/local-results.json)，[canonical Button真实reply/report 2条](../../../workbench/evidence/assembly/local-canonical-buttons.json)。原副本历史/原回执观察与当前新Review/share、service原请求恢复的不同证明范围见验收汇总；无模拟成功。
- 最少最终视觉原件：[local宽屏](../../../workbench/evidence/assembly/final-geometry/local-feedback-1440x1000.png)、[320](../../../workbench/evidence/assembly/final-geometry/local-feedback-320x844.png)、[390×600初态](../../../workbench/evidence/assembly/final-geometry/local-feedback-390x600.png)、[390×600阅读](../../../workbench/evidence/assembly/final-geometry/local-feedback-390x600-reading.png)。同名JSON保留editor/submit矩形和中心命中；600高local bottom=587/550.41、service=587/579，完整主提交在viewport内。
- [当前运行状态](../../../workbench/evidence/assembly/preview-final.json)：service `http://192.168.2.178:6199/dancingai/ui/`（0.0.0.0:6199），local `http://127.0.0.1:45785`（原loopback准入），owned PID4023876；两者HTTP200。原5432/PID3240431与6198/PID3657943继续监听，6198 HTTP200。只保留本任务隔离目录与进程用于评审，不清理用户数据。

明确限制：当前Native用实际插桩React目标验证组件树，不扩称认证Native历史或全部profile；处理partial与更广未知组合沿既有原生caller/专业证据；历史副本仅证明固定原字节阅读和原回执观察。OS软键盘/辅助技术、生产迁移与切换既有实例未在本轮执行。


## 用户拒收后的重新打开

用户拒收多个非反馈页面，指出contexts基本无样式；消息#13239要求暂停完成/Delivery收尾。Task恢复active，唯一owner仍为nime。此前lope接收不能代替用户对完整九入口的接受。当前先诊断现运行contexts与全入口的资源链、canonical组件与语义组合覆盖，再在原组装范围完整修复同源问题；保留现运行服务、原回执和数据。

## 本轮最终交付（替代前述局部完成判断）

- [coder自检](../../../workbench/evidence/assembly/coverage-repair/self-review/review.md)与[toga正式产品专业接受](../../../uiux/evidence/product-acceptance-2026-11-16/review.md)：九入口/双profile及5项纠正已闭环，不能把旧lope图像观察当专业结论。Overview恢复四指标/关注/连接/路径/留存；Context冷深链与同reader/lane；local原journal主输入/结果/独立回执；跨资源关系；Native具名Document与真实预览边界。
- [最终构建/类型](../../../workbench/evidence/assembly/build-checks.json)、[定向真实只读证据](../../../workbench/evidence/assembly/coverage-repair/professional-corrections/README.md)、[最终6199集成](../../../workbench/evidence/assembly/coverage-repair/final-host-v22-results.json)、[运行state](../../../workbench/evidence/assembly/coverage-repair/preview-final.json)。原历史证据是明确选择的关闭producer字节，不称新legacy历史；Native为真实插桩React目标，不扩称认证历史/全部profile。
- 产品预览http://192.168.2.178:6199/dancingai/ui/，local http://127.0.0.1:45785，PID362960。所有操作由原client/provider执行，无复制fixture进产品、无模拟成功、无未知重发；未清共享dist、未改rune默认入口或hero Runtime UI，保留.local及用户数据。现有大chunk/dynamic-import提示保留；OS软键盘/系统辅助技术/生产全部数据权限不在本轮代表路径证明范围。
