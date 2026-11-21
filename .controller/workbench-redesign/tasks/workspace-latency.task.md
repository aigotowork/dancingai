---
schema: task
status: active
description: 复现并定位 6237 反馈列表与正文波动，按已测热点修复读链。
agents: [{"scope":"/home/long/.agentx","generation":"de88b405-d20d-486d-b330-867671858429","participant":{"canonical_name":"duluza","incarnation_bits":4745315418136068758}},{"scope":"/home/long/.agentx","generation":"de88b405-d20d-486d-b330-867671858429","participant":{"canonical_name":"vanode","incarnation_bits":4745315431431449571}}]
---

按[正式批次](../workspace-evolution.delivery.md)从 6237 相同样本取得直接 API 与浏览器分相基线：列表、详情、会话首次和后续读，区分开发启动/Vite、后台准入、目录/回复查询与材料解析/序列化。参考[已知现象](../../proposals/workbench-workspaces.md)。拥有读取性能涉及的 `packages/api/src/feedback-service` 与 `packages/feedback`，保留未提交的短 ID 和已有 handler 修补；若发现应用或 dev 热点，先通知 mezu 和反馈 owner 再协调修改。不要凭单次计时断言；不降级准入、原关联、取消、完整性及旧数据兼容；没有量化支撑不做大重构。修复后给同路径前后对比与必要定向测试。仅用既有 6237 跑 live 只读检查，不新启服务/代理、不污染现场数据、不手动重启监督器。

mezu 组合观察：原 `scripts/dev-server.mjs` 在监督构建期间 gate 所有 HTTP。诊断与前后复测应等待 `/tmp/dancingai-6237-workspace-preview.log` Ready 窗口并标明此干扰。Workbench 新文件导入失败通过给 Playground watcher 加根外目录监听修复。


## 2026-11-18 接续实现（vanode）

承接 duluza 已留源码，不新建规划。完整源码批次已完成并释放：`feedback-service/admission.ts`、`provider.ts`、`conversations.ts`。保留原 `CurrentDirectoryQuery.admit` 文件/SQLite 实现、pageAnchors 和 Native feedbackExport 并行改动。默认 listFeedback 在原目录观察中准入，不再逐条 queries.read；默认 listConversations 的 accepts 使用原生 CurrentRecord（包括 memberPreview），submit/reply 同一 accepts 路径也复用记录。详情只读一次主记录并以该观察准入，随后取 responses，逐条复用有效 Response 观察，但仍走真实 discussionRoot 验证原祖先；resources-only 不再查询无关 discussion。observed 入口检查完整地址相等和 checkCurrentRecord；取消在异步观察后及下一次调度前检查。没有跨请求/写入缓存。

定向验证矩阵：files/SQLite 临时真实 provider 上对比 list/conversations/detail 的 queries.read 调用数；合法/foreign/invalid/legacy existingRecords；精确嵌套地址；Response 原祖先与 thread 不一致；原覆盖/limit；取消及 stopAdmission 的迟到拒绝和后续调度。使用 source loader，不更新共享 dist、不启 listener、不写现场、不重启6237。本批集中执行已完成，结果见下。6237 前后实机计时及整页组合由 mezu 统一负责。


## 定向结果与交接（vanode，2026-11-18）

本贡献已完成并释放全部源码。整页组合与6237实机前后计时由 mezu 接续；Task completed 表示本次授权的源码/定向验证贡献完成，不代表整页验收或现场性能结论。

### 原读取减少的对照证据

用 `git show 0d43e868f115110422a0d61b9f110e50f979a271:packages/api/src/feedback-service/{provider,admission}.ts` 取原实现，在新临时目录加载，其他依赖均使用与 current 相同的当前源码。每种存储使用同一临时 owner 和同一批2条 Annotation、2个 Review（一个具名、一个从首成员生成 memberPreview），原实现/current 都通过 in-process provider 调用，无 HTTP listener。原 probe 保留 `/tmp/feedback-read-baseline-50l28ks7/probe.mjs`，数据在 finally 删除。计数包装 provider 调用的原生查询入口，不是文件系统/SQL statement 总数；不比较这批初始化/热身有差异的墙钟时间。

| 相同操作 | 原实现 | 当前实现 | files / SQLite |
| --- | --- | --- | --- |
| listFeedback，2条 | 额外 queries.read 2次 | 0次 | 一致，2条且 complete=true |
| 默认 listConversations，2个会话含1个 memberPreview | 额外 queries.read 3次 | 0次 | 一致，2条且 coverage.complete=true |
| 无回复 Annotation 详情 | queries.read 1次 + discussion 1次 | queries.read 1次 + responses 1次 | discussion 内原来会再次 read 主记录，现消除该重复 |
| readResources | queries.read 1次 + discussion 1次 + resources 1次 | queries.read 1次 + resources 1次 | 消除无关正文/回复查询 |

Response 准入沿原 discussionRoot 校验每个真实父节点与 thread，仍需祖先 reader；现在不再为已获得的 Response 观察单独重读一次。定向断言2层真实回复均返回，最深回复只剩其 ancestry callback 的1次 queries.read；foreign 父链与矛盾 thread 仍拒绝。没有跨请求或写入缓存，没有把摘要当有效正文。

### 集中验证

- `pnpm exec tsc -p packages/api/tsconfig.json --noEmit --pretty false`：通过。
- `pnpm exec tsc -p packages/feedback/tsconfig.json --noEmit --incremental false --pretty false`：通过；SQLite修正后再次执行通过。
- `node --experimental-transform-types --import ./packages/api/test/feedback-source-loader.mjs --test packages/api/test/feedback-read-reuse.test.mjs packages/feedback/test/unified-conversations.test.mjs`：23/23通过（新定向13项 + 原生10项）。
- 后补Portable真实链后仅执行新增范围：`node --experimental-transform-types --import ./packages/api/test/feedback-source-loader.mjs --test --test-name-pattern='portable submit' packages/api/test/feedback-read-reuse.test.mjs`：2/2通过。合计25个不同场景通过；最终新增文件有15项，未将未执行的合并命令冒记为新通过。
- `git diff --check` 对本次相关API/Feedback源码通过。

新增定向测试：`packages/api/test/feedback-read-reuse.test.mjs`。覆盖两存储默认列表/会话与memberPreview/详情计数、invalid/foreign server/foreign space/legacy existingRecords、精确collection内comments fragment、真实Response祖先和矛盾thread、source limit/过滤后的coverage、cancel/stopAdmission在途drain与停止后续discussion/resources/目录候选调度，以及Portable submit/append/reply/原附件字节和Response owner隔离/原请求lookup；后补链也直接保留读取pageAnchors。原生suite覆盖独立记录、回复、材料、旧长ID回执/短ID碰撞、不重放及撤权/rebind。

首次定向运行9/13通过：2项失败是夹具用undefined代替缺省metadata，1项是collection夹具用了annotations而原格式是comments；均仅修测试。另1项揭示原SQLite嵌套Response的问题：库存路径没有fingerprint，`bindings/sqlite/reading.ts` 无条件赋值 `target_fingerprint: undefined` 使Zod拒绝整个详情。现仅在实际观察有该字符串时赋值，既不虚构fingerprint，也不删除已有值；修复后原失败及Portable双回复链通过。该源码补丁已通知mezu并释放。

### 保留与限制

未覆盖/未宣称：6237实机耗时改善、整页浏览器组合、所有历史测试、所有并发外部编辑的原子快照。调用计数不等于磁盘读取次数；resources仍保留自己的owner/Resource读取，祖先准入仍使用原reader，文件responses仍走原索引。保留pageAnchors、Native feedbackExport、已有短ID及其他并行修改。测试只在自有临时files/SQLite上写入并自动清理；未新启服务、写现场、更新共享dist、构建生产资产、重启6237或改监督器。


## 稳定现场长尾接续（mezu #262004）

前一轮完成的是重复读取消除与定向验证，不能据此声称用户的慢列表已解决。mezu在无build gate的Ready窗口取得5轮：list 4315/4763/790/765/308ms，feedback 535/528/434/405/372ms，conversations 491/463/505/427/404ms，conversation 382/412/422/363/379ms（原记录 `/tmp/workbench-measure-final-6237.jsonl`）。原Task恢复active，继续查listDirectory冷读。

待区分：同一目录获取/实际carrier枚举解析是list热点，还是Annotation准入及schema验证，或当时并行负载/模块冷启动。先分别测量directory/admit/read/parse与返回投影，记录每次调用的schema、carrier数量/字节、同一进程轮次和并发负载；Review同目录对照。只读6237允许；不新listener/现场写/手动重启。源码写入需在一次最小批次集中完成并立即通知释放。


### #262004 / #262301 的分段结论（vanode）

本次没有修改任何产品源码。已经区分“Annotation特有耗时”和“共同首用/持续实际读取耗时”；原现场4315/4763ms两点没有请求内部trace，无法追溯每毫秒归属，不能声称慢列表已完全解决。Task保持active，剩余是mezu拥有的现场长尾闭环/依赖owner取舍；本次有界归因贡献完成。

**实际工作模型与来源**：`bindings/files/direct.ts#listDirectory` → `storage/files/reader.ts#listDirectory` 先枚举该逻辑目录的全部候选，逐个读、解析及保留诊断，之后才按schema筛选/limit；两schema共享这段工作。`reader-io.ts` 每次重新进行policy准入、root/父路径/leaf检查、bounded read、读前后stat/signature、fresh bytes fingerprint。直接摘要不查询索引。`recordAdmission` 对这批9条Annotation没有祖先I/O；其valid检查/summary仅几毫秒。Review会话列表还为9个Review及首memberPreview执行18次额外native exact read，因此其总carrier读取98份而Annotation是80份；API额外queries.read保持上一批的0次。

**真实数据与隔离条件**：仅从实际data root `/tmp/inspection-studio-live-20261116/data` 读取 `annotations`、`annotations/.icomments` 及其直接resources目录的md/yaml候选；复制到自有临时root，无listener、无业务写、无原目录写。80份候选共2,393,161bytes，其中主目录36份/2,376,797bytes，resources44份/16,364bytes；较大的候选主要是请求journal，仍按合同校验/保留诊断，不凭文件名跳读。source loader通过临时load hook对parse/expand/clone/validate/summary、ReaderInput.directory/admit/readStable以及openPathAccess分段。probe自己的provider/reader都在finally关闭；仪器和输出位于 `/tmp/feedback-list-segments-9bcrx61q`，没有写入仓库源码、共享dist或依赖安装。

| 条件/观察 | 分段证据（毫秒） | 结论边界 |
| --- | --- | --- |
| 新进程先list，现场候选副本 | first1250，后续353/434/367/347；first parse182.9、fresh readStable115.0、policy admit119.6，Annotation validate18次共3.6、clone0.3 | raw `segments.json`；冷首用有未细分开销，因此继续下钻，不能把全差值算作parse |
| 反序新进程先conversations | first1093，policyOpen508.4；随后list365，policyOpen0.4、parse122.9、readStable101.5、validate1.0 | raw `reverse.json`；首用罚时转到Review，反证“Annotation固有4秒准入” |
| 再下钻sourceScope | firstconversations1261，sourceScope528.4包含于policyOpen536.5；随后list416，sourceScope0.1 | raw `policy-probe.jsonl`；主要冷首用位于共享路径校验，不是Annotation正文clone |
| native lazy validator明细，期间宿主存在构建/索引争用 | firstlist2494：nativeCompile746.3（内protocolRegistry505.1），sourceScope748.1、policyOpen751.1；fresh readStable1088.9、parse290.6、validate3.9 | raw `nativecompile.json`；首次path validator确定有同步编译成本，fresh I/O区段也有延迟；下轮list509，nativeCompile不再发生、readStable125.5、parse138.2 |

上述分段是**包含关系，不可相加**：protocolRegistry ⊂ nativeCompile ⊂ sourceScope ⊂ policyOpen；directory含它自己的admit。每轮parse、readStable等序列用于归因，不是并发CPU总和。raw保留每个operation的events/cpuMs/返回条数/coverage，可复查。sourceScope来自依赖的 `dist/query/execution/admission.js`；它调用normalizePathSelection → validateResourcePath。实际声明在 `@icomment/xschema/dist/schema.js`：`validateResourcePath = lazyValidator('query.schema.yaml#/$defs/path')`；首次protocolRegistry会加载多个捆绑协议schema并建立Ajv registry，再编译所选path定义。不是WASM初始化，也不是文件扫描/缓存失效。后续同进程该编译器复用不可变声明，路径准入/bytes仍每次重新检查。

**6237当前只读复测**：在Ready后原样执行mezu脚本，原始 `/tmp/workbench-measure-vanode-confirm-6237.jsonl`。list1264/345/1098/371/307（median371），feedback4905/483/637/448/388（median483），conversations793/1827/476/405/411（median476），conversation412/816/460/386/362（median412），均200且items9、list输出7371bytes。此复测与临时反序probe有运行重叠，不能作为独占负载基准；现场后续又有Page/configuration构建，未在gate窗口追加请求。这批长尾转到feedback首轮，说明不是Annotation专属，但feedback首轮4905内部没有trace，不能凭其时序断言一定由索引/编译导致。原现场mezu五轮和本轮响应字节有小差异，也不假装完全相同进程/字节版本。

**负载证据及限度**：本次观察codebase-memory worker在同宿主多次约300–577%CPU，Page tsc/dev-build并行，24个逻辑CPU、loadavg约27/35/75。nativecompile那轮fresh readStable单文件最大140.2/124.8ms，低负载probe最大约5.1ms；这支持运行/文件系统等待抖动，但没有历史4315/4763那两个请求的CPU/FS调度trace，不能量化它们各自由哪个外部进程造成。没有停止/重启/更改这些进程。

**没有增加本地修复的理由**：
- Annotation valid检查18次约0.8–3.9ms、clone约0.2–0.5ms，无依据再削减准入或validity。
- 一次请求内的carrier bytes/parse已复用；跨请求重新解析80份候选约100–290ms是已测持续成本，同时按既有合同保留每候选语法/诊断/coverage。按schema前缀或journal文件名跳过解析会改变现有错误覆盖，不能作为此次最小修复。
- 曾仅在临时loader试验128个弱引用decode条目，后续parse变0、warm list216–232ms，但first仍1044ms。该实验没有进入源码，按mezu约束弃用；它既不解决首冷，也不应靠长寿命内容缓存掩盖变更。`candidate.json`仅为被排除方案的证据。
- 不把native validator的不可避免初始化偷偷挪到反馈首次渲染或以提前预读内容伪装修复。若要消除此固定首请求成本，合适owner是xschema依赖：让轻量path validator只加载所需原生声明/预编译不可变声明，再按同path schema反例校验；本项目不直接修改node_modules/vendor产物，不另造path正则或绕过原策略。

**剩余可证伪问题及owner**：原4秒两点具体由哪些阶段组成仍未被证明，mezu可在下一次自然Ready的新进程窗口先反序conversations再list；若4秒随首请求转移，继续由native依赖owner分离编译并抓同请求CPU/FS/GC；若仅list在已有path编译后仍4秒，则需给那个请求临时带分段，不把本轮热身结论外推。既有6237不重启，本次不为追逐历史慢点反复构建/加载或加新服务。整页与optimizer仍归mezu。

### 可复用最终验证命令

既有行为验证（前批已经按23+2执行通过，本次无产品源码修改，不为诊断重复跑）：

```sh
node --experimental-transform-types --import ./packages/api/test/feedback-source-loader.mjs --test packages/api/test/feedback-read-reuse.test.mjs packages/feedback/test/unified-conversations.test.mjs
```

分段probe先从明确原root**仅读复制**到自己拥有的新fixture，再在临时副本运行；第二次prepare只覆盖带probe-owned标识的自有输出。以下依次执行，避免并发探针互相影响；`CLEAN_FIXTURE=1`在finally删除本次自有数据副本，保留只有计数/时长/路径而无正文的结果和脚本：

```sh
python3 /tmp/feedback-list-segments-9bcrx61q/prepare-fixture.py /tmp/inspection-studio-live-20261116/data
COMPILE_PROBE=1 ROUNDS=2 CLEAN_FIXTURE=1 node --experimental-transform-types --import ./packages/api/test/feedback-source-loader.mjs --import /tmp/feedback-list-segments-9bcrx61q/instrument.mjs /tmp/feedback-list-segments-9bcrx61q/probe.mjs
python3 /tmp/feedback-list-segments-9bcrx61q/prepare-fixture.py /tmp/inspection-studio-live-20261116/data
REVERSE=1 ROUNDS=2 CLEAN_FIXTURE=1 node --experimental-transform-types --import ./packages/api/test/feedback-source-loader.mjs --import /tmp/feedback-list-segments-9bcrx61q/instrument.mjs /tmp/feedback-list-segments-9bcrx61q/probe.mjs
```

只有Ready、避开已知构建门和其他诊断probe时才复用mezu现有只读HTTP脚本：`node /tmp/workbench-measure-final-6237.mjs`；它不写业务。不得将本Task的源码减少计数或局部冷/热分段写成用户慢体验已完全解决。

## 详情冷读分段（mezu #262517 / #262561，vanode，2026-11-21）

mezu 的同样本原证据已确认 detail 主要等 responses：无索引首读 6463ms，其中 responses 6359ms；保留索引的新进程首读 3279ms，其中 responses 3181ms。主记录与材料均 20–27ms。现场 Ready / HTML 7.9ms 的 25643ms detail 原件是 `/tmp/workbench-measure-recovered-6237.jsonl`；没有该请求进程内 trace，不把 25.6 秒全部归给某阶段。

本轮未复测 HTTP 或重复主记录/回复/材料对照，只用 xschema 原生 `observeWork` 及临时 hook 拆开 `currentFileDefinitions → openQueryContext → queryView`，按调用关联维护、投影和查询阶段。初始探针发现原根新增 2 个候选；复核时按 mezu 原 manifest 只复制原有 80 份候选，每份 SHA-256 与原样本一致，共 2,393,161 bytes。两个新 Node 进程顺序查询同一自有 root、原地址、默认持久索引和 `verification: changes`；第二进程读取前一进程发布的索引，不做临时写入以外的任何改变。没有复制附件正文或 Context 目录，这与原探针相同，因此此次 scope 有已知缺口，两个结果均 0 replies、coverage=false。宿主 IO pressure full avg60 在复核前/后为 63.42%/52.99%，并且变动；这些是分段归因数据，不能作无负载测时、算缓存提速百分比或外推到 6237。

| 同一 80 份候选的两个分段 | 空索引 | 保留索引的新进程 |
| --- | ---: | ---: |
| responses 全程（只读逆向入口，未测 HTTP） | 8162 ms | 4011 ms |
| Feedback 声明负载 / Context open | 400 / 1089 ms | 227 / 618 ms |
| Context queryView | 4223 ms | 2386 ms |
| 其中：维护总时间 | 3719 ms | 1768 ms |
| 维护内：source.prepare / SQLite 投影事务阶段 | 2462 / 1230 ms | 1387 / 354 ms |
| source.prepare 内：发现 / 关系阶段 | 1287 / 783 ms | 336 / 596 ms |
| queryView 中结果读取阶段（含最终查询与证据） | 95 ms | 105 ms |

上表有包含关系，不能相加。responses 到三条顶层探针之外包含首次 access validator、动态导入、直接 owner 校验等，此轮没有再细分。首次发布读、解析 80 份文件；保留索引时两者均为 **0**，但仍实际检查 93 条关系；返回原生 `git_discovery_fallback: Full filesystem reconciliation: git-unavailable-or-unreadable.`，关系阶段仍有 44 次反向端点选入、44 次目标获取，结果发布到下一代。此次样本不包含附件目标，缺口实测；不能把关系重验次数外推到目标全部存在或具备受信 Git 变化前沿的根。Native profiles 同时记录源数据读取、复用、关系、发布和查询，支持“已有索引的慢点仍含验证和发布”，排除“主要是 SQL 递归选 0 行”及“重启后一定重读 YAML”。

源码与语义：

- `retained.ts` 默认进程/绑定首次视图请求 `current/changes`，即使存在持久发布；已接受视图以后才进常规维护窗口。显式 manual、force、pending、unknown、stale 是有意不同的情况。不能把默认改成无维护快照；索引存在无法证明进程停机期间没有独立写入或新增文件。
- `current-responses.view.yaml` 的 `target` 只选择关系图中的起始节点；回复可以由其它目录任意合规作者写入，且允许嵌入、嵌套与 Review 成员。双重保障见 `packages/api/test/local-feedback.test.mjs` 的跨目录回复，以及 `packages/feedback/test/current-refresh-composition.test.mjs` 的外部变更、已知写入、维护失败仍可读主记录。按原地址目录缩小 source selection 会丢跨目录逆向边；直接读到的 embeddedResponses 是有界局部观察，不能当作完整讨论或用来证明空结果。
- 响应视图依赖 `current-data/current-edges/current-endpoints`；`target-relations.ts` 把 7 种关系注册为一个 surface。即使 SQL 只消费 reply-to 和可选 Review member，现有 native demand 仍建立该 surface 及端点事实。它提供原范围来源、诊断/遗漏以及 exact hydration 与指纹检查。修改 surface 会改变原全范围质量/发布证据，不能把遗漏静默藏掉。
- 现有 staged 合同与 Workbench 接线可让主体先可用：`feedback-subject` 走 exact read/resources，`feedback-discussion` 独立走原逆向查询；现有老 `feedback` 保留完整合同。用 mezu 既有 staged 原件（subject 首读 210ms；discussion 同轮 6934ms）作为证据。主体先出现是交互缓解，不是把冷讨论性能冒记为改善。

建议保持现有 staged 读取和完整 discussion 观察，本轮没有可以在原覆盖合同内直接上线的 Feedback 本地小修，未修改产品源码。依赖 owner 若继续，应优先用真实非 Git 数据根、原跨目录/嵌套回复和变化矩阵，验证“无变更且端点缺席证明仍成立”可否在履行验证后复用原关系事实、少做重复发布；必须覆盖缺失目标创建、旧文件删改、ignore/权限变化、已有索引不适配与失败质量。另一候选是独立且有明确质量合同的 reply-only relation surface；它必须仍覆盖原作者范围，核对 reply-to、Review member、指纹与周期，并保留旧全景诊断入口，不应作为当前默认结果的静默替换。暂没有合格证据把两个候选的收益或正确性写为已实现。

原始可复核分段：`/tmp/workbench-context-phase-ISjUzb/{exact-new.json,exact-retained.json,exact-pressure-before.txt,exact-pressure-after.txt}`。输入副本及其索引已清理，保留源清单、脚本、无正文的计数/阶段记录。复用命令从仓库根执行；如现场内容变化，准备脚本会拒绝把新内容冒作同样本。

```sh
probe=/tmp/workbench-context-phase-ISjUzb
python3 "$probe/exact-fixture.py" /tmp/inspection-studio-live-20261116/data /tmp/workbench-detail-probe-yG2H2O/fixture.json
node --experimental-transform-types --import ./packages/api/test/feedback-source-loader.mjs --import "$probe/phase-hook.mjs" "$probe/exact.mjs" exact-new
node --experimental-transform-types --import ./packages/api/test/feedback-source-loader.mjs --import "$probe/phase-hook.mjs" "$probe/exact.mjs" exact-retained
```

本次分段与设计判断交付完成。原 Task 保持 active，由 mezu 决定现场体验验收与依赖改进是否继续；无源码变化，不重复上一轮行为验证。
