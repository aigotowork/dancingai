# 为应用实现对象适配器

目标：让 Agent 从 `window.dancingai.inspection` 发现应用的真实对象，并让已安装的 DancingAI 页面工具在“对象与数据”面板展示它们。实现方提供一次来源适配，不需要修改工具的框架名单，也不需要为每个方法创建 RPC。

## 1. 准备运行环境

在目标浏览器 Document 的应用代码中导入同版 SDK：

```ts
import {defineObjectInspectionProvider, defineObjectDescription,
  type ObjectInspectionProvider} from '@dancingai/inspection/objects';
import {registerObjectInspectionProvider} from '@dancingai/inspection/objects/browser';
```

这些是包的公开入口，不依赖 React、Vite 插件或 Feedback 服务。当前接口版本是 `protocolVersion: 1`。接入项目需要能够解析 `@dancingai/inspection`；本仓库在根 workspace 安装/构建，不在 examples 下另装依赖。仓库外使用与宿主相同版本的包及其依赖，安装来源由项目实际使用的 registry/交付包确定，不假定私有包已发布到公共 npm。React 页面工具另需同版 `@dancingai/inspection-page`、React 和 React DOM。

适配器必须在应用持有实例的生命周期内运行。SSR 时不注册；浏览器扩展应在页面主世界执行，isolated world 不能直接取得主世界实例。iframe 在自己的 Document 中注册和探索。Cocos 示例面向 Creator 3.x 的浏览器构建，不包含 JSB 或小游戏宿主。

## 2. 一个可直接执行的最小适配器

下面是完整 TypeScript 模块。先独立验证接入链路，再将对象集合替换成应用自己的实例。`connectExample(document)` 返回的 `dispose` 由调用方在页面/组件卸载时调用。

```ts
import {defineObjectInspectionProvider, defineObjectDescription}
  from '@dancingai/inspection/objects';
import {registerObjectInspectionProvider}
  from '@dancingai/inspection/objects/browser';

export function connectExample(document: Document) {
  let active = true;
  const state = {count: 0};
  const service = defineObjectDescription({
    getState() {return state;},
    increment(step: number) {
      if (!Number.isFinite(step)) throw TypeError('step must be finite');
      state.count += step;
      return state.count;
    },
  }, {
    type: 'ExampleService', description: '应用计数服务',
    methods: [
      {name: 'getState', effect: 'read', parameters: [],
        returns: {type: 'object', description: '当前真实状态'}},
      {name: 'increment', effect: 'write',
        parameters: [{name: 'step', type: 'number', required: true}],
        returns: {type: 'number'}},
    ],
  });
  const objects = new Map<string, object>([['service', service], ['state', state]]);
  const provider = defineObjectInspectionProvider({
    protocolVersion: 1, id: 'my-app', label: '我的应用',
    isCurrent: () => active && document.defaultView?.document === document,
    list(limit) {
      const items = [...objects.keys()].map(id => ({id, label: id,
        type: id === 'service' ? 'ExampleService' : 'ExampleState'}));
      return {items: items.slice(0, limit), truncated: items.length > limit};
    },
    inspect(id) {
      if (!objects.has(id)) return;
      return {id, label: id,
        type: id === 'service' ? 'ExampleService' : 'ExampleState',
        data: {count: state.count}, gaps: [],
        relations: id === 'service'
          ? [{type: 'owns-state', target: {source: 'my-app', id: 'state'}}] : []};
    },
    getObject: id => objects.get(id),
  });
  const registration = registerObjectInspectionProvider(provider, {document});
  return {service, state, dispose() {
    if (!active) return;
    active = false;
    registration.dispose();
  }};
}
```

在浏览器启动代码中调用一次：

```ts
const connection = connectExample(document);
// 应用卸载 / HMR 清理时：connection.dispose();
```

注册立即发布/复用 `window.dancingai.inspection`，不自动安装页面 UI。`defineObjectDescription` 仅提供说明，不替换原生方法，也不验证调用参数；参数校验由方法本身负责。没有说明时只能有界反射字段和方法名，无法从运行时自动恢复 TypeScript 参数类型、必填性或副作用。

## 3. 映射自己的对象模型

实现 `ObjectInspectionProvider` 即可，无需继承基类。用 SDK 类型检查实现；下表是映射规则，精确类型以安装版本的公共导出为准。

| 字段 / 方法 | 实现方提供什么 |
| --- | --- |
| `id / label` | 来源的唯一 ID 和显示名；同一 Document 内避免同名注册，id 最长 200、label 最长 500 个字符 |
| `isCurrent()` | 同步判断原应用/场景是否仍有效；暂时没有根节点时可返回空列表，不必将整个注册判为失效 |
| `list(limit)` | 同步返回 `{items: [{id,label,type}], truncated}`；遵守 limit，预算不足时保留 truncated |
| `inspect(id)` | 同步返回 `{id,label,type,data,relations,gaps,revision?,capabilities?}`；对象已删除则返回 undefined |
| `getObject?(id)` | 返回所属页面中的真实实例；对象已删除返回 undefined。省略后可浏览 JSON，不能取原生实例调用方法 |
| `hitTest?({x,y})` | 可选，返回命中对象的 ID；坐标是当前 Document 视口 CSS 像素。发布后 `sources()` 标注 `canPick: true`，本地 Runtime 来源可使用定位准星 |

`data` 必须是 JSON 值，不能包含原生节点、函数、循环或 undefined。`relations` 是 `{type, target: {source,id}}[]`，可表达 contains、引用或业务关系，不强制为树。`gaps` 表达确实缺失的观察信息，`revision` 可选。

动态场景按每次读取时的真实模型生成列表/详情，不复制一份长期过期的场景。用 WeakMap 按实例分配稳定 ID；数组排序不能改变 ID，已退休 ID 不复用。查找时验证实例仍在当前场景；同名新节点不能继承旧句柄。给遍历设置预算与去重集合，并返回截断状态。来源换代、路由切换或卸载后重新发现，不拼装旧的 `{scope,source,generation,id}`。

## 4. Canvas 2D 和 Cocos 如何映射

原生 Canvas 2D 只保存像素，没有可反射的已绘制矩形/文字树。应用须提供它自己的绘图模型，不能仅传入 `CanvasRenderingContext2D` 就恢复对象。

| 映射 | Canvas 2D | Cocos Creator 3.x |
| --- | --- | --- |
| 根和遍历 | 应用绘图对象数组、自己的 children | `director.getScene()`，递归 Node.children，过滤无效节点 |
| 名称 / 类型 | 模型 name / 实际类型 | node.name / CocosNode 或项目业务类型 |
| data | x/y/width/height/color 等 JSON | active、activeInHierarchy、position 的 x/y/z 等 JSON |
| getObject | 原始绘图模型实例 | 当前场景中的真实 Node |
| 更新渲染 | 调用应用原有 render；注册不接管绘图 | 使用引擎原有更新循环和方法 |
| 生命周期 | 画布已连接、模型仍存活 | Canvas 存活、当前 scene/node 有效；用 getter 跟随切场景 |

可选视觉能力放在每个 `inspect` 结果的 `capabilities` 中：`bounds()`、`highlight()`、`capture()`、`captureScene()`、`exportObject()`。截图函数可异步，返回 `{dataUrl, scope, capturedAt, gaps}`，其中 scope 为 object、scene 或 viewport。`highlight()` 返回带 dispose 的租约。不具备的能力省略，不返回伪造结果。

Canvas 2D 的点选应使用应用的实际绘制顺序：从最后绘制的对象向前查找，让上层图形先匹配；先检查画布在此视口坐标未被遮挡。回传当前 provider 中真实存在的模型 ID，点到空白时返回无命中。绘制模型与像素必须同步，不能把遍历结构或外框本身当成命中证据。在现有 Runtime 来源使用准星，只有命中才拦截业务点击。

Canvas 2D 的场景截图可以使用 `canvas.toDataURL('image/png')`，scope 必须是 scene；跨源污染会使导出失败。简单轴对齐画布可按 `canvas.getBoundingClientRect()` 与像素宽高换算边界，注意边框、缩放和偏移；旋转/倾斜不能只用比例换算。Cocos 的世界坐标/UITransform 包围盒不能直接当浏览器坐标，要结合 Camera、Canvas 缩放和 Y 轴方向。WebGL 截图由应用在正确的渲染阶段实现，不保证任意时刻 toDataURL 都有有效像素。

本仓库 [Canvas/Cocos 完整示例](../../examples/adapter-extension/README.md)含动态场景映射、绘图模型和清理代码，可在根运行 `pnpm exec vite examples/adapter-extension --config examples/adapter-extension/vite.config.mjs`，访问 5463。该链接是可选仓库参考；前面的完整模块可独立验证接口，不要求发布的文档服务提供仓库文件。

## 5. 在页面面板中查看

适配器注册与安装 UI 是两件事。React 应用在现有页面内挂一次正式工具即可：

```tsx
import {DancingAI} from '@dancingai/inspection-page/react';
import {getDancingaiPageClient} from '@dancingai/inspection-page/client';

// 放进已有 React 页面；适配器在应用自己的生命周期中注册。
<DancingAI service={false} onReady={() => {
  void getDancingaiPageClient()?.panels.open({panel: 'objects'});
}} />
```

已有工具时复用它，不重复挂载。用户可展开工具栏 → React / Runtime Inspection → 选择自定义来源；提供 hitTest 时用「点选页面对象」在业务页面上定位，列表折叠在「浏览对象」内。「对象与数据」也保留来源发现。来源注册事件会更新面板；本地对象详情可主动开启200ms实时观察，暂停保留样本。注册事件本身仍不是业务属性订阅流。

非 React 应用（包括 Cocos）可加载同版 `@dancingai/inspection-page/browser/global` 浏览器产物，将它作为实际 HTTP 静态文件提供，然后在目标 Document 的主世界调用：

```js
const ui = window.DancingAI.mount({service: false});
await ui.ready;
await window.dancingai.page.panels.open({panel: 'objects'});
// 自己安装的 UI 在卸载时：ui.dispose();
```

这里的包子路径是构建产物入口，不能原样作为浏览器 URL；用项目构建/静态资源交付方式提供该文件。独立适配器本身没有注入 UI 脚本的要求。

通用适配器进入 inspection、正式“对象与数据”和本地 Runtime 来源选择。Runtime 复用同一对象面板；提供 hitTest 才显示定位入口，提供 bounds 才能绘制边界。此接入**不自动成为 Page JSON 的 page.objects 来源**。Runtime 的内置画布注册仍是另一入口，不能为绕过类型限制把 Cocos 标成 Three。原生 Inspection 句柄不能传给 Page JSON API。远程 iframe 的通用自定义来源尚未接入这条本地点选/实时路径。

## 6. Agent 验证与恢复

在所属页面 DevTools Console 执行，或放进 Playwright 目标 Page/Frame 的 evaluate 回调中。以下使用第 2 节的最小示例：

```js
const inspection = window.dancingai?.inspection;
if (!inspection) throw Error('适配器尚未注册到当前 Document');
if (!inspection.sources().some(s => s.id === 'my-app')) throw Error('来源缺失');
const listing = inspection.list('my-app', 50);
if (listing.truncated) throw Error('先调整探索预算');
const handle = inspection.objects.find({source: 'my-app', name: 'service'});
if (!handle) throw Error('服务尚未就绪');
const object = inspection.objects.get(handle);
console.log(inspection.inspect(handle).data, inspection.objects.describe(object));
console.log(object.getState().count); // 原生引用留在当前页面
```

只有本次任务授权修改时再调用 `object.increment(1)`，并重新 inspect 确认 count；示例没有持久化，也没有自动 Notes 保存。动态场景还应验证：新增对象可发现、排序不改 ID、删除后旧句柄失效、切换场景不返回旧节点、注销后来源消失且业务对象仍存活。卸载调用自己的 registration.dispose，不释放共享全局内核。独立适配器的最后一个租约释放后，全局门面也可能结束；清理后重新读 `window.dancingai?.inspection`，不要继续调用之前缓存的门面。

| 现象 | 检查与处理 |
| --- | --- |
| 无 inspection | 模块是否实际执行；是否在正确 Document / 主世界；构建是否解析公共包 |
| 有来源无面板 | 只注册了适配器；安装/唤起已有 Page 工具并打开 objects |
| 面板无目标对象 | 选择正确来源，刷新；检查 list 截断、当前场景、过滤条件和 isCurrent |
| 能看 JSON 但 get 抛 UNAVAILABLE | 实现 getObject 并返回原生实例；仅 data 不足以调用方法 |
| 方法没有参数说明 | 用 defineObjectDescription 补当前版本的真实签名；反射不能恢复 TS 类型 |
| CONFLICT | 来源重名或 find 歧义；先清理自己的旧注册或选择唯一对象 |
| STALE / NOT_FOUND | 原范围/实例失效；重新发现，不能把同名新实例当原对象 |

继续探索见[全局对象指南](global-inspection.md)。仓库根运行 `node examples/test/verify-adapter-doc.mjs` 会提取本文的完整模块和发现代码，在真实 Chrome 验证注册、参数说明、原生读取/写入与注销；`node examples/test/verify-adapter-extension.mjs` 覆盖真实 Canvas 2D 和正式面板。Cocos 仅验证结构类型 fixture 的节点/切场景/注销映射，实际 Creator 的 Camera、渲染和截图需在接入项目验证。本指南不是已完成独立 Agent 或真实 Cocos 引擎验收的声明。


## 对象源码位置（Canvas / Three.js / 自定义模型）

对象详情支持可选 `sources: [{file,line,column?,kind?,name?}]`。行从 1 开始、列从 0 开始；`kind` 为 `create`、`definition` 或 `render`。位置必须来自应用或构建器，不能从像素/对象名推断。无原生实例的 provider 直接在 inspect 返回该字段即可。

有原生实例时，使用公共标记；统一内核会从 provider 的 `getObject` 读取关联，并通过 inspection.inspect(handle).sources 和上下文快照返回。WeakMap 不修改原生对象，支持冻结模型；clone/新对象不会继承旧实例的位置。

```ts
import {defineObjectSource} from '@dancingai/inspection/objects';
const model = defineObjectSource(new MyModel(), {
  file: 'src/models/card.ts', line: 12, column: 0, kind: 'create',
});
// 在已知绘制入口登记另一种语义，创建位置仍会保留。
defineObjectSource(model, {
  file: 'src/render/draw-card.ts', line: 24, column: 0, kind: 'render',
});
```

不想维护行号时，在 Vite 配置加入独立的 `objectSources()` 插件（无需 React 或 Runtime 服务）：

```ts
import {defineConfig} from 'vite';
import {objectSources} from '@dancingai/vite-plugin';
export default defineConfig({plugins: [objectSources()]});
```

应用里即可写 `defineObjectSource(new THREE.Mesh(geometry, material))`；绘制入口写 `defineObjectSource(model, {kind:'render', name:'drawCard'})`。插件识别从公共包直接导入的标记及其别名，在编译前自动填入当前文件、行列；不会匹配同名局部函数。namespace 导入或二次封装应使用显式位置。默认只在开发时注入；`objectSources({includeInBuild:true})` 可生成显式可检查的调试构建。普通生产构建未注入的标记返回原对象，不登记虚假位置。

同一种 kind 的重复登记保留最新位置；不同 kind 可同时存在。无需每帧重复登记：可以在模型绑定到绘制器时登记一次。调用标记不会重绘、执行对象方法或创建对象副本。位置 JSON 保持零基列号。源码字段是定位信息，不提供任意文件读取或编辑器远程执行。

报错行列的还原使用构建器的标准 Source Map。接入 `@dancingai/vite-plugin` 后，生产构建默认生成 linked map；不需要在每个项目的 `vite.config` 中重复写 `build.sourcemap:true`。若需要从线上反馈定位源码，可设为 `build.sourcemap: 'hidden'`，并按[私有发布流程](source-maps.md)上传同次构建的 map。插件会清理生产 map 的 `sourcesContent`，因此 map 能还原文件和行列，但不会把仓库源码直接公开。

源码位置、Source Map 和源码正文是三层能力：组件/对象的 `source` 只保存文件与行列；Source Map 负责把生成代码位置还原到原文件；正文必须来自同版本的源码 provider 或一次提交时保存的源码快照。使用 `dancingAI({service:true})` 时开发 provider 自动采用 `sourceRoot`（默认 Vite root），由 provider 在项目根目录内按相对路径只读访问；服务或公网环境不要把工作目录作为静态目录暴露。工具自身的独立 browser 包仍可通过 `DANCINGAI_BROWSER_SOURCEMAP=inline node scripts/build.mjs page` 生成携带源码正文的诊断产物，体积较大，应只用于受控诊断。

对于使用浏览器 Runtime 观察的 React 项目，`objectSources({reactComponents:true})` 还会记录项目中具名的顶层组件定义位置（包括 memo/forwardRef 的具名变量）。原有概览的对象信息会收到 `component.source`，不会新增面板布局。它只补源码定义，不提供 Hook 变量名或稳定源码身份。压缩后的显示名称可使用这份定义信息恢复；没有登记的第三方/匿名内联组件仍明确缺失。此选项需在组件压缩前运行；仅更新浏览器工具脚本不会为已编译应用补出定义位置。
