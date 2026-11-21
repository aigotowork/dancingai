# Konva / Fabric / Pixi / Three 检查开发场

根目录安装依赖并准备主包后运行：

```sh
pnpm exec vite examples/canvas
# 局域网调试
EXAMPLE_HOST=0.0.0.0 pnpm exec vite examples/canvas
```

默认端口 `5460`，无需服务端和 DancingAI Vite 插件。该示例直接消费公共 React 接入源码，方便调试；绘图库仅为示例开发依赖，不进入公共 Runtime 的依赖。

`http://localhost:5460/iframe.html`演示同一新版面板检查子页面Canvas：左下角选择子页面，再在Runtime选择画布。跨源也复用原iframe协作，但双方必须配置精确允许来源。

应用接入：

```tsx
import {DancingAI} from '@dancingai/inspection-page/react';
import {inspectKonva, inspectFabric} from '@dancingai/inspection/canvas';

const konva = inspectKonva(stage, {label: '设计画布'});
const fabric = inspectFabric(canvas, {label: '编辑画布'});
// 页面挂载一次
<DancingAI service={false}/>;
// 应用卸载画布时注销观察，不影响业务实例
konva.dispose();
fabric.dispose();
```

两种库各自只需要一行注册；`label` 可省略。注册应放在实例创建后，注销放在原生命周期清理中。

Pixi 和 Three 也使用同一个注册与反馈流程：

```tsx
import {inspectPixi, inspectThree} from '@dancingai/inspection/canvas';
import {Raycaster} from 'three';

const pixi = inspectPixi(app); // app.init() 完成且画布挂载后
const three = inspectThree({scene, camera: () => activeCamera, renderer, raycaster: new Raycaster()});
// 原应用清理阶段
pixi.dispose();
three.dispose();
```

Three 使用专用 Raycaster，不占用应用交互的射线实例；相机 getter 支持更换相机，也可直接传 `camera`。适配器使用应用已有库实例，公共 Runtime 不依赖这些绘图库。四种库共用同一个 `<DancingAI />`。

历史旧面板验证脚本 `verify-canvas.mjs` 的按钮路径不再对应新版统一对象面板；当前验收使用下述 `verify-canvas-objects.mjs`。

`node examples/test/verify-canvas-semantics.mjs` 补充验证 Pixi 非交互文字、原生 hitArea 和隐藏分组，以及 Three 的遮挡、隐藏父节点、相机图层、材质可见性、实例化模型、裁剪和透视/正交相机替换。

展开工具栏 → React / Runtime Inspection → 在来源下拉框中选择画布 → 准星选取对象，或从对象列表浏览。选取期间阻断业务点击，退出后恢复。统一对象面板提供概览、数据、关系、结构、能力；结构可切换当前对象/整个场景、限制深度、显示边界和外部标签。复制和加入上下文使用当前显示的结构范围。

点底部相机打开对象图像：

| 操作 | 范围 | 支持 |
| --- | --- | --- |
| 对象截图（默认） | 按选中对象外框裁剪，保留背景、遮挡和重叠对象 | 四库 |
| 场景截图 | 整张画布 | 四库 |
| 导出对象 | 引擎独立重绘对象和子树，空白像素透明，保留对象自身填色 | Konva / Fabric |

“加入反馈”把当前预览的同一张 PNG 经原 Notes 资源端口加入想法；下载和复制也作用于当前图像。不把整张画布冒充对象截图。纯浏览器无需服务端，材料使用原本地保存和导出；配置服务后复用原提交过程。删除对象或注销来源后旧句柄失效，不影响业务实例的销毁权。

编辑器“＋”里的“当前对象截图”和“当前对象结构”也跟随画布选择，完成后直接加入当前想法。结构沿用结构页的当前对象/整个场景与连续层数；截图采当前对象区域。结构树悬停或键盘聚焦会高亮对应的真实画布对象，移开或切换面板后释放高亮。

JSON属性默认单行，长值省略，点击查看完整详情。能力页提供方法搜索和当前句柄的JavaScript调用代码，可复制到对象所属页面Console；面板不隐式执行原生方法，JSON client也不会因此增加通用Canvas调用接口。

`node examples/test/verify-canvas-objects.mjs` 使用临时端口和真实四库，核对正式对象内核、新面板、命中、截图范围和透明像素。默认使用当前源码；`CANVAS_PACKAGES=1` 验证构建的公共包，`CANVAS_ORIGIN=http://192.168.2.178:5460` 验证现有实例。不会重启已有服务。

`node examples/test/verify-canvas-frames.mjs`用临时同源/跨源宿主及真实四库，核对相同面板、值详情/方法代码、子文档结构高亮、图像原字节及frame来源、外层材料归属和移除frame后的保留。消费当前Page构建产物；`CANVAS_FRAME_MODE=same`或`cross`可选择一组。

首批目标 Konva 10.9.1、Fabric 7.4.0 的交互 Canvas。无 React 组件映射、源码定位或跨刷新自动恢复；Fabric StaticCanvas 无原生选取入口，暂不支持。画布 CSS 旋转/倾斜不在首批坐标适配范围，普通缩放/平移可用。后续方向见[规划](../../.docs/designs/canvas-inspection.md)。

第二批目标 Pixi 8.23.0（示例使用 WebGL）与 Three 0.187.0。Pixi 选取遵循 eventMode 和 hitArea，非交互对象可在树中读取；Three 使用当前相机完整画布投影，实例化模型检查整个 InstancedMesh。近/远裁剪面交叉时不显示无法保证的外框；树仍可读取对象。Three 自定义 viewport/scissor、后处理合成和 shader/纹理透明像素的准确可见性不在本批范围。Three 截图通过原 renderer 同步重绘 scene/camera 后读取，Pixi 使用公开异步 extract；无须应用提前设置 preserveDrawingBuffer。


## 接入成本与 Agent 修改场景

用户不必逐个登记 Mesh，不必把 Three.js 改成我们的对象，也不必为每个方法写 RPC。只需要：

1. 页面接入一次 DancingAI（已有工具入口时不重复挂载）。非 React 项目可使用[脚本/浏览器接入](../README.md)。
2. 场景、相机和 renderer 创建且 Canvas 挂到 Document 后，调用一次 `inspectThree`；使用应用同版本的 `new Raycaster()`。相机可能替换时传 getter。
3. 销毁画布时调用返回租约的 `dispose()`；它只注销检查，不销毁业务场景、renderer 或模型。

```ts
import {inspectThree} from '@dancingai/inspection/canvas';
import {Raycaster} from 'three';

const inspection = inspectThree({
  scene,
  camera: () => activeCamera,
  renderer,
  raycaster: new Raycaster(),
}, {label: '我的场景'});
// 原应用清理阶段：inspection.dispose();
```

业务库和真实对象留在原页面，不要求全局 `window.THREE`，不要求发布 renderer 或 scene 为全局变量。每个独立 iframe 需要在自己的 Document 接入；跨源访问按原 iframe 准入规则配置。按需渲染项目需要自己的刷新入口，持续渲染项目沿用原循环。

**可选增强**：方法反射只能发现名称。需要参数说明时，复用 `defineObjectDescription` 或同一公开符号 hook 给关键对象补充少量方法说明。本示例的 [three-description.ts](src/three-description.ts) 仅补 `clone/add/removeFromParent`，保留其他反射方法；不解析整个类型系统，不修改 Three.js 原型。声明只说明方法，不会自动执行或校验调用参数。此示例覆盖创建时登记的 scene/group/前景Mesh，新克隆对象不自动继承实例级说明。

Agent 的完整操作示例见[探索指引](../../docs/guides/global-inspection.md#threejs复制加入验证与撤销)。运行 `node examples/test/verify-three-exploration.mjs`，会在独立临时实例上验证发现→参数说明→clone/add→新对象发现→渲染变化→移除撤销，不动正在运行的项目或数据。

从零创建 Mesh 时还需应用提供可访问的工厂/模块；`inspectThree` 不自动公开构造器。刷新后要保留修改，还需应用自己的保存入口或源码变更；运行时场景修改不会自动写回项目文件。
