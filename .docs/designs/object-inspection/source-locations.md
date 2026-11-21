---
schema: document
status: active
description: Inspection 源码位置、框架无关的创建/绘制标记，以及诊断构建 Source Map 链路。
---

# 源码定位与 Source Map

目标：从报错或选中的对象定位到当前版本的应用源码。设计与首版实施状态见下；自动捕获任意对象创建栈不属于首版。

## 调研基线（实施前）

- `packages/vite-plugin/src/transform/emit-transform.ts` 用 MagicString 生成高精度转换 map，并在开发模式登记 JSX use-site 的源码位置；Hook 注册也已有位置映射。生产路径不保留这套开发登记。
- `packages/inspection-contracts/src/values/contracts/component-identity.ts` 已有 `SourceLocation {file,line,column?}`。现有边界使用行号从 1 开始、列号从 0 开始。
- `packages/page/scripts/build-browser.mjs` 压缩 ESM/IIFE 浏览器产物，目前未配置 sourcemap。根 `scripts/build.mjs` 只把 global JS 复制为 API 的 `dancingai.js`。
- Agent Space 的 `vite.config.ts` 显式 `sourcemap:false`；其 vendor 脚本只复制 DancingAI JS 并记录 JS 摘要。
- `InspectedObject` 没有标准源码字段；Canvas 适配层没有通用对象创建来源。现有原生对象浅反射无法获得函数定义或实例创建位置。
- Vite plugin 的生产 map 策略移除 sourcesContent 并处理路径。调试构建与生产发布应分别配置，不能假定生产 map 包含源码正文。

## 两条链路

```mermaid
flowchart LR
  Error[报错的 bundle 行列] --> Map[标准 Source Map] --> Code[原始源码位置]
  Object[选中的运行时对象] --> Origin[应用或构建插件记录来源] --> Code
  Origin --> Generated[若记录的是生成代码位置] --> Map
```

Source Map 使用现有 Source Map v3 / ECMA-426 格式，由 esbuild、Vite/Rollup 生成、组合并供 DevTools 消费。对象关联是附加的应用元数据，不能称为 Source Map 本身。标准 map 不会回答任意 Mesh 是哪次 new、clone 或资源加载创建的。

## 建议的最小公共语义

复用现有 SourceLocation 的文件和行列语义。后续在 objects 原生合同增加可选来源集合，区分创建位置、定义位置、渲染位置和资源来源；方法描述增加可选定义位置。资源使用 URI/资源标识，不伪装成代码行号。

位置附带来源依据（编译注入、应用显式供给，或调用栈映射）；调用栈缺失/映射失败时说明未解析，不能把框架内部构造函数当作业务创建位置。项目相对路径与项目/构建身份结合使用；版本不匹配时显示不可解析，不打开另一版本的同名文件。确切类型在实施时由现有 TS 合同拥有，本文不创建并行协议。

对象来源可通过 WeakMap 关联原生实例，不向 Three.js userData 强塞工具信息，不替换构造函数，不改变业务对象身份。自定义 provider 可直接返回已知来源；没有原生实例的语义对象也能供给来源。不扫描全部全局对象，也不为每次绘制采集堆栈。

## 不同接入方式

| 接入 | 建议供给 | 边界 |
| --- | --- | --- |
| 现有 React 插桩 | 复用 JSX use-site 和定义信息 | 使用处、定义处分别标注；React 对象 provider 需接通已有信息 |
| 原生 Three.js | 在应用创建/工厂边界关联对象与位置；插件可给显式标记调用注入位置 | 同类 Mesh 有多个实例；clone 不应自动声称在原创建行产生 |
| Canvas 2D / Agent Space | 模型工厂位置和负责绘制该模型的代码位置 | 二者可能是不同文件；像素本身没有对象身份 |
| Cocos | 自定义脚本定义、场景或 Prefab 资源标识 | 引擎 Node 构造位置不等于用户组件源码，编辑器资源导航另有接入 |
| 仅注入工具脚本 | 已有 map 可帮助 DevTools 报错定位；provider 可显式声明已知来源 | 工具注入时无法恢复先前已发生的所有对象创建位置 |

推荐开发插件识别工具提供的显式标记 helper 调用，并在编译期注入原始文件行列；不要求用户手写会随编辑漂移的行号。没有构建插件时允许显式位置或在标记时采集一次调用栈，后者需处理浏览器堆栈差异并使用 map 解析。首版不拦截任意 new 表达式，不给全部第三方库插桩。

## 实施顺序与验证

1. 补齐浏览器产物的 linked map，并贯通 API 复制、HTTP 资源路由、浏览器扩展/打包和 Agent Space vendor。JS 重命名后必须修正 sourceMappingURL 或保持产物名。map 内源路径要相对 map 地址可解析；跨项目复制的调试产物需要 sourcesContent 或明确的源码访问服务。逐个核对实际消费宿主，不仅检查磁盘存在 map。
2. 在 objects 合同、快照投影与面板补齐可选来源。先以 Three.js 一个实际 Mesh 和自定义 Canvas 模型验证显式供给；面板显示用途、文件行列、复制位置。编辑器跳转只在已有可信开发服务支持时提供。
3. 在已有 Vite 插件增加显式标记的编译注入，复用 Babel/MagicString 和转换 map 链，再考虑 Next 等已有宿主。不创建新的构建系统。调试构建可携带源码，生产按既有策略只保留必要位置或私下存储 map。

验收覆盖：压缩后主动触发错误，实际 DevTools 映射到原文件行；工具 JS 经 API 重命名及 vendor 后 map 仍可加载；选中两处创建的同类对象分别指向自己的应用位置；工厂、克隆、HMR/版本变化不产生虚假位置；未提供来源的对象明确显示缺失；自定义 provider 无需改工具框架名单。开发 map 与发布 map 的路径和源码正文策略分别检查。

## 首版实施（2026-11-17）

- objects 原生合同增加 `sources` 位置数组，使用 create/definition/render 语义；文件行号从 1、列号从 0 开始。按用户要求，保持现有面板结构和样式；源码位置仅由能力接口供给。Page 观察与反馈上下文保留该数据。
- `defineObjectSource` / `readObjectSources` 使用 realm 共享 WeakMap 关联真实实例，无需改 Three.userData，支持冻结对象。每个 kind 保留最近位置；重复同位置不分配新集合。统一内核通过 provider 的 getObject 读取关联；无原生实例的 provider 可以直接返回 sources。
- 已有 Vite 包导出可独立使用的 `objectSources()`：在原始代码上识别公共 helper 的直接导入和别名，使用 Babel binding 避免误认同名局部函数，MagicString 输出转换 map。默认只开发注入；includeInBuild 显式开启可检查构建。namespace/包装导入和 Next/Cocos 自有编译链尚未自动注入，可使用显式位置。
- Canvas 示例与 Three 示例已标记创建、绘制位置；真实浏览器验证两处 Mesh 创建位置不同。Cocos fixture 维持实际模型映射；尚未验收真实 Creator 编译/编辑器跳转。
- 根 TypeScript 构建增加 sourceMap+inlineSources，使后续 bundle map 能回溯原始 TS。浏览器包通过 `DANCINGAI_BROWSER_SOURCEMAP=inline` 按需生成自包含诊断版本（携带源码正文）；普通浏览器包仍不携带 map。与调研建议的外置 linked map 相比，这避免修改 API/扩展/vendor 的文件复制和路径重命名链路。真实 Chrome 验证重命名脚本可识别 map，实际抛错位置经标准映射回到 registry.ts 的抛错行。

使用配方归 [自定义适配器指南](../../../docs/guides/custom-adapters.md#对象源码位置canvas--threejs--自定义模型)。本轮未修改 Agent Space 已运行实例或其 vendor。预览：`http://192.168.2.178:18979/`（Canvas 示例）。

验证：Inspection、Vite plugin、Page 和 UI 构建通过；对象/编译/Workspace 定向场景累计 22 项通过（Workspace 新增场景后为 11 项）；`examples/test/verify-adapter-extension.mjs` 与 `examples/test/verify-three-exploration.mjs` 真实 Chrome 通过；`packages/page/test/browser-source-maps.test.mjs` 实际重命名产物、Debugger 识别及报错 TS 映射通过。测试并未证明跨构建版本的位置匹配、任意对象自动创建追踪或真实 Cocos 编辑器跳转。


用户纠正后的范围：已撤掉本次新增的 ObjectSourceLocations 展示及复制按钮，不改变现有面板结构和样式。保留源码获取、构建注入和标准映射能力。

## 本地与中央服务的定位契约

两种供给共用一个反馈位置契约，按证据选择解析方式，而不是按反馈发往哪里区分。位置附在对应的反馈标记上，保留组件使用处、定义处、对象创建或错误栈等来源语义。

| 采集到的证据 | 由谁处理 | 反馈留存 |
| --- | --- | --- |
| dev 插件或适配器已给出原始文件行列 | 直接记录；本机可交给编辑器打开 | 项目相对路径、行列与来源；本地开发身份可用时一并保留，不假定对应已发布构建 |
| 有生成脚本行列，且开发宿主能提供匹配的转换 map | 开发宿主可按同一次转换解析，再交给反馈记录；当前 Vite 插桩的组件已有原始位置，不查询 HMR 后的最新转换结果 | 初始采集位置和解析后的文件行列 |
| 有生成脚本行列，且知道确切项目与发布构建 | 中央解析器按该构建的产物清单查私有 map | 原始采集证据与独立的解析结果或原因 |
| 缺少生成位置或确切构建身份 | 正常保存反馈；不能从页面 URL 或组件名推断位置或版本 | 已有目标证据与未定位原因 |

输入明确区分原始位置与生成位置，避免对原始位置再做一次映射；行从 1 开始、列从 0 开始，栈采集时统一换算。发布接口仅供该项目的 CI 使用，反馈接口保留证据，详情与 Agent 交接消费同一解析结果。页面无需调用独立的 map 下载或解析接口。本地 dev 位置即使随反馈发往中央服务，也无需重新查 map；缺本地 map 时，仅在有确切发布构建和产物坐标的情况下走中央解析。

### 中央服务：按构建解析反馈位置

Feedback 的一条评论将 `sourceCapture.positions` 固定在原始提交中。每项属于独立的 `markerId`；生成位置自带当时的 `projectId/buildId`，旧草稿即使在新构建下提交也保留原身份。[可执行坐标和制品契约](../../../packages/api/src/feedback-service/source-position.ts)区分坐标与结果，[Feedback 服务](../../../packages/api/src/feedback-service/schema.ts)拥有按原反馈授权的 `readFeedbackSourcePositions`。源码正文不进入这个契约或该页面的自动采集。Workbench 详情与 Agent 交接使用同一个定位结果；人读列号从 1 开始，API 列号从 0 开始。

```mermaid
sequenceDiagram
    participant CI as 项目 CI
    participant Page as 线上页面
    participant Service as 中央服务
    CI->>Service: 发布项目、构建、JS 产物清单及私有 map
    Note over CI,Page: 部署注入同一项目和构建标识的页面
    Page->>Service: 保存反馈、构建和采集到的位置
    Service-->>Page: 确认反馈已保存
    Note over Service: Workbench 打开详情后独立查询，不阻塞首屏
    Service->>Service: 读取精确构建与产物的私有 map，返回定位结果
```

- **CI** 使用 `POST api/v1/source-builds`，凭已配置项目的独立 CI Bearer 凭据发布最终构建。清单把实际部署的 JS URL（含分包和 CDN 路径）映射到 v3 map，并记录产物 SHA-256，可附源码 commit。相同发布 `unchanged`，同一构建键下的不同产物返回 `409`。Vite `sourcemap: 'hidden'` 仍会生成 map 文件，所以公开部署也要排除 `.map`。发布工具把项目内源码路径归一为仓库相对路径，跳过外部依赖的位置，不上传 `sourcesContent`。一条反馈最多保留 16 个位置；一份发布请求最多 16 MiB，超出需调整产物或后续拆分发布格式。
- **Page** 使用 `mount({endpoint, sourceBuild: {projectId, buildId}})`；脚本接入可用 `data-project-id` 和 `data-build-id`。业务可在确切调用位置用 `markFeedbackSource(element, new Error())` 为有唯一原生 ID 的元素登记实际 JS 栈坐标，并在点选加入草稿时冻结。原始组件位置直接保留；普通 DOM、截图和组件名无法自动推断业务源码位置。服务端限制发布和读取范围，页面参数不是权限凭据。
- **服务端** 通过现有反馈端点映射一个已配置项目，并从私有目录读取对应 build 的 map。脚本 URL 必须精确命中，不按文件名找其他脚本，也不会向浏览器上报的 URL 发请求。Feedback 正文可独立打开；补发 map 后再次定位即可。当前按需解析，历史反馈需要对应的 map 仍保留在服务卷中。发布凭据不进页面，制品目录不进静态路由。

[Reading Room 验证](../../../examples/test/verify-source-builds.mjs)使用真实 Vite 压缩产物、两个构建、跨源 HTTP 反馈、晚到 map 和复制 Agent 上下文。发布配方见 [Reading Room 使用文档](../../../examples/reading-room/README.md)。

## Workbench：源码版本

发布前后要核对的是某个项目的具体构建有没有可用的登记。使用现有服务与工作范围选择器；同一个构建 ID 在不同项目中是独立的。侧栏的「源码版本」打开一个工作区：当前项目、按发布时间排列的紧凑表格（版本、状态、时间、脚本数、提交）、精确版本查询和刷新。窄屏保留同一组字段。反馈出现缺少构建映射时可直接跳到该版本查询。

| 观察 | 页面状态 |
| --- | --- |
| 当前空间没有配置发布存储 | 未启用 Source Map 发布 |
| 已配置，目录完整且没有登记 | 尚无已发布版本 |
| 精确项目、构建键不存在 | 此版本未上传 |
| 记录存在，可读取发布摘要 | 已发布；展示首次登记时间、脚本数及可选 commit |
| 无法读取、遇到损坏记录或项目不对应 | 单独提示，不能当成没有上传 |

只读操作 [`readSourceBuilds`](../../../packages/api/src/feedback-service/schema.ts) 复用 Feedback 的 actor、服务身份和空间准入；只读取宿主为该空间配置的项目。切换工作范围可查看其他已准入项目。列表按时间与构建 ID 分页，单个构建可直接查询，旧存储的未知发布时间留空。上传与重复提交仍归 CI：新发布在一次原子写入中冻结摘要与制品，目录查询只读取新格式记录的摘要；历史格式无需迁移仍可读取和重试。已发布表示服务储存了该版本的登记，不证明线上正在运行该版本，也不保证任意脚本坐标都有映射。上传失败只在 CI 保留；此页没有构造未经登记的版本、展示或下载 map 的能力。

每行「查看反馈」打开同一空间的反馈队列，按项目 ID 和版本 ID 精确筛选；队列的版本标签可返回发布记录或移除筛选。页面声明的构建身份在封存提交时独立写入每条评论，即使没有选元素或没有源码坐标也可关联。旧评论只在已有生成坐标明确记录项目和版本时匹配，不从页面 URL 或发布时间补推。反馈详情可反查版本；发布前收到的问题也可从该版本的精确查询进入。版本筛选由存储在结果上限之前执行，不解析任何 map，也不读取评论附件。Git 提交是发布清单声明的可选值；重复上传仍归同一条发布登记，当前不记录 CI 尝试历史。

版本表按当前页批量读取反馈进度，发布摘要可先显示。「已完成 / 未完成」按评论计数：已解决或已关闭算完成；待处理、待核对与其他状态算未完成。覆盖不全的数字标记为已读范围，不把未知当零。点击数字仍打开该版本的反馈队列。

发新版本不会自动改旧反馈。操作者可以明确选择一条版本并确认关闭它的待处理、待核对评论；「已关闭」表示停止跟进，独立于解决和核对结论。它不会影响自定义状态、其他版本的评论或确认之后新增的反馈。若同一评论的旧坐标指向多个版本，则只显示关联，保留人工处理。空间状态写权限、完整读取和未改变的关闭范围是批量关闭的前提。关闭以原请求留存结果，可核对部分完成与未确认；同一评论仍可从详情重新打开。
