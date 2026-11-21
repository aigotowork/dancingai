---
schema: "document"
description: "Sources 模块能力、使用方法与验收边界。"
---

# Sources 模块

资料与公开入口见 [Module 资料清单](.xmeta.yaml)。

可复用来源适配与冻结 capture delivery。`@icomment/sources` 保持既有包身份；真实实现、编译配置与依赖已独立移至本能力。Feedback 应用、各实际宿主和 page-review 工作流通过公开入口消费。当前迁移证据见[Capture Task](../../.controller/tasks/v1-migration/capture-capabilities.md)，既有场景任务保留历史验收范围。

## 公共能力

- `@icomment/sources`：SourceAdapter 的 Profile / Capture / Resolve / Open 合同、捕获本机事实、冻结文本处理和显式 Client graph 绑定。真实声明在 [src/index.ts](src/index.ts)，不依赖 Node、VSCode、DOM 实例或 Product。
- `@icomment/sources/node`：CLI 与桌面 VSCode 的精确 UTF-8 编码、SHA-256 manifest 和 `captureFrozenTextNode`。runtime `SOURCE_PACKAGE_VERSION` 读取实际包元数据，与 Core profile version / SDK contract version 分离。
- `@icomment/sources/cli`：[CLI-C01](cli/.controller/local-preview.md)拥有工厂/profile、native 文件格式与 import/inspect runner；固定计划、批准与 apply/resume 已由[CLI-C02](cli/.controller/apply-and-resume.md)交付；实际 import provider 闭环由 Product P4 完成验收。[CLI-C03](cli/.controller/fixed-packet-bundle.md)新增 `exportPacketBundle` / `inspectPacketBundle`，后者不加载 Client；完整 executable/provider 组合归独立 Product Task。
- `@icomment/sources/vscode`：[VSC-C01](vscode/.controller/text-capture-preview.md)拥有真实 desktop acquisition/临时预览；后续保存/历史/Review 与[当前资源明确关联](vscode/.controller/current-resource-association.md)已公开，Product P8 的实际双 provider 组合已由其任务接受，Sources Stage 1 gate 已关闭；精确宿主与显式 UI shim 限制以该证据为准。
- `@icomment/sources/browser`：[BR-C01](browser/.controller/capture-preview.md)的无 SDK 文字/元素采样与临时预览保持已接受；[BR-C03](browser/.controller/screenshot-region.md#final-actual-public-acceptance--2026-09-24)已交付许可 viewport/region PNG、遮挡及测量坐标。公共入口另有 `createBrowserNavigation`、`createBrowserHistory`、`readBrowserWebIdentity`；[C02-local](browser/.controller/resolve-navigation-local.md)维护本机/已提供历史、完整候选与明确打开的实际证据和限制。可加载 MV3 artifact 为 `dist/browser`；这些能力不提供项目获取、持久历史或保存。
- `@icomment/sources/web-sdk`：[页面身份](web-sdk/.controller/identity-lifecycle.md)的 `register`、[桥接](web-sdk/.controller/descriptor-bridge.md)的 `decodeWebIdentitySnapshot` / `createWebIdentityPublisher` 已公开并通过真实 Chrome 生命周期验收。当前选定的实际 extension/page 联合见证归 [WS-C03](web-sdk/.controller/browser-integration.md)，其证据不扩展为项目保存或持久历史。页面描述始终是未认证提示，不是规范 ID 或权限。

`@icomment/sources/browser/project` 提供项目 host 的状态、唯一 IndexedDB intent store 与原 key submission/recovery；它借用公开 acquisition/session/actions。`@icomment/sources/browser/chrome` 提供获准 Document 的 capture/resolve/open、明确 attachment wire codec 与返回 disposer 的截图 broker 安装器。终端 worker/UI/manifest 在 [apps/browser](../../apps/browser/README.md)，不属于便携能力。

共享 pure capture 不要求 Project、SourceConnection、Client、正文或 mutation。`captureFrozenTextNode` 接收已经获准的文本、明确身份提示、UTF-16 选区或 whole action、时间和字节预算。它保持 Unicode、BOM 与换行；编码前拒绝未配对 surrogate，不以磁盘代替 dirty buffer。预算不足保留真实 quote 或 missing slot/gap，不生成伪 full revision。这里只捕获允许内容：脱敏应先于调用，输入携带对应 redactions，并按允许表示重新定位选区。

`CaptureFacts` 的键仅在该捕获内有效。`bindCaptureFacts(facts, {sourceId, knownResourceId?})` 返回 `SourceResult<CaptureGraph>`，只显式绑定应用提供的身份，不分配规范 ID、推测资源、上传或提交。acquired evidence 的 Client envelope 与 `attachments` 的实际 Uint8Array/Core manifest 分离；调用方保留这些独立字节副本并视为不可变，不在重试时重新读取输入。真实 stage receipt 和业务保存由 Client/application 返回。

## D-024 本机观察候选

公开入口导出 `ObservedCandidateOpenRequest`、`ObservedCandidateSelection`、`SelectedObservedCandidate` 和 `selectObservedCandidate(request)`。新 `SourceOpenRequest` 分支使用 `intent: 'observed-candidate'`、原 `target/originalRevision`、完整原 `SourceResolution` 与 `{ observationId, candidateKey }`。返回值直接引用选中的既有 candidate/revision fact，不分配规范 ID、补造 EvidenceRef、stage 或写入业务状态。实际公开消费与拒绝案例见 [type consumer](test/observed-candidate.typecheck.ts)。

`selectObservedCandidate` 校验原 target/revision 关系、完整状态基数、所有本地 key/候选 revision 引用、完整 locator/reason 与不同落点，重排数组不会改变 B。非法输入返回 `invalid-input`。本机 revision 的 content/snapshot evidenceKey 不要求先组成持久化图；这不构成可提交的 capture graph 验证。

宿主仍须持有原不可变 observation 并核对 source/resource/session 关联，不能信任调用方重造的同形对象。打开前检查文档、buffer/content/generation 和选中落点；原先合法但过期/释放的选择通过 `SourceOpenOutcome.status: 'selection-expired'` 返回，绝不改开 A。结构校验通过并不证明可信观察、权限或当前有效性。真实 dirty-current witness 归 [VSC-C03](vscode/.controller/history-navigation.md)。

SDK 操作合同版本从 `1` 增量标记为 `1.1`；已有 historical/current-resource/canonical-candidate 调用形状与严格 canonical binding 保持不变。实现方先按 intent 缩窄，再访问 revision 或 originalRevision，并按实际支持返回结果；版本号不代表所有 adapter 已实现导航。此版本独立于 `sourceVersion`、包版本和 `SourceProfile.version`，不会升级或覆盖已登记 SourceConnection。

## 构建与证据

在仓库根运行：

```sh
npm ci --prefix capabilities/capture
npm test --prefix capabilities/capture
npm run build:vscode --prefix capabilities/capture
npm run build:web-sdk --prefix capabilities/capture
npm run build:browser --prefix capabilities/capture
```

独立 lock/编译器依赖 Core、Clients 公开包；[Feedback 开发装配](../../.tools/feedback-development/README.md)选择本包的独立 lock 和公共 build，不再使用 V1 安装工作区。Browser build 输出可加载的适配器和公开依赖闭包，不装配 manifest/UI。实际 Chrome 由 app 构建。编辑器扩展宿主验收仍须遵循其明确资源授权。

共享的[14 项 public-package 测试](test/text.test.mjs)及[正反类型消费](test/contracts.typecheck.ts)覆盖文本/预算/表示/图引用和输入隔离。[SRC-C01](.controller/shared-text-capture.md)维护执行证据；这不证明宿主采样、领域保存或恢复耐久性。CLI 与 VSCode 的实际消费/宿主测试由各自任务维护，不将纯测试代替宿主或真实 provider 证据。


## 冻结交付与 Node journal

`@icomment/sources/delivery` 的 `dispatchCapture` / `recoverCapture` 只调用窄 Client 与调用方的持久 CAS store。首次 dispatch 前持久记录 admission；任何后续 execute/recover 只查询原 receipt，不重传或重取证据。已确认 commit 与本地 receipt 记录失败分别报告。Browser 现有 IndexedDB schema 通过薄适配器消费同一实现。

`@icomment/sources/delivery/node` 的 `openCaptureJournal({directory,target,maxEntries,maxBytes})` 使用 Node `node:sqlite`。需要支持该 binding 的 Node（当前验证 Node 24.21.0）。target 包含 backend、绝对 dataDir、projectId 和完整 Actor；directory 是显式绝对目录，最终目录及数据库不得为 symlink。先 `prepare(reference,{request,attachments})`，展示返回的 intent/digest 与 gaps，再经用户明确确认调用 `execute(reference,digest,session)`。reference 必须等于原 clientMutationId，prepare request 的 stages 为空。重复 prepare 只接受完全相同内容。

`inspect` 返回独立副本；`recover` 保留未知结果，receipt 过期不能凭外部身份制造 receipt。`close()` 拒绝新调用并等待已接纳操作真正结束，不关闭借用的 feedback provider。持久范围、maxEntries（1–4096）与 maxBytes（1–256 MiB）在数据库建立时固定；maxBytes 计量保留 JSON/base64/delivery 的 UTF-8 字节，SQLite 自身页/日志开销另计。不自动删除或淘汰意图。写入预算不足时保留原 dispatching/unknown，已返回的权威 receipt 仍以 committed/localRecord:failed 报告。

Node 与既有 CLI/editor 的 batch、独占窗口及安全 replay 政策不同，不替换它们。真实双 provider、restart 与来源映射检查由本包 `test/integration` 维护；先构建 Feedback 公共依赖，再从仓库根运行 `npm run test:integration --prefix capabilities/capture`。测试通过明确的 dev dependency 使用 Feedback 和它的 `/testing/capture`，没有 V1 工具链依赖。

## Browser 定向构建

`node capabilities/capture/.tools/build-browser.mjs` 编译 Browser src 与其公开依赖；只替换变化文件，保留其他场景产物。可用 `--entry src/index.ts OUTPUT...` 限制确切 Browser 相对输出。`--help` 描述有限 allowlist，任何未列变化先拒绝写入。没有 implicit manifest、extension UI 或进程启动。

Context 的公开 Zod schema 与 portable caller 保留 `zod`、`@orpc/contract`、`@orpc/server` 的具名 npm import；Capture 显式声明这些依赖。发布前用 esbuild 的 browser 解析检查实际 npm 闭包，不生成文件、不执行其模块；Node builtin、特权宿主/Node adapter、未解析 import 或诊断均拒绝。原本地 publicEntries 和输出 allowlist 继续限制可复制内容，不开放任意裸包或 Node Provider。

Editor integration fixtures use a separate test-only dependency boundary: `npm ci --prefix capabilities/capture/vscode/test`. This supplies canonical Feedback/Editor/CLI packages and YAML without making Capture's production graph depend on a terminal app. Main `npm test` requires none of those editor-only dependencies. Actual Extension Host runners still require their explicit fixture ownership; installing test dependencies does not authorize launching them. Fixed historical mixed-workflow completion scripts retain their original captured inputs and are not maintained commands; see the [ownership Task](../../.controller/tasks/v1-migration/feedback-development-ownership.md).
