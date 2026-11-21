# 正式对象内核与接入

当前公共入口是 `@dancingai/inspection/objects`，属于现有 Inspection 包。声明以 [contracts.ts](../../../packages/inspection/src/runtime/objects/contracts.ts) 为准；不新增独立包，不依赖 Notes、UI 或服务端。`objects` 是框架无关的内核入口；`objects/browser` 负责显式组合 DOM、React、Canvas，不让纯对象消费加载浏览器检查模块。原 Page 的 JSON 对象合同继续兼容，这次没有将它迁移为另一份对象注册表。

## 两种用途，共用来源和寿命

```mermaid
flowchart LR
  Existing[现有 Canvas registry / React observer / DOM roots / adapter public APIs] --> Provider[ObjectInspectionProvider]
  Custom[业务对象 / 自定义框架 provider] --> Provider
  Provider --> Registry[ObjectInspection：scope + source + generation + id]
  Registry --> Standard[结构 / 关系 / 数据观察 / 可选视觉能力]
  Registry --> Native[get 原对象 / describe / 显式 retain与release]
  Native --> JS[原生属性、方法和返回对象链]
  JS --> Result[脚本自己构造返回JSON]
```

`ObjectInspection` 的 `inspect` 是标准检查用的对象观察，不是让 Agent 读取业务数据的必经 RPC。原生对象的读取和方法调用直接使用 JS；没有 `read/invoke` 门面，没有 eval 或自定义脚本执行器。方法返回的对象自然继续使用，不会自动注册、深度遍历或复制。`get` 成功路径不经过标准化属性快照。

`describeObject(object)` 用浅层 property descriptor 发现字段和原型方法，不调用 getter、不展开对象字段。业务对象可以实现 `[describeInspectionObject]()` 给出类型、说明、方法参数/返回语义；这是可信应用提供的描述方法，描述中没有 execute 闭包。Proxy 的反射 trap 和显式描述方法仍是应用代码，不能声称完全无执行。

## 统一全局入口

```js
const inspection = window.dancingai.inspection;
const api = inspection.objects;
const target = api.find({ source: 'canvas-1', name: '角色' });
if (!target) throw new Error('未发现角色');
const character = api.get(target);          // 原生实例，=== 应用里的对象
const description = api.describe(character);
character.position({ x: 120, y: 80 });      // 原生库方法
return { x: character.x(), y: character.y() }; // 只返回脚本需要的JSON
```

当前推荐统一使用 `window.dancingai.inspection` 和其中的 `.objects`。Runtime旧的 `objects` 和 `objectInspection` 继续兼容，借用同一个内核。Runtime和Page都会自动发布懒全局门面，纯注入也可主动注册；见[全局门面与扩展注册](global.md)。普通安装、枚举属性或查看 Runtime 不会创建新观察器；第一次读取对象入口时才取得 Document 借用。组件、Vite增强入口、独立脚本或插件如果已安装同一个 Client，就使用同一入口。没有服务端连接要求，也不会启动或改动 UI。

## 不安装 Client 的轻量/注入模式

```js
import { acquireDocumentObjectInspection } from '@dancingai/inspection/objects/browser';
const lease = acquireDocumentObjectInspection(document);
const api = lease.native;
const sources = api.sources();
// api.list(sourceId) → items[].handle；api.get(handle) → 原生对象
// lease.inspection 提供标准检查能力。
// 所属脚本、组件或插件退出时：
lease.dispose();
```

同一 JS realm 和 Document 内复用安装，最后一个借用释放时清理。浏览器插件应通过现有页面主世界注入入口调用；isolated world、不同 iframe 或跨域页面不共享原生对象引用。这里没有新增插件消息协议、CDN 构建产物或自动跨 frame 通道。

## 现有来源与边界

| 来源 | 复用的事实/生命周期 | 原生对象 | 当前正式桥接的视觉能力 |
| --- | --- | --- | --- |
| DOM | 现有业务根与工具节点排除规则，含已登记 ShadowRoot | Element | viewport CSS bounds；无内置截图 |
| React | 已有 committed-tree observer；公开 ref 规则与原增强 runtime 共用实现 | class 的公开 object ref、函数组件 imperative object ref；无 ref 明确 unavailable | 后代 DOM bounds；无内置截图 |
| Konva/Fabric/Pixi/Three | 原 Canvas registry、同一 node ID、原有 inventory/hit-test/screenshot | 原生 Node/Object/DisplayObject/Object3D | bounds、命中、高亮、对象区域 capture 与 captureScene；Konva/Fabric 另提供透明 exportObject |
| Runtime adapter context | 读取已有 publicApis，原 source 继续拥有注册权 | 已公开的 store/official API 等原对象 | 不推测视觉能力 |
| 自定义对象 | `createNativeObjectProvider` 静态根，或完整自定义 provider | 显式提供的原对象 | 自定义 provider 按实际能力声明 |

正式 Canvas 桥接复用原适配器：`capture` 按对象视口外框裁剪场景像素，保留背景和遮挡；`captureScene` 明确返回整画布；Konva/Fabric 的 `exportObject` 调用原引擎公开的对象导出，单独重绘对象及子树，空白像素透明。Pixi/Three 尚不提供隔离对象导出，不能把区域裁剪称为透明对象导出。截图异步完成时重验对象属性、外框、画布位置与来源寿命；高亮 lease 在注销时清理，不销毁业务对象。5462 原实验保持独立，原生访问仍借用正式内核。

Page Canvas 在 `examples/canvas` 使用统一对象面板：概览、数据、关系、结构、能力共用同一呈现；只有显式同来源 `contains` 关系生成可选结构树，其余关系单独表达。当前对象/整个场景与深度范围同时约束显示、复制和加入反馈的冻结结构。图像预览和加入反馈使用同一 PNG，经原 Notes 资源端口保存。同源与已准入跨源iframe也使用新版面板，通过既有FrameTarget在子Document观察/截图/绘制，外层收集材料；不是传递原生引用。属性默认单行、详情独立披露；原生方法的代码入口只生成所属页面JS调用，不增加eval或自定义脚本执行器。实现和验证见[Inspection Studio](../inspection-studio.md#iframe-canvas)。

## 业务扩展

```js
import { createNativeObjectProvider, describeInspectionObject } from '@dancingai/inspection/objects';
const player = {
  getInventory() { return inventory; },
  [describeInspectionObject]() {
    return { type: 'Player', methods: [{ name: 'getInventory', effect: 'read', returns: { type: 'native-object' } }] };
  },
};
const registration = lease.inspection.register(createNativeObjectProvider({
  id: 'game', label: 'Game', objects: [{ id: 'player', label: 'Player', type: 'Player', object: player }],
}));
const handle = lease.native.find({ source: 'game', type: 'Player' });
const bag = lease.native.get(handle).getInventory();
const retained = lease.native.retain(bag, handle); // 仅跨执行时需要
// 另一段同页面JS：lease.native.get(retained).getItem().use()
lease.native.release(retained); // 不销毁bag
registration.dispose();
```

地图、游戏规则、Cocos 或自绘 Canvas2D 可直接实现 `ObjectInspectionProvider`：list/inspect/isCurrent 是必需项，getObject/hitTest/视觉能力是可选项。关系使用 `{type,target:{source,id}}`，可表达非树、多关系、共享对象和环；由 consumer 决定导航方式，不自动递归序列化。provider 不得把退役 ID 复用于其他检查对象。

## 生命周期和验证

每次注册分配 generation；跨 registry/scope、旧 generation、来源注销或 Document URL 变化后拒绝旧句柄。保留对象必须显式指定 owner，获取时还验证 owner 当前原生实例相等。释放借用不等于业务销毁；已经交付的 JS 引用无法撤回，原生操作也不经过标准 UI 的 revision 或写入策略。

截图完成后重新检查来源和 revision，来源失效或有声明的 revision 改变则不交付旧图；未提供 revision 的自定义 provider 自行保证捕获一致性。工具拥有的 highlight lease 随来源注销/registry dispose 清理。

验证入口：

- `pnpm exec vitest run packages/inspection/test/runtime/objects/objects.test.ts packages/inspection/test/runtime/react/browser-observer.test.ts packages/inspection/test/runtime/react/react-operation-provider.test.ts`
- `node examples/object-inspection/test/formal-runtime.browser.mjs`：临时回环端口、关闭文件监听、真实四库和 React，原有5432/5460/5462不重启。
- `pnpm exec tsc -p packages/inspection/tsconfig.json --outDir /tmp/dancingai-object-check --noEmitOnError`

具体执行结果与并行构建边界见 [Task](../../../.controller/object-inspection/tasks/formal-core.task.md)。
