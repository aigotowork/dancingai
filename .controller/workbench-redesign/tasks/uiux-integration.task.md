---
schema: task
status: completed
agent: workbench-uiux-consumer-zelamo
description: 为Context补稳定身份与契约消费边界，启动独立同fixture参考/实际组件预览并完成操作自检。
---

贡献：证明设计ID、组件边界和契约Mock在真实canonical组件中被消费，而不是只有文档/未引用fixture。继承service/local原生接入，保持已有身份、六侧面和focus/return语义。

拥有Context实际展示/adapter最小必要拆分、稳定marker和新的隔离preview宿主（优先标准CSF与现有UIUX兼容，或已有框架下明确preview入口），其他入口只加本轮映射所需且不改变布局的观察marker。合同owner写新view-contract/fixture/Mock，设计owner写composition设计和专业判断，lope写正式Sitemap。先勘查整体再整批接入；不等待无关映射。

最终预览监听`0.0.0.0`空闲端口，原6198/6199/6202/5432/6195及数据均保留。运行Context目录/六侧面/搜索空/缺失侧面、390目录返回和reader保留；提供实际Mock调用/fixture供给证据。coder自行作原型Block比对，与设计owner直接闭环，lope不逐图接受。完成受影响type/build/有据运行检查，记录入口/命令/PID/数据重置和准确边界，更新本Task。

## 执行记录 · zelamo

实际身份：`workbench-uiux-consumer-zelamo`。已读取Delivery、canonical ContextBrowser/Reading与两个真实调用者（服务目录、反馈证据rail），确认保留ServiceAdmission生产链，只将消费面收窄到native派生ContextClientPort，并提取纯ContextReadingView、导出目录展示。合同由vune拥有，参考composition由tipi拥有。独立宿主位于`workbench/context-preview`，预计`0.0.0.0:6210`，不装独立依赖、不代理生产API；原6198/6199/6202进程保留。

勘查依据：CBM `list_projects`共享daemon连接30秒失败，未更改共享daemon/索引，以现源码及直接调用者作证；不据此声称全仓穷尽关系。UI状态仍由React本地持有，现useServiceRead按key/attempt隔离迟到读；目录返回隐藏而不卸载reader，保持已选侧面。待vune完整同源fixture/typed Mock与tipi参考就绪后，集中执行type/build、宽窄六侧面/空搜索/缺失/披露及reset自检，并进行同fixtureBlock对照。

### 本轮运行用例

| 起点/动作 | 可观察保证 | 所属层/限制 |
| --- | --- | --- |
| 默认八条目录→首条图像→六侧面 | 实际调用list/read的scope、原address/lane与fixture一致，PNG字节与供给相同，缺项不伪造可读 | native Mock→真实ContextBrowser/Reading；不含HTTP |
| 搜索无匹配→清除 | 空目录提示保留当前reader及lane，清除恢复原八条 | 展示过滤，不改变供给 |
| DOM采集→source、未知resource→summary | 前者native unavailable，后者not-found；没有首条fallback | 原read结果消费 |
| 图像放大→Escape | 同原图片披露并归还trigger焦点 | canonical Dialog及本地状态 |
| 390宽状态侧面→目录→同一选中行 | 隐藏/重现同一reader DOM，保留lane、selection与焦点；页面无横向溢出 | canonical持久ListDetail |
| 重置→新generation读取 | 新观察使用generation，旧calls清空，URL声明的初始展示复原 | Mock lifetime+React挂载；不声称持久化 |
| 显式fromFeedback返回 | 原反馈ID保持，隔离预览停在真实hash入口，未模拟反馈操作 | 导航边界 |
| reference与candidate对照 | 独立文档均通过同Mock方法取相同fixture；保留具体调用记录 | 不以compare data ID取代实际供给证明 |

### 同fixture观察与专业闭环

coder已读首次宽/窄原图，设计问题为目录有效密度、重复对象头和原图可读面积；同数据暴露各行ISO重复、两层reader标题、通用附件28rem上限导致图片区空白。与tipi直接闭环后集中修正：保留已接受290px目录/16px间隔及canonical字体；目录每项两行展示原address/kind与侧面数，完整page/time保留选中身份；canonical Panel可选隐藏chrome（明确aria-label），对象头合并目录/反馈返回，保headingRef；workspace图像按520px局部语义上限等比，清除通用附件max-height，rail保持原限制。原结构树与技术JSON为明确适配差异，不通过造业务数据消除像素差。

首轮22项真实UI自检全通过，原件保留`workbench/context-preview/evidence/`。修正后证据写子目录`evidence/refined/`，14个同fixture页面配对使用设计owner配置`uiux/comparisons/workbench-contexts-native-v2.json`，coder执行比较并交tipi专业判读。正式build写新`/tmp/zelamo-context-current-refined-20261116`；不替换6198/6199/6202资产。

### 最终验证与运行交付

- 独立预览：`http://192.168.2.178:6210/reference`与`/candidate`，监听`0.0.0.0:6210`，PID`1361470`；启动命令与query/重置方式见`workbench/context-preview/README.md`。保留服务供评审，Mock按文档生命周期构造、仅内存只读，重置递增generation。
- `pnpm exec tsc -p packages/ui/tsconfig.json`、Workbench current类型检查、最终preview严格类型及Vite构建通过。最终正式consumer构建`node workbench/scripts/build-current.mjs --out /tmp/zelamo-context-current-final-20261116`通过；4864个模块的closure无Mock/fixture/原型model，生产调用仍由原admission供给。只写新隔离输出，没有替换活动资产。
- 最终实际操作22项通过，`workbench/context-preview/evidence/final/runtime.json`保留candidate初始/重置与reference实际fixture和calls，两个fixture深相同且真实调用list/read，PNG字节相同；`check-status.json`无pageerror/HTTP API或外部请求。
- 14个同fixture配对完整原件分两次：`uiux/evidence/contexts-native-v2-refined-20261116/`前6个wide成功采集，后8个因浏览器关闭记incomplete；只续跑这8个未完成状态到`uiux/evidence/contexts-native-v2-remaining-20261116/`，续跑exit2/review、无incomplete。目录390页within-threshold，其余保留几何/表示review，不宣称像素相同或全站接受。专业收口归tipi的Context报告。
- 中断事实分开记录：一次preview tsc返回143、Chrome target关闭原因未证；两次current构建分别遇inspection client产物、Page tokens目标暂缺。未清/重建其共享输出，经lope协调Page owner稳定窗口后最终正式build通过并已释放窗口。初轮/中断证据均保留。
- coder观察：两行目录恢复kind/侧面数，八项宽屏可见；读区释放约71px，原图可读宽约494px。390目录返回保持同reader/lane及焦点；320局部tab条可横滚，第六项非默认同时可见，不声称所有六项同屏。source/state缺项有原生解释，结构技术JSON与原型树为明确表示适配。
- 稳定marker真实覆盖：共享shell、Frame九入口page、快速导航及Context Layout/Blocks/关键parts；其他composition区域仍为source映射。旧6198=`3657943`、6199=`362960`、6202=`339095`持续原PID；未切换旧bundle、未清共享输出或用户资料，不宣称新marker已部署到旧实例。5432/6195未由本任务启动或改变。


### 收口

实现与实际消费任务已完成：独立同fixture预览、canonical组件消费、受影响类型/构建及22项操作证据均已交付。tipi已直接确认三项修正及剩余状态无新增待改实质项（AgentX #29238）；CLI的review与专业接受分别保留。最终专业报告由tipi拥有，已落盘为[Context同fixture专业判断](../../../uiux/evidence/contexts-native-v2-review-20261116.md)；本任务完成不代替其专业结论或用户最终接受。


专业报告已落盘：[Context同fixture专业判断](../../../uiux/evidence/contexts-native-v2-review-20261116.md)。tipi接受本轮canonical布局、身份/六侧面阅读、窄屏连续性及图像披露，三项修正闭环，无本轮待改实质项；保留结构JSON表示适配、320 tab局部横滚及CLI review限度。实现完成与专业判断在本任务及该报告分别拥有，不扩展为九入口均已同数据视觉接受。
