---
schema: delivery
status: completed
description: PixiJS与Three.js真实场景对象检查、截图和原反馈流程。
stages:
  integration:
    status: completed
    description: 公共适配器、实际示例、几何与命中和浏览器验收。
    tasks: [./tasks/pixi-three.task.md]
---

用户在确认Konva/Fabric可用后要求继续，按[提案](../proposals/canvas-inspection.md)推进第二批。复用原Document注册、Canvas面板、Notes资源通道；不重启5432、不修改其宿主配置。

完成边界：Pixi原交互命中、不可交互对象树浏览；Three公开Raycaster命中、当前相机投影和材质属性、实例模型明确以整体对象检查；真实无服务例子中选取→属性→原反馈含PNG导出→刷新恢复、变换、删除和注销。自定义React renderer与原生绘制追踪属于后续批次。

上述边界已完成：四库共用5460示例，完整LAN Chrome链路和独立命中/可见性/相机语义通过；Inspection/Page/真实库消费类型检查与6项截图/撤销回归通过。后续统一对象合同并入源码时暴露的缺schema导出与refined-schema omit错误已由原owner修复，修复后四库完整验收再次通过；不以修复前的记录代替当前消费验证。细节见[Task](./tasks/pixi-three.task.md)。
