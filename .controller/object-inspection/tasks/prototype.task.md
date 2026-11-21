---
schema: task
status: completed
agent: lazu
description: 独立对象洞察合同/内核/Konva与地图provider及真实浏览器示例。
---

模型与实现方法见[对象洞察](../../../.docs/designs/object-inspection/README.md)。新增examples/object-inspection，保留原项目所有入口；不并写hero/lili拥有的Page与frames。技术选择为已有TypeScript/Vite/Konva，无新依赖、无新公共包；Native TS合同仅用于同源实验，不另建正式服务协议。

验收：可视和非可视对象同一consumer、跨来源共享/循环关系、能力按对象显示、真实点选高亮/截图/移动、对象/来源失效、有界读取。已以Vitest与独立Chrome完成验证，实际支持已写回模型。


用户补充首版应基于已有Canvas框架，已选Konva：桥接原CanvasScene.adapter，复用原id/properties/hitTest/screenshot；额外地图关系和move方法由demo应用显式供给。原生Canvas2D留作后续，未另写引擎适配。

已完成：独立TypeScript合同与内核、两个provider、同一consumer、对照块、方法论/模型/适配指南/演进计划与示例README。tsc通过；7项语义测试通过；真实Chrome逐项验证原id/属性/PNG一致、实际移动和几何高亮、原命中与业务隔离、地图循环与跨来源关系、缺失目标、来源代次与删除。390px无页面横向溢出。桌面三列保留场景/来源/数据关系，窄屏堆叠并局部滚动来源清单，观察范围及非视觉缺口可见；图像证据不替代行为报告。

运行：5462 PID339961（启动记录，实际进程以端口为准），日志.local/object-inspection/vite.log；保留供用户查看。证据.local/object-inspection/browser-report.json及desktop/mobile.png。未重启/改变5432或5460，不发布任何旧包dist或新公共包，不接原Notes存储。
