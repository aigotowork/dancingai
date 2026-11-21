---
schema: delivery
description: 按当前UIUX方法补齐Workbench全站结构、具名组件表达及原生契约映射，并建立现场材料同源数据重建闭环。
status: completed
stages:
  structure:
    description: 九入口Sitemap、完整Layout/Block/Component源映射与现有原生契约归属。
    status: completed
    tasks: [./tasks/uiux-design.task.md, ./tasks/uiux-contracts.task.md]
  consumer:
    description: 现场材料实际组件消费契约Mock、与同fixture参考配对运行；交付后续全站推进顺序。
    status: completed
    tasks: [./tasks/uiux-integration.task.md]
    depends_on: [{stage: structure, condition: Context的组件边界与可消费view props及Mock已形成；全站其他映射可继续并行完善。}]
---

# 本轮结果

用户要求按照UIUX新方法补齐Sitemap、Block ID命名、Layout和Component表达、设计系统与契约/接口/类型设计，并据此继续推进。本轮已完成九入口结构/原生映射与Context首个同数据闭环；三个Task的贡献已按各自边界接收。继承已完成[重构交付](./workbench-redesign.delivery.md)，不重做已成立的原生能力和专业验收；原验收没有证明同数据视觉基线，本轮补上该链路。

本轮整批覆盖九入口的页面责任、导航/返回、稳定设计身份、具名组合和源码/原生契约对应。Sitemap的具体格式由当前`uiux docs sitemap`和原生reader决定；使用正式`uiux/sitemap.json`，不另造产品路由或组件注册表。lope拥有Sitemap和协调/入口维护。设计专员拥有全站Block/parts/实际组件映射和对照判断；契约专员拥有原生契约映射、Context view props/port/同源fixture与可reset Mock；coder拥有实际Context消费、隔离运行和操作自检。专业图像对照仍由设计专员和coder执行，lope不代替。

首个纵向闭环选择用户此前明确指出的现场材料：目录→选择→六侧面→窄屏返回/保留。复用当前真实组件和canonical`@dancingai/ui`，抽取必要的纯展示边界；由合同owner提供原型与实际组件共用的确定fixture及typed Mock，既有生产provider继续拥有真实数据与效果。全站结构/映射完整与Context首个同数据运行闭环分别报告；不能把Context证明扩展成九入口都已同数据比较。

保留6198/6199/6202/5432/6195及其原资料、`.local`、私有恢复文件和共享构建输出。新预览监听`0.0.0.0`，使用空闲端口；不切换原型/产品资产。引用工具文档，不将UIUX通用方法抄进项目。产出形成后集中校验与修正，不按单个token/字段反复小检查。

## 完成标准与执行边界

- 正式Sitemap可由当前UIUX读取，覆盖九入口、公共壳、页面Layout、业务Block、关键组件、隐藏Block及已存在的导航/返回；设计ID不取样本名或DOM位置，实际source映射有据可查。
- 全站设计系统消费和接口/类型归属形成可继续实现的映射，真实缺口明确分派/记录，不用文档名称冒充已实现的组件。
- Context有原型等价fixture版本、契约定义、Mock construction/reset、实际canonical组件消费、可运行宽窄/披露状态以及coder自检和设计专业判断；对比声明和实际供给证明分别保留。
- 使用当前UIUX与相关类型/构建检查；只验证改变的保证。其他已过原生业务验证不重跑。
- 交付可访问入口、拥有源和有依赖的后续推进项；不宣称生产全部迁移或用户最终接受。

## 方法记录

已读当前UIUX的design-system、sitemap、prototype-workflow、prototype-data、visual-comparison、storybook；确认现有资源和九入口专业接受仍可复用。现有缺口是没有正式Sitemap、只有Context试点ID与局部映射、缺完整组件/parts和契约消费对应、首版同fixtureMock未建立。UIUX方法owner gabi确认无Workbench写入冲突。

已实际绑定tipi（design-system）、vune（contracts）、zelamo（coder），三者直接协作，均不再派agent。专员确认Context已有可复用canonical实现，采取最小纯展示边界而非重建第二套读者。coder已发现并修复canonical组件吞`data-ui-*`的问题，使marker落在真实根。Sitemap设计源与路径边界归`uiux/sitemap.design.md`，正式文件根据整批composition一次形成。新UIUX宿主6196首次遇共享watch额度EMFILE，只结束本轮PID1323704并用进程级polling重启；未改系统限制或其他实例。

正式Sitemap已按tipi整批composition形成：九页、12 Layout、57 page-owned Block、71 Components（含工具模型不能声明为shared Block的四个公共壳责任）、94导航边。导航从各页实际实例出发，避免共享定义在关系图中误归首个Overview；nested Component的目的地绑定到当前包含Block实例，definition/parts和真实source映射不变。native reader与实际UIUX结构操作通过，0pageerror；[结构证据](../../workbench/evidence/uiux-alignment/README.md)保留两次driver定位错误及其实际已观察范围，未修改产品来配合driver。

vune合同Task已completed并接收：九入口输入/输出/类型/真实caller在domain-model中，Context纯props/native派生两读port/八条同源fixture/可reset Mock已由实际ContextBrowser及双方preview消费。48 lane有限检查和22项UI供给/操作结果按各自owner证据保留；本controller不重复执行。tipi新same-fixture对照发现目录行过高、重复标题、图像面积过小，已直接与zelamo完成三项修正。14个宽窄/侧面/披露状态的配对原件完整保存在两批报告中，进程中断原件保留。

设计与集成Task均已completed并接收：[Context专业记录](../../uiux/evidence/contexts-native-v2-review-20261116.md)接受三项修正及本轮canonical呈现，无本轮待改实质项；CLI仍保留几何/表示差异的review，未伪造合并绿报告。结构native JSON与原型树不等价、320宽tab条需局部横滚为明确适配限制。设计专员完成图像专业判断，coder完成实际消费与自检；lope只按已有记录核对贡献、结构和依赖，未代读截图作视觉接受。其他八入口未新增同fixture证明。

共享Page构建曾在消费期间重建dist，使最终隔离bundle找不到tokens.css；已定位bamoze并获得仅该产物约3分钟稳定窗口，未终止其进程或接管源码。最终正式consumer构建已通过，隔离输出`/tmp/zelamo-context-current-final-20261116`的4864模块closure不含Mock/fixture/原型model，稳定窗口已释放。Chrome target closed与tsc143另记为进程中断，尚无同因证明。中断原件保留，只续跑受影响检查；未重跑已过原生业务套件。

## 可访问入口与交付源

| 产物 | 入口与拥有源 |
| --- | --- |
| 全站Sitemap | [在线结构](http://192.168.2.178:6196/#sitemap)；[正式源](../../uiux/sitemap.json)、[路径与ID说明](../../uiux/sitemap.design.md) |
| 设计系统与全站组合 | [UIUX目录](http://192.168.2.178:6196/?system=product#product/catalogue)；[Layout/Block/Component、parts及实际source](../../uiux/systems/product/workbench-composition.design.md)；canonical仍为`packages/ui` |
| 原生契约及Context供给 | [九入口模型映射](../../workbench/.docs/domain-model.md#uiux-九入口实际-caller输入和结果类型)、[Context view合同](../../workbench/src/service-feedback/contexts/context-view.contract.ts)、[Mock](../../workbench/src/service-feedback/contexts/context-mock.ts) |
| Context同数据重建 | [实际组件](http://192.168.2.178:6210/candidate)、[参考](http://192.168.2.178:6210/reference)；[运行/重置说明](../../workbench/context-preview/README.md)、[22项检查](../../workbench/context-preview/evidence/final/check-status.json)、[实际供给](../../workbench/context-preview/evidence/final/runtime.json) |

6196和6210均监听`0.0.0.0`；交付时各自PID为1334993、1361470。新入口提供本轮结构和Context证据；6199活动产品未切换。全站设计ID/原生映射已补齐，运行marker真实覆盖公共壳和Context，其他区域按composition的实际source映射继续实现。

## 后续实现的依赖顺序

| 批次 | 可复用结果与推进内容 | 完成证据及边界 |
| --- | --- | --- |
| 当前Context | 全站设计身份/源映射；Context props→Mock→实际目录/六侧面→宽窄/图片披露 | 本轮实际调用供给、组件自检与设计专业判断；原型与候选使用同fixture，旧6198/6199保留 |
| Feedback | 复用已定材料读者，将队列/主体/讨论/固定编辑/处理/创建/材料披露的view props和native投影接入同样的供给机制 | 同一主体与草稿、只读/partial/unknown及独立人工复核；不能只验默认回复场景 |
| Source、History、Recovery | 沿各自原生身份/版本/回执，补同源场景与真实Block消费；不把三个领域压成统一CRUD | 条件保存冲突、原历史版本、冻结输入及独立回执；关闭副本和本窗口真实请求分别证明 |
| 管理与Native适配 | 补Overview bounded投影、资源关系/方法、HTTP/Space/Native/Source独立事实；Native基于实际provider呈现树与调查 | 总览不伪造全量计数；连接身份不互换；安全实时预览仍是明确未提供能力 |

后续批次是依赖和范围建议；本轮没有据此启动新的全站业务重写、改变生产接口或切换已交付实例。后续按具体页面的改变保证增加同fixture证据，保留既有native集成结果，不能从完成文档或新增ID推导全部实现已落地。
