# 对象洞察 · Konva 对照实验

这是统一对象/关系/可选能力的第一版隔离实现。以**已实现的Konva适配器**为基础做桥接，同一consumer同时读取场景和无视觉地图数据，便于对照新旧行为。方法论和当前边界见[设计入口](../../.docs/designs/object-inspection/README.md)。

在根workspace已安装依赖并准备主包的环境运行，无需额外安装：

```sh
pnpm exec vite examples/object-inspection
```

地址：`http://192.168.2.178:5462/`。不依赖DancingAI服务端，不挂载原Page/runtime，不修改5432/5460的接入。

## 操作路径

1. 顶部统一“点选对象”、搜索和来源筛选；也可在目录选择“角色 · 探索者”。无视觉对象从相同目录进入。搜索仅覆盖已加载对象，截断会说明。
2. “数据”用属性列表展示；“关系”显示包含/位于/使用等链接；只有真实方法才出现“方法”页签。
3. 在“方法”中填写x=180、y=100并“移动角色”，核对实际画布变化；也能展开原参数JSON。表单由schema生成，实际输入和revision仍由adapter校验。
4. 从角色的“关系”进入地图，再进入共享规则。使用详情头前进/后退返回；输入、页签和截图按完整对象身份保留。
5. 可切换目录“列表/结构”，结构仅投影contains关系，其他引用在“关系”查看。高亮或读取截图（默认选中对象外框范围），点缩略图打开原图、下载PNG。整张场景用独立“整画布截图”。对象截图保留范围内背景/重叠对象，超出画布部分裁去。“导出对象 PNG”则由Konva原生渲染所选节点及子树，空白透明，不含兄弟节点。三种材料独立保留，在“材料”页签预览/移除或下载含原观察和页面地址的完整材料包。关系跳转不会把图片误显示成另一个对象的截图。
6. 展开左侧“与原Konva适配器对照”，核对同一对象id和属性。
7. 注销来源后仍保留最后观察并禁用操作；重新注册后从目录选择新代次，不继承旧图片。窄屏通过“返回对象目录”切换，保留搜索和滚动。

多来源同点命中会显示候选选择，避免按注册顺序静默决定。此实验原本只有Konva可点选；测试动态注册第二provider验证候选流程。

## 接入代码

已有注册场景只需桥接，不改引擎或内核：

```ts
import {inspectKonva} from '@dancingai/inspection/canvas';
import {createInspector} from './core/inspector.js';
import {createKonvaProvider} from './adapters/konva.js';

const original = inspectKonva(stage);
const inspector = createInspector();
const lease = inspector.register(createKonvaProvider(original.scene, {id: 'scene'}));
const objects = inspector.query('scene', 50);
const observation = inspector.read(objects.items[0].ref);

lease.dispose();    // 结束新协议的观察
original.dispose(); // 撤销原工具注册；均不销毁业务stage
```

应用方法和额外关系通过 `relations` / `operations` 注入，见[demo.ts](demo.ts)。独立数据来源实现同一 `Provider`，见[maps.ts](adapters/maps.ts)。不是按框架名称往consumer加分支；唯一有意依赖原实现的“对照”块只负责显示旧结果。

| 目录 | 归属 |
| --- | --- |
| `core/contracts.ts` | 原生实验类型、对象/关系/可选能力与错误语义 |
| `core/inspector.ts` | 注册、代次、查询、关系解析、能力与异步失效 |
| `core/json.ts` | 有界JSON冻结，不调用getter或toJSON |
| `adapters/konva.ts` | 复用原Canvas adapter，不重写Konva逻辑 |
| `adapters/maps.ts` | 无视觉对象、共享引用和循环关系 |
| `demo.ts` | 应用自己的场景、对象方法与显式组合 |
| `workspace.tsx` | 统一点选、过滤/导航、数据/关系/方法、逐对象工作状态与原图预览 |
| `main.tsx` | 示例应用组合与原适配器对照块 |

## 验证

```sh
pnpm exec tsc -p examples/object-inspection/tsconfig.json
pnpm exec vitest run --config examples/object-inspection/vitest.config.ts
node examples/object-inspection/test/workspace.browser.mjs
node examples/object-inspection/test/capture.browser.mjs
node examples/object-inspection/test/export.browser.mjs
```

浏览器脚本默认使用5462，`OBJECT_INSPECTION_ORIGIN`可覆盖。使用真实Konva、系统Chrome和独立浏览器上下文；不写用户反馈。报告和桌面/窄屏截图位于 `.local/object-inspection/`。

首版不接原Notes，不等于已发送反馈；JSON和PNG可以下载。尚无跨文档、跨进程、订阅/diff或Cocos支持。TypeScript接口是同源实验合同；方法schema为描述，由adapter执行参数及实际写入点的revision校验。正式接入继续使用现有领域Zod/oRPC与原Notes owner，见[演进计划](../../.docs/designs/object-inspection/implementation.md)。

完整设计与剩余集成见[整体检查](../../.docs/designs/object-inspection/completeness.md)。参数编辑期间对象变化会显示版本提醒，须核对后使用新版本；结果unknown会锁定再次执行。每对象最多保留12份图像材料，不自动落库，刷新会清空实验工作状态；需要保留请下载材料包。

## AI原生对象入口

优先使用 `window.objectInspection`：`find/list`找句柄，`get(handle)`取原对象，`describe(object或handle)`获取说明。之后直接用JS属性/方法/await，不需要read/invoke，也不自动序列化中间对象。

```js
const api = window.objectInspection;
const handle = api.find({type:'Character'});
const hero = api.get(handle);
const bag = hero.getInventory();
const potion = bag.getItem();
potion.use();
// 脚本最后只返回需要的JSON
const result = {remaining:potion.quantity};
// 只有需要跨次继续访问时保留，并明确来源寿命
const bagHandle = api.retain(bag, handle);
```

下次可`api.get(bagHandle)`，不用时`api.release(bagHandle)`。get返回真正的原对象，release不销毁业务对象；已交出的JS引用不可撤回。描述有显式元数据时复用，否则仅浅层descriptor，不读getter或deep。普通返回对象无需实现任何协议。

目录“业务对象（自身协议）”的表单仍可体验角色→背包→药水，但它是UI交互适配，不是AI必须走的操作协议。真实原生JS验证：`node examples/object-inspection/test/native-access.browser.mjs`。准确边界见[说明](../../.docs/designs/object-inspection/object-protocol.md)。

页面左侧“AI原生对象访问”是可操作演示：选择目录对象后“描述选中原对象”；运行JS示例直接消耗药水，然后读取已保留背包或释放句柄。可展开复制当前句柄与get代码。此处调用原生业务方法，不经过read/invoke；自由JS继续由浏览器控制台/Agent执行环境运行。真实UI验证：`node examples/object-inspection/test/native-panel.browser.mjs`。

正式内核现位于 `@dancingai/inspection/objects`，本示例的原生访问只保留旧ref字段的兼容外观。正式Runtime、Document轻量借用和自定义扩展接入见[正式内核文档](../../.docs/designs/object-inspection/core.md)。真实四库/React/Runtime验证：`node examples/object-inspection/test/formal-runtime.browser.mjs`，使用临时回环端口且不监听文件，不影响现有实例。


第三方注入例子见 [injected-adapter.ts](injected-adapter.ts)，只实现provider并调用 `registerObjectInspectionProvider`。注册前没有Runtime或UI也可以，之后直接通过 `window.dancingai.inspection.objects` 发现和使用原生service。详情见[统一全局与注册设计](../../.docs/designs/object-inspection/global.md)。

真实浏览器验证：`node examples/object-inspection/test/global-registration.browser.mjs`；独立script产物与第三方模块的双向加载验证：`node examples/object-inspection/test/global-script.browser.mjs`。测试使用临时端口，不改现有实例或用户数据。
