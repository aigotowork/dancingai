# 第三方适配器：原生 Canvas 2D 与 Cocos 2D

Agent 接入从[自定义适配器指南](../../docs/guides/custom-adapters.md)开始；本文保留仓库运行方式和具体示例边界。

最小链路：实现 `ObjectInspectionProvider` → `registerObjectInspectionProvider(provider, {document})` → 自动进入 `window.dancingai.inspection.sources()` 和正式面板的“对象与数据”。无需修改工具的框架名单、每个对象注册一个端点或建立执行RPC。页面已有 DancingAI 时不重复挂载；只有探索需求时，注册接口自身就能发布全局探索门面。

当前 Runtime 画布菜单另用 `registerCanvasScene`，其 library 合同仍限定四个内置框架。本例使用通用扩展入口，不假装属于内置框架。注册后可在“对象与数据”浏览，也可在本地 Runtime 选择原生 Canvas 来源。提供命中的 Canvas 2D 示例支持准星及边界预览；Cocos 示例维持仅结构供给，未提供命中。

## 原生 Canvas 2D：可直接运行

```sh
# 仓库根目录，复用根workspace，不独立安装
pnpm exec vite examples/adapter-extension --config examples/adapter-extension/vite.config.mjs
# http://你的局域网地址:5463
```

`canvas2d.ts` 提供 Rectangle 应用模型；`main.tsx` 用原生 `fillRect` 绘制，挂一次正式 DancingAI，并调用一次 `inspectCanvas2D(canvas, objects)`，用返回的 `render()` 绘制，卸载时 `dispose()`。Runtime 点重叠区域选最后绘制的卡片；点击空白仍交给应用。可在选中卡片后截图或把当前 JSON 加入原 Notes。示例在 `onReady` 后用公开的 `getDancingaiPageClient()?.panels.open({panel:'objects'})` 自动打开“对象与数据”。选择“原生Canvas 2D”→蓝色卡片→能力，可查看 move(dx,dy) 和调用模板。关闭单个面板保留展开的工具栏，工具栏自身的收起按钮负责折叠。

CanvasRenderingContext2D 只保留像素，不保留已画矩形/文字的业务身份。必须由应用提供实际绘图模型；不拦截所有绘图调用、不从截图猜对象。示例边界仅支持轴对齐矩形和普通Canvas CSS缩放，不支持CSS旋转/倾斜；截图是整场景，跨源污染的画布会按浏览器原生规则拒绝导出。修改模型后由应用原来的 render 刷新，注册不接管渲染。

## Cocos Creator 3.x：放入实际 Web 项目

`cocos2d.ts` 是结构类型适配器，不引入一份 Cocos，也不依赖 `window.cc`。在项目自己的生命周期中传入真实 `director.getScene()` 和原 Canvas：

```ts
import {director, game} from 'cc';
import {inspectCocos2D} from './cocos2d';

const registration = inspectCocos2D({
  canvas: game.canvas!,
  root: () => director.getScene(),
  isCurrent: () => !!director.getScene()?.isValid,
});
// 工具接入组件 onDestroy / HMR清理：
// registration.dispose();
```

将本目录 `cocos2d.ts`、`scene-provider.ts` 放进项目的开发工具模块，并让项目构建器能够解析公共 inspection 包。DancingAI页面工具可按现有浏览器/脚本方式挂载，不要求Cocos项目使用React。只面向Creator 3.x浏览器构建，不承诺小游戏/JSB原生宿主。

`root` 是 getter，因此场景切换后读取新节点；同一注册内节点身份按真实实例保持，删除节点不再可取，注销不会销毁Node。基础接入提供节点树、名称、active/position和原生Node方法。详细参数按项目版本用已有 `defineObjectDescription` 可选补充，不自动反射出类型。

可选传 `bounds(node)` 和 `captureScene()`。边界必须转换成当前Document视口CSS像素；Cocos世界坐标/UITransform包围盒不能直接当浏览器坐标，需要结合实际Camera、Canvas缩放和Y轴方向。截图由项目在引擎正确渲染阶段实现并返回PNG data URL；不默认用WebGL Canvas.toDataURL保证有效像素。未提供的能力不显示/不宣称支持，不能冒充单节点透明截图。

## 对象适配器的最小责任

[scene-provider.ts](scene-provider.ts) 为这两个示例复用动态树到公开provider的映射，属于例子代码，不是新增公共SDK：

- `list/inspect` 返回有界JSON观察；节点最多2000，截断如实报告。
- `getObject` 返回原生对象，方法参数和引用留在所属页面。
- `contains` 表达真实父子关系；ID按原生实例稳定，不用数组下标。
- `isCurrent/dispose` 管生命周期；删除节点旧句柄失效，工具不销毁业务对象。
- `bounds/captureScene` 为可选能力，截图范围明确为scene。

验证：`node examples/test/verify-adapter-extension.mjs` 使用真实Canvas2D与正式Page，覆盖自动来源、面板浏览、原生方法/参数、模型移动、新增/删除/注销及截图；Cocos部分只用接口形状fixture验证节点映射和动态切场景，不是实际Cocos引擎验收。真实Creator/WebGL渲染、坐标及截图须在接入项目验证。


## 源码定位示例

示例 Vite 配置启用了 `objectSources({sourceRoot:'../..',includeInBuild:true})`。蓝色 Rectangle 在创建时用 `defineObjectSource(new Rectangle(...))` 标记，`canvas2d.ts` 的绘制循环用 `defineObjectSource(item,{kind:'render'})` 标记。通过 `window.dancingai.inspection.inspect(handle).sources` 可读取两类原始源码位置。无需手写行号，provider 的 getObject 返回原模型后由统一内核读取关联。准确位置随代码编译更新，不从图像或构造函数猜测。

构建后运行 `node examples/test/verify-native-canvas-picking.mjs`，检查正式 Studio、CSS 缩放和遮挡、同名替换与注销、390px 以及原 Notes 保存。
