---
schema: task
status: completed
agent: workbench-uiux-consumer-zelamo
description: 以原型组件为新UI基础组装九入口，复用真实SDK和旧领域能力，交付可运行完整新Workbench。
---

本任务贡献与完成边界见[新UI交付](../prototype-ui.delivery.md)。当前用户授权明确，三位各自直接执行，不子委派。

用户已授权执行整套新UI。你拥有新应用装配、真实SDK/client接线、旧业务逻辑按责任提取、必要宿主/路由和生产输出、实际浏览器验证。tipi拥有共享呈现，vune拥有数据边界；立即直接协作确定home及文件边界，建议`workbench/src/product/{presentation,model,application}`，不强制新包或独立install。先拿原型壳与页面结构工作，不把旧FeedbackDetail/ServiceWorkbench整页塞进原型壳；旧controller/native能力可抽离复用。

构建一套九入口新UI。第一可用切片是Feedback↔Context真实队列/主题/讨论/固定编辑/材料/处理/复核/创建/返回草稿/原请求恢复，然后继续总览/资源/连接/Source/History/Native/Recovery按实际provider组装；不能第一切片完成就停下把其余七页写未来。没有配置的provider提供新UI中的有效配置/导航/边界，不能显示样本成功。新UI工程化演示与真实页面共用呈现组件，不维护第二布局。

保留原6198/6213/6211/6199、NDfc7c和所有原资料。新预览在确认空闲端口监听0.0.0.0，root拥有依赖/构建。服务endpoint和projectId正确绑定，DancingAI默认检查新UI当前Document；不要为本任务重写Inspector。自行执行原型结构/操作比较和必要截图，交tipi专业视觉判断；lope不代看。你是有限整合类型/构建/实际浏览器闭环唯一executor，不反复跑旧全套。真实写入独立可识别且只发一次并fresh SDK回读；unknown核对原请求。集中完成新UI结构和状态后修正，不逐个按钮等待controller。

持续推进直到整套可评审候选上线，并更新Task、README/模型、实际覆盖与未配置能力、运行URL/PID/输出和专业评审入口。先前已有只读评估现在作为执行输入，不再等待批准。

## 实施结果 · zelamo

入口为[workbench/product.html](../../../workbench/product.html)，独立Vite宿主为[配置](../../../workbench/vite.product.config.ts)，production app只从`main-product.tsx`消费`product/presentation`与typed model/native clients，不导入presentation showcase或prototype fixture。应用分区与旧领域hooks集中于`product/application/**`；Feedback reply/status、handling、batch creation、admission、retained request recovery职责按原操作语义抽离为共享hooks，旧页继续使用相同hooks。Context目录/reader消费canonical六侧面native SDK，图片用同一presentation ContextMedia披露/下载；Response材料保留其自己的反馈身份，并返回原Annotation。

九入口均在同一Frame内组装：Overview bounded native reads、Feedback、Contexts、独立Native session/component reads、显式Source配置边界、认证Native Review History reader、Recovery lookup、资源关系/搜索/方法、Connections/权限。Source文件保存与local closed-history使用既有Workbench local provider/配置路径，不把LAN service或Context源码当本机路径。DancingAI指向当前Document同源`/dancingai/`。参考页是相同纯呈现组件消费已有typed contract Mock，不进入正式入口。

最终候选`http://192.168.2.178:6215/product.html`，`0.0.0.0:6215`，PID`821038`；参考`/showcase.html`。独立服务`projectId=workbench-product`，数据root`/tmp/zelamo-workbench-product-6215-965OWK`，隔离build`/tmp/zelamo-workbench-product-candidate`。启动/build/readback说明和回执、失败原件、九页双尺寸截图见[候选证据README](../../../workbench/product-preview/README.md)。未切换或清理既有6198/6199/6211等owner实例。

最终严格`tsc -p workbench/tsconfig.product.json --noEmit`（含`skipLibCheck:false`）及隔离Vite production build通过。production JS约662KB并有Page既有 ineffective dynamic import警告；无构建错误。九入口1440/390实际路由共18页均无pageerror或document横向溢出。Resources修正后另复核两尺寸目录、7个原生资源项、5个关系导航及零溢出。设计owner tipi复核最终产物受影响入口，并在390窄视口实际操作四个disclosure，均正确Esc返回trigger且零pageerror/溢出；完整专业结论由其报告拥有。

真实流程：canonical renderer对ProductFrame采集并只提交一次反馈，独立SDK读取Annotation/Context/截图attachment（原字节相等）/lookup；新UI原生批次创建一会话含两条独立意见并添加精确Context+原截图；再保存一次reply和processing declaration。另一次status请求的浏览器响应被故意中断，UI冻结unknown原输入，lookup同一request ID恢复saved；Recovery展示原回执且仅提供lookup。原receipt、fresh-client读回、native lane available/unavailable与driver timeout纠正过程均保存在独立root evidence。

当前service没有配置本机Source或关闭Review history；Files/Connections给出local profile配置继续路径，History仅在服务公布认证Native mode时连接原Review reader，否则说明provider边界。Native页面需要独立Native准入，HTTP身份不授予该能力。session没有可安全嵌入预览，使用真实session/component reads及canonical当前Document工具，不伪造iframe；Context未采集侧面保持native unavailable。

### 最终呈现修正补记

tipi最终复读新发现390 queue chip遮主体、More文字宽度与Resources关系条过高三项，均由presentation owner集中修复。首次应用重建遇并行API dist缺失，保持fixed6215并等bamoze #38621明确释放API→Page窗口；随后一次应用构建通过，隔离输出`/tmp/zelamo-workbench-product-css-final`复制至原fixed目录，PID821038/root不变。只补390 Feedback/Resources两图与几何检查：`workbench/product-preview/evidence/css-final-{feedback,resources}-390.png`、`css-final-check.json`，无pageerror/横溢，队列项43px、More60px宽、关系条53.875px且reader首屏可见。已交tipi专业复读；未重跑业务或重发原请求。

最终专业闭环已由tipi #38799完成：[新UI专业报告](../../../uiux/evidence/prototype-ui-review-20261116.md)。接受390两行chip、60.02px More与53.88px紧凑关系条，Resources reader y638.88首屏可见，无本轮实质设计阻塞。row bottom比queue逻辑边界多7px但图中无身份/更多遮叠，保留该几何观察；不声称所有box完全包容、像素全绿或用户最终接受。Source/History未配置、长Dialog局部滚动与Context表示差异继续按报告保留。不再构建或重跑业务。
