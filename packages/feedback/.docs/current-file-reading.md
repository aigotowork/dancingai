---
schema: document
description: 文件反馈读取改造：已知地址直接读，发现与反向查找交给 xschema。
---

# 文件反馈的直接读取与索引查询

2026-10-08：用户确定“两层读取”并授权推进。实现、摘要列表和按模型保留索引已统一采用到 examples、Browser、Page 与 VSCode 0.0.13，并通过真实宿主复验。精确 callable API 以公开声明为准。[当前Task](../.controller/current-file-reading/task.md)及[本轮采用记录](../.controller/current-file-reading/query-adoption/README.md)记录全根查询已接受、缓存复用及源缺口；[首轮采用](../.controller/current-file-reading/adoption/README.md)保留当时的预算失败范围。首次全根发现仍由xschema执行，已知文件和目录直读不等待它。

## 目标与边界

已知文件地址、记录成员地址、显式引用或配置能确定的存放目录，直接通过 Feedback Storage 读取。需要发现未知位置、按条件筛选全范围数据或反向查找关系时，向 xschema 查询。不能先尝试全仓查询、失败后再直读，也不能因精确路径不存在而自动搜索同名文件。

Feedback 负责领域语义、地址/引用解析、结果解释和组合；Storage 负责受控文件访问、载体编解码和直接目录读取；xschema 是唯一的查询索引拥有者，负责发现、查询规划、索引维护、变更核对和查询资源限制。Feedback 不建立第二份目录库存、关系索引、SQLite 表或后台扫描器。

承接现有 [F1–F12 场景](../../../../products/.controller/dancingai-file-feedback/scenarios.md)与 [C1/C2/C4/C7 合同](../../../../products/.docs/dancingai-file-feedback-contracts.md)。文件布局、原地址、carrier-relative 引用、c100/回复分配、未知写入不重放均保持原义；改造读取合同与执行路径，不迁移用户数据。

```mermaid
flowchart TD
  H[API / CLI / Editor / Browser / Workbench] --> A[Feedback 用例与读取组合]
  A -->|已知地址 / 显式引用 / 确定的存放目录| S[Feedback Storage 直接读取]
  A -->|未知位置 / 全范围筛选 / 反向关系| Q[xschema 公共查询上下文]
  Q --> I[xschema 拥有的索引与维护]
  Q -->|命中记录的地址与来源版本| A
  A -->|确需正文时按地址读取| S
  S --> F[原始文件]
  I -->|按需发现和维护| F
```

## 操作如何选路

| 用户操作 / 领域需求 | 执行路径 | 范围与结果 |
| --- | --- | --- |
| 打开 `a/.icomments/comments.yaml#comments/c100`，或已解析的 `c100` | 直接读取该载体，解码选定成员 | 没有 xschema 查询、目录递归或索引初始化；载体内成员共用一次读取 |
| 保存后的正文/状态回读 | 返回保存地址后直接读取 | 保存成功独立于索引更新，不能把索引尚未更新解释为保存失败 |
| 已知目录下的评论 | 读取选定目录及配置确定的存放位置 | 只枚举这些目录的直接成员及明确规定的 Resource 描述目录；不遍历业务子树 |
| Annotation.resources / Response.outputs / Resource.location.file | 解析载体相对引用，直接读描述/字节 | 不查询全仓验证一个已知引用；URI 只呈现，不自动抓取 |
| Review.members | 按已给出的成员地址直接读 | 保留原顺序、重复/失效槽位及各项诊断 |
| 回复的父记录、thread 根、正向 target | 沿显式引用直接读或检查存在性 | 有界深度、去重、循环诊断；不为验证一个目标加载全部关系 |
| 同一载体内的 replies | 复用载体读取 | 只证明载体内结果，不证明外部没有回复 |
| 完整讨论的外部回复、跨文件后代回复 | xschema 反向关系查询 | 根地址已知不等于回复地址已知；全部回复完成性来自索引查询 |
| “针对文件 X 的所有评论”、目录祖先适用评论 | xschema 按 target/祖先条件查询 | 原记录可能放在其他目录，不能以同目录读取替代 |
| 子树/工作区全部评论、按状态/作者等跨目录筛选 | xschema 条件查询 | 目录、schema、筛选、排序、limit 在查询执行层完成；正文只读命中项 |
| 引用我的对象、资源被谁使用 | xschema 反向关系查询 | 不新建 Feedback 私有反向索引 |

“找不到”在本设计中指**需求没有确定记录位置、需要发现**。已有明确路径却返回 missing/denied/invalid 时，保留该错误，不以全仓搜索兜底、不猜改名位置、不扩大权限。

## 直接读取层

### 复用已有 Storage

扩展 [FileFeedbackStore](../../storage/src/files/contracts.ts)，复用现有 [store](../../storage/src/files/store.ts)、[codec](../../storage/src/files/codec.ts)、成员解码、引用与字节读取。没有在 Application/API 中新增原始 `fs.readFile` 旁路或另一个 YAML/Markdown 解析器。

直接观察需要补齐：同一次载体读取产生文档、版本/摘要和解析诊断；大小/解析复杂度/结果限额；读取前后文件一致性检查；可读但领域校验失败时保留原正文。预算在读取和解析前/过程中执行，不能在构造巨大结果后才截断。超大集合是该载体的有界读取失败，不能转为全仓查询。

一个操作内按物理载体复用读取与解码：集合内十个成员只读取一次，不重复十次；操作结束释放，不维护第二套长期缓存。索引返回的来源版本与直接读取版本使用兼容的公共版本定义；不能自行生成一个不兼容摘要再当成 xschema fingerprint。

不同operation仍各自取得当前字节。Storage可在本次完整source与原fingerprint均相同时复用私有解码值，使用每workspace最后一项的弱引用，不强保活或延长reader/policy寿命；原路径、字节和逻辑槽位预算及独立结果不变，见[Storage合同](../../storage/.docs/current-files.md#有界直接读取)。该解码优化不改变索引版本或创建另一来源权威。

### 权限与可见性统一

直接读取不等于裸读。宿主 root/Origin/Document、有效 include/exclude、ignore 策略、禁止 symlink 越界和特殊文件等约束都必须保留；同地址不能因走不同路径而得到不同权限。

公共 `@icomment/xschema/access` 的 `openPathAccess` 精确检查单一路径，复用 xschema 已有 ignore/范围/路径规则；Storage 在读前通过借用回调调用。它只读取目标祖先所需的策略文件，不创建 SQL 查询或索引，也不在 Feedback 复制 ignore 引擎。

正向关系检查只读请求需要的闭包。检查目录目标只需受控 stat；资源 URI 不需要索引；跨文件引用逐项重新检查权限。全局循环/重复关系检查若需要逆向信息，作为独立查询结果，不阻塞正文直读。

### 目录直读的准确语义

使用 [配置与 placement](../../storage/src/files/contracts.ts)、[fileFeedbackDirectory](../../storage/src/files/paths.ts) 的唯一规则计算地址。实际默认名为 `.icomments`；用户自定义目录、前缀和 scope-directory 放置规则必须生效，不能硬编码只读一个默认文件。

对选定 D，读取 D 的直接元信息载体、配置确定且按存放归属属于 D 的评论位置，以及规范的 resources 描述位置。读取 `.icomments` 内的 YAML 集合和独立 Markdown；D 下任意合法已知-schema 文件也保留，不限命名前缀。先按实际归属与 schema 过滤，再应用业务 limit。解析错误、缺目录、不可读目录分别报告。

这是有限位置的目录读取，不是工作区递归 discovery。存放位置缺失可证明该位置为空；不能因此断言整个 workspace 无评论。`scope-directory` 下位于祖先的意见仍归其实际存放目录；它们对 D 的 target 适用性由独立 target 查询表达。

条目多时提供有界枚举与明确截断；不能把一个忙碌目录自动扩大成全仓查询。若未来配置允许无法有限推导的全树存放规则，该规则的列表需求应明确归入查询层，不能偷偷让直读递归。

## xschema 查询层

Feedback 注册领域 schema、逻辑记录投影、关系与命名查询，将目录/schema/target/状态等选择条件传给 xschema。移除 Callback 内 `reader.scan()` 后自行筛选的做法。需要的能力不在 xschema 公共合同中，就在 xschema 补齐；不能读取其私有表或维护另一套索引。

复用 [MaintainedQueryContext](../../../xschema/src/contexts/contracts.ts)，选择 required-facts；具体执行器由 xschema 负责。结果列表按需包含展示所需字段和精确来源地址，避免为一页命中项搬出全部源数据。缺少真实分页或过滤优化时在 xschema 补齐，不伪称已有能力、也不把 Feedback 的 slice 当成查询优化。

索引是可重建派生数据，文件仍是当前正文权威。有已接纳索引时直接查询；首次需要索引、索引失效和缺失依赖由 xschema 处理，提供独立进度、取消、预算和失败状态。直接读取不得创建索引，也不等待索引维护。

直接读取与索引维护不共用一个全局串行等待队列。xschema 的重查询必须有可让出执行权或独立执行资源的边界，确保建立/维护索引时宿主仍能响应直接读取；具体复用或补齐哪一执行能力归 xschema。验收通过实际并发请求证明，不能仅因 UI 发了两个 Promise 就声称互不阻塞。

写入后将实际变更载体提示给原 xschema owner；未知写入结果同样使相关观察失效，不能重复写。没有被创建过的查询 owner 只记录有界失效需求，不能因为保存评论就启动工作区发现。

外部修改由宿主文件通知提供提示、xschema 核对。通知不完整时保留 stale/unknown，并由 xschema 按声明的刷新策略核对；不能承诺在没有任何变更知识时永远不做发现。显式“刷新索引”与“重读当前文件”分开，不再每次 HTTP 读都 `refresh: force` 整个索引。

索引命中后需要直接读正文时，用命中版本验证：文件删除/变更/移出范围有明确状态，不能把新的正文与旧的筛选和关系结果拼成一个“当前一致”结果。对 UI 的全新精确 `read(address)` 则直接报告当前版本，不被旧索引版本限制。

## 对外合同与生命周期

一个 Node composition owner 内部拥有两种读取能力。`@dancingai/feedback/node` 的 `await createFeedback({...input, storage: {kind: 'files'}})` 创建文件 owner，返回 `close()`；每次 `owner.bind({...next, storage: {kind: 'files'}})` 同样显式选择存储。查询上下文延迟创建。一次性 CLI 在 finally 关闭，API/Editor 复用并在 host 退出时排空。纯直接读取不加载查询资源，没有可落回旧全量路径的兼容执行器。

facade 分组（精确方法与类型以公开 TypeScript 声明为准）：

| 分组 | 方法/用途 | 依赖 |
| --- | --- | --- |
| `records` | read、直属 listDirectory、按显式 members/references 读取 | Storage 直接观察 |
| 现有 Resource 能力 | describeResource、resources、readResource 等 | Storage；复用并统一准入/预算 |
| `queries` | listRecords/listAnnotations、forFile/forProject/fileContext、responses、子树查询 | xschema；保留的 `read` / `reviewMembers` 调用别名直接委托 Storage，不经过 SQL |
| discussion 组合 | 正文 direct + 正向资源 direct + 外部回复 query | 分别返回状态，UI 分别启动；不以一个 await 阻塞正文 |
| commands / 现有写服务 | 创建、回复、编辑、状态、附件效果 | 原 Storage 及写入恢复策略；变更提示给查询 owner |

直接结果包含地址、来源版本、valid/invalid/unavailable 与真实诊断；目录结果还包含读取位置、complete/truncated。它不伪造 xschema receipt/generation，不把全仓 coverage 填成已完成。查询结果保留 xschema 原 scope、来源、代次、stale 和完整性。

数据可读性、正向关系有效性、反向查询完整性分别表达。`record=valid` 不自动表示所有关系完整；外部回复查询失败不把正文变 unavailable，也不把已读到的内嵌回复叫作“全部回复”。合并时按规范完整地址去重、保留原序号/顺序，不能用 c100/r1 短号去重；缺索引时可显示本载体回复，并明确外部回复待查询。

API 需要同步调整协议/生成器、客户端与共享呈现类型，而非在 adapter 内伪造旧 coverage。保留高层 discussion 组合可供需要一次等待的 CLI 使用；Workbench/Browser/Page/Editor 的交互流分开读正文、资源和逆向关系。宿主借用同一 owner，关闭先停止接纳、排空写入，再取消/排空查询、关闭索引与文件资源；取消等待不等于写入失败。

## 用户场景与验收

| 场景 | 期望行为 | 关键验证 |
| --- | --- | --- |
| S1：在十万文件仓库中从 Chrome 保存评论，再打开 Workbench 原地址 | 正文/当前状态与附件可直接呈现；索引尚未就绪不阻塞 | 精确读取 query/openContext/递归枚举次数为 0；原正文与字节不变 |
| S2：打开选定目录意见 | 显示该目录归属的集合/独立记录，遵守自定义 placement | 没有无关业务子树访问；同目录任意合法 schema、空目录、坏文件与截断可辨别 |
| S3：意见有内嵌回复和远端目录回复 | 正文与内嵌回复先可读；索引查询补全外部回复，正确排序去重 | 查询失败不隐藏正文，不声称回复完整；跨根关系指向原文件 |
| S4：查询所有针对某源文件的意见/整个子树 | 由 xschema 返回对应范围的命中与完整性 | 没有 Feedback 私有发现；非标准位置记录不会丢失 |
| S5：CLI 手改文件后刷新 | 精确正文读到当前文件；反向查询核对索引状态 | 变更提示只更新受影响输入；提示丢失有明确 stale/核对，不报告虚假实时性 |
| S6：索引结果与文件之间发生修改/删除 | 命中来源和当前内容不混用 | 版本不匹配/缺失逐项报告，不偷偷改筛选含义 |
| S7：越界/ignore/symlink/超大载体/权限撤销 | 两层遵守同一准入，返回有限错误 | 不因失败扩大范围、不自动补查或重放原保存；服务继续可用 |

性能验收首先检查实际工作量，再测时间/RSS：精确读只读目标载体及明确请求的引用；同载体一次操作只读/解析一次；目录读不触达兄弟业务子树；索引已就绪且无变更的重复查询不重建、不重新遍历；单文件变更增量核对；全范围冷启动工作由 xschema 计量。使用原仓库、独立大目录和超大单文件三类数据，不把小夹具延时当成大仓库结论。不在本设计中编造固定毫秒承诺。

## 改造顺序与责任

1. **公开合同与权限接点**：Feedback Core/Application/Storage 拆分直接观察和查询结果；xschema 补齐缺失的单路径访问策略或索引查询能力。用 S1/S2/S3 确认合同可表达，发布精确声明再改消费方。
2. **完成直接层**：扩展 Storage 的有界、同版本载体读取和配置目录读取；正文、资源、成员、正向关系全部走直接层。覆盖错误/版本/权限和载体复用。
3. **统一查询层**：Feedback 仅声明领域查询，xschema 负责执行。替换 `query/discovery.ts` 和普通全量 view 路径；把 retained owner 的 listRecords/listDirectory/materials 绕回普通查询的分支一并清除。
4. **迁移所有当前消费者**：API local-feedback 及其 Web 客户端、CLI current-files、VSCode child、examples 的 features/Journey composition/public bundle。其他注入 CurrentFeedbackQueries 的调用方同步迁移结果合同，保留独立领域与原写入恢复语义。
5. **移除过渡实现并交付**：删除 API `reads.ts` 的“全范围超限 → nearby”回退；API 不再自己选查询引擎。删除旧工厂/裸查询生产入口和全量实现，更新 imports/导出/文档/生成协议，重建当前 examples 与插件并做真实用户链路验收。历史固定发行与数据不重写。

阶段完成以行为替换为准，不能仅更换工厂名。运行中的防崩溃措施在新路径被验证并采用时再退役，避免设计期间恢复旧故障。

## 实施定位与后续边界

| 模块 | 改造点 |
| --- | --- |
| Storage `src/files` | `openFileFeedbackReader` 提供有界、同载体一次读取/解码的 `observe` / `observeRecord` / 目录与字节读取；写入继续复用原 store |
| Application `src/services` / `src/bindings/files` | 共同 contracts 区分 direct/query；文件 file-composition 统一 owner，借用共同 resources/discussion；file-materials 使用文件直接层 |
| Application `src/bindings/files/query` | 保留领域 schema/关系/SQL 视图；删除旧 discovery 和 ordinary views；xschema 命中后的正文直读核对来源版本并受聚合结果预算约束 |
| xschema 公共能力 | maintained Context 拥有查询索引；access 提供单路径准入。默认全仓容量、摘要投影和持久 Context 索引复用不因本次直读改造自动成立 |
| API `src/local-feedback` | 复用 owner；known-path read/materials/资源不先 SQL；删除 nearby fallback；独立 responses wire 与请求等待 |
| CLI / Editor / Web hosts | 已迁移并关闭原 owner；正文与索引刷新分开；外部回复失败不隐藏正文 |

直接 reader 与原 `openFileFeedbackStore` 分别拥有读取和写入职责；没有把写入 store 当作缺乏读取预算/ignore 准入的旁路。maintained Context 是索引查询基础；不把格式观察缓存等同于已接纳 Context SQL 索引的跨进程复用，也不把有限夹具结果视为全仓性能。后续列表应返回显式摘要，不把截断正文冒充完整 CurrentRead；相关索引能力继续由 xschema 补齐，不改变两层目标。

实施记录以本设计与场景作为依据；原 OOM 与止血验证保留在 [API 工作记录](../../../../apps/api/.sketches/local-feedback-read-limits/README.md)，只说明故障和过渡措施，不作为目标架构的约束。

## 多候选完整读取的成本诊断

public list200 的实际接续归 [Feedback 原 Task](../../../../products/.controller/inspection-integration/implementation/feedback-observation.md#public-list200原生读取成本接续)与 [API 原 Task](../../../../products/.controller/inspection-integration/implementation/service-binding.md#1280-后续public-list200-的工作量与等义分段诊断)。API 从目录摘要取得候选后，仍须调用公开 `feedback.service.queries.read(address)`，读取 valid 完整记录再检查当前 `feedbackService` marker。有限摘要不提供该归属证明，目录、prefix、summary fingerprint也不替代它。

files 的 [`retained.ts`](../src/bindings/files/retained.ts) 为每次exact操作建立独立 [`withDirectReader`](../src/bindings/files/direct.ts)。每个reader首次carrier观察在 Storage 中执行当前输入读取、解析及逻辑记录展开；完整read另有Core校验、正向关系与同carrier回复处理。其成本不由单条返回body大小决定。SQLite仍采用独立的原生 `SqliteQueryRead`，不因此伪造文件载体或获得共享快照。

原Storage reader在一次operation内复用首次carrier bytes/parse，每个访问重新检查路径；policy owner也固定该operation首次ignore观察。因此，直接让多个候选长期借用原reader，会把后续marker/正文/ignore编辑隐藏在旧观察后面。优化必须保留下一次读取的当前性、逐项拒绝、namespace、外部变化和原reader drain，不能仅通过延长原reader寿命减少调用。

### 显式集成仪器

[`test/read-work/register.mjs`](../test/read-work/register.mjs) 是独立Node诊断进程的显式preload，必须先于应用模块加载。它用 `node:module.registerHooks` 先按实际importer解析公开依赖，再对**同一解析URL**的原导出做代理；既有私有路径、依赖版本和输出不改。只观察ESM public named import，YAML default原值透传；CommonJS require保持原样且不计量。原Storage codec实际使用named parseDocument/visit。仪器自身没有原文件读取、来源缓存、第二parser、生产导出或业务算法变化，不要求产品build/manifest/生成变化。唯一诊断已由fila执行并记录在原Task，下面保留的是原配方，不能据此再跑一轮。

[`observer.mjs`](../test/read-work/observer.mjs) 的 `readWork` 提供 `begin({maxEvents?})`、`snapshot()`、`whenDrained()`、`end()`。preload显式开启一次观察；binding/owner准备就绪、没有在途native工作时再begin，排除setup。阶段为：

| 阶段 | 真实边界与解释 |
| --- | --- |
| `policy.open/check/close` | 原 `@icomment/xschema/access` 的policy建立、当前路径检查和关闭 |
| `reader.open/observeRecord/observe/inspect/listDirectory/read/readText/readBytes/close` | 原 `@icomment/storage/files` 的公开工厂/方法；observeRecord包括输入读取、首次解析/展开与选中值投影；observe包括完整carrier投影 |
| `yaml.parseDocument` / `yaml.visit` | 原 `yaml` AST解析/显式visitor函数；原AST对象、visitor属性、receiver/参数/返回/错误保持。未独立计量toJS、jsonValue、readerRecords或物理I/O |

每项有相对单调起止、父阶段ID和reader/policy owner编号。summary统计调用、正常返回、throw/reject、在途和总/最大inclusive时长，原结果envelope的失败/准入拒绝另计；reader.observe/listDirectory的returnedRecords仅计其返回引用数量，不是解析数或distinct。默认最多8192个event，上限65536；溢出明确报告droppedEvents，阶段聚合继续。没有地址、源文本、正文、凭据或错误消息的保留。诊断begin/end在未排空时拒绝重置；它不调用close/abort，不代替原owner的停接纳和排空。

父子inclusive时长不能相加。先按父ID分析同一次observeRecord内部的policy和AST解析，再看observe/inspect/close；未被这些边界解释的区间仍为未知，包括toJS、JSON安全转换、逻辑展开、Core检查、Application循环和调度。原导入钩子/代理也会增加诊断开销，不能把这一轮当成无仪器性能验收或精确CPU归因。

### 已完成的唯一判别输入

主控 `meha` #1509已允许至多一次带该内层仪器的原207条、同server/space/actor、原list200/15s观测。本轮选择原1445已接受的fullAPI图，**不叠入1482取消修正**，以保留其原读取覆盖；不回滚当前源码、改生成物或重新build旧候选。1482取消批在独立候选按自己的必要构建/两例接受，不被本诊断阻塞。不另跑此前建议的3个native样本，也不追加第二次list或阶段探针。

显式preload该register后，复用原公开owner、真实HTTP Client和外层list-work仪器；在setup后且无其他请求时begin，只发一次原public list200。client按原15s自然返回/超时，立即保存内外snapshot；随后按原binding停接纳/排空/关闭，再保存settled。必须实际记录native读取覆盖，不能预填200或把client超时当排空。若原已接受候选不能直接复用，先交回该准确准备阻塞，不临时换取消版或自行准备新的图。

示意消费，`originalClient`、`outerMeasurement`和原生命周期操作均由原隔离consumer持有，仪器模块来自该候选；不将本例变成产品入口：

```js
import {readWork} from './path-to-candidate/application/test/read-work/observer.mjs';

readWork.begin();
outerMeasurement.begin();
let clientOutcome;
try {
  const value = await originalClient.listFeedback({spaceId: 'review', filter: {limit: 200}});
  clientOutcome = {state: 'returned', items: value.items.length, complete: value.complete};
} catch (error) {
  clientOutcome = {state: 'error', name: error.name};
}
const immediate = {outer: outerMeasurement.snapshot(), inner: readWork.snapshot()};
// Perform the original binding stop/drain/close here; instrumentation never owns it.
await outerMeasurement.whenDrained();
await readWork.whenDrained();
const settled = {outer: outerMeasurement.snapshot(), inner: readWork.end()};
```

该输入是一次有限内部因果诊断，不是性能接受；仪器增加开销，不能据它声称修复。`fila` #1570实测的429个AST解析按parent/owner分开：200个reader的observeRecord下201次/25378.235ms（其中200次>50ms），目录下220次/344.298ms，policy.open下8次/175.474ms，policy.check下没有AST解析子段。policy.open的解析不能归给Storage carrier或直接叫作ignore文件解析；不将子段与父read相加，不称完整decode或物理I/O。已足以进入Storage原生carrier重复解码修正，不再追加诊断。

### 相同当前字节的解码复用

主控已释放Storage files内部同保证写域；修正在原 [`reader.ts`](../../storage/src/files/reader.ts)，不加公共API或改变Application `queries.read`：独立reader先完成原admit、稳定no-follow输入、字节预算和UTF-8；同workspace的最后一个私有carrier弱项只有在file、完整source与本次fingerprint均相等时可复用。`maxRecords`按该operation全部逻辑槽位（包括坏槽位）重新计费；结果继续clone。当前marker编辑、拒绝、删除、symlink或读取中变化都不能用旧弱项回退，writer解析不共享它。关闭仍排空并释放reader的强引用，弱项可被GC回收，未命中按原路径解析；没有额外保活、第二数据权威或命中承诺。

真实文件案例追加于原 [`current-reader-observation.test.mjs`](../../storage/test/current-reader-observation.test.mjs)，新前缀为 `fresh reader decode reuse:`：独立operation真实重读与结果/close隔离、同长度外部marker变化、本次admit/bytes/坏槽位预算、替换/symlink/文件拒绝、跨workspace/载体namespace。为稳定解码计数，案例保留一个独立anchor reader的强引用；其他reader仍各自真实读取，不能把这个计数条件当作GC或生产命中承诺。

该修正已取得集中构建、新5例和受影响files准入撤权案例通过，以及原207条/同authority/list200/原15s的真实成功接受；证据与领域完成边界见[原Task](../../../../products/.controller/inspection-integration/implementation/feedback-observation.md#1622-领域接受与完成)。这是一轮特定消费者接受，不保证弱项保留、交替carrier命中率或p95，不与旧带仪器诊断计算无条件倍率。UI8页、coverage呈现和空筛保主体继续由原UI责任接受，领域完成不替代它。
