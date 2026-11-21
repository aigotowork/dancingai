---
schema: delivery
status: completed
description: 以真实项目验证新Workbench从采集提交到后台处理、材料读取及恢复的整体用户流程与数据正确性，修复发现的问题。
stages:
  audit:
    status: completed
    description: 代表项目真实闭环、独立数据核对及用户场景审查，修复后验证受影响路径。
    tasks: [./tasks/workflow-execution.task.md, ./tasks/workflow-data.task.md, ./tasks/workflow-experience.task.md]
---

用户要求整体审查操作、UI与数据对接。以6215原型工程化新应用为目标，不能仅引用上一轮九页截图或SDK成功作为结论。场景从真实项目页面发起，经采集/提交到后台查看、上下文与材料、独立评论、回复处理及恢复；增加切换前端对应服务/项目的隔离和状态连续性检查。图像、截图、资源、源地址、身份、评论关联和复制操作均纳入。

zelamo为唯一综合运行/构建执行者，负责选用现有真实样例启动至少两个代表项目，按公开配置连接对应隔离服务，使用独立root和明确项目标识，保留已有服务与数据。对已有local Source/History能力，实际配置隔离临时资料并尝试新UI消费；不能将“未配置”自动当审查完成，也不能伪造provider成功。无法由新UI完成的已承诺流程列为缺口并修复；需要改变产品承诺的决策再由owner明确。

vune核对native领域到请求、存储/独立读取、view mapping的完整数据链，消费zelamo真实回执，不重复提交；tipi拥有真实场景的界面操作和视觉专业审查，亲自阅读关键状态图片，评估发现、操作、反馈、返回及复制/下载/原文等材料使用。lope只管理场景覆盖、依赖和结果，不代读截图。三方沿原职责写入，各自不子委派；跨共享包修改先协调owner。

执行前形成有限场景矩阵（演员/任务、前端与服务、原生对象、期望结果、失效判据、观察与owner），不扩大为全部宿主历史回归。每个发现记录期望、实际、证据、用户影响和责任；区分产品错误、配置缺口、工具失败与范围外能力。可逆修复直接推进，完成后只重验受影响路径。未知写入先查询原request，不盲目重发。

输出放在`workbench/product-preview/evidence/workflow-audit/`与一份`uiux/evidence/workbench-workflow-audit-20261116.md`综合用户体验记录；Data核对和运行报告由各自Task链接。结束条件是所选关键流程均实际闭环且数据可独立核对，实质发现有处置，未运行/不支持项明确说明；不以页面存在、类型通过、漂亮截图或全绿计数代替整体结论。

## 最后有限闭环与跨宿主发现

A–F主体已取得真实数据，Source/History实际消费缺口、材料动作、服务切换原会话恢复等由原owner修正；另补一次非空Response自有材料及显式verification，不用父Annotation附件或processing状态代替。核对者为受托执行agent，实际HTTP actor与描述author分开，不声称第三位真人验收。

bamoze #40406在6237代理6215 UI的真实接入中发现：业务discovery/data正确，但Runtime构建固定expectedProjectId=workbench-product，与宿主dancingai-development不符而alert。6240按workflow-product对齐仅验证单宿主。已交zelamo沿公开native bootstrap解决可移植宿主身份，并与bamoze直接约两宿主限定只读验证；不能隐藏错误、替换固定产物字符串或放宽项目隔离守卫。保留6215/6237原数据和实例，父Delivery在该部署缺口闭环前保持active；原有业务证据不重跑。

## 最终接收

执行、数据、体验三项贡献已接收，本轮有限A–F整体审查completed。两真实项目从采集提交到后台有序评论、Context/原图/源码、回复自有材料、处理及显式verification已实际闭环；原输入→回执→fresh SDK→model→UI核对一致。服务A→B→A隔离和显式原草稿恢复、丢失响应后的原request lookup、配置Source条件保存/冲突/只读/unknown、固定History原版本及证据bytes均有结果。缺引用/失败及异步fence部分修复证据仅静态核对，没有声称制造全部坏记录与竞态测试。

发现并修复Source/History消费缺口、复制原文入口、非图片错误展示、Reply自身附件入口、服务切换对象/原地址恢复、失败读取及无效引用诊断、Source原版本续行和History异步范围、复制失败返回焦点、长原文与核对依据裁切。最终production strict(skipLibCheck:false)/build通过；tipi仅重读最后两pre并确认390无裁切、可局部读到底、无pageerror，无本轮实质体验阻断项。长basis仍需外层与内层两级滚动。

跨宿主问题采用每宿主显式Runtime project构建，不新增通用协议或削弱守卫。bamoze6237独立dancingai-development候选只读验证通过：管理链接/深链/原会话附件及自检查正常，无mismatch、无写入；此为明确部署闭环，不宣称同一固定assets任意宿主自动适配。

交付入口：`http://192.168.2.178:6240/product.html`（参考`/showcase.html`），真实项目6241/6242监听0.0.0.0；本机阅读`http://127.0.0.1:6244/?profile=local#/history`保留原生loopback边界，6243精确保存回执instance不重启。原6215/旧实例及资料未切换。完整入口/PID/root/hash见[manifest](../../workbench/product-preview/evidence/workflow-audit/run-manifest.json)，场景与修复见[执行结果](../../workbench/product-preview/evidence/workflow-audit/results.md)、[数据审查](../../workbench/product-preview/evidence/workflow-audit/data-review.md)、[体验接受](../../uiux/evidence/workbench-workflow-audit-20261116.md)。

保留限制：History为标明来源的既有关闭副本，非A/B新历史；Context未采侧面与ClassCounter完整state不算成功；不承诺全页重载后的草稿持久性；受托agent author不等于另一自然人或另一HTTP actor。Storybook联合CSF检查仍受已安装依赖d.ts TS2578/TS2344影响，生产/实际showcase严格闭包结果与之分开。没有用户最终接受或全站全宿主通过的额外声明。
