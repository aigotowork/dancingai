---
schema: document
description: 当前 YAML/Markdown 文件的工作区配置、公共路径函数与单写 CRUD 使用说明。
---

# 当前文件存取

`@icomment/storage/files` 将 YAML/Markdown 文件绑定到 [Core/model reader/writer](../../core/src/model/ports.ts)。路径就是记录 ID；外部修改在下次读取时生效，改名产生新 ID。这里没有历史版本、receipt、后台监听或数据库初始化。CLI/Editor 应消费 Application 的 `@dancingai/feedback/node` 统一装配并显式选择 `storage.kind: 'files'`；需要直接组合端口的 Node 宿主可使用以下入口。消费者使用上述规范入口。

```ts
import {
  resolveFileFeedbackWorkspace, openFileFeedbackStore,
  fileFeedbackAddress, fileFeedbackSiblingAddress, fileFeedbackPath,
} from '@icomment/storage/files';

const workspace = await resolveFileFeedbackWorkspace({
  cwd: '/absolute/project', workspaceRoot: '/absolute/project',
});
const store = openFileFeedbackStore(workspace);
const address = fileFeedbackAddress(workspace, {directory: 'research', name: 'conclusion'});
const result = await store.create({
  address,
  metadata: {schema: 'feedback-annotation', target: {kind: 'file', ref: '../report.md'}, status: 'open'},
  content: '请补充失败样本。\n',
});
if (!result.ok) throw new Error(result.error.message);
await store.update(address, {metadata: {set: {status: 'addressed'}}});
const current = await store.read(address);
const replyAddress = fileFeedbackSiblingAddress(workspace, {sibling: address, name: 'reply'});
const sourceAddress = fileFeedbackPath(workspace, '/absolute/project/research/report.md');
```

公开类型与签名以 [contracts.ts](../src/files/contracts.ts) 和 [index.ts](../src/files/index.ts) 为准。Store 的 `read/create/update/remove/createAnnotation` 返回 Core 的普通结果；配置与纯路径错误抛 `FileFeedbackError`，可读其 code/path。Store 每次 I/O 关闭自己的句柄，没有 `close()`；同进程同物理载体写入串行（包含不同 Store 和嵌套 workspace），宿主在退出前 await 自己已经开始的操作。跨进程仍遵守单写约定。下文的直接读取 Reader 另有操作级缓存与 `close()`。

## 有界直接读取

`openFileFeedbackReader(workspace, options)` 提供[两层读取设计](../../application/.docs/current-file-reading.md)中的 Storage 层；公开签名见 [reader-contracts.ts](../src/files/reader-contracts.ts)。Application 每次读取用例创建一个 Reader，传入正 safe integer 的 `maxFileBytes`、`maxTotalBytes`、`maxDirectoryEntries`、`maxRecords`，以及异步 `admit(path)`。后者返回 Core `CurrentResult<unknown>`：成功仅表示该路径获准，拒绝保留原 failure/diagnostics。Application 将 xschema 的公开 exact-path policy 转成此回调并保留其原始 policy evidence；Storage 不依赖 xschema，也不复制 ignore 或 scope 引擎。

```ts
const reader = openFileFeedbackReader(workspace, {
  maxFileBytes: 1024 * 1024, maxTotalBytes: 4 * 1024 * 1024,
  maxDirectoryEntries: 2000, maxRecords: 2000,
  admit: applicationAdmit, // 宿主组合的当前 scope/ignore 精确路径准入
});
try {
  const current = await reader.observe('research/.icomments/comments.yaml#comments/c100');
  const local = await reader.listDirectory('research', {schemas: ['feedback-annotation'], limit: 100});
  const target = await reader.inspect('research/report.md');
} finally {
  await reader.close();
}
```

`observe(address)` 一次返回选定 `document`、原载体 `carrierDocument`/`source`、完整载体 bytes 的 `sha256:` + 小写 SHA-256 `fingerprint`、所有可解码的逻辑 `records` 和坏成员诊断。该表示与 xschema resource fingerprint 相同，不是查询代次。集合容器本身不在 records；未知 schema 仍可直接读到 document。字段校验失败的可读正文保留，由 Core/Application 校验；坏 YAML、非字符串正文等解析失败保留明确错误，不自动查询其他地址。`read` 返回同一个普通 CurrentDocument 端口，`readText`/`readBytes` 为材料直接读取原文本/字节，`inspect` 区分 file/directory/missing；这几种操作都不枚举目录。

Reader 对同一载体只执行一次内容读取和解析，并复用到同操作的成员、文本及字节请求；返回的对象/字节不允许调用者改变缓存。缓存命中仍调用准入。新 Reader 才观察外部后续修改，不能长期保存 Reader 当作当前状态服务。每次访问关闭文件句柄；`close` 停止新请求，排空已接纳请求，释放缓存，不关闭借入的准入策略。

独立 Reader 之间可机会性复用**相同当前字节的私有解码值**：每个workspace对象最多保留最后一个载体的弱引用，不强保活、持久化或持有reader/policy/文件句柄。每个新Reader仍先执行原当前准入与no-follow稳定读、文件/总字节预算及严格UTF-8检查；只有规范file、完整source文本和本次稳定读取的原fingerprint全部相等时，才省掉重复YAML/逻辑记录解码。每个operation仍按全部逻辑槽位（包括坏槽位）重新计入自己的maxRecords，返回值继续复制。外部编辑、拒绝、超限、删除或读取中变化不会沿弱项回退；写入解析不共享该值。关闭释放operation强引用，GC可随时回收弱项，下一次未命中仍按原路径完整解析；不承诺缓存命中，也不延长原Reader寿命。源码见 [reader.ts](../src/files/reader.ts)，因果与接受边界归[原Task](../../../../products/.controller/inspection-integration/implementation/feedback-observation.md#1570-实测因果与最窄修正先记录后实施)。

该复用的构建、真实文件边界与特定公开消费者接受见[领域接受记录](../../../../products/.controller/inspection-integration/implementation/feedback-observation.md#1622-领域接受与完成)。GC或交替carrier可导致未命中，完整重解码仍是合法路径；该优化没有任意规模、p95时延或无条件加速倍率的保证。

批量成员正文使用 `observeRecord(address)`，仅复制选定 document、carrier、fingerprint 及有关 diagnostics；`read()` 也走该路径。诊断按载体根、选定成员及其祖先/后代取出，操作内一次构造地址索引，避免每个成员遍历和复制整载体的 sibling 诊断。需要载体所有逻辑记录或完整诊断时才调用 `observe`。两者共用一次内容读取和解析，但每次调用都重新借用当前路径准入；`observeRecord` 不返回 source/carrierDocument/records。

读取使用 no-follow/nonblocking open，分配前检查实际 stat 大小与剩余总字节预算，随后比较路径/handle 的 device/inode/mode/size/纳秒时间及实际长度。超限给出 `resource_too_large` / `input_budget_exceeded`，变化给出 `changed_resource`，不解析部分内容也不自动重试。`maxRecords` 限制整个操作展开的逻辑槽位；过大集合整体失败为 `record_budget_exceeded`，不伪装成完整集合。解析沿用原 codec 的严格 UTF-8、JSON-safe YAML、100 层数据深度与 alias 数量限制，不改变写入解析规则。

`listDirectory(D)` 只枚举 D、配置 locations 确定的直属 placement 目录及其 `resources` 描述目录。使用 `fileFeedbackDirectory` 判断实际归属；scope-directory 的祖先记录不因 target 适用于 D 而成为 D 的直属记录。D 直属任意已知 schema 载体可读，名称前缀只决定未知/坏文件候选诊断。归属与 schema 过滤后，按完整逻辑地址排序，再应用业务 `limit`。无业务子树/兄弟目录遍历，无工作区索引。

返回值保留每个尝试位置的 complete/missing/unavailable/truncated、版本化 records、diagnostics 和整体 complete/truncated。枚举预算覆盖所有目录条目，达到预算的部分清单仍排序，但不保证是整个目录排序后的前缀；调用者必须保留截断状态。缺目录只表示该位置为空；策略拒绝、不可读、超大/变化载体均不证明没有记录。总字节与逻辑条目限制独立于业务 limit，不能靠先取少量业务结果绕过完整性说明。

独立验证：`node --experimental-test-module-mocks --test capabilities/feedback/storage/test/current-reader*.test.mjs`。真实临时文件覆盖 S1/S2/S3/S6/S7 的载体复用、版本摘要、原正文、有限目录与 placement、filter-before-limit、坏成员、资源/二进制、预算、权限回调与 close；受控 I/O 故障验证替换途中拒绝、文件权限错误及超大源在读取/解析前拒绝。它不替代 Application 索引并发或真实 Chrome 的产品验收。

2026-10-08 Storage 交接（fera）：`npm run build --workspace @icomment/storage --prefix capabilities/feedback` 与 `npm run test:types --workspace @icomment/storage --prefix capabilities/feedback` 通过；上述两份 reader 测试连同 `current-files.test.mjs`、`current-configuration.test.mjs`、`current-allocation*.test.mjs` 使用 module mocks 开关执行，30/30 通过。精确并发成员/材料读取实际计数为一个文件 open、一次 YAML parse、零目录枚举；替换文件和权限故障保留独立错误。未修改 Core/原写入实现，未执行 daily restart。

同日按 Application 批量读取反馈增加 `observeRecord`：200 成员 hydration 的 `structuredClone` 实际输入合计小于每成员 1000 bytes，且一个 open/parse、零枚举、每次调用一次准入；缓存后拒绝仍生效，诊断保留成员层级但不复制无关 sibling。更新后 build、test:types 与 11/11 reader 专项测试通过；Application 的集合读取回归由其拥有者独立运行。

## 工作区和配置

库不读取 argv、环境变量或 process.cwd，宿主明确传入绝对 cwd。存在 workspaceRoot 时只读取该根的 `.icomment.yaml`；无显式根时，显式 configFile 的父目录为根，否则从 cwd 查找最近一份 `.icomment.yaml`，找不到就使用 cwd。`configFile:false` 禁止查配置；不按 Git 自动扩大根，不合并多份配置、不创建配置或数据目录。每次重新 resolver 才会看到配置的外部修改。

根会 realpath，必要时保留 `rootAlias` 供纯路径函数识别宿主原拼写（例如 macOS 的 `/var` 与 `/private/var`）。这是当前路径转换信息，不是记录身份。配置必须是根内普通文件，读取失败或格式错误不会回退到空配置。

完整可选配置示例：

```yaml
schema: icomment-workspace
placement: {base: target-directory, directory: .icomments, filename_prefix: "", format: markdown}
rules:
  - scope: ./research
    placement: {base: scope-directory, directory: .icomments}
scan: {include: [./], exclude: [], ignore: standard}
discovery:
  locations: [{directory: .reviews, filename_prefix: ""}]
```

缺省 placement 为 target-directory / `.icomments` / 空前缀 / auto，markdown_threshold 默认 500。先应用全局配置，再选择目录最深匹配 rule，最后应用 runtime placement 覆盖；rule 只继承全局配置，不继承其他 rule。相同规范 scope 重复声明是错误。scope 按路径段匹配，research 不匹配 research-old。

配置内 scope/scan 路径相对配置目录；返回值统一为工作区根相对路径。runtime scan 使用根相对路径，整个对象覆盖配置 scan；include/exclude 数组替换，ignore 缺省 standard。无 scan 配置时范围为整个根，ignore=standard。实际 `.gitignore`/`.xschemaignore` 等解释由 xschema 拥有，直接 Reader 借入 Application 提供的同一策略准入；Storage 不另做扫描或解释 ignore。placement 不限制读写地址，也不替代 target 或 scan。

## 放置与发现

`fileFeedbackAddress` 的 directory 是宿主选定的根相对放置锚点。文件意见通常取目标父目录，目录意见取目标目录；Review/Resource/Response 由宿主明确选择，不从未解析引用猜目录。name 是单段文件名主体，函数添加前缀与载体后缀；它不占名、不检查存在。同名 create 返回 already_exists。

| 布局 | placement | research/papers 锚点产生的地址 |
| --- | --- | --- |
| 就近目录 | 默认 | `research/papers/.icomments/note.md` |
| 子树集中 | research rule 的 base=scope-directory | `research/.icomments/note.md` |
| 隐藏文件 | directory=`.`、filename_prefix=`.icomment-` | `research/papers/.icomment-note.md` |

directory 可为 `reviews/feedback` 等根内相对目录，不能上跳。directory=`.` 时要求非空点号前缀。`fileFeedbackSiblingAddress` 则直接使用 sibling 的实际父目录、匹配前缀和原载体后缀，避免 `.icomments/.icomments`；显式 format 可改为 `.md` 或 `.yaml`。新建支持 auto/markdown/yaml；读取与更新也支持 `.markdown`/`.yml`。

**已知四种 schema 在 scan 范围任意位置都可被查询发现。** `isFileFeedbackCandidate` 只帮助判断坏 YAML/无有效 schema 的文件是否值得作为反馈错误报告。默认候选包含各层 `.icomments` 中直接文件和 `.icomment-` 隐藏文件，再包含配置 placement 与 discovery.locations；配置变更不会迁移旧文件。合法 `reviews/round.md` 不因不匹配候选命名而消失。

## 配置编辑入口

原生设置宿主使用同一公开子路径的 `readFileFeedbackConfiguration(root)`、`previewFileFeedbackConfiguration(root, change, sample)` 和 `updateFileFeedbackConfiguration(root, change)`。精确值类型由 [configuration-contracts.ts](../src/files/configuration-contracts.ts) 定义。这组有限操作只管理明确根目录下的一份 `.icomment.yaml`，没有祖先查找、runtime override 或第二份设置格式。

`read` 返回实际配置路径、是否存在及 `valid`（含 workspace）或 `invalid`（含诊断）；不存在配置是有效默认值，不会创建文件。`change` 提供完整 placement 和根相对 scope：`.` 更新全局，其他路径只新增或更新那个规则。其他规则、scan 与注释保留；更深规则仍然优先。`preview` 使用与正式 resolver 相同的校验及 `fileFeedbackAddress`，返回 sample 对应的真实 prospective address；不写临时配置，不创建任何目录。只有用户明确保存后才调用 `update`，普通单写完成后返回有效配置。重复读取观察手工修改，不缓存副本。

坏 YAML、未知配置字段、重复 scope 或无法编辑的 alias/anchor 会拒绝结构化修改，原文件保持可供手工修复。不会删掉未知字段来通过校验。AST 编辑保留注释、未编辑值及 mode，但不保证空格/折行逐字节不变。调用者顺序 await；更新失败时检查实际配置，不自动重复。没有事务、配置版本、迁移旧记录或持久资源。

## 编辑、错误与边界

Markdown 第一行是 `---` front matter，结束行也是 `---`，支持 UTF-8/BOM/LF/CRLF。结束行后的所有正文原样为 content，保留空行和末尾换行。YAML 使用顶层 content 字符串；逻辑 document.metadata 不再含第二份 content。普通 read 返回未知 schema 的 document，由 Core/用例解释业务含义。

update 使用顶层 patch，先读取当前文件，保留未指定字段。metadata.set 替换指定字段完整值，metadata.remove 删除指定键；两者不能同名。content 缺省保留，空串是显式替换。只更新正文时 Markdown front matter 原始字节不变；结束 `---` 原本在 EOF 时补正文所需的分隔换行。只更新元信息时正文完全不变。YAML AST 保留注释、未知字段与键顺序，但空格/引号/折行不保证逐字节相同。alias/anchor 可读，结构化修改会返回 unsupported_yaml_edit 诊断，原文件可直接手工编辑。

坏 YAML、重复键、未知 tag、非字符串键、循环/过量 alias、不安全数字、无效 UTF-8 或非字符串正文给出局部错误；update 不覆盖坏文件。create 使用独占新建，绝不覆盖已有文件。update 写同目录临时文件后替换，保留文件 mode；remove 只 unlink 明确选中的普通文件，不检查它是否是有效领域对象。目标选择与领域校验属于宿主/Application，存储不要求引用全图先有效。

根外地址、根下 symlink 祖先/叶子、目录及特殊文件拒绝访问；不会读取外部 URI。检查用于普通本机单写使用，不宣称抵御有权限同时交换目录的进程。没有跨进程锁、CAS 或多文件事务。创建失败可能留部分文件，返回 effect=unknown；确定未改变目标则 effect=none。多步动作逐步报告，例如回复保存后状态更新失败，回复仍在磁盘，不回滚、不自动重放。

成功表示本次普通文件操作完成，不是掉电耐久保证，也不说明后续查询必然成功。没有 fsync/历史备份；外部并发覆盖遵循普通文件行为。极端清理失败可能留下不匹配反馈候选的 `.icomment-write-*.tmp`；这不是业务数据或恢复 journal。

## 验证

从仓库根使用现有 Feedback workspace，无新增安装边界：

```sh
npm run build --workspace @icomment/storage --prefix capabilities/feedback
node --test capabilities/feedback/storage/test/current-files.test.mjs
node --test capabilities/feedback/storage/test/current-configuration.test.mjs
```

Core/current 必须先构建，依赖安装仍由 Feedback workspace 的原 lock 拥有。测试实际使用临时目录验证三布局、CRUD/外部修改、改名/删除、Markdown/YAML 正文等价、注释/未知字段、配置优先级、坏文件、symlink/FIFO、sibling 路径和部分多文件失败。它不等于 CLI/Editor 整体产品验收；[当前 Task](../../../../products/.controller/file-feedback/tasks/file-store.md)记录实际证据和交接。

## 集合评论与讨论

传入 paths.place/sibling 的 `content` 后，auto 根据词数选择载体；不传正文的底层路径计算保持单文件语义。短评论共用 comments.yaml（应用配置的前缀），身份为 `carrier#comments/key`；短回复为根记录下的 `replies/key`，独立 Markdown 根使用 `carrier#replies/key`。Store 只编辑选中 YAML 节点并保留其他消息及 Markdown 正文。explicit yaml 强制集中存放，markdown 强制新文件；更新不迁移。

Application/current 负责父消息检查和根讨论 sequence 预留；直接使用原始 Store 不代替这些用例约束。跨文件创建失败可能留下序号空缺，不重用空号，不重放未知写入。逻辑模型与原始 YAML 示例以[产品设计](../../../../products/.docs/file-feedback.md)为准。

`store.createAnnotation(collection, draft)` 实现 Core `CurrentCollectionWriter`：collection 必须是明确 YAML 载体地址。读最新 `next_comment`（缺省 100）与已有 c-number key 的最大值，在同一次载体写入中新建 `comments.cN` 并保存下一编号；外部/显式较大 key 推进高水位，删除成员之前保留高水位，重新打开不倒退。非数字 authored key 不占自动编号，重复 YAML 键、无效/耗尽计数、alias/anchor 和同 key 冲突不会静默覆盖。删除整个载体或手工删除/降低 counter 是修改权威文件，无法凭空恢复已删除的历史号码；没有隐藏 ledger 或迁移索引。

创建部分失败返回 `effect: unknown` 与已选择完整 `error.address`，不自动重放或选择下一号码。成功仅表示本次普通文件操作完成，仍无掉电耐久承诺。短地址解析 `resolveFileFeedbackAddress(workspace, input, directory?)` 不执行 I/O，只选择有效 placement 的默认 YAML 载体；显式/custom/独立文件用完整地址。`fileFeedbackDirectory` 用于存放归属；`fileFeedbackRef(carrier, canonicalTarget)` 将规范地址转为 carrier-relative 引用，自动生成器用于保持跨 workspace 读取的物理目标。

新增场景检查：`node --test capabilities/feedback/storage/test/current-allocation.test.mjs`；真实部分写入故障检查：`node --experimental-test-module-mocks --test capabilities/feedback/storage/test/current-allocation-failure.test.mjs`。后者注入一次写入故障但保留实际临时文件部分字节，验证 unknown、原完整地址及不重放。

## 普通资源字节

同一 `FileFeedbackStore` 实现 Core `CurrentBytesStore`：`createBytes(address, bytes, maxBytes)` 独占创建普通文件；`readBytes(address,maxBytes)` 有限读取原 Uint8Array，不尝试文本/媒体解析或网络抓取。maxBytes 必须正 safe integer；空文件合法，创建前检查输入长度并复制入参，读取先核对 size，再有限读至原 size+1 并检查前后 stat，增长/变更不会静默截断。根外、symlink、特殊文件仍拒绝；每次调用关闭句柄。

byte create 与 YAML/Markdown 写入共用物理载体队列，不覆盖同名文件，不重放 unknown；可部分成功且保留原地址。Storage 不决定 MIME/digest、Resource 生命周期或消息关联；这些由 Application/current 的公共资源用例统一处理。Resource 描述位于配置存放目录的 resources 子目录，普通查询可发现；目录列表将其归属同一反馈目录，二进制无法作为文本读取的原诊断不隐藏。
