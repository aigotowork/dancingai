---
schema: task
agent: nuza
status: completed
description: 对齐后台资源、领域对象、数据读写与原生 API，给正式界面提供可消费合同。
---

输入：`workbench/prototype/README.md`、当前公共原生合同及 [交付](../workbench-redesign.delivery.md)。专业入口 `.agent-guides/local/roles/domain-contracts.md`，用户授权设计与必要实现，不再委派。

结果：source-linked 概念/逻辑模型、身份与关系、生命周期/状态、读模型与操作合同、完整 caller-input/result 链；保持一份原生 oRPC + Zod 并复用派生 client/SDK。对九个入口逐项给出已有能力、真实缺口、当前 profile 准入和 UI 绑定。已有语义不重造；真实缺口在 owner 处补合同/必要 provider 和公共调用路径，不能只交一份新 JSON 或 TS UI 镜像。

重点：普通状态/处理声明/人工确认分离，分步 partial/unknown、原回执核对不重发、Context 六 lane 与 unavailable、Runtime/project/session/connectedAt 与当前能力、历史不重放、本地 source 路径与写权限、同名不猜关联、集合完整性/分页与计数口径。所有默认计数与连接状态来自真实读取，不能搬样本。

写入：原生合同与 provider/client 的必要 owning 模块、自己的模型说明及本 Task。不改共享 UI 或正式应用路由/页面。lili 正推进统一 oRPC + Zod/client/SDK，先联系其确认共享源码的写入范围；先做只读梳理与单独模型设计，不覆盖其合同生成工作。需要同文件修改时精确对齐 owner 后再写。工作树他人改动保留，不停服务、不动真实数据/恢复文件。

先向 lope 和设计系统专员报告对象/查询/动作接口与文件 owner，稳定原生接口后立即释放 coder；然后补齐所需实现、必要合同/caller检查。完成时提供真实 import、可供调用者完整供给的输入与 continuation、字段/结果映射、权限/存储/兼容义务和明确证据。已有合同足够时准确说明复用，不为满足“设计”而造第二套协议。

## 当前结果

lili 已确认本轮仅另补 portable Feedback metadata.description，不改输入/结果/路由；其拥有 service-contract 的 metadata/local-client/index 及 Page 合同与生成。本任务复用现有原生链，已形成 [Workbench 领域模型](../../../workbench/.docs/domain-model.md)，涵盖 source-linked 对象/关系/状态、九入口/profile、完整输入供给和原生字段到 toga `@dancingai/ui` props 的映射。稳定 imports/调用路径已通知 lope，组装 coder nime 已启动并直接消费。

现有 Feedback/Context/Inspection/history/Review/share/恢复均复用，不新增协议。唯一实际能力缺口经 lope 明确确认：原型要求配置 Source 内任意 UTF-8 源文本编辑保存，既有 localFeedback.save 仅保存页面材料和 Annotation。已在 API 原 owner 新增 `local-source/{contract,client,node}.ts`，公开 `@dancingai/api/local-source` / `/node`，同 focused listener 挂载，未引入第二存储体系。发现沿原 governance config + focused session 的 sourceFiles flag；nime 已收到 typed list/read/save/lookupSave 输入/union、只读/版本冲突/unknown 与 host instance 续行。

provider 按 Source 串行、读前/写前校验源路径和权限，限制现存 regular UTF-8≤1MiB、无NUL/软硬链接、排除隐藏段/node_modules。保存比较原版本、fsync临时文件后原子rename，冲突无效果；丢回执保留unknown与原输入。外部编辑器不参加lane，最后检查到rename间没有OS级CAS；回执仅64项/同进程instance，不承诺重启恢复。具体约束与无迁移义务见模型。

原生合同、provider 与实际 caller 的本任务边界已完成并交给 nime；没有剩余合同阻塞。API全量noEmit、新Source独立编译/增量emit、focused Node tsc、browser client bundle已通过，未清共享dist。新增Source测试已加入根check:workbench。nime 的真实 `SourceTextWorkspace` 已静态核对 config.sourceId/session.instanceId → list path → read.version → save原input → lookup全字段匹配；`CurrentFeedback` 消费显式 target 并调用原 `client.target`，不猜关联。UI/正式build/宽窄屏接收仍由 nime/lope 拥有，本Task完成不宣告Delivery完成。

## 执行证据与可运行入口

- 原生声明：[sourceFilesContract](../../../packages/api/src/local-source/contract.ts)；[browser client](../../../packages/api/src/local-source/client.ts)；[provider](../../../packages/api/src/local-source/node.ts)；[同listener绑定](../../../workbench/local/src/focused/index.ts)。公开包 exports/tsconfig 已纳入，元信息/描述/投影限制由原生声明拥有，`describeContract(sourceFilesContract)` 直接派生4个方法，不维护第二操作表。
- `pnpm exec tsc -p packages/api/tsconfig.json --noEmit` 与 `pnpm exec tsc -p workbench/local/tsconfig.json` 通过。API三个新文件使用TypeScript program仅增量emit自身JS/d.ts，未调用会清dist的整包build。browser client实际esbuild bundle通过，无Node/provider/storage输入。
- `node --test packages/api/test/feedback-service.test.mjs packages/api/test/feedback-handling.test.mjs packages/api/test/sdk/connection.test.mjs` 所涉14项全部通过（与下面恢复测试首次合并运行时，恢复测试导入不存在的results.js导致该单文件启动失败；修正指向实际results.ts后单独3项通过，未重复已绿14项）。覆盖真实File/SQLite/HTTP创建、附件/回复/状态、独立处理/确认/继续处理、partial/unknown/不可重发、重启原回执和SDK不同准入。
- `node --test workbench/test/service-feedback/recovery.test.mjs`：3 pass，原server/scope/method/basis/choice/literal input不匹配均不接收。
- `node --import ./workbench/local/test/deny-legacy.mjs --test workbench/local/test/default-process.test.mjs workbench/local/test/focused.test.mjs workbench/local/test/source-profile.test.mjs workbench/local/test/source-files.test.mjs`：8 pass、1 browser skip。新增3组含BOM/CRLF/Unicode、readonly provider拒绝、旧instance/路径/软硬链接/二进制/NUL/大小、原版本与竞争冲突、一次写入丢回执后lookup、重启不授权重发、500目录条目截断及新旧SPA纯UI路径。
- `node --test packages/api/test/context.test.mjs packages/api/test/feedback-observation-admission.test.mjs`：12 pass，固定lane/bytes保留、symlink拒绝、关闭drain、独立population grant/撤权、prefix/actor/长identity与取消观察边界。

合计不同用例37 pass、1 browser skip；不将其算作正式UI或真实用户Runtime验收。运行文件能力使用原 `pnpm workbench --config /absolute/config.json`（需根 `build:workbench`准备UI）；nime正在完成正式候选build。原型6198、已有5432及其他用户实例未停止/替换。

codebase-memory 当前没有本 checkout 的 index（只列出另一 xpm root），已用当前源码直接检查；不会将其他 root 的图当本项目证据。自有测试只使用tmp目录/loopback host，保留用户目录、.local、私有恢复文件及现有实例。

## 资源方法覆盖的有限复核（lope #14761）

已在原模型补齐原型 Feedback 七组方法及“合同支持 / 已配置 / 当前准入 / 实际入口 / 待选择对象 / 当前可执行”的区别。逐项只读核对 `feedbackServiceContract`、service provider、FeedbackDetail/HandlingPanel/FeedbackEvidence、focused session/configuration、local-feedback binding/domain-services 与两类资源页。确认 createFeedback API 已有；setStatus 已有更多操作入口；observeDecision/compareDecision 为读取，不能依 handling 写权限隐藏；observeCurrent 是另受 observation grant 管理的人口观察。缺工作台入口的方法须明示，不以 cap=true 假装已实现。

本地 current/sourceFiles/history/recovery 均为 provider 配置位；源保存候选必须同时满足 sourceFiles 和可写配置，实际写入仍需选定 Source/read.writable/version/instance。文件反馈、Review/share 的写权限以原 root/最终 binding.writable 为准，读取/预览独立。当前 Review/share 使用原 address、ordered slots 与固定 share digest/manifest，不沿旧 Packet/itemId 身份。Native clientPath/mode 只证明配置，独立准入、会话选择和 runtime capabilities 由原 caller 提供。

具体发现与 gate 已直接通知 nime/lope；nime 拥有原型承诺动作入口及资源展示修正和真实只读/来源场景验收。本轮仅更新既有模型和本 Task，未改共享 UI/provider，未新建 registry/协议，未重跑已绿原生链。原生交付仍为 completed；该静态复核不冒充修正后 UI 验收。
