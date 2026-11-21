# Feedback application

The public contract caller is available through `@dancingai/feedback-contract` (`feedbackContract`, `FeedbackClient`, schemas), `@dancingai/feedback/provider` (`bindFeedbackContract` over borrowed authority), and `@dancingai/feedback/node` (`createFeedbackProvider(input, options?)` returning `{router, client, close}`). These reuse the common Service and selected files/SQLite owner. See the [contract usage and lifecycle](../contract/README.md) for named inputs, JSON byte arrays and native host admission/progress hooks. Independent history readers retain their own semantics.

`feedback.sharing.source` exposes the original source identity selected by that sharing implementation. Compose fixed-share response import with this value, its original reader and current writer; the source remains independent of the target workspace for SQLite. A readable fixed manifest never selects current write authority, and another source remains refused even when its record addresses match.

`@dancingai/feedback/importing` composes imports with explicit `placement`, reader, writer and byte ports. File hosts obtain `createFileImportPlacement(workspace)` from `/node`; the common import service never derives placement from a workspace. Existing owners already expose the correctly bound `feedback.importing` and `feedback.sharing` services.

The first watch profile is the read-only `observeCurrent` facade operation. It returns bounded current Annotation summaries and continuation/coverage/reset information; it does not create a history log, consumer cursor or status transition. Use the opaque continuation only with the same owner, effective scope and selection, and handle `reset` by starting a new round. Read a returned address with the ordinary Feedback operations before handing it to an Agent. `FeedbackContractBinding.observationOptions(context)` supplies host authority identity and per-address admission, while the transport `signal` is forwarded to the native finite read.

`FeedbackObservationInput`/`Result`, `FeedbackObservationOptions` and `FeedbackCurrentObserver` are public types from `/service` and `/node`; the wire schemas are exported by `@dancingai/feedback-contract/schemas`. [Observation cases](.docs/observation.md) link the real two-backend public-owner checks for integration. Defaults are 50 returned items, 200 examined candidates and 262144 JSON bytes; source work may acquire one look-ahead row and retains the original finite owner budgets. The normalized exact-status/prefix selection is limited to 8192 UTF-8 JSON bytes. Close aborts in-flight observation before the outer owner/provider drain; host admission must finish before that drain completes.

Bundlers read the string export `@dancingai/feedback/file-query/views.required.yaml` to locate owned file-query definitions and copy their sibling YAML closure. The model resource authority is `@icomment/core/model-schema/definitions.yaml`. These are data resources; do not derive their paths from a JavaScript factory entry.

`@dancingai/feedback` 提供同一套 Feedback Service，通过创建参数选择文件或 SQLite 存储。完整关系见[Service/storage 设计](../.docs/service-storage.md)。精确 API 归公开声明，业务合同不依赖具体 repository。

| Entry | 能力与寿命 |
| --- | --- |
| root、`/service` | 共同合同与借用式 Service；不打开 Node 资源 |
| `/node` | `createFeedback`，创建时选择 `storage.kind`，owner 管理接纳、排空和关闭 |
| `/database` | `composeDatabaseFeedback`，注入文档、有限查询与字节端口，可在 Worker 中使用 |
| `/reviews`、`/sharing`、`/sharing/responses` | 评审、固定分享及原固定答复导入 |
| `/decisions`、`/importing` | 处理/人工核对及外部资料批次导入 |
| `/inline` | 内嵌反馈解析、定位与编辑计划，宿主拥有原文和应用动作 |
| `/scope` | 原完整 Project/Actor 纯类型，不授予原写权限 |
| `/history-reading`、`/history-reading/node` | 原格式 provider、固定 Packet 和证据的有界只读能力 |
| `/intent-history`、`/intent-history/node` | 原计划、sidecar 与收据读取，不执行或重放 |

消费者使用上表中的规范入口；原 `/current` 及业务子路径、独立文件创建工厂均已删除。`/node` 统一创建文件或 SQLite owner；原 `/commands`、`/journal`、`/testing/*` 与 Project 工厂未公开。固定发行的原 Packet 读取协议保持原义，正常消费者不 import `.archive`。

## 选择存储与使用 Service

```js
import {createFeedback} from '@dancingai/feedback/node';
const feedback = await createFeedback({
  cwd: '/absolute/workspace', workspaceRoot: '/absolute/workspace',
  storage: {kind: 'sqlite', database: '/absolute/data/feedback.sqlite'},
  // 或 storage: {kind: 'files'}，文件配置见下文。
});
try {
  const result = await feedback.createAnnotation({directory: '.', draft: {
    content: '请补充示例。',
    metadata: {schema: 'feedback-annotation', target: {kind: 'file', ref: 'report.md'}, status: 'open'},
  }});
  if (result.ok) {
    const address = result.value.address;
    await feedback.createReply({to: address, content: '已补充。'});
    await feedback.service.setStatus(address, 'addressed');
    console.log(await feedback.records.read(address));
    console.log(feedback.handoff(address)); // 包含 storage、workspace 和完整地址
  }
} finally { await feedback.close(); }
```

共同 facade 包含记录读取、创建/编辑/回复/状态、Review 成员、查询、资料、导入、决定和 `sharing`。同一业务规则由 `src/services` 执行；`bindings/files` 与 `bindings/database` 提供查询、记录地址和放置策略。选择另一后端或数据库产生另一个实例，不自动复制数据。借用者不关闭底层资源，Node owner 的 `close()` 停止接纳并等待已接纳调用。

SQLite 默认继续在同一数据库保存字节。部署宿主可显式调用 `createFeedback(input, {bytes})`：新字节写入所注入的 [字节端口](../src/model/model/ports.ts)，仅在该端口报告 `not_found` 时回读原 BLOB。已有 BLOB 不搬迁，也不允许被新写覆盖。对同一数据库重新打开时应注入同一字节存储；备份应同时包含 SQLite 与外部字节目录。

Worker 通过 [数据库组装入口](../src/database.ts) 注入同一权威下的文档和字节端口，使用逻辑地址。省略物理 target 适配器时，文件目标保持未扫描。默认写入队列只覆盖当前 owner；同一权威的所有请求需要由宿主串行化完整写用例。单次文档 `observe` 的指纹不提供跨请求稳定的观察世代。

SQLite 使用真实 SQL 记录与 BLOB；地址是逻辑 key，如 `reviews/selected`，不是文件路径。`directory` 是记录命名空间，target 仍可指 workspace 中的文件/目录。数据库位置与源 workspace 相互独立；目标读取有限且拒绝越界，不扫描 YAML 来发现 SQL 记录。查询明确报告 `observation: 'database'`，`maxRecords` 限制查询所读记录数，缺口可见。文件 `format/placement/scan/query/configFile` 配置不能用于 SQLite（`configFile:false` 可明确不读文件配置）。未知、不兼容的已有数据库会被拒绝，不自动升级或覆盖。

附件的描述可指 `file`、`uri` 或 `blob`。`readResource` 的 bytes 结果携带实际 `file` 或 `key`，URI 只展示、不联网。固定分享也使用所选后端的字节存储。跨存储 handoff 必须保留 `storage` 身份；只传同名 record key 不足以找到同一资料。

同一进程中，同一个数据库的完整写用例共享串行队列；不同进程仍需单写约定。多步骤操作保留 partial/unknown，不能把一次 SQL 提交理解为整个异步用例的事务。`bind` 不隐式切换后端：文件配置可重绑并使旧 facade 失效；SQLite 只接受同实例、同 workspace 和同限制，改变这些条件须新建 owner。文件索引维护是扩展能力，SQLite 不产生伪造的索引证据。

### 有限的 Host 创建准入

`feedback.creationWithAdmission(admit)`在 files 与 SQLite 提供同一有限入口，返回原 `service.create` 和 `createAnnotation` 的函数类型与原写结果。公开类型 `CreationAdmission` / `FeedbackCreation` 位于 `/service`；精确声明归 [facade-contracts.ts](src/services/facade-contracts.ts)。普通创建仍保原行为。

```ts
const creation = feedback.creationWithAdmission(async ({kind, address}) => {
  await host.assertCreationAllowed({kind, address}); // Host 自己核当前授权和所需依据，拒绝时 throw
});
const result = await creation.createAnnotation(originalInput);
```

输入在调用时固定，完整原用例进入现有共享写队列。回调发生在队列内、原准备/Resource 描述读取之后、实际 writer 或 collection 调用之前；`create` 表示明确记录写入，`createAnnotation` 表示 collection 载体分配（address 尚不含最终 key）。显式 `create` 若传 Response，原根序号预留还有独立的 `reserveReply` 门槛。回调不可再等待同队列中的写调用，否则会死锁；它不取得底层资源或关闭权，也不向 Feedback 引入外部资料格式或必需依据政策。

回调拒绝返回 `out_of_scope` / `effect: 'none'`，只证明该步未调用原写端口。此前 Resource、序号预留等效果保留；原 writer 的 unknown 原样保留，抛出也经原 `writeAttempt` 表达 unknown，不重试或回滚。两个创建调用不是事务，回调不锁住外部文件编辑。新入口借原 owner 寿命：close 拒绝新调用并排空已接纳调用；文件 rebind 使旧句柄失效，并在异步回调前后核旧配置；原文件 change hint 仍由实际写者发出。

## Development and verification

使用 Node 24 与已准备的 Feedback npm 工作区。从仓库根运行 `npm run build --workspace @dancingai/feedback --prefix capabilities/feedback`；依赖顺序是 Core、Storage、Clients 后 Application。跨包 install/lock/copied dependencies 由实际 Task 指定 owner 协调。

`npm test` 运行共同 files/SQLite、文件/inline、reviews/sharing/decisions/importing、独立 history/intent 与公共边界测试，启用已有模块 mock 支持。`npm run test:types` 严格检查公开类型，不跳过 library declarations。历史读取使用已有闭合原字节 fixture，不运行旧 producer；[加载拒绝入口](test/public-boundary/deny-retired.mjs)可通过 Node `--import` 施加到整个测试进程及子进程。

构建显式选择当前和只读叶，并仅清理本包开发 dist 的旧写实现；不扫描 archive，不更新固定发行。本轮[公共退出交接](../../../products/.controller/inspection-feedback-experience/handoffs/feedback-public-retirement.md)区分类型/运行验证、真实消费者与历史验收。现行场景和效果细节见下文与 canonical source。

## 当前文件反馈

外部 native 批次导入见[当前批量导入合同](.docs/current-importing.md)：原 owner 的 `importing.preview/submit` 提供来源键去重、同资源新版本、原字节与完整批次确认；CLI输入使用公开 Capture native reader，不需 Project/Actor 初始化。

选择 `storage.kind: 'files'` 时，文件是反馈记录的权威。已知地址、显式引用、直属存放目录由 Storage 直接读取；未知位置、跨目录筛选和反向回复由 xschema 索引查询。[两层读取设计](.docs/current-file-reading.md)说明边界，[实施任务](.controller/current-file-reading/task.md)记录当前验证。精确声明见 [Node 工厂](src/composition/node.ts)、[生命周期](src/composition/contracts.ts)和[结果合同](src/services/contracts.ts)。

当前源码正在接合[查询摘要与索引优化](.controller/current-file-reading/query-optimization.md)。以下摘要 API 描述新源码合同；运行中的 examples/插件仍以[已采用证据](.controller/current-file-reading/adoption/README.md)为准，尚未采用新摘要协议。

```js
import {createFeedback} from '@dancingai/feedback/node';
const feedback = await createFeedback({
  storage: {kind: 'files'},
  cwd: '/absolute/workspace', workspaceRoot: '/absolute/workspace',
  query: {refresh: {intervalMs: 300000}, sourceCache: 'auto'},
});
try {
  const record = await feedback.records.read('docs/.icomments/comments.yaml#comments/c100');
  const local = await feedback.listDirectory({directory: 'docs'});
  const matches = await feedback.service.queries.summaries({kind: 'annotations', match: 'context', file: 'docs/report.md'});
  const replies = await feedback.service.queries.responses('docs/.icomments/comments.yaml#comments/c100');
  console.log(record, local, matches, replies);
} finally {
  await feedback.close();
}
```

文件绑定由统一 `createFeedback` 显式选择，构造和每次 `bind({...input, storage:{kind:'files'}})` 都携带所选存储。它们只解析配置，不枚举附近目录或建立索引。返回 owner 同时包含可用 facade 和生命周期；长驻宿主复用它，配置变化后 bind 新 facade，旧配置的 facade 拒绝继续读取。`readingScope` 是有效配置准入边界，实际直接读取位置见每次结果。

| 操作 | 执行与证据 |
| --- | --- |
| `records.read` / `service.queries.read` | 直接读规范文件或内嵌地址，核对显式正向关系；`direct.paths` 是本次读取位置，不含索引 receipt |
| `records.reviewMembers` / `service.queries.reviewMembers` | 按原 members 顺序直接读，保留重复、失效槽位 |
| `listDirectory({directory,schema?,limit?})` | 只枚举该目录及配置确定的直接存放位置、resources 描述目录；按存放归属/schema 过滤后 limit，返回摘要 |
| `listDirectory({recursive:true,...})` / `queries.summaries({kind:'records',schema?})` | xschema 条件查询并返回摘要；所有已知 schema 均可发现，不限命名约定 |
| `queries.summaries({kind:'annotations',match:'all'\|'project'\|'file'\|'context',file?})` | xschema 全范围或 target/祖先筛选，返回带目标检查状态的摘要 |
| `queries.summaries({kind:'annotations',match:'directory'\|'subtree',directory})` | 按明确目录 target 精确或含自身子树筛选后再 limit；独立于存放位置，`.` 为根，路径按段隔离；缺失/未扫描关系保留原证据，不推断完整性 |
| `queries.forFile` / `forProject` / `fileContext` | 显式完整正文查询；未知地址由索引提供，正文按索引指纹直接读取 |
| `queries.responses` | xschema 反向查询，命中正文按源指纹直接读；旧筛选不能拼接新正文 |
| `queries.discussion` | 正文与反向回复分别执行并返回。交互界面应分别调用 read/responses，避免等待回复才显示正文 |
| `materials` / Resource 描述与字节 | 仅沿显式地址直接读，不查找、不访问外部 URI |

`read` 可返回 `embeddedResponses`，仅包含同一载体中的回复。它不证明其他文件没有回复；界面可先显示这些内容，同时独立显示外部回复查询的等待、错误和完整性。合并按完整地址去重，不能用 c100/r1 短号去重。

列表统一返回 `CurrentRecordSummary`，旧 `listRecords` / 当前文件 `listAnnotations` 已从源码合同删除。摘要包含规范地址、观察指纹、schema/model、有限显示字段、声明的资源数量以及可选预览，不包含完整正文或任意 metadata。`model` 不是完整记录和关系的有效性证明；选择地址后调用 `records.read` 取得当前正文。索引中的 Markdown 没有正文预览时保持缺省，界面显示描述或地址；不为列表补读整篇正文，也不把缺省预览称为纯附件消息。完整正文用例继续单独使用直接读或显式 body query。

直接结果的 `coverage` 只描述有限读取位置，`direct.kind` 为 `direct`；不伪造 workspace 完整性、provenance 或 xschema generation。缺文件不触发搜索；ignore/include/exclude、symlink、权限、超大/变更载体都有明确诊断。每次操作复用一个有界载体缓存，结束即释放，后续直接读取重新观察文件。`valid` 正文、关系有效性和外部回复完整性分别表达。

索引结果保留 xschema coverage、inputQuality、observations、原 receipt/stale 和有限来源引用。已知变更可调用 `invalidate({kind:'paths',paths:[relativeCarrier]})`，未知变更用 unknown；`reconcile({selection?,paths?,verification?,expectedPublication?,query?})` 明确核对（verification 为 changes/filesystem/content）；query 使用公开 SQL 请求声明本次维护的依赖，省略 query 只观察来源，不能认证之前的关系或模型需求，未建立过索引返回 unobserved。保存成功或未知效果都会使实际载体失效，保存本身不建立索引，也不自动重放。

`query` 可配置 `index`、`sourceCache`、刷新窗口、Context `limits` 和独立的 `discovery` 工作预算。默认持久索引跨进程复用已接受的来源、SQL 和 Git 基线；自动节奏的新 owner 首次实际 view 用 current/changes 处理 commit 差异和脏文件，再查询已构建内容；复用 Git 基线不代表重新遍历全部文件。成功结果（包括 partial）完成首次核对，随后按窗口复用；相同配置 bind 不重置，重新配置后的新绑定重新核对。`query.index: 'memory'` 显式选择进程内索引；`query.index: {storage: 'persistent', changeDetection: 'filesystem'}` 选择全范围文件系统核对。关系 provider 声明稳定名称 `feedback-current-relations` 与 `currentRelationRevision`，不再设置 Context callbacksRevision。新源码固定使用 required-facts、query population、reference evidence、partition-payload-v1、bounded-nontext。领域记录与实际引用目标由 xschema 保留，首次或无法复用 Git 基线时的全范围发现仍由 xschema 执行；通用查询的完整库存语义不变。当前 Feedback 发现策略为最多 250000 条物理条目 / 256MiB 候选输入，依据[原仓库测量](.controller/current-file-reading/query-baseline/README.md)的 132518 个来源和约 126MB 输入设定，与保留记录/输出预算分开；[开启缓存的原仓库验收](.controller/current-file-reading/query-adoption/README.md)已通过，首次全范围发现约72.5秒、同代摘要约16毫秒；原源缺口仍明确为部分覆盖。

[跨进程持久索引验收](../../xschema/.controller/durable-query-index/README.md)记录新的源码消费者：原仓库重启首查3.48/2.58秒，无全根扫描和SQL行重建；同代摘要约25–33毫秒。首次建立持久库仍昂贵，原partial源缺口保留；运行宿主需采用新构建才能获得该行为。

文件 scan 的 include/exclude 固定为可信 Context boundary，ignore 固定为 policy；每次 view 调用提交独立 selection 与 consistency。关系 target 的目录只作为 SQL 条件，不能缩小原记录发现范围。

`query.refresh` 是 Feedback 自有的请求节奏，校验 intervalMs 为非负安全整数，再转换为每次调用的 consistency.maintenance；它不传入原生 ContextSpec。默认请求触发的刷新窗口为 300000ms，没有后台扫描定时器。窗口从实际范围发现/ignore检查成功发布时开始，即使结果保留缺项；完整性仍由原coverage表达。窗口内普通查询复用项目索引，缺项不会令每次浏览都重扫；到期请求或force再次检查，失败不续期，已知写后失效仍走原维护通道。见[索引复用方案](../../../apps/agents/.docs/designs/feedback-index-reuse.md)及其当前交付状态。显式 `query.refresh: undefined` 选择手动维护；`{intervalMs:0}` 每次源依赖请求核对。自动节奏首次成功后，普通请求用 indexed/prepare 与窗口 maxAgeMs；显式手动模式从首次调用起使用 indexed/prepare/none。首次核对失败仍由下一次实际 view 重试；已知/未知失效及 `{refresh:'force'}` 直接通过 current/changes 的同一次 view 调用维护并回答；直接重读始终读取当前文件，不等待索引刷新。`budgets` 为有限输入/输出资源约束；超限报告拒绝或部分结果，不回退附近范围，也不增加 Feedback 私有索引。

查询命中需要正文时，直接文件指纹必须匹配原索引。文件修改/删除后返回 unavailable，不能把旧 metadata 与新正文合并。`owner.readInputs(reference,{limit?,cursor?,maxBytes?})` 和 `exportInputs` 只读取原索引来源证据，不刷新、重开或授予新路径权限。引用为 xschema 颁发的 `EvidenceReference`（publication、bindingRevision、planId、id），输入页返回 `InputWitness`，不会补造完整内容指纹。读取时重新准入 binding/plan/authority；publication 替换、重建或回收后明确返回 `snapshot_expired`。本 owner 关闭或重新绑定后旧 facade 失效；兼容的原生 Context 在 publication 仍保留时可重新准入证据，引用本身不授予权限。Context 仍有同步 SQL/解析边界，具体并发实测见实施记录，不宣称硬实时或进程隔离。

查询可传 `onProgress` 接收规范 Context 尝试进度；直接文件读取没有索引进度。回调失败不改变结果，结算后停止发送。`close()` 停止接纳并排空已接纳操作后关闭索引；`terminateReads()` 在保留已接纳写入及其未知效果语义的前提下尽早结束查询。宿主仍拥有进程兜底退出。

创建与引用沿用 [Storage 配置/放置合同](../storage/src/files/contracts.ts)。`createAnnotation({directory,draft,format?,name?})` 将短文放入 c100 起的集合，独立 Markdown 不消耗集合编号；`createReply({to,content,...})` 保留真实 reply_to/thread 与原根序号。自动创建将已知引用保存成 carrier-relative，父/子 workspace 仍指向同一物理文件。显式 `service.create` 保留 authored 引用语义。

`paths.resolve(input,directory?)` 纯解析完整地址、c100/#c100 或目录前缀，使用配置确定的集合，不扫描、不猜同号。`paths.reference` 解析显式关系，`handoff` 提供原 workspace/address/directory 给 CLI recipe。`service.create/edit/setStatus/setMembers/remove` 保留原单文件效果，回复和状态修改分别报告。多个根的完整写用例在同一进程串行；其他进程仍需单写约定，unknown 不授权重试。

`materials(address,{limit?,maxChars?})` 直接跟随 target/resources/related/outputs/members，Resource 再跟随 location；URI 只展示，不联网。默认最多 50 项、普通文本 12000 字符，缺失、二进制或截断显式报告。它不采集现场、不执行记录中的命令。

附件通过 [CurrentFileResources](src/services/resource-contracts.ts) 共用。`importResource` 保存普通附件字节和描述；每文件默认 8MiB，名称/类型是声明。`resources(owner)` 保留描述槽位和缺失诊断；`describeResource` 返回原 file/uri/blob 定位；`readResource(address,{owner?,maxBytes?})` 直接读取并校验声明的 length/digest，未声明时验证位为 false。`attachResource` 去重关联，`detachResource` 只解除该处引用，不删除共享文件。空正文消息不能移除最后一个资源。自动创建检查已有描述；写入的原始多步效果与恢复规则不变。
