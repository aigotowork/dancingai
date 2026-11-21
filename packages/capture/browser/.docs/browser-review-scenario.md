---
schema: "document"
description: "Browser：页面审阅与历史证据场景设计。"
---

# Browser：页面审阅与历史证据场景设计

> 原场景设计：以下用户场景、候选调用、阶段决定和 fixtures 保留原时点。当前能力与明确限制见[本场景 README](../README.md)，精确共享接口见 [Capture public entry](../../src/index.ts)；业务实例与恢复见[应用装配](../../../feedback/application/.docs/.archive/composition.md)。原签名、主控和“未实现”不覆盖现行公开声明，也不授予新的执行。

- 范围：Browser 场景使用方设计；负责人 `bali`；日期 2026-09-21（UTC）。
- 执行状态与交付证据：[场景任务](../.controller/scenario.md)。本文件不拥有 SDK 声明或跨模块决策。
- 依据：[阶段架构](../../../../v1/icomment/.docs/designs/phase-0-architecture.md)、[S4/S5 产品流程](../../../../v1/icomment/.docs/designs/project-annotation-system.md#24-s5审阅一个预览页面)、[Sources interface task](../../.controller/interface-design.md)、[根概念 Source Adapter](../../../../v1/icomment/.docs/designs/annotation-context-and-contracts.md#7-来源-profile-与定位策略)。
- 宿主依据：[官方 API 核查 H1–H8](../.sketches/host-api-evidence.md)。本文能力是设计要求，未声称已有扩展或网络服务实现。
- 公共边界以根 [D-001 / D-003 / D-004 / D-005 / D-006](../../../../v1/icomment/.docs/designs/phase-0-interface-issues.md) 为准；Sources 主控消息 `#619` 确认本轮使用方法级、不可运行、签名待定的概念调用，不等待 SDK 冻结才交场景证据。

## 1. 用户任务与边界

用户在正在浏览的页面进入审阅模式，选择文字、元素或可见区域，写下意见，确认可提交的上下文。成功意味着意见、目标和当时可读证据已同步到选定项目；它不意味着已经提交审阅轮次，也不意味着以后能重现整个页面或运行当时的应用。

本场景负责 review overlay、宿主采集、selector 生成、动态页面解析、能力缺口和宿主恢复要求。Resource/Revision/Target/Evidence 的领域语义归 Core，统一 capture/resolve/open 契约归 Sources，项目保存/提交/并发错误归 Clients，附件与持久一致性归 Storage/Product。没有安装 Web SDK 的第三方页面是必需路径；显式组件身份和 build 信息只消费 Web SDK 的公共输出。

按 [D-005/D-006](../../../../v1/icomment/.docs/designs/phase-0-interface-issues.md#d-006捕获事实与提交意见)，Core 拥有可序列化 Profile 值；Sources 组合宿主运行时 descriptor。Source capture 接受宿主选择/上下文，返回 resource hints、版本/目标事实、证据和 gaps，不要求 annotation/thread/body/mutation IDs，也不执行项目写入。正文留在调用方；Client/application 随后解析项目和规范身份、注入 ID 与 mutation 并组装 Core 写入输入。Client 不导入 Sources 运行时对象。以下 fixture 的领域 ID 均是该绑定阶段之后的期望映射，不是 Source 生成 ID 的承诺。

首个适配目标是用户主动授权的普通 HTTP(S) 顶层页面。默认不读取 Cookie、表单值、密码、页面脚本私有状态、后台流量或其他标签页。首期不承诺全页拼接、交互录制、网页离线可运行恢复、闭合 Shadow DOM 穿透或框架源码推断。

## 2. 正常流程：记录被遮挡的保存按钮

输入：已选择项目/审阅轮次；页面 `https://preview.example.test/settings?panel=profile`；390×844 CSS px 的视口；用户意见“保存按钮被底部工具栏挡住”。Fixture N1 固定下列流程的具体数据。

```mermaid
sequenceDiagram
    actor User as 用户
    participant UI as Browser 审阅 UI
    participant Host as 浏览器宿主适配
    participant SDK as 公共 Source SDK
    participant Client as Client / 持久化组合
    User->>UI: 开始页面审阅，选择项目
    UI->>SDK: profile()
    UI->>Host: 用户动作授权，绑定当前 document
    User->>UI: 选择按钮、填写正文、审查证据策略
    UI->>SDK: capture(主控定义的宿主输入)
    SDK->>Host: 读取文本/DOM/rect/环境，捕获可见视口
    Host-->>SDK: 同次观察结果与独立缺口
    SDK-->>UI: 捕获结果（可部分成功）
    UI->>UI: 持久保存冻结 payload 与 mutation
    UI-->>User: 仅本机保存，待同步
    UI->>Client: 统一 capture/save 用例（同一 mutation）
    Client-->>UI: 项目保存确认与领域 ID
    UI-->>User: 已同步草稿；历史截图可回看
    User->>UI: 打开当前页面
    UI->>SDK: open(target)，随后 resolve(当前观察)
    SDK-->>UI: exact / candidate / ambiguous / gap
```

| 步骤 | 宿主 API / 输入 | 产出与用户反馈 |
| --- | --- | --- |
| 开始 | 扩展 action/快捷键用户动作；`activeTab` + `scripting.executeScript`；绑定 tab/window/document 会话（H1/H3） | 显示项目、当前 origin、允许的文字/截图/URL 范围；不具备权限则停在“此页面无法采集”，正文可继续写。 |
| 选择 | 内容脚本读取显式选区或点击的元素；`Selection/Range`、元素文本、DOM 提示、`getBoundingClientRect`；不触发业务按钮默认动作 | overlay 与正文编辑器；用户可切换“元素/文字/区域”，不暗中改变目标语义。键盘可完成选择与退出。 |
| 预览 | 过滤 URL/query/上下文；展示将保留的文本和截图范围；截图使用 H2，临时隐藏自己的标注 overlay | “采集中”；目标位置与图片未合并为一张不可撤销的标注图。隐私遮罩在本机完成后才成为可持久的图像。 |
| 冻结 | 比较观察前后的 document epoch、目标、路由、视口、滚动和 active tab | 生成一次不可变观察；每个 Evidence 记录采集时间。无法保证原子快照，检测到变化即提示重新采集或接受不含该图的 partial 草稿。 |
| 保存 | 用户确认允许的证据后，冻结语义 payload、稳定 mutation、附件内容身份；先确认本机耐久写入 | “仅本机保存，待同步”只在本机写成功后出现；本机失败显示“尚未保存”，保留编辑内容。 |
| 同步 | 统一 Client 写入和附件流程；同 mutation 重试，不重新采集页面 | 返回服务器确认才显示“已同步草稿”；视觉附件仍 pending/missing 时分开显示，不显示全部完成。 |
| 回看 | 历史证据读取和“打开当前页面”是两个明确操作 | 历史视图展示捕获时间、证据范围和缺口；当前视图显示解析状态及候选原因。 |

正文写入审阅 UI 期间立即维护本机工作副本，页面观察冻结与正文编辑分离。隐私策略尚未确认的敏感截图只在短暂内存预览中存在；确认后保存的是处理后的允许版本，取消时释放未许可材料。项目策略禁止必要证据时，说明不能形成何种证据，让用户选择文字降级或取消，不用授权弹窗处理 token/密钥。

## 3. 失败与离线流程

### F1：截图失败，保存结果未知，列表重排

用户选择普通 DOM 按钮并写正文；浏览器截图返回错误，可用文本/rect/环境仍保留。用户确认“无截图保存”，UI 冻结缺视觉证据的 payload。提交时连接断开，结果未知：显示“仅本机保存；同步结果待确认”。worker 重启后从持久队列重发同一逻辑 command，若服务器此前已成功，返回同一 annotation；绝不重新截取当前页面冒充旧图。稍后原按钮变成两个同名候选，解析返回 `ambiguous`，显示历史文本、截图缺口和两个候选；用户选择产生新定位事实，原 Target 不变。

```mermaid
flowchart TD
    A[正文和目标已采集] --> B{截图成功且观察一致?}
    B -->|否| C[展示视觉缺口，保留正文]
    C --> D{用户接受降级?}
    D -->|否| E[保留工作草稿，重新采集或取消]
    D -->|是| F[本机持久冻结同一 payload]
    B -->|是| F
    F --> G{服务端明确确认?}
    G -->|断网或响应丢失| H[待同步/结果未知]
    H --> I[恢复后重发同一 mutation 和 payload]
    I --> G
    G -->|是| J[已同步草稿，缺口仍可见]
    J --> K[当前页面重定位]
    K --> L{唯一可信匹配?}
    L -->|多个| M[歧义候选供人选择]
    L -->|无| N[无法定位，保留历史证据]
    L -->|是| O[高亮当前目标，历史不变]
```

### 其他必须可解释的失败

| 触发条件 | 允许的继续路径 | 明确禁止的结果 |
| --- | --- | --- |
| 未授权跨域 iframe / closed shadow 内部元素 / canvas 子对象 | 用户明确改选可见区域，若截图允许则保存 `region + rect + visual + environment`；元素解析返回 unsupported | 空 DOM selector 冒充已捕获元素；绕开权限读取 frame。 |
| 页面在截图途中导航、重排、滚动或用户切换 tab | 丢弃不一致图像；保留正文，重新选取或确认 partial 版本 | 将新页面截图和旧按钮 selector 合成一个“完整”记录。 |
| 目标在虚拟列表中未挂载 | `not-found` 并说明仅查当前可达 DOM；用户自行滚动/筛选后重试 | 自动操作业务 UI、扫描无限列表、把未挂载宣称已删除。 |
| 本机存储满/写入失败 | “尚未保存”；允许减少附件或复制正文；不清空编辑器 | 仅靠内存显示“已本机保存”，关闭后丢失而不告知。 |
| 同步 permission/validation/size 错误 | 保留本机内容，展示可修正字段/策略；用户操作后新 payload 使用新 mutation | 无限后台重试不可恢复错误；自动删证据后复用旧 mutation。 |
| 保存请求取消但可能已提交 | 停止等待；保留结果未知项，稍后用同 mutation 对账 | 把 Abort/超时等同于回滚。 |
| 历史图像不可读/无权读 | 展示缺口与剩余授权文本；不抓取 URL 补图 | 显示今天的截图却标成历史。 |

## 4. 用户状态与不变量

| 维度 / owner | 状态表达 | 变化规则 |
| --- | --- | --- |
| 本地 capture UI / Browser | 编辑中、采集中、待确认、尚未保存 | 导航和迟到结果以本机 capture epoch 拒收；取消捕获不自动丢正文。 |
| 同步 / Client + Browser 队列 | 仅本机保存、待同步、结果未知、已同步、需处理 | 持久化/服务器确认分别驱动；这是 UI 运行态，不是新增 Core workflow enum。 |
| Evidence / Core | complete、bounded、missing | 按单件证据声明；截图失败不抹除其他证据；本场景正常也只保存有界页面观察。 |
| 定位 / Core | captured、partial、stale、ambiguous、unsupported | 由 capture/Resolution 语义派生；不能用网络离线伪装成 not-found。 |
| 意见处理 / Core + Client | draft 及后续公开 workflow | 同步成功仍是 draft；定位成功不能提交或解决意见。 |

不变量：`原 Target + 原 Revision + 原 Evidence` 不因 current-page resolve 或重试被覆写；所有对同一 capture 的附件和 selector 指向同一次观察；URL、CSS 路径、DOM 节点、tab/frame/document ID 都不是平台 Resource/Target ID；同一 mutation 的语义 payload 不变；任何“已保存”均有其对应层的确认。

`not-attempted` 等结果不覆盖历史 Resolution 事实；其如何更新 annotation 的聚合 `locationStatus` 仍使用 Core/Clients 的公开映射，本场景不另建业务状态转换规则。

## 5. 能力与公共领域映射

下列是对公共 `SourceProfile` 的使用要求，字段声明仍以 Sources/Core 发布入口为准。Profile 声明适配器可支持的能力，单次 capture 还要扣除权限、文档种类、隐私策略和运行时失败，不能把 `canResolve: true` 解释为任意网页保证成功。

| 公共 Profile 字段 | Browser 基线要求 | 条件 / 未提供 |
| --- | --- | --- |
| targetKinds | `whole-resource`, `text`, `element`, `region` | 不声明 file/diff/time-range。 |
| selectorTypes | `dom`, `text-quote`, `rect`, `fragment` | `fragment` 仅页面有明确可用 fragment；`text-position` 等待固定文本 corpus/规范化规则；root-chain 不私设 `custom`。 |
| evidenceKinds | `inline-text`, `structured`, `blob` | 截图需许可和存储成功；临时 data/object URL 不是历史 evidence。 |
| canResolve | `true` | 可达到的 DOM；只对当前目标和 revision 返回事实。 |
| canCaptureFullRevision | `false` | 页面观察不能保存可运行网页、全部网络内容和动态状态。 |
| limits | 采用调用方项目策略和宿主的有效上限 | 不在本场景编造全局数字；截图速率另见 H2，正文/图像/附件预算应在 capture 前可获知。 |

| 概念 | 本场景映射 | 丢失或不确定时 |
| --- | --- | --- |
| Resource | `kind=web-page`；由项目资源映射得到稳定 resourceId；规范化页面身份 + 来源 alias | 不用 URL 直接生成领域 ID；含身份意义的 query 必须由站点策略决定，不能统一删除全部 query。 |
| WebRevision | `url/canonicalUrl/title/loadedAt/viewport/routeState/buildId` 仅保存允许且实际观察的数据；fresh revision 表示一次观察 | 基线 `availability=partial`；按 D-001 必须在 Revision.gaps 明示缺完整页面的原因，不能只放 UI warning。没有 SDK 不填 buildId；新 SPA 路由/新观察新 revision，不能沿用旧 revision。 |
| Target | 一个主要目标，kind 对应用户所选模式；selectors 描述同一对象；短 capturedLabel 可读 | 只有 region 能力时由用户接受降级；保留原元素失败原因。 |
| DOM selector | 稳定 testId 或明确 ID 优先，辅以 role、短文本、结构路径 | CSS 路径是提示，不能单独证明跨 revision 的 exact；不收集敏感属性。 |
| text-quote | 显式选择的文本及有限前后文 | 两个相同字符串不等于唯一匹配；不跨未定义 corpus 使用 text-position。 |
| rect | 顶层视口 CSS px；结合视口宽高、滚动、图像实际尺寸；多行文本可记录多矩形说明 | 仅作为历史画面中的定位；对当前 DOM 不单独产生 exact。frame 内坐标先有可验证转换，否则停止降级。 |
| primary/context Evidence | 已选文本/最小周边说明；`inline-text`，一般 bounded | 没选中内容时不读取整个 DOM；正文不是缺失页面证据的替身。 |
| visual Evidence | 经策略处理的原始可见视口截图 `blob`；标注层与图像分离 | 截图失败按 D-001 的 missing/no-content 语义表达，没有 blobRef/byteLength/digest；具体序列化等待 Core 公共入口，见 BR-002。 |
| environment Evidence | `structured` 保存已过滤 route、视口、scroll/DPR、观察时序、可用能力和缺口 | 明确省略/脱敏范围；不把不受信任页面数据当配置指令。 |
| operation Evidence | 用户主动填写复现步骤、实际和期望行为 | 不录制键盘或点击日志，不推断用户操作。 |
| Resolution | `targetId + requested/resolvedRevisionId + status + matches + reasons`；每次尝试独立 | 候选集支持选择；不覆盖历史 Target；尚未具备权限返回 unsupported/not-attempted 的原因而非 not-found。 |

### 坐标与内容完整性的边界

Fixture N1 使用未 pinch-zoom 的顶层布局视口：390×844 CSS px，对应 780×1688 图像像素，故该 fixture 的 scaleX=scaleY=2。目标 `(24,760,342,48)` 在该图为 `(48,1520,684,96)`。这只是 fixture 的校准值，不是通用 DPR 公式。实现必须保留图像尺寸、坐标源、实际缩放、裁剪和滚动信息；无法验证转换时仍保存原图，但不展示假精确叠加。需要 visual viewport、iframe 或 shadow root 链的可交换格式见 BR-003。

完整图像文件不等于完整网页 revision。正常捕获保留完整的所选观察材料，却仍是 `Revision.availability=partial` 与有界 Evidence；历史 viewer 应显示“可见区域 / 有限文本”。脱敏前内容不进入持久附件，`redactions` 记录规则、时间和摘要；用户不可把隐私处理误读为页面本来没有该内容。

## 6. 公共 Source SDK 调用例

目前只存在根概念 `AnnotationSourceAdapter` 的 `profile/capture/resolve/open` 方法，Sources 尚未公布可编译入口。以下是 Sources 主控认可的候选方法级消费示例，不声明新接口、不猜包名、不把 Core 捕获后 aggregate 输入当宿主采集输入。`hostRequest`、`resolveRequest` 和返回分支都须由 Sources 在 BR-001 中绑定；可编译示例属于该公开依赖发布后的消费端校验。

```ts
// 方法名来自根概念 AnnotationSourceAdapter；参数变量由公共 SDK 构造。
const profile = await source.profile();
// 宿主先按 profile、当前授权、项目证据策略呈现可用模式。
// hostRequest 仅包含本机选择与上下文；无正文、annotation/thread/mutation IDs。
const captureResult = await source.capture(hostRequest);
// captureResult 是 resource hints、版本/目标事实、证据与 gaps（D-006）。
// 显示全部 gap；正文仍由调用方维护；不假设根旧 CaptureDraft 名称等于新 Sources 结果。
// 确认后本机冻结 host facts + 正文 + 保存 intent；再交 Client 绑定规范 ID 并统一写入。
```

```ts
// 历史证据通过 Client 的授权证据读取进入只读 viewer。
// 用户明确选“打开当前页面”后才导航；open 不自动 replay 操作。
const openResult = await source.open(originalTarget);
// open 的完成/失败语义必须区分已导航和已定位，见 BR-004。
const resolution = await source.resolve(resolveRequestForCurrentObservation);
// 用公共 Resolution 的 status/matches 显示高亮、候选或缺口。
// 用户选择候选要求新 Resolution 与审计，不改 originalTarget。
```

恢复调用顺序为：恢复耐久的冻结 capture → 使用同 `clientMutationId` 调 Client 保存 → 确认正文/附件分别落库 → 更新 UI；不是再次调用 `source.capture`。重新拍摄产生新 observation/revision，不能补写成旧 `capturedAt`。Client facade 的保存名称与附件两阶段协议由相应 owner 决定，本例不发布一套浏览器专有 save API。

## 7. 重新定位与打开的判断

| 实际观察 | Resolution | 用户反馈 / 后续 |
| --- | --- | --- |
| 同文档同观察，唯一显式稳定提示与文本/结构一致；或同一稳定组件声明可核对 | exact | 高亮当前目标；标明当前/历史 revision 是否相同。 |
| 仅一个可信文本/结构组合，版本变化且稳定身份不足 | candidate | 提示“可能的位置”；需要用户确认才记录接受。 |
| 两个或更多不能排除的对象；selector 相互指向不同对象 | ambiguous | 展示候选列表、可读标签和支持/冲突理由，不能取最高分自动修改目标。 |
| 支持的 selector 已在指定且可达的 DOM 范围搜索，无结果 | not-found | 当前未找到；历史证据可读；解释未覆盖未挂载列表。 |
| 页面/selector/root 无访问或不受支持 | unsupported | 显示受限能力与可操作降级，不绕权。 |
| 未开始解析（离线、用户取消、当前页面尚未准备） | not-attempted | 保留先前定位事实；本次未尝试不制造“已失效”。 |

`open` 的副作用是用户允许的导航/聚焦/滚动；它不能自动点击业务按钮、重放表单或操作步骤。打开 URL 成功不能返回“定位成功”。如果 URL 已脱敏且无法完整恢复，只打开允许的页面入口并说明缺路由状态。保存的页面内容和 URLs 都是不可信数据；历史 viewer 以 inert text/image 展示，不执行 HTML/JS。

### I-003 的具体消费链：两组候选而非四个独立 match

F1 的当前 revision 包含下列两个对象；它们都支持多个 selector。此表中的 A1/C1/C2 只是 fixture 符号，不是本场景定义的新公共类型或字段名。

| 定位尝试 / 当前版本 | 候选 | 支持的线索与显示内容 | 冲突 / 限制 |
| --- | --- | --- | --- |
| A1 / revision:f1-current | C1：主面板按钮 | DOM role=button + text-quote=保存；主面板位置和有限上下文可供人辨认 | 旧 nth-child 路径不再证明身份；无稳定 ID。 |
| A1 / revision:f1-current | C2：侧栏按钮 | DOM role=button + text-quote=保存；侧栏位置和有限上下文可供人辨认 | 文本与前后文同样匹配；不能被较低分静默排除。 |

只有 selector-level 的四个 `matches` 不能说明“哪些线索属于同一个可打开对象”，也不能安全表达用户点中的候选。建议统一契约最小支持：一个尝试绑定 target + 当前 revision；候选有该尝试内可往返的稳定标识，并归组支持/反对它的 selector 结果；显示用 label/位置描述与受支持范围；显式接受时携带该尝试/版本/候选，而不是数组下标或可长期保存的 DOM Node。Sources 决定具体字段，Core/Clients 决定可持久事实。

候选打开时序：用户选择“当前页面” → `open` 只承诺定位资源/导航结果 → `resolve` 产生 A1 的 C1/C2 → UI 展示两者 → 用户点 C2 → 核对 A1 所属 document/revision 尚有效 → 通过待定的公共 Open/选择输入只聚焦 C2 → Client 记录新的定位/人工接受事实。若点击后页面变成 revision:f1-next，则返回“候选已过期，请重新定位”，不打开 C1，不把 CSS 路径重查的新对象当 C2；迟到的 A1 不覆盖 A2 的 UI。此链不生成 `AnnotationResolutionRecord`，不改变 workflow，也不因为人工选择就伪称机器自动 exact。

## 8. 重试、幂等与生命周期

| 操作 | 重试身份 / 策略 | 停止或改变输入的条件 |
| --- | --- | --- |
| 宿主 capture | 本次 session/capture epoch；只允许单个待确认观察 | 导航/目标变化、权限撤销、超时后迟到结果必须拒收；重拍新 epoch。 |
| 截图 | 在原观察仍有效时显式重试；遵守宿主速率限制 | 观察变化后新 revision；权限错误不后台循环。 |
| 同步写入 | 稳定 `clientMutationId` + 完全相同语义 payload；Client transient 采用有界指数退避和抖动，参数随公共策略 | validation/permission/unsupported/size/conflict 暂停；不能为了重试改变缺口或删附件后复用 key。 |
| 附件上传 | 冻结字节/内容身份及公开 upload identity；先持久记录，再恢复 | 只有确认的 attachment receipt 才计已同步；上传结果未知按公共协议对账。 |
| 结果未知 | 恢复 worker 后同 key 重发或公共对账能力；重试 ID 和 payload 保留 | 用户关闭 UI 不能表示撤销服务端写入；取消远端内容要新公开命令。 |
| resolve | 一次 attempt 对应明确当前 revision；重复读可新 attempt | 新页面用新 request；迟到旧 attempt 不覆盖 UI 最新尝试；写定位事实仍需 mutation 与 expectedVersion。 |
| 候选接受 | 用户明确选择已展示候选，并验证当前 attempt/revision 仍有效 | 页面再变或版本冲突则重新解析；不能盲重发旧 candidate index。 |
| open | 尽量复用本机已有 tab/open session；外部副作用无跨崩溃 exactly-once 承诺 | 未知结果提示/查现有 tab，避免自动无限新开页面；OpenHandle 生命周期待 BR-004。 |

去重范围至少含 project/source/operation；具体 authoritative key scope、重放响应、保留期限与冲突语义由 Clients/Core 统一规定。队列在开始发送前持久记录 intent，在收到确认后持久记录 receipt；所有重试路径都需要可恢复状态。这里定义需求，不实现 worker、数据库或网络请求。

创建请求一旦进入“结果未知”，该请求的 payload 不可再编辑。用户后续正文编辑仍可保存在本机工作副本，但先用原 mutation 对账创建结果；拿到 annotation ID 与当前 version 后，再用新 mutation/expectedVersion 更新原对象。不能把编辑后的正文换新 key 再次 create，从而把一次意见变成两条。

## 9. Fixture 包与验收边界

结构化 fixture 草案位于 [browser-review-fixtures.json](fixtures/browser-review-fixtures.json)，含 N1 正常、F1 截图失败/结果未知/歧义、F2 宿主不可定位三条 trace。它是宿主 test double 与映射期望，不是完整 Core aggregate JSON，也不是线上数据；ID 为测试符号，截图以宿主返回描述模拟，不虚构真实图片字节或 digest。

| Fixture | 核心输入 | 预期 capture / resolve | 重试断言 |
| --- | --- | --- | --- |
| N1 | 唯一 testId、按钮文本、顶层视口、成功截图 stub、允许的 route | element；WebRevision partial；文本/视觉 bounded；环境可读；初始范围内 exact，整体 capture 仍提示非完整网页 | 同 mutation 发两次，只有一个逻辑 annotation；历史 target/evidence 相同。 |
| F1 | DOM 正常、截图错误、用户接受 partial、网络断开、worker 重启、两个同名候选 | 可保存的正文/有界文本/环境；visual missing 需求；同步前后 gap 均可见；后续 ambiguous | 结果未知重发相同 payload；不得重拍替换；receipt 相同；定位不改 workflow。 |
| F2 | 无权 iframe 内目标或 closed shadow 内部目标，用户改选区域 | region + rect + 截图；无空 dom；历史区域没有可用 live element locator，当前 resolve unsupported；历史截图仍可读 | 权限未变不重试 DOM；改授权/模式后新 capture，保留原失败事实。 |

实现验收还必须覆盖：capture 中途切换 active tab、导航与 SPA route 变化；text 重复；虚拟列表未挂载；多行文字；高 DPR/zoom/pinch zoom；本机存储失败；限额错误；服务器成功但 receipt 丢失；worker 重启；旧 resolve 返回晚于新请求；隐私拒绝/遮罩；历史附件无权读取。当前交付仅通过文档/fixture 一致性检查，不把这些真实浏览器测试标为通过。

## 10. 具体公共契约缺口

| ID | 触发调用链与当前缺口 | 建议 owner 决策 / 最小要求 | 影响与 fixture |
| --- | --- | --- | --- |
| BR-001 | `profile → capture(host selection) → Client 写入`：旧同名 CaptureInput 跨阶段，正式 SDK 参数尚未发布 | 边界已由根 I-012 / D-006 决定，链接该决定；Sources 仍需落实唯一公开入口、partial/blocking 分支与取消语义，不重开已经决定的职责 | 所有来源 + Clients；N1/F1；本轮方法级示例完成，签名/编译验证待公开候选。 |
| BR-002 | 截图失败但正文可保存；当前候选 Evidence/Revision 仍在落实无内容分支和缺口约束 | 语义已由根 I-001 / D-001 决定：missing 没有假 content/digest，partial/unavailable Revision 有明确 gaps；本场景等待发布声明来绑定序列化。成功捕获后上传/读取失败不能改成捕获时 missing；附件恢复仍属 I-004/I-006 | N1 非完整 revision、F1 visual missing；语义已对齐，结构校验依赖 Core release。 |
| BR-003 | iframe/shadow 目标或 pinch zoom → flat dom/rect/Viewport 无足够 root-chain/visual viewport/transform 绑定 | Sources 统一 root 范围与截图坐标说明；先定义可交换 descriptor 或明确 unsupported；不要让每个场景私造 custom provider | Browser/Web SDK/Clients；F2；基础 N1 限定可校准顶层坐标，不受阻。 |
| BR-004 | `open → resolve → 人选候选`：ResolveRequest/OpenHandle 未定义；Resolution matches 缺稳定 candidate token 和多 selector 同一候选归组/受限范围约定 | Sources 与 Clients 定义 revision-scoped attempt/candidate identity、原因/覆盖范围、显式候选接受及 open mode/result/cleanup；导航成功和定位成功分开 | N1/F1；根 I-003；防止 UI 以数组下标接受过期候选。 |
| BR-005 | 同 mutation 离线重放 + 附件恢复：请求身份、semantic payload fingerprint、receipt、key retention/对账仍待公共层确认 | Clients/Storage/Product 统一重放/冲突与附件回执；Browser 仅持久化公共命令和 receipt，不发明专用远端队列协议 | F1；根 I-004/I-007；无界 exactly-once 不作承诺。 |
| BR-006 | Profile 支持 screenshot，但此 tab 被拒/策略禁用；sourceCapabilities 是字符串且无统一词汇，预算/权限原因难供 UI 预检 | Core 值 / Sources runtime 的边界已由 I-011 / D-005 决定；Sources 仍需发布 capability vocabulary、per-attempt availability/gap 及有效预算获取规则，不复制 SourceProfile | N1/F1/F2、Product UI；根 I-008。 |
| BR-007 | 脱敏 URL/route → Resource canonicalKey / open：URL query 既可能含私密值也可能区分业务资源 | Sources + Clients 明确规范化策略、资源绑定失败/人工选择和脱敏 provenance；不让浏览器自行按 pathname 合并不同资源 | N1 允许 panel，F1 URL 策略；无法稳定绑定时保留本机草稿而非错误归档。 |

这些是消费端问题与建议，未在本文件定稿公共字段。Sources 主控登记和协调后，本场景只替换引用与示例，不维护第二份类型系统。

## Gate C 实施路线

当前 Browser 规划已把以下路线落实为四个有限 Tasks/Meta，见 [实施规划](../../../../.docs/maintenance.md) 与 [规划任务](../.controller/next-stage-planning.md)。本节保留之前接受的路线背景；实际 callable 以 Sources 当前公开入口为准，当前规划不等于已分派生产实现。

本场景设计已完成，Gate B闭合；当前阶段先完成CLI/VSCode普通文本，Browser不要求同时生产上线。公共值以 [Sources共享设计](../../../../.docs/maintenance.md) 和 [实施计划](../../../../.docs/maintenance.md) 为准；此处只保留本地路线，不建待执行空任务。

| 后续切片 | 用户结果与验收 | 精确前置 |
| --- | --- | --- |
| 显式元素/文本预览 | 真实页面显式选择后保留原quote/可验证root/selectors；无Web SDK也能预览；页面更换/节点卸载不拼接旧观察 | SRC-C01便携入口与可跑的浏览器开发扩展环境；选定并记录浏览器版本/manifest/权限；不等Web SDK或写入服务 |
| 当前resolve/open | 同名对象显示完整两候选，用户选B后重验document/generation/revision；卸载则selection-expired，不自动转A | 实际DOM adapter及D-007绑定；BR-F1真实执行，不能以静态expected trace结案 |
| 截图与区域 | 真实捕获图像尺寸/root变换可复核；截图失败保留真实missing；不可达frame显式unsupported或由用户重选顶层region | 浏览器实际权限和截图入口、图像几何probe；不得仅以DPR推导或伪造空DOM |
| 提交与恢复 | 明确项目绑定、冻结许可内容、stage/提交/unknown恢复，worker生命周期变化后保留正确状态 | 可用Client及Product/Storage；实际持久host队列与worker重启证据，不新增业务存储 |

每片都有正常/失败fixture可复用（N1/F1/F2），但必须补真实宿主证据。可选Web SDK通过版本化descriptor桥接；未知版本走普通Browser路径，不把页面提供的身份当规范ID/权限。只采集许可字段/字节，脱敏先于摘要/上传；dispose清理观察器、overlay和临时句柄，不能清除项目历史或unknown附件。首片不承诺跨浏览器一致性，未实际验证的宿主明确不支持。
