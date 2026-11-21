---
schema: delivery
description: 将已认可的 Workbench 原型落成共享设计系统、原生领域合同和真实管理后台。
status: completed
stages:
  foundation:
    status: completed
    description: 设计系统封装、实际产品设计专业对照与领域合同对齐。
    tasks: [./tasks/design-system.task.md, ./tasks/contracts.task.md]
  assembly:
    status: completed
    description: 使用确定的组件和原生合同组装正式 service/local Workbench，并验证真实任务。
    tasks: [./tasks/assembly.task.md]
    depends_on: [{stage: foundation, condition: 组件公开接口、原生类型及调用路径已可由 coder 消费；提供方剩余实现可继续，集成验收前完成。}]
---

# 当前目标

用户已认可 [Workbench 原型](../../workbench/prototype/README.md)，并明确授权依次安排 design-system、domain-contracts、coder 完成正式产品。原型服务 `0.0.0.0:6198` 保留作为对照，不能以原型样本替代真实服务。完成标准是实际管理后台符合原型的信息组织、紧凑视觉和就近操作，同时保留身份、权限、状态与恢复保证。

Lope负责目标、范围、跨域决定及交付协调；设计系统专员toga拥有共享组件、视觉规则与正式产品对认可原型的专业设计验收；合同专员拥有领域对象、数据、操作语义和原生服务边界；codernime在可消费接口形成后负责组装、真实接入、必要集成验证及逐页面/业务Block对照自检。coder与设计专员直接修复和复核差异，lope不代替专业者逐图接受。不再委派子代理。各Task记录其唯一执行者、证据和剩余工作。

## 保留的职责与边界

九入口：工作总览、反馈处理、现场材料、在线检查、文件评审、历史记录、操作恢复、资源与能力、连接与权限。Feedback/Context/Runtime/Review/Issue/File/Handoff/Request/Receipt/Space/Project/Source 语义沿原生 owner；组件、元素、附件和回复的局部入口保留。service 与 local 是同一应用的明确 profile，不要求某个 profile 展示其未被准入的能力。原型的样例计数、模拟在线和模拟成功不能进入正式产品。

优先主链：范围与身份 → 找到反馈 → 阅读显式关联现场 → 返回同主体和草稿 → 回复 → 报告处理 → 人工独立复核。并覆盖未知结果查询原回执、只读准入、本地文件来源/草稿/交接、历史独立阅读与在线连接改变。默认紧凑多区域布局；窄屏局部披露并保持任务、主体、输入与焦点。

## 协作与检查

设计系统和合同可并行梳理；彼此交付稳定类型、属性和行为约定后即释放 coder，无需等待不相关的全部页面视觉细化。coder 不得另造控件、领域模型或协议。发现真实能力缺口，交回相应专员闭环，不能伪造成功、隐藏入口来宣告完成，也不能将所有资源套统一 CRUD。

当前并行项目：lili 正推进统一 oRPC + Zod / 派生 client/SDK，rune 推进 Runtime playground 默认开发入口，hero 维护 React Runtime 检查接入。已发出范围告知。合同专员先对齐 lili 的原生合同写入 owner；不改其统一生成体系。设计/组装不改其他项目默认启动、Runtime 生命周期及正在运行的实例。根 workspace 唯一安装/构建，保留 .local、私有恢复文件、用户数据和运行实例。

必要验证执行者：设计专员做组件/场景检查，并按实际Page Layout/业务Block核对正式产品与原型，拥有专业设计结论；合同专员做受影响原生合同及调用链检查；coder做正式产品build/typecheck、真实service/local代表路径、宽窄浏览器交互与原型还原自检。lope检查原目标是否完成、专业结论是否有依据、必要差异是否闭环及运行交付，不再代替设计专员看图验收，也不机械重跑通过检查。原型43条断言只作为场景依据，不当正式接入证据。生产部署、真实数据迁移/破坏和切换用户既有实例不在本次自动操作范围；本任务拥有的隔离6199实例切换已获授权。

## 当前接收边界

toga已完成实际产品对认可原型的专业对照，并接受service-v22/local-v21；九入口Page Layout/业务Block、双profile真实能力适配、1440/390配对和受影响320操作的具体结论、失败与限度见[专业review](../../uiux/evidence/product-acceptance-2026-11-16/review.md)。五项实质差异由其直接与nime闭环：总览连接/路径/最近留存、Context显式深链初始图像和刷新连续性、local恢复原输入/回执优先、Native当前Document上下文、跨资源关系与方法阅读。设计系统Task和合同Task均completed，foundation完成；不是像素相等或生产用户最终接受。

nime已按既有授权将本任务6199/6201/local45785切换到service-v22/local-v21（PID362960），保留原隔离root。最终运行集成通过，Assembly Task completed，lope已消费coder自检、toga专业结论与应用实际集成结果，Delivery完成；未重复专业看图或已绿业务写入。数据保留准确范围为23份authoritative Source/反馈/附件/Context/历史/journal/receipt原件逐字节相同；其余14份native索引/缓存/lock/WAL独立记录，其中3份正常读取变动，不能宣称37份字节均不变。

最终产品：[Workbench](http://192.168.2.178:6199/dancingai/ui/)，监听`0.0.0.0:6199`；用户原[现场材料地址](http://192.168.2.178:6199/dancingai/ui/#/contexts?space=assembly)已验证。local保持`http://127.0.0.1:45785`的原本机准入。准确进程、不可变产物与root见[preview-final](../../workbench/evidence/assembly/coverage-repair/preview-final.json)。[final-host-v22-results](../../workbench/evidence/assembly/coverage-repair/final-host-v22-results.json)证明21份实际HTTP JS/CSS与被接受产物逐字节匹配、原23份资料保留、原Feedback独立读取、Context宽/390图像/目录焦点、用户裸contexts地址和local原Source文本，0pageerror。[protected-instances](../../workbench/evidence/assembly/coverage-repair/protected-instances.json)记录5432/PID3240431与6198/PID3657943均原PID及HTTP200，未被替换。最终build/type/应用边界及真实路径按准确版本范围归[证据汇总](../../workbench/evidence/assembly/coverage-repair/README.md)，不宣称新bundle重新执行了全部旧路径。

完成范围为实现、代表任务验证、专业设计接受与本任务隔离host交付。认可原型与产品数据不同，本轮未建立同fixture合同Mock，专业结论来自实际Layout/Block/交互及明确能力适配，不证明像素等同或首版同数据视觉基线。历史输入为明确选择的2026-10-10关闭producer原件；Native当前session未提供安全实时预览，认证历史依独立profile；快捷导航非跨域对象搜索。OS软键盘、系统辅助技术、生产全部数据/权限和用户最终接受不在本轮代表状态的证明范围内。

## 职责纠正与历史诊断

用户质疑为什么一直由lope读取图片而不是设计专员和coder对照原型。确认协作缺陷：coder自检与设计系统实际产品消费验收没有完整归位，lope用逐批看图代替专业者的整页对照，形成串行小修与错误接受。已将实际产品专业验收交toga、逐页Layout/Block自检及修复归nime，两者直接闭环；原先lope的图像观察保留证据价值，不能作为最终专业设计通过。收到暂缓指令前nime曾按原授权切到service-v19/local-v18；这不等于设计通过。此次专业对照在后续版本明确发现并修复五项遗漏，最终结论以上节及专业review为准。

2026-11-16用户指出多个非反馈页没有还原原型，并以 `6198/#/contexts` 与 `6199/dancingai/ui/#/contexts?space=assembly` 作直接反例。此前整体完成判断撤回，assembly重新active；先前service反馈/local反馈/Source的有限接收保留历史范围，不能代表九入口已完成。当时正式页存在旧`--wb-*`变量失去定义、布局迁移后旧选择器失配，以及目录/对象头/阅读侧面等业务组件未完成设计系统消费。根因原件见 `workbench/evidence/assembly/page-coverage-before/`，nime负责完整页面迁移及coverage-repair，toga提供canonical组合/真实缺口支持。逐入口对照原型的信息组织、局部操作、视觉和真实profile状态，不以路由可达/HTTP200/类型检查替代产品接收。

foundation本轮曾恢复active，原因是实际消费暴露Panel正文、非Feedback集合行、目录/阅读面板和媒体/代码承载的通用组合缺口。toga补公共接口，nime拥有业务Block与profile调用；合同Task仍completed，不复制DTO/状态机/操作注册表。组件专业检查覆盖新增接口/消费者，不重跑既有无关原生套件。

本轮foundation增补包括PanelBody/PanelGrid/CollectionRow、ListDetail panels、ReaderSurface/CodeBlock/MediaFrame、ObjectHeader panel及焦点接口、Tabs容器高度，并有新增组合/静态/真实窄视口与panel对象头检查；准确结果归design-system Task。nime已实际消费。lope当时读取v12所作的局部观察不能替代上节toga的正式产品专业结论，组件结果也不独立代表完整组装已完成。

设计系统与领域合同的准确实现、证据与限制各见原Task，不重复执行其已通过检查。nime已实际消费公开组件及原生Source调用链。早期v3的高度叠加、信息层级和窄屏主操作问题保留于[体验观察](../../workbench/evidence/assembly/lope-review-v3/review.md)；后续canonical fit/container、导航分组与源链修正及组装证据均按各自版本保留。最终设计接受归toga，真实集成归nime，Delivery由lope依据已完成职责收口。

历史证据范围澄清：不将原型fixture/模拟成功混入正式产品，不等于禁止隔离验收选择真实producer的关闭副本。`original-focused`可作为明确来源/日期的只读原始字节，证明本轮真实reader/HTTP/UI读取和原回执观察；不证明本轮生成legacy历史或生产用户资料，且不得自动进入生产默认配置。当前Feedback Review/share与service请求恢复按本轮真实写入/独立回读另算，不复活退役producer。Workbench自检查能力也保留为显式辅助入口，默认不以浮标覆盖主体提交，具体应用组合归nime。
