---
schema: "document"
description: "Core 领域纯函数、公开应用端口、fixtures 与构建消费入口。"
links: ["./AGENTS.md", "./src/index.ts", "../.docs/.archive/domain-model.md"]
---

# Feedback Core（@icomment/core）

资料与公开入口见 [Module 资料清单](.xmeta.yaml)。

来源无关的反馈领域契约、边界校验、纯状态/用例函数、应用端口和可追溯 fixtures。当前模型见[Inspection / Feedback设计](../../../products/.docs/inspection-feedback-experience/model.md)，精确声明以公共源码为准；旧[Feedback领域模型](../.docs/.archive/domain-model.md)与[Core原合同说明](.docs/core-contract.md)保留原数据语义。[原接口决定](../../../v1/icomment/.docs/designs/phase-0-interface-issues.md)保留设计来历；当前应用/reader/host责任见[应用公共用法](../application/README.md)；[原装配](../application/.docs/.archive/composition.md)只作历史解释。

## 构建与验证

```sh
# 在工作区根目录独立构建本包
npm ci --prefix capabilities/feedback/core --ignore-scripts --no-audit --no-fund
npm run check --prefix capabilities/feedback/core

# 构建当前 Feedback/Capture 消费方（Node 24 / npm 11）
node .tools/feedback-development/develop.mjs install
node .tools/feedback-development/develop.mjs build
```

构建输出为忽略提交的 `dist/*.js` / `.d.ts`。包名保留 `@icomment/core`，历史入口为 `.` 和 `./fixtures`；共享模型使用下述 `/model` 及业务子路径，资源从 `/model-schema/definitions.yaml` 读取。[开发装配](../../../.tools/feedback-development/README.md)显式选择此包的位置，所有消费者继续使用公开包导入。新消费者可声明指向本目录的 `file:` 依赖，先构建 Core 再消费。独立 TypeScript 配置不继承 V1，运行源码不导入 V1、Node 或第三方包。

```js
import {buildCaptureDraft} from '@icomment/core';
import {unsavedFileFixture, fixtureContext} from '@icomment/core/fixtures';

const result = buildCaptureDraft(unsavedFileFixture.input.capture, fixtureContext());
// 只返回捕获值；宿主拥有准入、持久化和实际效果。
```

纯函数只计算可验证的领域结果和写集；MetadataRepository/EvidenceStore 只声明应用所需保证，不提供适配器。数据库提交、权限、宿主、HTTP、UI、AI 以及秘密管理均由其他已授权模块承担。`src/internal.ts` 不属于消费入口。

D-013 内容摘要通过 `asByteDigest` / `parseContract("byteManifest", value)` 校验，`validateEvidenceManifest` 检查证据与表示的关系；真实字节 hash 由存储实现核验。`canonicalJson` 公开现有命令签名规则，不是内容字节摘要。早期 CoreUseCases/HistoricalReadPort/EvidenceReadPort 已按[映射](.docs/application-contracts.md)移除，避免不接收完整图的权威 saveDraft。

## 共享可编辑 Feedback 模型

`@icomment/core/model` 的[声明](src/model/index.ts)提供四类 `Current*` 数据、`checkCurrentRecord`、`classifyCurrentStatus`、`applyCurrentPatch` 和普通 document/bytes 端口。文件和 SQLite 共同 Service 消费同一份模型；类型名称保留既有拼写，不选择后端。存储实例拥有地址身份：文件绑定使用载体路径和 map fragment，数据库绑定使用规范逻辑 key。正文在 `content`，未知 JSON metadata 保留。Annotation/Response 须有文字或结构合法的资源引用；status 开放且未知词不猜为 resolved；Review.members 有序可变。

```js
import {checkCurrentRecord, classifyCurrentStatus} from '@icomment/core/model';
const checked = checkCurrentRecord({address: '.icomments/note.md', metadata: {
  schema: 'feedback-annotation', target: {kind: 'file', ref: 'README.md'}, status: 'open',
}, content: '请补充运行示例。'});
if (checked.valid) console.log(classifyCurrentStatus(checked.record.metadata.status));
```

公开业务子入口为 `/model/reviews`、`/model/sharing`、`/model/sharing/responses`、`/model/decisions`、`/model/importing`。消费者只使用这些规范入口。决定依据保留文件 `file` 或数据库 blob `key`，不会把 blob 假称文件。历史 Project/Actor 纯值继续在包根，inline 继续独立。

新消费者可使用 `FeedbackDocument`、`FeedbackRecord`、`FeedbackDraft`、`FeedbackAnnotation`、`FeedbackResponse`、`FeedbackReview`、`FeedbackResource`，以及 `FeedbackReader`、`FeedbackWriter`、`FeedbackBytesStore`、`FeedbackResult`、`FeedbackWriteResult` 等自然名称。它们都是既有 `Current*` 声明的 type aliases，泛型参数和全部语义相同，旧类型仍可互换。

JSON metadata schema 的发布入口为 `@icomment/core/model-schema/definitions.yaml`，其物理位置由 manifest 的 export 决定；相邻 refs 和格式不变，可由 xschema `loadDefinitions` 读取。schema 检查不能代替正文、实际目标种类或引用存在性检查。纯函数不访问文件或数据库；Application 查询负责用所选绑定的实际观察补齐这些检查。普通端口只承诺一次 document/bytes 操作，不承诺跨异步业务调用事务，也不实现旧 MetadataRepository 的版本、固定查询或回执保证。

只有 directory target 可用 `ref: .` 明确指工作区根，record address 不能为 `.`。文件绑定中 `./` 指记录所在目录，`../` 相对记录目录向上，并通过 Context 公共 RelationProvider 及 xschema 解释关系；SQLite 绑定采用规范逻辑 key。引用解析与实际目标观察归所选 Application 绑定，单独加载元信息 schema 不等于完成关系读取。

`CurrentAnnotationDraft` 提供共同自动创建值；`CurrentCollectionWriter.createAnnotation(collection, draft)` 是文件集合可选能力。集合内 key 从 c100 起分配；载体 `next_comment` 是持久高水位，与新成员同次写入，删除成员不回退。它不是全局 ID 注册库，根/子目录可各有 c100。每次写入 none/unknown 的语义仍由 `CurrentWriteResult` 表达，多步 partial 由 Application 聚合，不增加历史回执。Storage 提供真实实现，Application 提供 placement 和 carrier-relative 关系的完整用例；显式 `CurrentDocumentWriter.create` 仍可保存原生独立文件和成员地址。

当前 Annotation/Response 可没有文字，但须有至少一个结构合法的 resources/outputs 引用；全空和坏引用仍拒绝。Core 只检验结构，已有描述/原 bytes 与 missing/changed 由应用读取核对。CurrentResource 可声明统一 name/mediaType/byteLength/digest/source；导入副本填写完整事实，引用已有 file/blob/uri 不必编造未观察事实。`CurrentBytesStore` 是有限原字节读取/独占创建端口，不带格式转码、网络、去重或资源删除策略。

文件内讨论的独立值合同见 [`@icomment/core/inline`](src/inline/index.ts)；其 exact/edges selector 与当前文件路径身份分开。
