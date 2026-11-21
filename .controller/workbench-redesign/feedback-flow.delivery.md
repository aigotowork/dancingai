---
schema: delivery
description: 将Feedback与Context落成可操作的完整任务链，复用现有真实业务实现并完成同数据设计对照及真实服务接入。
status: completed
stages:
  supply:
    description: 确定Feedback整页及披露区域的组件边界、原生派生props和确定性场景供给。
    status: completed
    tasks: [./tasks/feedback-design.task.md, ./tasks/feedback-contracts.task.md]
  integration:
    description: 实际组件消费、完整工作台导航与Feedback/Context连续性，独立运行及专业验收。
    status: completed
    tasks: [./tasks/feedback-integration.task.md]
    depends_on: [{stage: supply, condition: 相关Block边界和可消费合同已可用；其他设计和Mock实现不阻挡独立勘查及编排。}]
---

# 目标与接收边界

用户在[UIUX对齐](./uiux-alignment.delivery.md)后明确要求快速继续实际实现。当前全站Sitemap和源映射已成立，Context有同数据组件闭环，既有产品亦有九入口实现；本批补齐Feedback到Context的连续工作体验，交付可操作的完整页面及真实接入，不把结构占位或一个组件场景当全流程。

本批已完成并接收三位专业owner的贡献：真实Feedback/Context/原请求任务链、同源整页对照、canonical消费与专业接受、正式结构和当前模型更新均已交付。运行入口及证据见下文；其他七入口保留原实现和真实能力边界，不将本批完成扩展成全站全部provider已接通。

范围：服务准入与范围→会话/独立评论队列→有序成员和原评论主体→关联Context及原材料→返回原会话/评论/筛选并保留草稿→回复→报告处理→人工独立复核→异常时查询原请求回执。包括新建/追加会话及多评论编辑、只读、缺项、partial/unknown和390窄屏披露。沿用已完成[统一反馈模型](../../.docs/designs/unified-feedback.md)、[服务工作区](../../workbench/src/service-feedback/README.md)与原生合同，不改业务状态含义或创造第二协议。

本批复用现有九入口外壳与真实页面；全工作台预览应能导航，Feedback/Context主链真正可操作。文件、历史、Native各自能力和准入继续保持真实边界，本批不承担下一批Source/History重构，也不能用模拟资料掩盖缺失provider。

## 职责与依赖

| 角色/绑定 | 拥有贡献与接收条件 |
| --- | --- |
| lope | 原目标、范围、Sitemap引用、依赖/资源协调和最终完整性判断；读取专业记录，不代读截图接受 |
| workbench-uiux-design-tipi / design-system | 整页Layout/Blocks/关键Component与隐藏区域、canonical缺口及原型/同数据参考；对实际宽窄主路径和披露作专业对照，与coder直接闭环 |
| workbench-uiux-contract-vune / domain-contracts | 真实API/数据与view边界、可import声明、同源fixture与typed Mock construction/reset，明确partial/unknown/权限/材料归属；与coder直接接通 |
| workbench-uiux-consumer-zelamo / coder | 正式Feedback/Context实际组装、导航与草稿连续性、预览与真实provider接入、适当类型/构建/任务检查及视觉自检 |

三者沿上一批绑定继续新Task，均不再子委派。设计与合同并行，已有可消费接口即释放对应实现，不等全站文档。共享文件短时修改由owner直接约定；原生API/公共Page能力若有实际缺口，先报告原owner，不接管其他会话写范围。

## 完成保证

- Feedback页面和披露是真正具名组件的组合，使用同一canonical UI及稳定设计身份；可追溯到当前composition/Sitemap，不仅新增标记。
- fixture供给覆盖会话和独立评论，实际consumer调用原生派生client；Context沿既有同源模型，原Annotation/Response材料分别归原owner。Mock与真实服务结果分开标明。
- 原会话/评论/范围、集合/筛选/分页、回复草稿和材料侧面在相关披露/返回中持续；只读没有写能力，unknown/partial保持冻结原请求并仅查询原回执，不自动重发。
- 新建/追加、多评论原输入和逐项结果可读；普通状态、处理声明和人工复核分别按原合同提供。独立回读证明实际写入，不能用Mock成功作生产效果结论。
- coder执行受影响类型、隔离构建和有限主路径/恢复/窄屏操作；设计owner直接审查实际整页及关键Block，集中反馈后闭环。已过且未变的原生业务检查不机械重跑。
- 独立全工作台预览监听`0.0.0.0`空闲端口，主链有真实服务自有数据接入；另有可reset的受控场景用于失败/缺项专业对照。交付明确入口、数据来源、重置/启动方式、观察版本和未覆盖能力。

保留6196/6198/6199/6202/6210及其原资料、`.local`、私有恢复文件和共享输出；不替换既有运行资产。允许使用自有新临时根、空闲端口及明确拥有的隔离build目录。共享dist构建需与正在进行的owner协调，无需冻结整个项目。

## 已接收结果与当前入口

| 用途 | 当前交付 |
| --- | --- |
| 实际服务工作台 | [6211](http://192.168.2.178:6211/)，正式API binding与自有files provider、真实采集Context；监听`0.0.0.0:6211`，最终PID1992177 |
| 可重置受控工作台 | [candidate](http://192.168.2.178:6212/candidate) / [reference](http://192.168.2.178:6212/reference)，原生派生native-v2 Mock、六类场景和整页披露；监听`0.0.0.0:6212`，PID1822683 |
| 启动、重置与数据边界 | [preview README](../../workbench/feedback-preview/README.md)；真实host最终e产物为`/tmp/zelamo-feedback-current-20261116-e`，沿用原NDfc7c根与原请求身份，未重建seed或重放业务写入 |
| 全站设计结构 | [Sitemap](http://192.168.2.178:6196/#sitemap)、[正式源](../../uiux/sitemap.json)、[组合设计](../../uiux/systems/product/workbench-composition.design.md#feedback完整流程同源实现批次) |

[合同Task](./tasks/feedback-contracts.task.md)已completed并接收：四个view props被实际组件消费，原生派生client/准入边界、确定fixture、可reset Mock与真实seed投影均已接通；当前定义归[领域模型](../../workbench/.docs/domain-model.md#feedback-完整流程原生-view-边界同源供给与真实-seed)。有限供给检查及candidate/reference实际calls、真实seed的scope/材料归属由该owner接收，不将Mock成功当持久效果。

[实现Task](./tasks/feedback-integration.task.md)已completed并接收：正式组件具名组装、原会话/评论/集合/筛选/分页/草稿/Context侧面往返、Response材料归属、新建与追加、回复/处理/复核/普通状态和原回执查询成立。[检查索引](../../workbench/feedback-preview/evidence/check-status.json)集中链接13组受控UI、受影响types/build与19项Runtime回归、真实六类UI效果和独立回读、七原lookup及全部失败原件；lope不重复执行。

[真实运行](../../workbench/feedback-preview/evidence/real/runtime.json)与[最终e只读发布观察](../../workbench/feedback-preview/evidence/real/publication.json)分别证明业务效果及最终CSS/标识产物：白屏已消失，reply/report/confirm/status/append/new均由fresh public client读回；最后只读观察保留原root/seed/成员，Context visual与Annotation Resource均逐字节等于原采集PNG，390长Handling关闭/焦点/无横溢及0pageerror成立。复核有独立说明、声明author与明确checkbox，认证actor仍同preview-user，不宣称跨账号复核。自有根文件总数包含采集原件，不全是领域记录。

设计owner的[设计Task](./tasks/feedback-design.task.md)已completed并接收：[最终专业报告](../../uiux/evidence/feedback-native-v2-review-20261116.md)接受整页、native会话扩展、全部已声明披露和Context往返。13状态完整配对图均已由其审查；390材料state→Context→原会话/评论返回、字面draft/侧面连续、Handling basis/关闭焦点均实际操作，唯一实质修正为长说明挤压关闭按钮，已在真实e产物观察后专业接受。UIUX `feedback-flow`实际iframe场景已加载真实会话和Reply、保留父host路由且0pageerror；嵌入容器仍需本地滚动，不称默认全内容同屏。共享Layout/controller/Create/Handling/More/Context属于同实现消费，不能冒称独立像素重建；reference独立队列/原主体/正文差异保留review。两批配对报告的incomplete/review原状态保留，未造合并绿报告；lope消费专业记录，不代读截图接受。

Sitemap按tipi最终归属回写：会话Block实例位于主体header、原Annotation对象头之前；discussion保持关键Component，原操作结果Component归reply parts，不加wrapper。[本批结构证据](../../workbench/evidence/feedback-flow/sitemap-validation.json)由当前原生reader接受九页、57 Blocks、72 Components及94导航。旧结构证据保留，未重复导航browser或专业图。

## 必要修复、历史与剩余范围

真实生产browser曾因Runtime Issue将URL/route误用256字符ID限制而在React启动前白屏。bamoze/nizeda确认无冲突写后，zelamo在本Task扩展范围修复统一constructor/request/captured scope边界，沿当前原生位置合同4096字符，ID仍256；保留完整opaque业务地址、短URL截图anchor与screenshotRoles，长地址截图使用独立page锚点，原URL仍在scope。19项相关回归覆盖安装、动态采集、冻结保存与原mutation回读；最终生产e已通过严格构建且无Mock/fixture。此为真实主链必要兼容修复，不代表任意长度位置均支持。

首次构建143与第二次nohup未形成执行分别保留，原因未明，不归因其他实例；后续持有前台会话的构建成功。原白屏、脚本隐藏Dialog/关闭定位错误及窄修补测均保留在指定owner原件中，只补受影响保证；未重派发已成功业务操作。lope已纠正最初将host启动过早描述为页面可用的判断。

本批保留6199活动产品及其他既有资产、资料、`.local`和私有恢复文件，不据独立预览完成切换它们。6210最终只读观察未监听，本批未发其信号、改资料或重启；当前Context主链沿6211/6212继续。

本批完成边界为Feedback/Context/原回执任务链；其他七入口仍按既有实现和实际profile能力呈现。6211未配置Native Runtime、本地Source文本或History provider；不将可见导航当成这些provider已接入。输入记忆仅当前窗口，未承诺刷新恢复；unknown/partial由受控场景验证，真实服务写入与只读另证。Source文件→评审/固定交接→历史/恢复，以及管理投影/Native适配仍按原后续次序推进，本批不将其登记为已实现。
