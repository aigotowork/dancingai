---
schema: task
status: completed
agent: lili
description: 核对新增检查能力在统一client中的接入，并补四库公开句柄消费与图片能力文档。
---

来源：用户要求检查后续新增能力是否也要补入统一机制。贡献于[统一对象交付](../page-objects.delivery.md)，沿用[当前模型](../../../.docs/designs/page-capabilities.md)和原生合同。

核对结论：当前Canvas原生声明、公共注册入口和统一objects来源/路由均已覆盖Konva/Fabric/Pixi/Three，并没有遗漏已实现库的kind。现有Objects真实浏览器用例只运行Konva/Fabric，需补Pixi/Three的同入口证据。独立PNG、本地React截图及运行时来源筛选正在原Canvas owner的新增用户任务中实现；保持其实现归属，完成后在统一client/发现/文档中核对。iframe已有文档级接入，各Document独立client；本轮不另造跨frame对象权限或代理。

索引只绑定旧`/xpm`，当前`/dancingai`无匹配图；结论来自Inspection Canvas原生声明与公共入口、Page objects合同/路由、真实fixture及现有文档的定向源代码核对。

本任务拥有：原生client合同/host/objects路由与发现、包外类型消费和对象测试、`test/agent-app/canvas.tsx`、两类真实client浏览器用例、Agent使用/验收文档、统一对象模型/任务记录和生成投影核对。Canvas图片与本地React采集helper/UI归原owner，visual freshness和iframe新接线不并写。编译只输出自有临时目录，不清空共享dist，不重启现有实例。

| 场景 | 原状态 / 输入 | 必须观察的结果 |
| --- | --- | --- |
| 四库统一发现 | 真实应用各注册一个场景 | listSources包含四种library，适用方法来自同一原生合同 |
| Pixi/Three统一读取与命中 | query定位业务对象并取完整handle | describe/read保留原类型与范围；getAtPoint使用原命中并返回同handle |
| 四库冻结材料 | capture经原Notes接纳后flush | 资源包含原handle、事实和真实PNG；保存/reload可读回 |
| 删除与注销 | 用真实UI删除业务对象再注销场景 | 原handle读取拒绝，来源退出；不自动解析为新对象 |
| 新增图片能力 | 原owner交付真实图片接口 | 合同/直接调用/invoke/生成描述同源，Notes图片与原JSON通道语义分别明确 |
| 同名本地React | 两个Counter拥有不同state与DOM位置 | 原getAtPoint/readBox、同次list.boxes、统一descriptor/hit保留同一observer身份；foreign scope拒绝 |

实现：新增objects.captureImage（原Notes资源字段与ContextVisual媒体类型派生），成功返回source:file的原图，经原notes.addResource接纳。HTML/增强React只接纳selected视觉，Canvas/local复用原owner helper；无像素UNAVAILABLE、状态/资源UNSUPPORTED，异步结束重验scope/对象。原JSON capture格式保持兼容。本地React来源改为实际发现业务组件且没有增强Runtime时列出。

iframe新增消费者与本任务对齐，补原生runtime.local.getAtPoint/readBox；命中使用inspectionElementFromPoint和同一observer，list返回原explore的boxes，统一对象describe/query/getAtPoint复用这些事实。避免新observer按displayName关联。同一时刻双方新增的重复键已收敛；client后续由本任务维护，iframe接线和其UI验收保持原owner。当前146原生方法、Objects 9方法。

声明序列化超过TypeScript长度限制后，将Runtime作为同文件有名原生声明边界，与domain/objects组合，未复制方法表或减弱类型。全Page编译在iframe新接线前通过，后续仅以client/index为入口定向编译声明，不把未验iframe源码带入本轮browser。

构建恢复：并行根构建曾先暂时移除Inspection exports，后清空Page dist并结束，造成一次定向编译/同步失败；未修改依赖或用户资料。Inspection恢复后定向编译通过；从本任务已验完整Page编译闭包叠加146方法client及最新图片helper构建自包含ESM/global，再原子恢复缺失Page输出/资源及API托管bundle。所有Page公共exports存在；没有把iframe半成品接线并入该闭包。

已执行：客户端/原会话/包外SDK30/30通过；对象4/4通过；真实独立Chrome 1/1验证HTML/local原图、来源过滤、同名实例命中/外框与旧scope拒绝；恢复后的真实Runtime Chrome 1/1验证四库统一查询/描述/命中、JSON+独立PNG进入原Notes、实际绘制像素、React公开操作与原截图、删除/注销、保存/reload原图字节、重连/HMR/导航。具体命令及当前范围见[验收说明](../../../packages/page/docs/agents/verification.md)。根generate与最终generate --check均通过，原生导入及描述投影检查确认146方法、Objects 9方法、本地React 5方法；更新文档相对链接及所有Page公共exports检查通过。5432/5446/5447/5542/5460仍监听，未重启实例或修改用户数据，没有git提交。
