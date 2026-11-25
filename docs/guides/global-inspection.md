# 用全局对象引导 Agent 探索

面向能执行页面 JavaScript 的 Agent：从 `window.dancingai.inspection` 发现来源和对象关系，用 `describe` 理解对象，再用原生 JS 读取属性、调用方法、继续探索返回对象，只把任务需要的 JSON 传出。服务、地图、状态等非视觉对象也能参与，不要求 DOM、树形层级或截图能力。

下文的 `page` 是已连接目标页面的 Playwright Page；控制台可直接执行回调内部代码。Runtime、Page 组件/脚本或独立适配器注册都能发布门面，不要求服务端或 UI。入口缺失时检查应用的[接入方式](../../examples/README.md)，不要因页面有 React 或 Canvas 就假定已经安装 DancingAI。

## 选择入口

| 入口 | 任务和结果 |
| --- | --- |
| `dancingai.inspection` | 统一来源、结构、关系及可选视觉能力；inspect 结果中的 capabilities 含函数，需要在页面内投影后返回 |
| `dancingai.inspection.objects` | 取真实对象、describe、原生 JS、保留返回对象；原生引用留在页面，外部只接收句柄或选定的 JSON |
| `dancingai.page`，包括 `page.objects` | 已有 JSON 客户端、React operation、图片资源、Notes；输入/输出由 Page 原生 oRPC/Zod 合同校验 |

旧脚本使用根 `dancingai.objects` 时，迁到 `dancingai.page.objects`；使用 Runtime 的 `objects` 或 `objectInspection` 时，迁到 `dancingai.inspection`（原生引用通过其 `objects` 访问）。Inspection 句柄为 `{scope, source, generation, id}`，Page 句柄为 `{kind, documentId, sourceId, scopeId, id}`，都从实际结果取得，不能互换或按同名对象推断对应关系。

Inspection 门面、Runtime 提供的来源和注入的扩展共享 Document 对象内核。Page 保留自己的 JSON 领域路由；自定义 provider 可从 inspection 发现，不代表自动加入 page.objects、旧 UI 或 Notes。独立适配器也不保证发布 dancingai.page。

## 1. 发现入口和实际来源

```js
const discovery = await page.evaluate(() => {
  const inspection = window.dancingai?.inspection;
  if (!inspection) return {status: 'unavailable', url: location.href};
  return {
    status: 'available', url: location.href,
    protocolVersion: inspection.protocolVersion,
    api: inspection.describe(),
    objects: inspection.objects.describe(),
    sources: inspection.sources(),
  };
});
```

`sources()` 返回 `{id, label, generation}[]`，没有 Page 的 availability/kind/library，也没有 truncated 包装。DOM/React 来源可能已登记但列表为空；Canvas 需要应用注册场景，自定义来源需要注册适配器，Runtime 公开对象由 public-apis 来源供给。不扫描任意全局变量猜测业务实例。

`inspection.describe()` 描述门面，本身不启动观察器；访问 objects、sources 等开始使用内核。`objects.describe()` 描述原生访问接口。它们的说明不是 Page JSON Schema，精确签名从文末的原生类型入口获取。

## 2. 有界列出对象，确定唯一身份

第 2～5 步以[注入示例](../../examples/object-inspection/injected-adapter.ts)实际发布的 service/state 为例，可依次执行；真实应用的 sourceId、类型和方法从自己的发现结果及业务说明获取。

```js
const sourceId = 'example-injected';
const listing = await page.evaluate(source =>
  window.dancingai.inspection.list(source, 50), sourceId);
const candidates = listing.items.filter(item => item.type === 'InjectedService');
if (listing.truncated || candidates.length !== 1) {
  throw Error('对象尚未唯一确定；调整预算或选择明确的当前对象');
}
const handle = candidates[0].handle;
```

`list(sourceId, limit)` 返回 `{items, truncated}`，每项有 id/label/type/handle。limit 默认 100，范围 1～2000；没有 text、offset 或 cursor，底层另有预算。保留 truncated，不把未返回对象推断为不存在。

`objects.find({source, type, name})` 可找唯一对象，name 精确匹配 label：无匹配返回 null，歧义抛 CONFLICT，发现截断抛 LIMIT。`reference(sourceId, id)` 将明确的当前 ID 校验为句柄；对象不存在会抛错，不返回 null。

## 3. 读取结构，沿关系探索，按能力取图

```js
const observation = await page.evaluate(handle => {
  const inspection = window.dancingai.inspection;
  const value = inspection.inspect(handle);
  return {
    handle, id: value.id, label: value.label, type: value.type,
    data: value.data, relations: value.relations, gaps: value.gaps,
    revision: value.revision,
    capabilities: Object.keys(value.capabilities ?? {}),
    bounds: inspection.bounds(handle) ?? null,
  };
}, handle);
```

关系为 `{type, target: {source, id}}`，不限父子树，也可跨来源。对终点重新 `reference(target.source, target.id)` 再 inspect，给遍历设数量、深度和已访问集合以避免循环。示例的 owns-state 指向非视觉状态对象。gaps 保留观察缺口，revision 由来源可选提供，跨来源读取不是原子快照。

不要把含函数的整个 inspect 结果直接传给外部。先看 capabilities，再调用门面：

| 方法 | 条件和边界 |
| --- | --- |
| `bounds(handle)` | 无能力/无可测位置时可返回 undefined；外框不是命中证明 |
| `hitTest(sourceId, {x,y})` | 当前 Document 视口 CSS 像素；未命中或不支持时返回 undefined |
| `highlight(handle)` | 需来源提供；返回自己的高亮租约，用完 dispose，不释放共享内核 |
| `capture(handle, kind)` | kind 为 capture（默认）、captureScene 或 exportObject；不支持所选能力抛 UNAVAILABLE |

**当前正式 provider 的范围**：DOM/React 提供边界，此门面尚无其截图或高亮；Canvas 桥提供 `captureScene`，是包含其他对象的整场景截图。隔离实验中的单对象裁剪、透明导出尚未迁入。用 `await inspection.capture(handle, 'captureScene')` 取得 `{dataUrl, scope, capturedAt, gaps}` 后核对真实 scope，不把 scene 冒充 object。大图留在页面或作为附件下载，给模型返回摘要。

需要已有 HTML/React/Canvas 图片资源和 Notes 保存时，走 [Page 图片流程](../../packages/page/docs/agents/capturing-images.md)，另外发现它自己的 Page 句柄，不能混用 Inspection 句柄。

## 4. 描述真实对象，用 JS 继续读取和调用

```js
const nativeObservation = await page.evaluate(handle => {
  const objects = window.dancingai.inspection.objects;
  const service = objects.get(handle);
  const description = objects.describe(service);
  const state = service.getState(); // 示例 describe 说明为 read，返回原生状态对象。
  return {
    description,
    stateDescription: objects.describe(state),
    count: state.count,
  };
}, handle);
```

`get(handle)` 返回原对象；来源未暴露原生实例时抛 UNAVAILABLE，不返回 undefined。React 来源只暴露实际可用的公开 object ref/类实例，不把私有 Fiber/Hook 当作业务句柄。函数组件并不天然有实例。取得公开对象后可直接调用它原本的方法，不受旧 React operation 的名称白名单限制。

`objects.describe(handle)` 与先 get 再 describe 等价，也可描述方法返回的对象。根据 basis 判断依据：

- `object-described`：使用对象提供的符号描述 hook，能补 type、description 和方法 parameters/returns/effect。hook 是应用代码，元数据由应用负责，未必完整。
- `shallow-reflection`：没有 hook，返回有界字段描述及方法名，不自动取普通 getter 的值、深遍历或推导 TypeScript 参数。字段/方法各最多 200 项，原型最多 8 层，目前没有反射截断标志，不能视作完整目录。

Agent 根据描述和业务合同选择 JS：读取属性、await 异步方法、沿返回对象继续调用，并挑选所需 JSON。没有 metadata 不等于方法不能用，但参数与副作用需要其他依据；发现函数不代表能安全调用。循环引用、DOM、函数、Map 等不原样返回；按任务显式组织记录/数组，异步结果先 await。

任务已授权修改示例计数时，直接 `service.increment()`，再 `service.getState()` 核对效果。保持 `service.method()` 调用，避免拆出依赖 this 的方法。这条路径没有新增 read/invoke 协议或 JS 解释器，也不自动继承 Page operation 的 policy、确认、trace 或 Notes requestId 去重。原生方法仍由业务实现校验；效果未知时先观察，不盲目重试写操作。方法返回也不等于 React 已完成提交。

## 5. 多次执行之间显式保留返回对象

同一次 page.evaluate 内可直接沿对象调用，无需登记。下次还要使用同一个返回对象时，以根句柄作为 owner 显式 retain：

```js
const stateHandle = await page.evaluate(handle => {
  const objects = window.dancingai.inspection.objects;
  return objects.retain(objects.get(handle).getState(), handle);
}, handle);

try {
  const retainedState = await page.evaluate(stateHandle => {
    const objects = window.dancingai.inspection.objects;
    const value = objects.get(stateHandle);
    return {description: objects.describe(value), count: value.count};
  }, stateHandle);
} finally {
  await page.evaluate(stateHandle =>
    window.dancingai.inspection.objects.release(stateHandle), stateHandle);
}
```

retain 的句柄可传出，原生对象留在页面；它不自动进入来源列表、结构树或 Notes。每个原生访问实例最多保留 200 个。release 只接受本实例 retain 的句柄，释放工具引用而不销毁对象；不要调用共享的 objects.dispose。

保留对象依赖根对象及来源寿命。它固定的是当时的子对象；若业务随后返回另一个子对象，旧引用不会自动跟随。根对象失效/替换后保留句柄失效。已交给 JS 的引用无法撤回。导航后 finally 的释放也可能因执行环境已消失而失败，交由旧内核退出清理，不在新页面重放旧句柄。

## Three.js：复制、加入、验证与撤销

前提：应用已用 `inspectThree` 注册场景，Agent 在目标页面/Frame 执行 JS。用户已授权本次修改。接入成本与代码见 [Canvas 接入](../../examples/canvas/README.md#接入成本与-agent-修改场景)。不需要 `window.THREE` 或试探应用私有全局。

先 `sources()` 选择实际来源，并用 `list` 确认对象名称。以下名称属于本仓库示例，其他项目必须替换为实际发现的唯一对象：

```js
const inspection = window.dancingai.inspection;
const objects = inspection.objects;
const sources = inspection.sources().filter(source => source.label === 'Three 画布');
if (sources.length !== 1) throw Error('请先确定唯一场景来源');
const source = sources[0];
const listing = inspection.list(source.id, 2000);
if (listing.truncated) throw Error('列表截断，先缩小探索范围');
const parentHandle = objects.find({source: source.id, type: 'Group', name: 'Three 分组'});
const modelHandle = objects.find({source: source.id, type: 'Mesh', name: 'Three 前景模型'});
if (!parentHandle || !modelHandle) throw Error('请从实际列表选择父节点和模型');
const parent = objects.get(parentHandle);
const model = objects.get(modelHandle);
console.log(objects.describe(parent), objects.describe(model));
```

确认参数依据后，再执行写操作。本示例显式说明 `clone(recursive?: boolean)`、`add(...objects: Object3D[])`、`removeFromParent()`；其他方法保留反射结果。参数缺失时查项目实际版本的类型/API说明，不根据函数名或 `Function.length` 猜测。面板复制的通用模板默认要求先填写 `args`。

```js
const copy = model.clone();
copy.name = 'Agent探索副本';
copy.position.set(.65, 0, .5);
parent.add(copy);
try {
  const handle = objects.find({source: source.id, type: 'Mesh', name: copy.name});
  if (!handle || objects.get(handle) !== copy || copy.parent !== parent) {
    throw Error('新增对象未正确进入场景');
  }
  console.log(inspection.inspect(handle));
  // 当前Three适配器的场景截图会用已注册renderer/当前camera重绘。
  const image = await inspection.capture(handle, 'captureScene');
  console.log({scope: image.scope, gaps: image.gaps});
} finally {
  // 此示例演示后撤销；正式任务按用户意图决定保留或撤销。
  copy.removeFromParent();
  await inspection.capture(parentHandle, 'captureScene');
}
```

Mesh 克隆默认共享 geometry/material；仅为移动副本无需复制或销毁资源。要单独改材质时需按库合同克隆材质并管理自己新增的资源。`add` 会将已有对象从旧父节点移走，不能把“移动已有对象”当成“创建副本”。原生 JS 修改不自动持久化，也不自动继承 Page operation 的确认、去重与审计。跨次执行需保留引用时用前述 `retain`，不要期待局部变量跨 `page.evaluate` 留存。

## 生命周期和错误恢复

`inspection.subscribe(listener)` 返回取消函数；先订阅再读 sources。事件只有 registered/unregistered/disposed，不是业务属性变更流或永久操作账本；订阅/取消函数留在页面环境，由自己的注入代码清理。

| 错误 code | 含义和下一步 |
| --- | --- |
| STALE | 范围、来源、generation 或保留根对象失效；重新取门面并发现，不自动指向同名新对象 |
| NOT_FOUND | 当前来源对象已不存在；重读列表或关系 |
| UNAVAILABLE | 无原生实例、所选视觉能力或浏览器 Document；保留缺口，按需改走 Page/浏览器能力 |
| CONFLICT | find 歧义、来源重名或全局位置被占用；确认身份或修正注册冲突 |
| INVALID / LIMIT | 输入/版本错误，或发现/保留预算不足；核对声明、缩小任务或释放自己的保留引用 |

这些 code 来自 ObjectInspectionError；适配器/业务方法还可抛自己的异常。需要传出错误时在页面内捕获为 `{code, message}`。导航可能直接销毁浏览器执行环境，应重新连接。URL 变化一旦被观察到，旧 scope 不复活；内核不拦截 history 来推断未观察到的中间跳转。新范围自定义来源需重新注册。

每个 iframe 有独立 Document，使用 Playwright 目标 Frame 执行相同发现流程。顶层句柄不能代替子 frame 权限；扩展 isolated world 也不直接共享主世界原生引用。

## 适配器接入与文档维护

实现新来源请先读[自定义适配器接入](custom-adapters.md)：包含可执行模块、Canvas/Cocos 映射、正式面板接入和验证恢复；不要求先读仓库源码。

已有非视觉对象可用 `createNativeObjectProvider`；动态场景实现 `ObjectInspectionProvider` 的 isCurrent/list/inspect 及可选 getObject/hitTest。用 `registerObjectInspectionProvider(provider, {document})` 注册，返回独立于 Runtime/UI 的租约，卸载时 dispose。用 `defineObjectDescription` 为真实对象补说明，`defineObjectInspectionProvider` 校验版本和形状；不复制业务对象，不给每个方法新封一层执行协议。

- [完整注入示例](../../examples/object-inspection/injected-adapter.ts)：service/state、关系、描述和注册，不要求 Page、Runtime 或服务端。
- [纯对象公共入口](../../packages/inspection/src/runtime/objects/index.ts)与[浏览器公共入口](../../packages/inspection/src/runtime/objects/browser.ts)：分别对应 `@dancingai/inspection/objects` 和 `@dancingai/inspection/objects/browser`。
- [门面](../../packages/inspection/src/runtime/objects/global.ts)、[检查合同](../../packages/inspection/src/runtime/objects/contracts.ts)、[原生访问](../../packages/inspection/src/runtime/objects/native.ts)和[描述实现](../../packages/inspection/src/runtime/objects/describe.ts)拥有精确接口；不在 Page JSON 生成表内。
- [全局设计](../../.docs/designs/object-inspection/global.md)和[验收范围](../../packages/page/docs/agents/verification.md)区分已实现、已验证与未迁移能力。

[llms.txt](../llms.txt) 已将本页作为“页面内对象发现与原生 JS 探索”的任务入口，分别路由到 [Page JSON 句柄](../../packages/page/docs/agents/object-handles.md)、[页面定位](../../packages/page/docs/agents/exploring-pages.md)、[组件 operation](../../packages/page/docs/agents/component-operations.md)和[图片/Notes](../../packages/page/docs/agents/capturing-images.md)。Workbench 在服务挂载下公开 llms.txt 和 docs，发布版会改写可用资料的相对链接；源码参考仍按仓库路径说明。索引不代表 Agent 自动加载或新增 JS 执行工具，精确合同仍归原生类型或 Page schema。
