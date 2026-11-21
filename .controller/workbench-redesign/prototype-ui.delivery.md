---
schema: delivery
status: completed
description: 以已接受产品原型为UI母体工程化整套新Workbench，并复用真实领域服务与SDK。
stages:
  foundation:
    status: completed
    description: 原型组件工程化、九入口组合和真实数据边界。
    tasks: [./tasks/prototype-ui-design.task.md, ./tasks/prototype-ui-contracts.task.md]
  implementation:
    status: completed
    description: 新UI真实组装、完整工作路径、运行和专业对照。
    tasks: [./tasks/prototype-ui-implementation.task.md]
---

用户要求“按照这套思路去实现一套新的UI”。整体以`workbench/prototype`已认可的页面结构和视觉为基础，覆盖九入口，不能继续旧UI套壳。共享呈现组件消费演示/真实数据，原型样本不是正式领域模型。既有准入、Feedback会话/独立意见、Context、Source条件保存、History、Recovery、Native能力依其原生client复用；不另造协议，不丢失partial/unknown/readonly/原回执与草稿连续性。

三位原owner继续执行明确新Task：tipi拥有原型提取的组件/布局和专业视觉核对；vune拥有原生类型、view mapping与可消费供给；zelamo拥有应用/SDK组合和实际浏览器效果。各自不子委派。可用输入一旦交付即直接推进，不等全站文档完成。通过双方消息协调写入边界；设计不得再实现独立一套正式参考，Coder不得绕开设计组件。

新工程代码保持根workspace所有权，先由三位确认应用内部home（建议`workbench/src/product`），原型源演进为共享呈现或引用其抽取组件。原6198/6213对照、6211真实服务/root、6199及其他owner实例保留；新候选选择实际空闲端口、监听0.0.0.0。可复用6211明确endpoint，写入使用独立可识别任务资料，保留已有原请求。没有provider的入口提供同一新UI下可理解的连接/配置/恢复路径，不能把样本成功当真实实现；local来源只使用明确选择的目录。

首个可操作里程碑是新骨架中的Feedback↔Context真实主链，不是本Delivery全部完成；继续实现其余入口及可配置provider直到整套新UI可评审。验收包含原型结构/密度/高频动作还原、真实数据状态和端到端流程，Coder自己比较并操作、tipi做专业宽窄视觉判断，lope只消费结果和管理完整性。已有业务规则测试只在相关改动影响时复用；集中完成类型/构建、真实提交独立回读、原请求恢复和相应provider边界。交付新URL、运行命令、真实与未配置范围、差异和必要证据。

## 已确认的实现边界

三方已锁定`workbench/src/product`：tipi独占`presentation/**`，vune独占`model/**`，zelamo独占`application/**`、新entry/host/build及必要旧controller抽离。首批呈现导出`ProductFrame`、`FeedbackLayout`、`ContextLayout`及原型具名Block；身份与导航外控，Layout通过slots组装，纯展示props不依赖原型fixture。model与application直接消费这些组件，禁止再生成一套正式布局。此为执行边界确认，不表示组件已经交付或页面已经通过验收。

首批呈现由tipi已实际交付`src/product/presentation/index.ts`，包含原型Frame、九入口Layout、queue/subject/discussion/composer/context等具名Block与处理/创建/更多披露slots，已释放应用消费。专业还原依据正在由tipi建立：原母体侧栏216、顶栏58、队列290、证据286、标题区108及固定回复关系，390px局部披露与目录返回。当前仅成立源组件可消费，候选实际组装、数据与宽窄专业比较仍由对应owner继续。

## 执行中断观察

#36684/36685及实际agentx状态显示zelamo模型请求返回403，原文为余额和订阅额度均不足；不是源码编译失败。已保留application组装文件与presentation/model，尚无新候选上线。Sitemap现有141项定义补入新呈现模块/slot路径，设计ID和导航保持；此映射不是已实现证据。不得用组件/类型交付声称整套新UI已完成，后续须从实际application源码与未完成组装恢复。

## 恢复执行与模型交付

zelamo #36781明确报告模型请求已恢复并持续实际执行，之前403是保留的中断历史，不再作为当前阻塞。application已落盘准入/reply-status/handling/submission四类controller，旧consumer转为共享逻辑，新Feedback和Context已组装SDK；候选尚未上线，下一步其余页面、新6215入口及统一类型/构建/浏览器验证。保持原文件所有权。

vune模型Task已completed（#36774）：`model/{index,clients,feedback,contexts,workspace,operations,overview,retained,native}.ts`可消费；纯原生投影保留源值，首批已被presentation/application实际import。current strict/skipLibCheck:false与新增投影损失检查通过，不代表整套UI已验收。三处应用接线发现已交zelamo：Context空字符串默认选择、listFeedback的filter.limit、Response材料返回原Annotation。由应用owner集中修正验证，不重复模型suite。

## 新候选专业审查已开始

tipi #37341开始6215的实际showcase专业审查，1440/390 Feedback及1440 Context观察支持母体布局成立；文字Button受IconButton宽度规则挤压与长时间扰动队列由presentation owner集中修正。原型九入口18图基准归`uiux/evidence/prototype-ui-baseline-20261116/reading.md`。当前原型记录与native投影存在data mismatch，像素review不作为接受；正式真实记录及完整应用流程仍待coder提供和验证，Delivery保持active。

## 实施贡献接收

zelamo实施Task已completed并接收，准确入口`http://192.168.2.178:6215/product.html`、独立showcase `/showcase.html`，监听0.0.0.0:6215，交付PID821038、固定输出`/tmp/zelamo-workbench-product-candidate`、独立root`/tmp/zelamo-workbench-product-6215-965OWK`。启动与构建见[product-preview README](../../workbench/product-preview/README.md)。

严格类型与最终隔离生产构建通过；真实采集/Context原引用/附件字节/fresh SDK/lookup、新会话双独立意见、回复/处理、故意丢失status响应后的unknown冻结及原request lookup、Recovery与草稿连续性、九入口1440/390检查有归档证据。Resources最新搜索、五个真实关系与窄两列复核无溢出。初始driver监听错误与超时原件保留，查原回执已保存后未重发。lope按已有证据接收，不重复执行suite或读截图。

当前服务无本地Source和关闭历史配置；Files提供明确本地配置路径，History仅在原公开认证模式广告时使用原reader，Native独立准入后才读真实会话/组件，不伪造嵌入预览。九入口新UI候选成立，不等于本地文件写入、认证历史或全能力生产迁移已验证。原保护实例和资料保持。设计最终Task/report仍归tipi，父Delivery保留active直到其专业结论落盘。

最终专业复读补发现三项presentation缺陷：390队列长标题越过chip遮主体、More文字被图标宽度规则压缩、Resources关系条挤占reader；tipi已集中修源码，由zelamo重建后只复核该范围。首轮最终构建遇共享API/feedback解析失败，已停止重试并保留fixed6215及数据，待bamoze共享API/Page产物完整后一次重建；父Delivery仍active，先前实施接收不等于该最终样式已上线。

## 最终交付接收

共享API→Page构建恢复后，zelamo完成最终隔离构建`/tmp/zelamo-workbench-product-css-final`并发布至原6215固定输出；PID821038及独立root保持。仅复核390 Feedback/Resources，两页无pageerror或横向溢出；业务suite未重复执行。后续其他owner共享Page产物更新未覆盖此固定候选。

tipi最终设计Task已completed，[专业报告](../../uiux/evidence/prototype-ui-review-20261116.md#最终影响面)已直接阅读两张实际图并接受三项集中修正，无剩余实质设计阻塞。仍保留chip超queue逻辑边界7px但实际无身份/更多遮叠的局部差异、Context工具review与declared-mismatch，不称同fixture像素全通过。lope仅消费书面专业结论及结构化实施证据，没有代读截图。

三项贡献均已接收，本Delivery按九入口原型工程化新候选的范围completed。真实入口为`http://192.168.2.178:6215/product.html`，同组件Mock为`/showcase.html`，监听0.0.0.0；真实Feedback/Context/处理/原请求恢复与DancingAI自用证据已归档。Source/History未配置、Native独立准入和局部滚动等边界继续有效；不声称全部provider可用、用户最终接受或6199已切换。运行说明见[实施记录](../../workbench/product-preview/README.md)。
