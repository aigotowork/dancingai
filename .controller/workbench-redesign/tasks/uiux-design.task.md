---
schema: task
status: completed
agent: workbench-uiux-design-tipi
description: 补齐全站Layout、Block、关键Component及parts的实际源映射，并对Context同源重建作专业对照。
---

贡献：为正式Sitemap和契约/coder提供九入口完整且真实的组件表达，防止共享壳/primitive再次被误当整站完成。范围包含隐藏Block、宽窄布局/滚动/返回和canonical资源消费。

拥有`uiux/systems/product/workbench-composition.design.md`（新建必要的源映射）、既有product.design.md相关链接、需要的场景；保留当前canonical资源，不新建重复UI库。正式Sitemap由lope维护。与contract/coder直接确认Context边界与props，不接管domain/provider。专业观察已有6198和新同fixture候选，不改既有服务。完成原映射后集中检查，再给出Context代表状态真实对照与限度。更新本Task并向lope回报。

## 完成记录

tipi已读当前UIUX的design-system、storybook-practices、prototype-workflow、prototype-data、visual-comparison、components、structure、method和compare；复用canonical UI、既有全站专业接受。CBM当前仅有另一root索引，映射依据当前文件声明与实际消费，未作全库无遗漏代码分析声明。

整批九入口Page/Layout/Block/key Component/parts/source及disclosed regions已形成于 [composition](../../../uiux/systems/product/workbench-composition.design.md)。表内明确内联区域与实际React符号，区分service/local能力与实现；宽窄/scroll/返回和canonical parts均有实际source。链接及source路径检查无缺项，设计ID已核对由lope正式Sitemap完整消费。没有写Sitemap、domain/provider或另建UI库；source映射不冒充所有Block已提取或marker已部署旧bundle。

## Context同源闭环

- 与vune/zelamo直接接定`workbench-context-native-v2`，由原八条feedbackFixtures投影native供给；element缺source/state、source仅位置、PNG为重建示意均保留。本人拥有 [ContextReference](../../../workbench/context-preview/ContextReference.tsx) 及 [14状态配对config](../../../uiux/comparisons/workbench-contexts-native-v2.json)，reference复用原型构图，通过同一owned Mock的真实list/read供给。
- 同数据发现目录过高、双对象标题和图像面积过小，向zelamo集中回传后修正；复读最终wide/390/320及隐藏状态，三项修正已接受，无本轮待改实质项。[最终专业记录](../../../uiux/evidence/contexts-native-v2-review-20261116.md)包含专业观察、实际供给证明、两组CLI报告和限制。结构native JSON表示与原型树不等价；320 tab条局部横滚，第六项非默认可见；CLI保留review/exit2。
- 14状态完整原件分 [六wide](../../../uiux/evidence/contexts-native-v2-refined-20261116/index.html) 和 [剩余八](../../../uiux/evidence/contexts-native-v2-remaining-20261116/index.html)。首组总体incomplete及中断原件保留，第二组无incomplete；没有合并伪绿报告。
- 既有catalogue增补实际`context-actual/context-summary/context-missing`，直接导入ContextBrowser及同Mock。[九项实际场景操作](../../../uiux/evidence/contexts-native-v2-catalogue-20261116-completed/observations.json)通过，涵盖暗色保留、390目录focus/同reader/lane、缺source、摘要、图片Escape、reset及无pageerror。初次driver未限定visible的失败原件保留，修正driver后完成。
- `uiux check .`有效（11 resources，两系统）、`node uiux/scripts/check-types.mjs`通过。zelamo最终22项UI运行、两侧fixture/calls供给、PNG字节、reset、受影响类型/preview及current隔离构建均完成，原证据及准确命令见其 [集成Task](uiux-integration.task.md)；本人核读，不重复suite。vune合同检查沿其 [合同Task](uiux-contracts.task.md)。

## 运行与范围

隔离preview由zelamo保持`0.0.0.0:6210`（PID1361470），地址`http://192.168.2.178:6210/reference`及`/candidate`；[启动/query/reset](../../../workbench/context-preview/README.md)。实际UIUX场景在lope保持的`http://192.168.2.178:6196/?system=product#product/catalogue`中选择。product和catalogue设计链接、comparisons README已更新到当前记录。

未再派agent。旧6198/6199/6202、全部资料、`.local`、恢复文件和共享输出保留；5432/6195未启动或改变。复用既有九入口接受，不重做全站；新增证明只覆盖Context同fixture消费/专业对照，不宣称九页同数据、生产全部迁移、HTTP/鉴权/存储或用户最终接受。设计边界已完成并回传lope及zelamo，Delivery状态由lope拥有。
