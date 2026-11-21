# 全局门面与扩展注册

承接[正式内核](core.md)。本轮不改变UI、Notes和Page的JSON能力合同；准确声明归Inspection objects的原生TS入口。

面向使用者的 Agent 探索流程统一维护在[全局对象探索指南](../../../docs/guides/global-inspection.md)：入口选择、来源/关系、原生 JS、返回对象保留与恢复，[llms.txt](../../../docs/llms.txt) 路由到该指南。本文保留设计决策及实现边界，不复制完整 caller recipe。

## 已确认问题与决策

原全局由Runtime和Page分别发布，Page已经占用 `window.dancingai.objects`，其句柄与native对象合同不同。此前讨论中的根objects示意不能直接实现，否则页面先/后加载会让同一个名字出现不同含义。正式入口选为 `window.dancingai.inspection`，其中 `.objects` 是native入口；既有 `window.dancingai.page.objects` 和根Page别名不改语义。Runtime的 `objects/objectInspection` 继续可用，与新门面共享同一个Document内核。

Runtime和Page publication现在都会持有统一门面的借用；纯组件、脚本或插件使用Page时也可发现，未使用之前不会安装额外的对象观察器。

全局只负责发现与访问，不是第二个业务对象注册表。`inspection.sources/list/inspect/...`使用正式内核，`inspection.objects.get/describe/retain/release`使用同一个native实例。`inspection.register(provider)`和包导出的注册函数使用相同路径，取得独立的publication+Document注册寿命。

## 依赖与寿命

```mermaid
sequenceDiagram
  participant Extension as 扩展注入脚本
  participant Global as dancingai.inspection门面
  participant Core as Document对象内核
  participant Runtime as 后打开的Runtime
  Extension->>Global: registerObjectInspectionProvider(provider)
  Global->>Core: register(已校验provider)
  Core-->>Global: 来源注册事件
  Global-->>Extension: 独立lease
  Runtime->>Global: 借用全局门面（懒加载）
  Runtime->>Core: 复用同一Document内核
  Runtime->>Global: 释放Runtime借用
  Note over Extension,Core: 扩展仍活跃，来源与原生句柄仍可用
  Extension->>Core: lease.dispose，注销来源
  Core-->>Global: 来源注销事件
  Global->>Core: 最后借用退出时清理工具资源
```

门面租约、来源注册租约、应用对象寿命是不同责任。释放来源不调用业务destroy/dispose；释放一个publisher不会清掉别人的slots或租约。显式pagehide终止整个旧Document。读取时一旦发现URL改变，旧scope进入不可恢复的失效状态；即使再返回原URL，旧句柄也不会复活。新范围重新登记来源。不拦截history来猜测从未观察到的中间跳转。共享登记使用Document上的既有Symbol约定，同一realm的多份包副本仍可发现；不扫描任意全局变量，不跨iframe或isolated world共享引用。

## 接口定义与运行时描述

复用 `ObjectInspectionProvider`。`defineObjectInspectionProvider` 校验并固定版本、ID与方法形状，保留原方法的this；没有版本的现有provider按v1兼容，未知版本在注册前拒绝。调用前做最小运行时校验，TypeScript接口本身会被擦除。

全局门面与native对象入口使用同一个 `[describeInspectionObject]` 机制提供说明。`defineObjectDescription`通过泛型约束描述中的方法名必须存在于真实接口；实际执行仍调用原方法，不生成read/invoke或eval层。显式描述补足TS擦除后缺失的语义，不宣称能从JS函数可靠推导参数、效果和返回类型。

## 验证场景

| 场景 | 预期与证据 |
| --- | --- |
| 扩展先于Runtime注入 | 一次注册后sources发现，native === 原对象；Runtime后打开共享同一内核 |
| Runtime先打开、扩展后注入 | 订阅收到新增/注销事件；其他来源不受影响 |
| 重复ID/未知版本/不完整provider | 注册前拒绝，不遗留新门面或借用；不调用属性getter去猜测接口 |
| 关闭Runtime，扩展仍活跃 | 扩展来源、句柄和门面仍可使用 |
| 释放扩展/重注册 | 旧generation失效，不销毁原生对象 |
| Page先/后发布、外部slot替换 | Page.objects始终为JSON对象接口，inspection.objects始终为native；退出仅移除自己拥有的值 |
| describe门面 | 类型约束与方法说明来自接口，同一describe机制，无额外执行协议 |
| 页面变化/最后借用退出 | 旧句柄与保留句柄拒绝；清理订阅和工具资源，保留外部namespace成员 |

当前实现状态与实际执行结果见[Task](../../../.controller/object-inspection/tasks/global-registration.task.md)。

## Page 对象面板接入

正式 UI 由 Page owner 接入，[Inspection Studio](../inspection-studio.md)记录当前呈现，[接入任务](../../../.controller/tasks/inspection-studio-integration.task.md)记录真实验证。独立的 [Page adapter](../../../packages/page/src/context-workspace/objects/adapter.ts) 只借用当前 Document 已发布的 `dancingai.inspection`，不注册第二个内核，也不释放其他 publisher、来源或业务对象。[正式面板](../../../packages/page/src/context-workspace/objects/panel.tsx)已消费该adapter，真实Chrome验证了数据刷新、已看数据冻结、一般关系跳转、非视觉对象和原Notes/Feedback API材料回读；适配层单独通过仍不代表其他新宿主UI已经验证。

```mermaid
flowchart LR
  Panel[Page 对象面板] --> Adapter[ObjectWorkspaceAdapter]
  Adapter --> Facade[dancingai.inspection]
  Facade --> Core[现有 Document 内核]
  Adapter --> Context[加入反馈的独立 JSON 快照]
```

来源目录先订阅再读取；注册事件更新目录，业务属性需要显式重新检查，不伪装成属性订阅。`select` 清理适配器拥有的高亮并作废旧截图；来源 generation 变化会清除旧选择。未发布门面时显示 `UNAVAILABLE`，发布后可 `refresh` 重连。页面退出与适配器退出停止消费，仍不销毁应用对象。

对象信息包含一般关系、浅层 `describe` 和每项能力的可用状态；无视觉能力或没有原生实例的只读对象也可浏览。截图保留原始 `scope` 和 `gaps`，不把 scene 图像标成 object。反馈 `context` 复制标准化信息、Document 临时定位和描述为 JSON；原生引用不进入快照，已交给 JS 调用者的引用依然不能撤回。面板应按关系语义处理结构，不能把所有关系直接当父子树。

适配层验证见 [定向测试](../../../packages/page/test/object-workspace-adapter.test.ts)：晚发布与动态来源、非视觉对象/无原生实例、快照独立、真实截图范围、高亮寿命、切换/注销/退出/导航后的迟到截图以及 generation 替换。UI 呈现和反馈保存闭环由上述接入 Task 验证。

## 当前接入与使用

已有Runtime或Page（含纯本地 `<DancingAI />`、script和浏览器插件）时：

```js
const ai = window.dancingai.inspection;
ai.describe();                         // 说明标准接口
ai.objects.describe();                 // 说明native对象接口
const source = ai.sources().find(source => source.id === 'example-injected');
const handle = ai.objects.find({ source: source.id, type: 'InjectedService' });
const service = ai.objects.get(handle);
service.increment();
return { count: service.getState().count };
```

第三方扩展不要求先安装Runtime或UI，直接注册即可发布统一门面：

```ts
import { defineObjectInspectionProvider } from '@dancingai/inspection/objects';
import { registerObjectInspectionProvider } from '@dancingai/inspection/objects/browser';

const provider = defineObjectInspectionProvider({
  protocolVersion: 1,
  id: 'my-framework', label: 'My framework',
  isCurrent: () => active,
  list: limit => listObjects(limit),
  inspect: id => inspectObject(id),
  getObject: id => nativeObjects.get(id),
});
const registration = registerObjectInspectionProvider(provider, { document });
// 注入代码卸载时：registration.dispose()
```

已有门面时也可 `window.dancingai.inspection.register(provider)`，返回的lease单独拥有注册寿命。原生对象依然由应用拥有，函数返回的对象也不自动注册。内置保留ID为dom、react、public-apis、canvas-N；自定义来源请使用自己的ID。

如只想显式发布通用门面，可借用 `acquireGlobalObjectInspection(document)`，并在结束时释放lease。原始 `acquireDocumentObjectInspection` 保持无全局发布的用法，新增 `isCurrent()` 可检查借用是否仍在当前范围。

可运行适配器：[injected-adapter.ts](../../../examples/object-inspection/injected-adapter.ts)。它实现真实list/inspect/getObject和一条非视觉关系，直接暴露原生service/state，完全不需要Page、服务或UI。

验证命令：

- `pnpm exec vitest run packages/inspection/test/runtime/objects/global.test.ts packages/inspection/test/runtime/objects/objects.test.ts packages/page/test/client-publication.test.ts`
- `node examples/object-inspection/test/global-registration.browser.mjs`：正式公共包、Runtime先后接入、实际Page publication的JSON别名互操作。
- `node examples/object-inspection/test/global-script.browser.mjs`：真实独立script产物与独立第三方ESM注入共享注册表，顺序双向验证，无服务；这覆盖插件主世界注入的同一个公共产物，未操作已安装扩展或用户profile。
