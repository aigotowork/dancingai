---
schema: task
status: completed
agent: workbench-uiux-consumer-zelamo
description: 将Feedback和Context组装为完整可操作工作流，提供全工作台预览、真实服务接入及自检证据。
---

贡献与范围见[Feedback完整流程交付](../feedback-flow.delivery.md)。延续coder绑定，与tipi/vune直接协作，不再派agent。先勘查完整相关源码与现有统一反馈集成，复用真实实现；已可用合同即消费，不等待无关设计文档。

拥有正式service Feedback/Conversation/Layout/Create/Handling相关实际consumer、必要Context导航连续性修正、隔离全工作台预览及定向检查。共享UI由tipi拥有，view供给由vune拥有，新文件先约定；不重建业务服务或第二UI库。现有九入口保留真实导航和能力边界，默认预览需让用户可进入Feedback主链，不仅一个脱离应用的组件。

实现并操作范围/队列→会话/原评论→Context/材料→返回同主体/筛选/草稿→回复→处理声明→人的独立复核→异常查询原回执；包含新建/追加多评论、只读/partial/unknown、390披露/返回与焦点。自己对照原型/同数据参考，与tipi直接修正。保留原native业务效果/身份约束，不用Mock证明真实保存。

提供监听`0.0.0.0`空闲端口的独立全工作台：用自有新数据根接真实服务验证读写与独立回读；可reset受控预览消费vune Mock供专业对照与失败路径。你选择合适现有启动方式，不创建独立安装。6211/6212开始时空闲，保留6196/6198/6199/6202/6210、运行资料、`.local`与共享输出。构建只写新隔离目标；必要共享产物与owner协调。

集中执行受影响类型/build、完整代表流程及异常/只读/窄屏有限检查；不重复未变化的已过原生套件。交付入口/命令/PID/fixture与实际API供给、操作和真实效果证据、coder对照结论及tipi专业报告链接。更新当前工作区说明与本Task，明确本批覆盖Feedback/Context，其他页面沿原实现和后续批次。

## 执行 · zelamo

已完成完整链路勘查：现ServiceShell/ServiceWorkbench、ConversationWorkspace、FeedbackDetail/Create、HandlingPanel、Recovery与Context均复用，初批只提取`useFeedbackDetailController`共享真实编排、提供已供给source的React Provider，并新增Context展示记忆与request-return UI记忆。UI记忆按namespace/client lifetime+generation/space/resource分区，不存domain记录；Context rail与目录共用lane、保持各Annotation/Response材料选择，Recovery保原会话/筛选，不给原业务请求增加字段。

新独立宿主计划`workbench/feedback-preview`：6211使用自有新临时files provider与正式API binding、UI构建，实际submit/reply/handling后独立client回读；6212使用vune full native派生Mock并完整ServiceShell九入口，另有tipi reference。所有旧端口/资料保持，不另派agent。vune拥有native fixture与真实预览seed投影，tipi拥有reference/composition与专业判断；双方已直连冻结接口。后续整批完成宿主/稳定标记与代表运行脚本，再集中type/build/视觉与真实回读。

### 真实host启动阻断的原生修复

6211首轮browser白屏已由stack定位到自动Runtime安装的IssueService：url/route沿通用`readOptionalIssueText → readIssueId`误用256字符身份限制，合法会话+Annotation完整URL超限使React启动前同步throw。lope据根维护地图将本任务必要修复范围扩展到`packages/inspection/src/runtime/core/issue`相关URL/route校验与其实际消费链，仍由zelamo作为本批唯一实现owner；正在向此前Inspection工作owner确认无共享写冲突，不要求其另做实现。

保留原生opaque业务地址，不截断或改写路由来绕过错误；沿当前原生合同统一URL/route与身份ID各自边界。修复应覆盖原生实际保留/请求/采集路径，不能仅让构造器通过而在后续同地址再次失败。必要长地址回归与真实生产browser复核由zelamo执行，原业务供给suite和无关视觉不重跑；若发现原生模型冲突再向其domain owner明确交接。更新准确模型/测试与受影响构建，保留旧白屏原件，真实UI流程继续本任务原接收边界。

## 集中运行观察 · 2026-11-16

- UI增量`tsc`通过；完整preview严格`tsc`最终exit0。正式隔离current build `/tmp/zelamo-feedback-current-20261116-c` exit0，4872模块，包含strict当前入口声明检查；Mock/fixture不在生产闭包。
- 受控`0.0.0.0:6212` PID1822683，完整ServiceShell九入口。13组实际UI操作均通过：同源fixture/calls、有序会话与各草稿、Context lane/返回/筛选/分页、Response原owner材料、reply/report/独立review/普通status、多评论新建与追加、unknown/partial/refused原请求lookup、只读、390 Escape/focus/返回、reset分区。初轮3个脚本定位失败原件保留，窄修后补测2+1通过，均无pageerror。最终v2 fresh供给见`workbench/feedback-preview/evidence/final-supply/supply.json`，合同owner已只读核对。
- 真实`0.0.0.0:6211` PID1888970，新根`/tmp/workbench-feedback-real-07tVQN`，正式binding、6Review/8Annotation共30native saved步骤，另client读回首会话ordered[0,1,2]及open Annotation成立。实际Context来自owned sample DOM/PNG；seed不伪造历史。状态`/tmp/workbench-feedback-real-state.json`。
- 历史初次启动失败（后续已修复）：生产Vite自动Runtime安装把完整合法native深链location.href交给IssueService；`issue-clone.ts`的readOptionalIssueText复用256字符ID限制，`issue-service.ts:157`抛`Invalid url`，React之前白屏。`evidence/real/failure.json/png`保留，无UI写入；已报lope协调Inspection owner修统一URL/route边界，不截断opaque地址、不绕过原路由。
- 构建执行异常分别记录：首次foreground无诊断exit143；第二nohup脚本仅写UTC开始且整个进程消失、未产生退出码和目标；第三持有foreground session到结束成功。未归因其他实例。旧实例/资料和共享输出均保留。

### 必要原生修复

lope已扩展本Task授权consumer补此次真实主链揭示的Inspection Issue URL/route边界。`readOptionalIssueLocation`沿现native runtimePresence的4096字符上限，保留原trim/NUL/非空语义；constructor、显式request、动态captured scope/preview均用同helper，身份仍256。完整URL/route原样进retained request/Issue，不截断为标识。截图page target仍有独立512 anchor合同：短位置保持旧anchor，长位置用原显式page target或`current-page`标签，完整位置继续留原scope。未改变可选screenshotRoles行为。

增加有意义长opaque地址回归到原`issue-scope-capture.test.ts`：install→原request→动态capture→冻结preview保存→原mutation replay/retained read；4096接受、4097拒绝、ID257拒绝、trim/NUL拒绝。两组相关vitest19/19通过，含原14截图role/冻结preview用例；Inspection增量严格tsc通过。4096仍是native观察位置边界，不把Feedback provider的16384 UTF8 byte地址限额当作本合同，亦不宣称任意长度深链均获支持。

## 最终运行 · 2026-11-16

生产e `/tmp/zelamo-feedback-current-20261116-e` strict当前声明/build通过，4872 transformed / 4871 recorded browser modules，closure不含fixture/Mock。共享UI仅增量styles生成，不清dist；最终包含专业修正的390长Dialog标题关闭按钮nowrap/不收缩与正式K/parts markers。

当前真实`0.0.0.0:6211` PID1992177，继续原数据根`/tmp/workbench-feedback-real-NDfc7c`、原seedRequestId `preview_seed_1957442`、原8Annotation/6Review初始身份及所有后续真实写入。最终host用`REUSE_PREVIEW_STATE`只重新读回，无seed/重放；当前首Review5成员证明追加保留。精确当前入口/IDs/端点/PID见`/tmp/workbench-feedback-real-state.json`。受控`0.0.0.0:6212` PID1822683，candidate/reference同v2原生派生供给。

真实UI六类效果全部fresh public client独立回读：reply；report令open→addressed并新增processing Response；人的confirm令→resolved并新增review Response；普通setStatus令→open且Response数不变；原Review追加两独立Annotation后成员3→5；new Review两独立Annotation/有序成员2。confirm单独填写记录人/说明/checkbox并明确选processing basis，但认证actor仍同preview-user，不声称跨认证账号复核。六个唯一UI写请求无重发；含seed七原lookup均found；58个自有根文件（含采集原件）；0pageerror。一次脚本Create内双“关闭”定位失败原件保留，续跑只做未完成new/材料/原lookup。证据`workbench/feedback-preview/evidence/real/runtime.json`，合同owner已只读核对literal input、scope、材料归属及native状态变化。

e发布后仅只读观察`real/publication.json`：Context visual/Annotation Resource分别与原52549-byte采集PNG逐字节一致，390长Handling关闭按钮52.02×32.19、nowrap/flexShrink0、点击回原trigger且无横溢、0pageerror。真实宽/390材料/最终Handling图已由coder直接读图，层级/固定draft/真实材料清楚；专业整页/Block与差异判断归tipi，见`uiux/evidence/feedback-native-v2-review-20261116.md`。受控Create URL准备race仅宿主等最终reading ready后点击，两侧准备均通过，不改变生产Create或业务写。

总体检查与原件索引`workbench/feedback-preview/evidence/check-status.json`；启动/重置/复用root/能力边界见`workbench/feedback-preview/README.md`。其他七入口沿原实现和实际provider边界，不额外模拟Native/Source/History。旧6196/6198/6199/6202/6210未被本批发信号或修改资料；最终只读ss观察6210未监听，已报lope，不自行恢复或归因。

lope已于#33429确认本实现Task接收边界满足，标completed。tipi于#33510交付[最终专业报告](../../../uiux/evidence/feedback-native-v2-review-20261116.md)：13对最终图均已查看、真实e的390关闭/焦点修正接受；其余native适配与剩余边界由报告准确记录。专业报告归设计Task，不扩张为用户最终接受或其他七入口的同数据验收。
