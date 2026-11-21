---
schema: task
status: completed
agent: lazu
description: 实现Pixi/Three按需适配及真实示例验证。
---

来源：[第二批交付](../pixi-three.delivery.md)与[当前模型](../../../.docs/designs/canvas-inspection.md)。

方法：核对固定库版本的原生声明和真实调用边界，复用现有场景身份与生命周期；不把投影外框用于精确命中。适配器不引入绘图库运行依赖，应用提供原实例和必要的原生工具对象。Three借用专用Raycaster进行只读射线检查；更新矩阵/边界属于派生计算，不修改材质/场景业务属性。现有宿主保持旧browser导出消费。

实现完成：Pixi 8.23.0、Three/@types 0.187.0仅为根示例开发依赖；公共适配器无绘图库运行依赖。`inspectPixi`提供原EventBoundary命中（首次原生事件前临时借stage并恢复）、树与公开extract；`inspectThree`借专用Raycaster，当前相机getter、可见性/图层/材质过滤、原生实例整体包围盒与像素读取。Page异步截图等待后重验身份，工具来源栏可换行。示例增加Pixi/Three场景及投影切换，并明确Fabric坐标原点，避免新版默认center导致例子被裁切。

已通过：Inspection/Page隔离完整tsc、四库示例真实消费tsc、Canvas生命周期/截图失败/异步注销6项Vitest；四库LAN Chrome完整反馈流程（含实际PNG颜色验证）与独立原生语义Chrome场景。额外语义覆盖Pixi非交互树/hitArea/隐藏、Three遮挡/父隐藏/图层/材质/实例中间空白不误命中/裁剪/正交相机替换。5432模块200、ChromeReadingRoom正常、pageerror=[]，未重启。

已暂存构建并精确发布自有Canvas模块、Page canvas目录和当前browser/API资产，不清dist。现有实例中自有5460曾意外结束，已只重建该Vite实例并通过HTTP200，脱离交互exec保留PID40178（其Vite子进程40398），日志`/tmp/lazu-canvas-vite.log`。

整合中暴露并解决：lili开始统一对象原生合同后先修改Page源，`captureCanvasResource`引用`canvasDetailSchema`但Inspection-contracts/dist未同步，造成模块加载失败；该导出已由同源构建发布补齐。其后client/objects/contract.ts:42对带refinement的原生params调用Zod4的omit，在模块导入时抛错；原owner改为原shape派生和原safeParse复核，并完成真实import smoke。已释放feedback/capture源给她，不覆盖其工作。测试入口补充模块加载立即失败诊断，避免只等工具栏超时。

最终已在修复后的当前消费者重新通过：

- `CANVAS_ORIGIN=http://192.168.2.178:5460 node examples/test/verify-canvas.mjs` 四库逐项通过，包含修正Fabric原点、抽取Canvas capture和原生JSON schema后的真实链路。
- `CANVAS_ORIGIN=http://192.168.2.178:5460 node examples/test/verify-canvas-semantics.mjs`：Pixi与Three原生语义全部通过。
- `pnpm exec vitest run packages/page/test/canvas.test.ts --environment jsdom`：抽取后6项通过。
- `pnpm exec tsc -p packages/page/tsconfig.json --noEmit` 当前并入统一对象源后通过；Inspection全源和四库示例类型检查亦通过。

自有范围已交付并释放写入。最后发布后5432实际模块200、ChromeReadingRoom正常且pageerror=[]；不重启该实例。5460自有Vite保留供用户调试。统一对象接口及React renderer关联交付由后续对应Task拥有；本批无远端提交、Three自定义多viewport/后处理或单实例身份的保证。
