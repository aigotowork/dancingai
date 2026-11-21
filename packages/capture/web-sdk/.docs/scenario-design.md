---
schema: "document"
description: "Web SDK：自有页面稳定目标场景。"
---

# Web SDK：自有页面稳定目标场景

> 原场景设计：以下用户场景、候选调用、阶段决定和 fixtures 保留原时点。当前能力与明确限制见[本场景 README](../README.md)，精确共享接口见 [Capture public entry](../../src/index.ts)；业务实例与恢复见[应用装配](../../../feedback/application/.docs/.archive/composition.md)。原签名、主控和“未实现”不覆盖现行公开声明，也不授予新的执行。

本设计描述页面开发者显式接入的可选身份层，以及 Browser/站点审阅宿主如何消费它。执行状态与公共议题见[场景任务](../.controller/scenario.md)；本文件不发布另一套 SDK 类型，不实现插件或服务。日期：2026-09-22。

## 1. 基线、范围和成功条件

| 权威入口 | 本场景依赖 |
| --- | --- |
| [根架构](../../../../v1/icomment/.docs/designs/phase-0-architecture.md) | Sources 拥有宿主适配和可选 Web SDK；场景设计是 Gate B 的输入；生产实现待 Gate C |
| [Source Profile / Adapter 概念契约](../../../../v1/icomment/.docs/designs/annotation-context-and-contracts.md#7-来源-profile-与定位策略) | `profile/capture/resolve/open`，多 selector、显式 gap、历史 Target 不改写 |
| [根集成规划 §4.3](../../../../v1/icomment/.docs/designs/annotation-integration-plan.md#43-web-sdk可选) | 仅已有 `register`、`identifyElement` 两个概念调用；SDK 不显示评论，`sourceRef` 不承诺打开源码 |
| [Sources interface design](../../.controller/interface-design.md) / [dispatch](../../.controller/scenario-dispatch-plan.md) | 统一 Source SDK 由 Sources 主控发布；不在本场景冻结公共 API |
| [根决定 D-001 / D-003 / D-004 / D-005 / D-006](../../../../v1/icomment/.docs/designs/phase-0-interface-issues.md) | 缺失证据/Revision gaps、定位与 workflow、领域值所有权、能力快照和无业务写入的 capture；决定优先于未更新的旧示例 |
| [Core 当前类型候选](../../../feedback/core/src/types.ts) | `WebRevision`、`Target`、`Selector`、`Evidence`、`Resolution`、`ContextGap` 的候选字段；Gate A 完成前只作映射参考 |

根集成规划和 Core 候选不等于已发布可编译 SDK。以下公开调用保留现有名称；返回、桥接、释放与版本协商缺口集中在[任务的公共议题](../.controller/scenario.md#公共契约议题)。宿主显示“已保存”的必要条件是 Client 确认；SDK 注册成功不表示建立了 SourceConnection、选择了项目或写入了批注。

**使用方目标：**审阅者能在自有页面选择“套餐 Pro 的购买按钮”，保存当时的文本/画面与构建上下文；页面重排后仍能找到同一业务实例；找不到、构建变化、SDK 缺失或离线时能看到准确的降级状态，正文不丢失。

**职责分界：**站点开发者提供稳定实例身份和构建提示；Web SDK 对外提供局部识别信息；Browser/站点宿主负责用户手势、捕获、预览、权限与证据策略；Sources Adapter 负责映射和解析；Clients/Product 负责业务写入、离线队列、项目绑定和用户状态；Storage 负责证据持久化。SDK 不扫描应用私有状态、不监听用户所有输入、不自动提交评论，不管理密钥。

## 2. 正常流程：列表重排后仍定位同一组件

```mermaid
sequenceDiagram
    actor Dev as 页面开发者
    participant Page as 自有页面与可选 SDK
    actor User as 审阅者
    participant Host as Browser/站点审阅宿主
    participant Source as 公共 Source Adapter
    participant Client as ProjectClient
    Dev->>Page: register(projectKey, buildId)
    Dev->>Page: identifyElement(元素, 稳定实例提示)
    User->>Host: 开始审阅并选择 Pro 的购买按钮
    Host->>Source: profile()
    Host->>Source: capture(当前选中目标与采集策略)
    Source->>Page: 读取该目标的公开身份快照（读取契约待定）
    Page-->>Source: 稳定 ID、component、build、可选 sourceRef
    Source-->>Host: 资源提示、版本/目标事实、证据、显式缺口
    Host-->>User: 预览目标、构建与证据；确认保存
    Host->>Client: 用户正文 + 捕获事实 → 组装 ID/mutation 并写入
    Client-->>Host: 确认的 annotation/draft ID
    Host-->>User: 已保存；完整页面未归档提示仍保留
    User->>Host: 页面重排后打开批注
    Host->>Source: resolve(历史 Target, 当前 revision)
    Source-->>Host: exact / candidate / ambiguous / not-found
    Host-->>User: 高亮唯一目标，或显示候选/历史证据
```

| 步骤 | 宿主 API / 输入 | 输出与用户可见状态 |
| --- | --- | --- |
| 页面准备 | 应用启动与组件挂载时调用已有 `register/identifyElement`；应用自己提供实例 ID，不从数组序号生成 | 没有审阅宿主时仅提供识别信息，不出现评论 UI、不发送业务写入 |
| 用户选中 | 宿主的显式选择手势；可读取的 Element、`isConnected`、`getBoundingClientRect()`、允许采集的短文本、URL/路由 | “套餐 Pro · 购买”；SDK 辅助信息可用/不可用；用户仍确认目标 |
| 截取上下文 | 在同一 document/registration generation 内读取身份、build、短文本和坐标；截图由宿主能力提供 | Target selectors 与证据绑定同一捕获时刻；发现 generation/route 变化则重新选择，不拼接新旧信息 |
| 预览 | Profile、过滤后的环境、文本、截图结果、gap | 显示“构建 web-2026-09-22.a；页面仅保留局部证据”；缺截图可继续，缺身份不伪造 |
| 保存 | 宿主/Client 应用边界把捕获事实与正文组装，解析项目、注入规范 ID，冻结 payload 与 `clientMutationId` 后写入 | 未确认是“正在同步”；确认后“已保存”；业务 workflow 仍为 `draft`；Source capture 不要求 annotation/thread/body/mutation ID |
| 重定位 | 相同资源与路由语义，当前挂载实例、当前 build、历史 selectors | 同 build、唯一实例且补充上下文一致可 `exact`；单有相同 ID 或文本不足以自动确认 |
| 查看源码提示 | 用户明确查看已记录的 `component/sourceRef` | 展示“源码提示”；无匹配构建源码/打开能力时提供复制提示，不自动导航本机路径 |

`getBoundingClientRect()` 产生 CSS 像素矩形；不是截图像素坐标。记录 `coordinate`、viewport、DPR 和滚动上下文，截图裁剪映射由宿主确认。[CSSOM View](https://drafts.csswg.org/cssom-view/#dom-element-getboundingclientrect)；节点连接与 Shadow DOM 边界见 [DOM Standard](https://dom.spec.whatwg.org/#dom-node-isconnected)。

## 3. 失败与离线流程

```mermaid
flowchart TD
    A[用户选择目标并写正文] --> B{当前 SDK 信息可用且兼容?}
    B -- 是 --> C[读取当前 generation 的身份提示]
    B -- 否 --> D[普通网页捕获：DOM/文本/矩形与可得截图]
    C --> E[预览证据与缺口]
    D --> E
    E --> F{宿主能持久保存草稿?}
    F -- 否 --> G[显示仅在当前页面；保留编辑内容并允许复制]
    F -- 是 --> H[冻结 capture 与 mutation ID]
    H --> I{Client 确认写入?}
    I -- 是 --> J[已保存]
    I -- 离线/超时/结果未知 --> K[本机已保存，待同步]
    K --> L[相同数据和相同 mutation ID 重试]
    L --> I
    J --> M{当前页面可唯一定位?}
    M -- 是 --> N[高亮目标]
    M -- 否 --> O[显示候选或历史证据；正文和 workflow 不变]
```

| 触发 | 准确行为 | 用户文案 / 可恢复动作 |
| --- | --- | --- |
| SDK 未安装、加载失败或版本不兼容 | 继续普通 Browser 能力；不生成假的 build/stable ID，不复用上次页面的注册 | “页面未提供组件身份；可按文本或截图记录” |
| 初始 SSR / hydration 尚未完成 | 未连接节点不接受识别；捕获前重新检查当前节点，短暂等待属于宿主 UX | “页面还在更新，请重新选择目标” |
| 同一命名空间出现两个相同 ID | 拒绝把任一记录作为唯一稳定身份；保留候选，不取第一个 | “组件标识重复，无法唯一定位”；显示两个候选 |
| HMR/build/route 在捕获中变化 | 丢弃尚未冻结的混合采样；保留用户正文；重新选择/采样 | “页面版本已变化，需重新确认目标” |
| 截图失败 | 文本/结构化环境照常进入草稿；缺口记录为 `screenshot-failed`；不伪造 blob | “正文可保存；截图未取得” |
| Source/Client 传输离线或确认丢失 | 已持久化的冻结草稿进入宿主队列；不重新访问页面补采后冒充原捕获 | “本机已保存，待同步”；显示重试与取消等待 |
| 宿主只有页面内存、无持久队列 | 不声称本机已保存；保留编辑区内容并支持复制 | “尚未保存，关闭页面可能丢失” |
| 当前实例虚拟化卸载或历史构建不可用 | 不强制滚动/点击来触发应用副作用；检查可见候选后 `not-found` 或 `unsupported` | “当前页面未找到；仍可查看当时证据” |
| 补拍截图发生在重新加载/新构建之后 | 作为新捕获/新证据关联事实处理，不能覆盖旧截图或旧 revision | “新截图来自当前版本”；是否追加及其 Client 操作由公共契约决定 |

离线判定依据实际 Client 请求与持久化结果，`navigator.onLine` 只作提示；`true` 不保证服务可达。[HTML Standard](https://html.spec.whatwg.org/dev/system-state.html#browser-state)。

## 4. 公开调用示例与顺序

### 4.1 页面开发者：使用已有概念调用

```ts
// 引用根集成规划现有调用；无发布包路径或返回类型可供编译验证。
icomment.register({
  projectKey: "catalog-review-demo",
  buildId: "web-2026-09-22.a",
});

// proPurchaseButton 是应用在挂载后拿到的当前 Element。
// sourceRef 使用页面提供的值；其 wire shape 尚待 Sources 统一定义。
icomment.identifyElement(proPurchaseButton, {
  stableId: "pricing:plan-pro:purchase",
  component: "PurchaseButton",
  sourceRef,
});
```

`projectKey` 是页面提示；项目绑定由宿主选择的 SourceConnection 验证，页面不能凭字符串改变宿主项目。`component` 标识组件种类，`stableId` 标识具体逻辑实例。两个套餐都使用 `PurchaseButton` 时必须使用不同 stable ID；不要使用列表索引、DOM 序号、随机 render ID、CSS 编译类名或用户私人数据作为实例键。

### 4.2 宿主：引用同一个 Source Adapter

```ts
// 仅展示已存在的公共概念方法；输入变量由未来 Sources 契约构造。
const profile = await source.profile();
const capturedFacts = await source.capture(hostCaptureRequest);
// D-006：这里没有 annotation/thread/body/mutation ID，也没有项目写入。
// 宿主预览缺口；Client 应用边界组装并持久化后才显示“已保存”。

const resolution = await source.resolve(resolveRequest);
const openHandle = await source.open(target, revision);
```

顺序是 `profile → capture → 用户确认缺口 → Client 组装 Core 写入 → resolve/open`。`hostCaptureRequest` 是示意变量而非新公开类型；调用名沿用概念 Adapter，结果语义遵循 [D-006](../../../../v1/icomment/.docs/designs/phase-0-interface-issues.md#d-006捕获事实与提交意见)。DOM Element 不成为持久领域字段；`resolveRequest` 必须表达历史 Target 和请求的当前/历史 revision；`open(target, revision)` 不能悄悄用当前页面替代历史证据。`CaptureGap`、`ResolveRequest`、`OpenHandle` 目前在根设计中只有名字，因此这里没有伪造入参字段或结果分支。旧根示例中的 `CaptureDraft` 不能据此要求 Sources 生成业务对象。

歧义时需进一步的候选选择调用链：`resolve → 展示候选 A/B（分别具有可区分标签、当前位置、revision 与有效期）→ 用户选择 B → open 重新核验 B 所属 document/generation → 高亮 B`。如果核验时页面已换版本，则返回候选失效并重新解析，不能默认打开 A 或改写原 Target。现有 `Resolution.matches` 按 selector 列举，还没有整组候选身份或交给 `open` 的选择令牌；这条链因此保持公共议题 WSDK-G04 / I-003，不自行扩展 `open` 参数。

源身份读取是 `capture/resolve` 的宿主细节，但跨 page/content-script realm 的公开读取出口必须由 Sources 统一给出。Chrome 的 content script 和页面 JavaScript 默认是不同执行环境，不能假设 `window.icomment` 可以直接跨环境访问。[Chrome 官方说明](https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts#work_in_isolated_worlds)。

### 4.3 register / identify 的生命周期验收语义（提案）

本表是 Sources 决策输入，不新增方法名称；现有两个调用无法完整表达释放、冲突结果和读取。

| 当前状态 + 事件 | 应有结果 | 不能发生 |
| --- | --- | --- |
| 未注册 + register | 建立本 document 的 registration generation；后续 identity 属于它 | 跨标签页复用可变注册状态 |
| 同 generation + 完全相同 register | 幂等 no-op，不重复暴露同一身份集合 | 生成两个 registry 或发送两次业务写入 |
| 已注册 + 不同 projectKey/build 的 register | 显式替换/拒绝规则；若接受切换，旧 identity 整体失效后重建 | 旧节点 identity 与新 build 合并 |
| 已注册 + identify 当前连接节点 | 记录可序列化描述；DOM handle 仅在宿主内部 | 将 Element、函数、框架实例写入 Evidence |
| 同节点 + 相同 identity | 幂等更新同一记录 | 重复 selector、重复批注 |
| 另一个连接节点 + 相同 scope/stable ID | 可观测冲突；该 ID 不能提供 exact 匹配 | last-write-wins 或取第一个节点 |
| 节点卸载 / 复用给另一个业务实例 | 旧绑定必须失效；再次挂载需要新识别；虚拟列表换实例也要刷新 | 已断开/已换业务含义的节点仍命中旧身份 |
| SPA route / HMR / document 结束 | 路由作用域按约定更新；generation 变化拒绝迟到读取结果；释放本页状态 | 迟到回调把旧 metadata 注入新页面 |

建议身份查找作用域至少包含“受宿主接受的来源绑定 + document/frame + 路由/实例命名空间 + stableId”；build 属于比较上下文，不纳入跨构建逻辑身份的唯一键。浏览器 frame ID、DOM 句柄和 registration generation 均不是 Core ID。页面多个微前端的注册冲突须显式暴露，不能默默覆盖；首期可声明只支持单注册/每 document，并记录超出能力的 gap。

## 5. 能力声明与领域映射

### 5.1 能力矩阵

| 能力 | SDK 单独 | 与 Browser/站点宿主组合 | 对 Profile/捕获的要求 |
| --- | --- | --- | --- |
| 提供 stable ID / component / build | 有效注册且对应节点已 identify 才有 | 宿主按当前可用性消费 | SDK 是可选增强，不让宿主无 SDK 就无法 capture |
| `element` Target / DOM selector | 提供提示，不能独立保存 Target | 宿主采样并绑定领域 ID | Profile 可声明 `element`、`dom`；稳定 ID 的 capability 字符串由 Sources 定义 |
| 文本、矩形、环境 | 只提供有限 metadata；本身无完整捕获产品 | 在用户授权和宿主预算内采样 | `text-quote/rect` 与 `inline-text/structured` 由真实提供者声明 |
| 截图 blob | 不保证 | 由宿主截图能力和用户授权决定 | 不因为 SDK 存在就声明 `blob` 可用；失败时保留 gap |
| full revision | 否 | 页面运行时/外部数据一般无法完整重建 | `canCaptureFullRevision=false`，完整局部证据也不等于完整页面 |
| resolve | 能提供当前注册的身份描述，不自行裁决所有目标 | Sources resolver 按 scope、generation、唯一性、辅助 selector 和 build 对比 | `canResolve` 表示适配器有解析能力，不承诺每次成功 |
| open 当前目标/历史版本/源码 | 不提供通用打开保证 | Browser 提供当前页面/历史证据；源码需明确的另一来源能力 | `open` 的能力与 unsupported 结果需公共契约补齐 |
| 离线持久化 | 不提供 | Client/宿主队列若支持才有 | 能力缺失时只显示内存草稿 |

Core 当前 `SourceProfile` 的候选字段能表达 target/selector/evidence 类别、resolve/full revision 和 byte limits；不能单靠这些字段表达注册可用性、schema 兼容性、读取出口、历史 open、源码 open、durable queue。依据 [D-005](../../../../v1/icomment/.docs/designs/phase-0-interface-issues.md#d-005能力值与宿主能力实现)，Core 拥有可序列化值，Sources 拥有运行时 descriptor 和探测；Sources 决定上述具体字段，不制造第二份同名 Profile。Clients 不导入 Sources 运行时对象。

### 5.2 Target / Revision / Selector / Evidence

| 捕获事实 | 候选映射 | 不变量/缺口 |
| --- | --- | --- |
| 用户选择的项目与逻辑页面 | `ResourceRef.projectId/resourceId`；URL 为 `canonicalKey/aliases` 的来源信息 | Project/Resource ID 来自应用绑定；`projectKey` 与 URL 均不直接充当 ID |
| 当时页面和构建 | `Revision.identity.kind="web"`，`url/canonicalUrl/title/loadedAt/viewport/routeState/buildId`，以及 `capturedAt` | 每次捕获绑定实际表示；相同 build 下数据、实验分组、路由状态仍可能变化，不能以 buildId 去重 Revision |
| 不完整的运行时页面 | `Revision.availability="partial"` 且 `Revision.gaps` 具有具体原因；capture gap 另用于捕获 UX | 按 [D-001](../../../../v1/icomment/.docs/designs/phase-0-interface-issues.md#d-001证据引用与缺口)，partial/unavailable 的 Revision gaps 非空；捕获缺失与日后读取失败不混淆 |
| 某一购买按钮 | `Target.kind="element"` + resource/revision 引用 + capturedLabel | stableId 不作为 TargetId；一个组件的源码提示也不产生另一个主 Target |
| 已有显式 `data-icomment-id` | `Selector.type="dom"` 的 `css` 精确引用该属性，加 role/textQuote | 不把该属性塞进 `testId` 冒充另一种属性；仅 CSS 无法携带完整注册语义，Sources 可决定具版本的 custom 表示 |
| 可读文字与框 | `text-quote` + `rect`，后者明示 `viewport-css-px` | 不把相同“购买”文本当成唯一；矩形不是稳定身份，也不证明当前匹配 |
| 目标文本与上下文 | `Evidence.role="primary/context"`，`inline-text` 或 `structured` | 按实际内容标 `complete/bounded`；字段被过滤/裁剪时不能称 complete |
| component/sourceRef/build 映射提示 | `Evidence.role="environment"`，`content.kind="structured"` | JSON 值需边界校验；sourceRef 最小只读提示，不保证文件存在、可访问或可执行打开 |
| 截图 | `Evidence.role="visual"`，成功后为宿主保存的 `blob` 引用；失败是 missing 分支 | 按 D-001，真正缺失时没有 content/digest；fixture 不生成假 blob；日后不可读取不能反改当时已取得的元数据 |
| 同 ID 新 build 或弱匹配 | 新 `Resolution`，至少 `candidate`，必要时 `ambiguous` | 保留所有候选；不改写原 Target/revision/Evidence；workflow 与 locationStatus 独立 |

映射引用[Core 类型候选](../../../feedback/core/src/types.ts)并服从根决定，不以候选代码尚未更新为由回退已决定语义。如果唯一稳定 ID 在新 build 中继续使用，本场景仍默认 `candidate`，除非 Sources 定义了可验证的兼容映射规则。`sourceRef` 可在记录的 build 下辅助人类查找，但源码变动后的行号不能直接沿用。Source Map 标准描述生成代码到原始源码的映射；本场景据此只把 sourceRef 当提示，不推导页面组件实例的领域身份。[ECMA-426](https://tc39.es/ecma426/)。

## 6. 宿主限制与预算

| 条件 | 本场景规则 | 来源/验收 |
| --- | --- | --- |
| Frame / origin | 每个可访问 frame 独立读取注册，跨域页面不由顶层 SDK 任意遍历；权限或独立合作不可用时明确 unsupported | [HTML origins](https://html.spec.whatwg.org/multipage/browsers.html#origin)；WSDK-V06 |
| Shadow DOM | 对开放边界按宿主能力处理；闭合 shadow tree 不承诺外部定位内部节点，可识别宿主元素或由组件显式提供受支持描述 | [DOM shadowRoot](https://dom.spec.whatwg.org/#dom-element-shadowroot)；WSDK-V06 |
| 虚拟列表 / canvas | 未挂载对象无可见 DOM identity；canvas 只捕获可得区域与解释，不虚构内部组件 selector | 局部方案约束；WSDK-V03 |
| 页面与扩展隔离 | 只依赖 Sources 批准的可序列化公开交换边界；共享 DOM 属性也视为页面声明，不能作为可信授权 | [Chrome isolated worlds](https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts#work_in_isolated_worlds)；WSDK-G02 |
| 时序 | 注册/build/route/节点身份和证据必须来自同一捕获世代；异步截图完成前后发现变化则重选或标记缺失，不混用 | WSDK-V02 |
| 容量 | 宿主使用 Profile 限额与项目证据预算；超限裁剪时保存范围与 gap；不在此虚构全局字节数或超时时间 | WSDK-V08；限额值由 Sources/宿主提供 |
| 隐私 | 项目策略确认 URL/query、短文本、组件标识与源码提示；SDK 默认不暴露 props、闭包、表单值或绝对本机路径 | [根隐私边界](../../../../v1/icomment/.docs/designs/annotation-context-and-contracts.md#8-安全隐私和权限最小边界) |
| 兼容性 | SDK/descriptor schema、应用 build、Core/Client schema 是不同版本维度；未知 descriptor 版本降级为普通网页捕获 | WSDK-V05；协商字段待统一 |

## 7. 重试、幂等与定位状态

| 操作 | 重试/并发要求 | 用户与历史数据 |
| --- | --- | --- |
| register / identify | 同世代相同内容幂等；冲突与不同内容更新按生命周期表裁决；只局部读写不产生业务 mutation | 不生成重复批注；旧节点/迟到结果不能复活 |
| capture 采样 | 尚未冻结时可因页面变化重采；用户正文保留；冻结后重传不重新采样 | 捕获时刻不因恢复联网而改变 |
| Client capture/save | 同一逻辑写入保持同 `clientMutationId` 和完整 payload；确认丢失后重发取得原结果；同键不同 payload 必须冲突 | 结果未知不显示失败后自动新建；最终一条批注 |
| 暂时性网络失败 | Client 按统一 retryable 语义退避；宿主可提供手动重试；不制定另一套重试码或独立 SDK 队列 | 取消等待不等于撤销可能已确认的写入 |
| 永久错误/版本冲突 | 输入错误、绑定失配、incompatible、version/idempotency conflict 不自动原样重试；重新确认后是新逻辑操作 | 显示修正入口；保留本机草稿和错误原因 |
| 编辑已保存草稿 | 使用最新 expectedVersion；失配由 Clients 返回当前版本/冲突 | 不能静默覆盖其他端修改 |
| resolve / open | 每次解析有自己的结果上下文；同样请求可再次读取；持久记录 Resolution 的幂等由 Client 定义 | 当前定位状态可变，历史 Target/Evidence 不变，业务 workflow 不自动 resolved |
| 晚到截图/队列重启 | 只上传同一捕获已冻结的字节和身份；若原字节未取得，重拍是新事实 | 不把稍后的画面标成先前 revision 的截图 |

按[Core 当前定位映射候选](../../../feedback/core/src/lifecycle.ts)，`exact→captured`、`candidate→partial`、`ambiguous→ambiguous`、`not-found→stale`、`unsupported→unsupported`、`not-attempted→partial`；采用前必须跟随正式 Core public entry 的结果，不在 SDK 复制函数。主 fixture 初次 capture 有 warning gap，因此按当前 `buildCaptureDraft` 候选预期为 `partial`；随后 exact 定位可变为 `captured`，但 revision/evidence gap 不消失。workflow 遵循 [D-003](../../../../v1/icomment/.docs/designs/phase-0-interface-issues.md#d-003定位与验收分离)，定位不是验收。

## 8. Fixtures 与完成边界

可机读的场景输入/期望在 [fixtures.json](fixtures.json)；它是 **scenario vector**，不是 Source SDK DTO、Core schema 或实际运行浏览器的测试。`expectedCapture` 中的规范 ID/draft 字段表示 Client/application 组装后的期望，Source 只产出前述事实，不被要求生成这些 ID。正常 `WSDK-N01` 和失败离线 `WSDK-F01` 提供完整输入、采样、期望与重试轨迹；`WSDK-V01` 至 `WSDK-V08` 是最小生命周期/宿主变体。

验收关注：正常 capture 有可读历史上下文、重排后唯一定位；无 SDK + 截图失败 + 断网仍保留正文，原 mutation 恢复后仅一条批注；重复 ID/换 build/未挂载/未知版本不能 false-exact；已取得的历史数据从不被重新采样覆盖。链接与 JSON 结构检查不能证明浏览器行为或可编译 API，实际执行测试待 Sources 公共契约和宿主实现开放。

## Gate C 实施路线

此处保留已接受的路线摘要；本轮具体任务、当前声明差额和接续顺序见[实施计划](../../../../.docs/maintenance.md)。历史候选接口以当前 Sources public entry 为准。

这是已完成场景的后续实施路线，不重开设计任务。Gate B已通过，模块执行顺序见 [Sources实施计划](../../../../.docs/maintenance.md)。Web SDK可独立于项目服务验证，但不抢占首个文件闭环，也不作为Browser无SDK捕获的前置。

| 后续切片 | 调用方结果与验收 | 精确前置 |
| --- | --- | --- |
| WS-C01 页面identity lifecycle | 在真实测试页register/identifyElement/dispose；同值幂等、重复stableId保留完整歧义、换build/generation后旧handle及迟到响应失效 | Sources公开descriptor约定与可运行DOM测试环境；不需要Client/source注册/项目/daemon |
| Browser读取桥接 | 公开序列化descriptor/schema版本被Browser读取；未知版本安全退回普通捕获，跨document信息不串 | WS-C01与Browser相应桥接片；仅通过公开descriptor，不读页面私有状态 |
| build-bound sourceRef | 可选仓库相对路径/位置提示保持原build，未挂载/跨build不宣称exact或本机源码可打开 | 前两片与真实组件页面；无通用框架adapter前置，按需要再加框架适配 |

第一片实现落点为本场景自己的src/index.ts、registration/descriptor私有实现与真实DOM测试页；不引入评论UI、网络或业务队列。复用N01/F01和V01–V08，至少执行重复实例A/B、dispose后迟到结果、SPA替换与unsupported descriptor。只暴露允许的身份/build/sourceRef字段，不导出props或绝对机器路径；dispose释放每个registration/identification监听与句柄。后续具体任务在启动条件满足且授权时创建，不提前派发。
