# Canvas 对象检查

方向已由用户选择；Konva、Fabric、Pixi、Three 已交付。React 自定义 renderer 关联首版限定为显式启用的 React Konva。原生 Canvas 可按应用自己的对象模型提供检查；通用绘制追踪仍是后续方向。

## 模型与接入

Canvas 是宿主元素，场景对象才是被检查目标。应用注册已有实例，适配器借用实例，不创建、修改或销毁业务画布。每个 Document 拥有场景注册表；注销、页面导航、画布脱离 DOM 后撤销当前检查权限。库对象保持私有，公开快照只包含有界 JSON 属性、对象关系、视口 CSS 像素边界和身份依据。

```mermaid
flowchart LR
  App[应用已有 Stage / Canvas] --> Adapter[Konva / Fabric 适配器]
  Adapter --> Registry[Document 场景注册]
  Registry --> Explorer[原结构树与详情控件]
  Explorer --> Notes[原 Notes 资源与反馈流程]
```

显式注册为首批可靠入口；自动发现只作为未来增强。Canvas 到视口的坐标换算由适配器拥有。命中必须来自库对象模型，不能拿外框矩形替代真实命中。树可浏览不参与命中的对象；选取时遵循库的可见性与命中规则，并截断业务点击。

对象 ID 是注册会话内身份；业务自带 ID 可另外保留，但跨刷新定位还需要稳定场景标识、唯一性与解析验证，首批不承诺自动恢复。对象删除、画布销毁、注销后旧 ID 不再可读取；重新注册产生新 scope。

## 分期

1. Konva / Fabric：注册、结构、命中、属性、高亮；页面 URL、快照及可读取的 PNG 进入同一个原 Notes JSON 资源。图片读取失败保留属性并注明缺口，不伪造成功。UI 复用原 explorer、资料/检查/操作控件，检查与操作无实现时禁用。
2. Pixi / Three：分别验证交互对象与不可交互对象、相机/射线/实例化模型、投影边界与截图。
3. React 关联：显式注册的 Konva Stage → 已提交的 React Konva 树 → 同一场景对象的业务组件。在 Studio 中按关系读取并返回原对象。
4. 原生 Canvas：优先应用提供对象模型与命中；绘制追踪独立标为绘制记录；只有像素时提供区域反馈。

首批通过现有资源通道携带场景快照，不把Canvas标成DOM来源。现已增加原生Canvas node/detail/library Zod值schema，并通过Page统一objects协议公开来源、范围句柄、查询、读取、原命中和冻结采集；HTML/React专用Context枚举继续保持原语义。接入和架构见[统一对象模型](page-capabilities.md#统一对象来源与句柄)和[Agent使用说明](../../packages/page/docs/agents/object-handles.md)。

## Pixi / Three 适配决策

Pixi 复用公开 EventBoundary.hitTest；首次原生事件前 rootTarget 可能为空，检查期间暂借已注册 stage，调用后恢复原值，不派发业务事件、不改 eventMode。树包含非交互对象；命中仍遵循原生交互语义。属性是位置、缩放、可见性、交互模式、hitArea 和可用的文字/tint，未声称覆盖全部Graphics绘制命令。截图使用公开 extract.base64 异步读取。

Three 借用用户提供的专用 Raycaster，适配器不引入 Three 的运行依赖。相机可为实例或 getter；拾取按当前相机图层、祖先可见性和材质可见性过滤，使用原生射线几何命中。实例化模型命中与详情以整个 InstancedMesh 为粒度，并提供实例总数，不把实例当作独立稳定对象。

几何范围用库的包围盒和当前世界矩阵/相机投影，坐标为视口CSS像素；实例模型用原生整体包围盒。Three跨近/远裁剪面的对象不返回无法保证的外框，仍允许树中读取。自定义viewport/scissor、多pass后处理、shader/纹理透明遮挡不属于本批完整投影/命中保证。截图使用原renderer同步render(scene,camera)后读取，无须预先开启preserveDrawingBuffer；这是重新渲染已注册场景，不修改场景业务属性。

截图能力允许异步结果；等待后重新验证注册、页面与对象身份，注销/删除时不继续派发Notes资源。原Notes拥有持久化与提交语义，截图失败只降级像素材料，不把缺失图像伪造为成功。

## 验证场景

真实 Konva/Fabric 页面：重叠对象命中最上层；文字/分组结构；缩放和平移后位置正确；业务点击不执行；属性更新后重新读取；删除、注销撤销；完整反馈资源保留地址、属性、画面；纯浏览器无服务可保存与恢复。无 React 映射、源码定位和跨刷新身份保证须明确显示。

## 当前支持

公共入口 `@dancingai/inspection/canvas` 的 `inspectKonva(stage)` / `inspectFabric(canvas)` 返回注销 lease，后续 Pixi / Three 沿用同一注册模型。当前本地 Canvas 已接入正式对象内核与 Inspection Studio 统一对象面板：原 React 与 Canvas 在同一 Runtime 浮层切换，提供概览、数据、关系、结构和能力。当前 UI、反馈材料与能力映射见 [Inspection Studio](inspection-studio.md#canvas-与统一对象面板的实际映射)。下列首批/第二批记录保留原适配器交付证据。

真实 Chrome 在 localhost 与 LAN HTTP 均完成两库选取、缩放/平移、属性更新、业务点击隔离、含 PNG 的 Notes JSON 导出、刷新后原材料恢复、删除和注销。5 项测试覆盖重复注册、脱离 DOM、有限属性及 getter、像素失败保留属性、采集间对象失效拒绝派发。源码与真实示例消费类型检查通过。示例见 [examples/canvas](../../examples/canvas/README.md)。

第二批已交付：`inspectPixi(app)`、`inspectThree({scene,camera,renderer,raycaster})` 复用同一注册和反馈通道。四库共享例子在5460。Pixi非交互对象可从树读取，Three实例以整体检查；公开接口和实际库消费类型检查通过。异步截图的等待中注销撤销已加入第6项测试。

`examples/test/verify-canvas.mjs` 保留旧 UI 路径的历史配方；新版统一面板使用 `verify-canvas-objects.mjs`，核对四库真实命中、原生身份、高亮、结构范围、对象/场景截图、Konva/Fabric透明导出及原 Notes 图片字节。`verify-canvas-semantics.mjs` 验证原生hitArea/交互模式、隐藏父节点、相机图层、材质可见性、实例、裁剪和透视/正交相机更换。原批次验收见[第二批Task](../../.controller/canvas-inspection/tasks/pixi-three.task.md)。

限制：Fabric StaticCanvas、CSS旋转/倾斜宿主、跨刷新自动定位、未注册实例自动发现和Canvas业务operation协议尚未交付。源码位置需要实际构建标记。PNG 已是独立图片材料，可预览、复制、下载和加入原 Notes。页面agent使用page.objects统一协议，不维护逐库window方法。统一接口的真实浏览器与范围验证由[对象交付](../../.controller/page-objects/page-objects.delivery.md)记录，四库原生适配的验证仍由原Canvas交付拥有。

实施与验证入口见[首批交付](../../.controller/canvas-inspection/canvas-inspection.delivery.md)和[第二批交付](../../.controller/canvas-inspection/pixi-three.delivery.md)。

## React Konva 关联首版

应用在 renderer 加载前持有 Document 观察 lease，并用 `inspectKonva(stage, {linkReactOwner: true})` 注册实际 Stage。首版组合为 React/React DOM 19.3.0、React Konva 19.3.2、Konva 10.9.1；接入方式和包外验证见[示例](../../examples/react-konva/README.md)。

本地对象观察器仅在 renderer 和版本有证据时读取已提交的树，按 Stage 和 host 节点原实例确认归属。找到唯一最近业务组件后提供 `rendered-by`，可以在原 Studio 关系页查看组件属性并返回场景。该目标为只读观察，不提供原生组件引用、Hook、坐标或远程操作。未观测到 commit、非目标 renderer、对象不匹配或超过读取预算时，原画布和场景对象仍可照常使用；关联不推测候选。组件卸载或场景注销后，原目标失效，重新注册后另行发现。原 Notes 材料是冻结的 JSON 和 PNG，重载不恢复活对象身份。

原生 Canvas 2D 继续使用[应用显式供给模型](../../examples/adapter-extension/README.md)与通用对象注册。它可保留对象身份、结构和整场景截图；只有像素的场景没有可推断的业务树。Cocos 示例仅有结构 fixture 证据，真实 Creator 插桩和编辑器跳转另行验证。

## 来源发现与原图反馈

Runtime 入口按实际业务对象显示：浏览器 React observer 发现真实组件才显示 React；工具自身树排除；Canvas 注册仍需有实际节点，只有空 Stage/Scene 的来源不显示。动态增加、清空或注销后更新；单来源省略来源切换行，多来源只展示当前可用项。此为展示发现，不代替对象句柄的每次存活校验。

四库通过相机提供默认对象截图和按需整场景截图；Konva/Fabric 另有透明对象导出。图片经原 `Notes.addResource` 保存独立 raster 材料，保留页面地址和采集时间；预览、复制、下载和加入使用同一冻结图片，异步采集中删除/注销拒绝发送。对象区域裁剪保留背景和遮挡，不冒充独立透明导出。各页加入的 JSON 与正在观察的信息关联；结构共用当前对象/场景和连续深度。编辑器＋的当前对象截图/结构直接收集到原草稿。跨域污染或大小超限明确报错，未生成的图片不添加。同源及已准入跨源iframe Canvas也接入同一新版对象面板；观察、截图和结构高亮在目标Document执行，材料保留目标URL/frame路径并加入外层Notes。原生引用不跨通道，跨源须双方允许精确origin。见[iframe映射](inspection-studio.md#iframe-canvas)。

无 Vite 插桩的 React 也可采集：observer 的后代 DOM 联合范围与视口相交，由原截图 provider 读取；无 DOM、移出视口、卸载或采集期间范围变化时拒绝。保留组件原树/Props/状态界面；增强 Runtime 沿用原 ProviderCopyActions 截图路径。此截图不意味着获得 Canvas renderer 的 React Fiber 映射。

真实 Chrome 已核对四库预览图片与 Notes raster 的原 PNG 字节相同、导出/刷新恢复、无服务请求；React 无插件组件截图预览发送也核对原字节。`examples/test/verify-inspection-sources.mjs` 验证纯 HTML 无 React按钮、空场景隐藏、动态填入/撤销以及单来源省略切换；`verify-canvas.mjs` 包含四库原图流程；`verify-react-browser.mjs` 包含无插件 React 原图发送。Canvas scoped suite 共9项，覆盖像素错误、格式拒绝、等待中注销撤销。Page 源码 staged 编译通过。


2026-11-16 Three探索最小增强：不引入类型索引器或方法执行协议，复用公开describeInspectionObject描述hook；examples/canvas/src/three-description.ts为示例创建时的scene/group/前景Mesh补clone/add/removeFromParent参数、返回及共享资源/重挂载说明，合并原反射方法。未包装原方法、未改Three原型；新对象仍动态通过原适配器重新发现，克隆实例不自动继承说明。公开Agent指引补发现→原生clone/add→重新发现→captureScene重绘→removeFromParent撤销；已有docs正文与API打包资料同源。接入说明明确一次页面挂载、一次inspectThree注册（scene/current-camera/renderer/专用raycaster）、卸载dispose；无需逐Mesh注册/全局THREE。新建类型与持久保存仍由项目工厂和保存接口负责。真实Chrome临时实例验证公共入口全过程，新增可见、共享geometry身份正确、移除后原数量恢复，pageerror=0；不使用__threeExample业务全局、不改活动实例。验证脚本examples/test/verify-three-exploration.mjs。

2026-11-17 最新Inspection集成复核（检查范围，无功能改写）：当前Page public React/browser/main graph均进入Studio，无归档旧面板。CanvasRuntime以同一ObjectInspectionPanel展示四库；独立对象与数据工作区复用同一面板。CANVAS_PACKAGES=1 node examples/test/verify-canvas-objects.mjs真实构建产物验证四库picker、结构深度/场景切换、hover高亮清理、对象/场景截图、Konva/Fabric透明导出、加入反馈材料原PNG、快捷材料及390/320px通过，pageerror=0；panel-distribution测试通过。现有5460浏览器实操：Three前景Mesh→能力→搜索add→调用代码，可见Object3D[]参数、真实实例要求和未填args阻断模板；原生describe返回effect/parameters/returns。参数增强仍仅为示例three-description.ts中显式标注的创建时对象和三方法，不等于四库自动类型反射。当前方法Dialog显示description/parameters，未单列returns；没有通用参数表单、面板执行按钮、持久保存或自动创建工厂。不得将示例增强宣称为任意Three项目自动具备。现有运行实例和数据未更改；临时构建产物验证保留.local/canvas-objects/report.json。

## 原生 Canvas 2D 下一批

[真实二维绘图示例](../../examples/adapter-extension/README.md)以同一应用模型供给绘制、命中和范围。通用 provider 将命中的原实例绑定到当前来源的句柄；Studio 复用准星、属性和原 Notes。重叠按最后绘制者，遮挡、空白和不支持的变换不产生选取。截图是整场景 PNG；缺少像素仍可留 JSON。没有应用模型时没有对象命中或跨刷新定位保证。

后续按消费者进入。其他 React renderer 需固定版本和可验证的实例归属；复杂关系导航需正式消费者的多步任务；跨刷新定位需应用稳定键及版本核对。Next 已有 Webpack Runtime，自动对象标记需以真实 Client Component 的开发和压缩构建验证源位置。Cocos 需真实 Creator Web 项目验证 Camera、坐标及像素，编辑器跳转另需实际编辑器。Events、AgentX 接入和绘制追踪保留研究。Runtime/Vite 公开分发由发布组确认许可、闭包、SSR/宿主 React 与禁用插桩。
