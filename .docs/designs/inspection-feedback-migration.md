---
schema: document
description: Inspection / Feedback 的已采纳包边界、实施决策与真实消费者验证。
---

# Inspection / Feedback 迁移设计

建议在本仓库使用**一个开发 workspace，把实现细分保留为普通目录，把包边界留给实际消费、构建环境和交付产物**。优先迁入共同服务、Workbench、Page 及其必要闭包；保留 Runtime 独立接入、已有后台嵌入和专用平台消费者。不是把原 `capabilities/apps/products` 原样复制，也不把所有功能塞进一个浏览器入口。

本文方案已由 controller 接收并由 kira 实施。下文调查与步骤保留设计基线；现行命令、已实现决策和验证见文末“实施状态”，进度以[实施任务](../../.controller/tasks/inspection-feedback-migration.md)为准。原只读[设计任务](../../.controller/tasks/inspection-feedback-migration-design.md)已结束。

## 事实与消费者

源仓库的[当前产品地图](../../../my-harness/products/.docs/inspection-feedback-experience/consumer-matrix.md)更新于 11-12，优先于局部旧说明；包名、exports 和实际调用仍以 manifest/源码为准。

| 已核事实 | 依据与迁移含义 |
| --- | --- |
| Inspection 有 19 个能力包；Feedback 有 6 个成员包及一层私有 npm workspace | [Inspection 入口](../../../my-harness/capabilities/inspection/AGENTS.md)、[Feedback manifest](../../../my-harness/capabilities/feedback/package.json)。细分包多数共享版本/工作流，没有调查到每个包独立发行的必要性。 |
| 加上 Capture、UI、Events、service-contract、API、hosted、Workbench、Page、page-review，主集合共 34 包 | 见下方分组映射中的 manifests；数量不含 workspace 容器、CLI 和 xschema。`private: true` 不表示无人消费：SDK 配方会交付 tarball。 |
| 常规服务为一个 HTTP/WS listener，同时提供 Feedback、Context、Inspection 和 Workbench | [host.mjs](../../../my-harness/apps/api/hosted/src/host.mjs)、[Central 入口](../../../my-harness/products/inspection-central/AGENTS.md)。统一进程不等于合并数据库或权限。 |
| Page 有完整入口，也有渐进的 `/react`、`/local`、`/host`、`/browser-host`、截图入口 | [Page exports](../../../my-harness/apps/inspection-page/package.json)、[当前消费地图](../../../my-harness/products/.docs/inspection-feedback-experience/consumer-matrix.md#inspection-page-还剩什么职能)。普通 React 本地使用不需要先有服务或完整 Runtime。 |
| `reading-room` 使用 Vite + API + Page；实际页面直接挂载 Page | [manifest](../../../my-harness/examples/reading-room/package.json)、[Vite 配置](../../../my-harness/examples/reading-room/vite.config.mjs)、[挂载](../../../my-harness/examples/reading-room/src/inspection-page-host.mjs)。这是默认开发接入样本，不要求业务项目理解全部内部包。 |
| `ui-preview` 直接消费底层 Runtime，且区分已有 Client 与自有 producer | [owned-reader](../../../my-harness/tools/ui-preview/client/review-targets/owned-reader.ts)、[截图](../../../my-harness/tools/ui-preview/client/review-targets/frame-evidence.ts)、[文件反馈](../../../my-harness/tools/ui-preview/server/design-review/index.mjs)。`runtime-react`、`runtime-visual`、shared 和 storage/files 需要公开替代入口，不能只保留 Page。 |
| 已有 Node 后台可以嵌入无 listener 的服务，并读取随包 Workbench | [实际 server](../../../my-harness/examples/inspection-service/server.mjs)、[公开声明消费](../../../my-harness/examples/inspection-service/scripts/public-contract.ts)、[binding](../../../my-harness/apps/api/hosted/src/binding/service.mjs)。`hosted-api/binding` 和 `workbench/assets` 是真正对外能力。 |
| SDK 的 native 与 portable 命名空间有不同准入；watch、CLI、MCP 有当前消费者 | [原生聚合契约](../../../my-harness/apps/api/src/sdk/contract.ts)、[CLI manifest](../../../my-harness/apps/cli/package.json)、[外部 bot 示例](../../../my-harness/examples/feedback-watch-bot/README.md)。不引入内部 Agents 服务作为前置。 |

这里的“外部消费”包括领域目录之外的源码调用和仓库外 tarball 配方，不等于已查明所有 npm 公网用户。另查到 `t3template/.tools/dancingai`、Admin、Browser、设计浏览器、CLI/MCP、VSCode、Native、专用 Feedback/Governance Workbench 和 Agents vendor 依赖；它们有真实 manifest/当前地图依据。本轮未逐项运行或逐函数审计，不能因未进入中央产品就删除。固定 vendor/tarball 不自动升级。

## 不随目录调整改变的模型

沿用 [Inspection 模型](../../../my-harness/capabilities/inspection/docs/system-model.md)、[Feedback 服务/存储模型](../../../my-harness/capabilities/feedback/.docs/service-storage.md)和[当前产品模型](../../../my-harness/products/.docs/inspection-feedback-experience/model.md)：

- Inspection 的 use-site、组件挂载、Runtime session、Document、持久 ReviewSession、Issue 各有身份和寿命。历史观察不授权当前操作；连接/目标替换后撤回旧结果。
- Feedback 的 Annotation、Response、Review、Resource 由同一个 Service 解释；files / SQLite 是显式选择的不同实例，不是 `current/history` 两个业务模式。保留路径+fragment、数据库 key、原字节/摘要及引用范围。
- Context 是可借用 Resource 端口的共同现场/资料合同；Capture 负责实际采样。Context 不反向依赖 Feedback 实现，保存 Context 不等于接受反馈或解决 Issue。
- 保留原请求、actor、作用域、revision 和恢复记录；未知效果只按原合同回查，`not-found` 不自动变成可重派。关闭观察与撤销业务效果分开；单写用例及多步部分效果承诺不变。
- Zod + oRPC 保持唯一可执行服务契约；API 只组合，CLI/MCP/OpenAPI 从它派生。迁移不另写“统一 DTO”或手工操作清单。

## 建议的目标目录与包

`[包]` 才有独立 manifest/exports；其余是普通目录。名字是目标提议，不表示旧 import 已兼容。

```text
package.json / pnpm-workspace.yaml / pnpm-lock.yaml  私有开发根
packages/
  inspection-contracts/ [包] @dancingai/inspection-contracts
    src/{values,protocol,context,design-context}/
  inspection/           [包] @dancingai/inspection
    src/{client,runtime,overlay,audit,adapters,transport}/
  vite-plugin/          [包] @dancingai/vite-plugin
  feedback/             [包] @dancingai/feedback
    src/{contract,model,services,storage,composition,clients,history}/
  capture/              [包] @icomment/sources
  page/                 [包] @dancingai/inspection-page
    src/{mount,local,host,react,inspection-ui,feedback-ui}/
  api/                  [包] @dancingai/api
    src/{contract,sdk,http,inspection,context,continuation,hosted}/
    assets/workbench/   打包时放入同版本静态产物，不是第二份源码
  ui/                   [包] @dancingai/ui
  service-contract/     [包] @dancingai/service-contract
  cli/                  [包] @dancingai/cli
workbench/               普通应用源码目录；开发根拥有其工具依赖
service/                 普通目录：Central run/admin/Docker/配置配方
examples/                普通示例目录；包外消费验收另建临时项目
scripts/                 一套开发、生成、构建与打包入口
```

边界理由：

| 保留的包 | 为什么不能仅作私有目录；子路径如何替代细包 |
| --- | --- |
| inspection-contracts | 服务、Capture、Runtime、外部 SDK 共同需要无 DOM/数据库启动副作用的声明。公开 `/values`、`/protocol`、`/context`、`/design-context`；设计发布的 `/design-context/node` 和 JSON schema 资源显式隔离。契约与实现拆开还可避免 `Runtime → Capture → Context → Runtime` 的包环。 |
| inspection | 可单独安装的浏览器 Runtime，且 ui-preview 真正消费底层 producer/视觉能力。公开 `/client`、`/react`、`/visual`，其余 `/core`、`/browser`、`/audit`、`/overlay`、`/adapters`、`/transport` 按已有消费者保留；不逐个建包。React 是选用入口的 peer，不让非 React 使用者被迫装配 React。 |
| vite-plugin | Node 构建期执行、依赖 Babel/Vite，发布节奏和运行环境区别于浏览器 Runtime；保留原包名及 `/design-context`。开发注入使用新公开入口，不能沿用旧硬编码 source 路径。 |
| feedback | 文件工具、服务、Editor、Native 都需要同一业务能力，不应为使用领域规则先安装 Page。保留 `/service`、`/node`、`/provider`、业务和历史入口；新增 `/model`、`/contract`、`/clients`、`/storage/files`、`/storage/sqlite` 等有真实旧消费者的入口。core/storage/application/contract 不再各自安装构建。 |
| capture | 有浏览器采集、CLI、VSCode、原资料读取等实际平台入口，超出 Inspection Runtime；保留原包与 `/browser`、`/node` 等已消费子路径。迁移只带必要源码/资源，不顺带运行各平台。 |
| page | 普通 React、页内完整挂载与 Browser 桥确实作为外部 SDK 交付。保留现有渐进入口及截图/provider 合同；共同 Inspection workspace、Page control/UI 和 Feedback UI 合为内部目录，对 Workbench/Browser/专用工作台提供窄的 `/inspection-ui/*`、`/feedback-ui/*` 及 CSS 子路径。 |
| api | 外部 SDK 和已有后台需要可导入的服务能力。合并 listener-free Inspection server、API/hosted、page-review、Events 实现目录；保留 `/sdk`、`/sdk/node`、`/contract`、Feedback/Context/原资料 reader，新增 `/inspection/node`、`/hosted`、`/binding`、`/workbench/assets` 替代原细包。embedded binding 仍不开 listener，hosted 仍拥有自己的 listener。 |
| ui、service-contract、cli | 分别是跨宿主基础展示、契约 metadata/投影、无 Provider 的共同命令/读取配方；已有多方消费，合进 Page 或 API 会倒置依赖。先保留现有公共包身份，只有一个根安装/锁，不继续保留其独立安装体系。CLI 可执行入口不是这个纯命令宿主包。 |

不将包数量作为验收指标。Workbench 本身不需要独立 npm 包：其源码消费 API/Page，构建后的静态资源由 API 包的 `/workbench/assets` 提供。原 `bundledWorkbenchDirectory()` 能力仍可用，改为同 API 版本交付；已有后台也仍可显式传目录、assets 或禁用 UI。

代价是 API 包体积增加、原 hosted/workbench 的独立版本与选装粒度消失；浏览器 SDK 子路径必须保证模块闭包无 Node 依赖，但这不意味着 npm 安装不会拉服务端依赖。API 目前已经依赖 Node Server，本方案不承诺修复其安装体积。若真实 SDK 消费验收证明原生安装成为阻碍，再拆 browser SDK 与 Node 服务包；不能以 tree-shaking 假装解决安装问题。

## 依赖方向与旧新映射

下图箭头表示源码依赖；打包复制资产不是反向运行依赖。`service-contract` 为契约共同下层，`cli` 仅依赖它。

```mermaid
flowchart TD
  W[Workbench 源码] --> P[Page / 共同界面]
  W --> A[API / SDK / Node binding]
  P --> A
  P --> I[Inspection Runtime]
  P --> F[Feedback]
  V[Vite plugin] --> I
  V --> C[Inspection contracts]
  I --> S[Capture]
  I --> C
  S --> C
  S --> F
  A --> C
  A --> F
  C --> M[service-contract]
  F --> M
  F --> X[xschema 外部依赖：仅所需入口]
```

UI 依赖 `ui`；API/Page 需要现有 `cli` 公开配方。API Node 实现禁止导入 Page/Runtime；Feedback 不导入 API。原 Feedback UI 依赖 `@dancingai/api/feedback` 且消费 Context，所以必须随界面移到 Page 一侧，而不能跟随 Feedback 服务合包（见[当前 UI imports](../../../my-harness/capabilities/feedback/ui/src/context-composer/service/index.ts)）。内部目录直接导入所属合同/实现，不经自己的根 barrel；对外仅用 exports。

| 旧目录/包分组 | 新归属 | 同批必须修的消费 |
| --- | --- | --- |
| `inspection/{shared,protocol,context,design-context}` 的 4 包 | `inspection-contracts/src/*` 普通目录 | [API contract](../../../my-harness/apps/api/src/sdk/contract.ts)、Capture、Page、Vite、Browser、设计浏览器及 schema 路径 |
| `inspection/{runtime-core,runtime-react,runtime-visual,runtime-browser,runtime-ws-client,client,overlay-agent,audit-core,adapters}` 的 9 包 | `inspection/src/*` 普通目录 | ui-preview、Browser、Page、Runtime-only SDK；更新 `/development-source` 注入和 renderer 单实例约束 |
| `inspection/vite-plugin` | `packages/vite-plugin` 包 | Reading Room/Admin、t3template 和框架示例的 Vite 配置 |
| `inspection/{workspace,page-ui,page-control,client-transport}` 的 4 包 | 前三者入 Page；transport 入 API 的浏览器安全 `/inspection/transport` | Workbench、Page、Browser 和 transport 直连消费者 |
| `inspection/server`、`events`、`apps/api`、`apps/api/hosted`、`workflows/page-review` | API 包内的职责目录；Events 不再独立包 | hosted/Central、SDK、原生独立 server 消费者、保留观察与恢复 reader |
| `feedback/{contract,core,clients,storage,application}` 的 5 包；外层 npm workspace | Feedback 包；取消嵌套 workspace | ui-preview 的 model/storage/files、API、Capture、CLI/Editor/Native、固定资料 readers |
| `feedback/ui`、`apps/inspection-page` | Page 包及其共享 UI 子路径 | Workbench、Browser、专用 Feedback/Governance Workbench；保留 CSS、恢复草稿和 session bridge 单 owner |
| `apps/workbench`、`products/inspection-central` | 普通 `workbench/`、`service/` | [prepare.mjs](../../../my-harness/products/inspection-central/prepare.mjs)、资产 accessor、Docker/run/admin；重写构建闭包选择，不继承旧包路径索引 |
| `capture`、`ui`、`service-contract`、`apps/cli` | 对应保留包 | 独立 package exports 保留，改为根 workspace 依赖 |

必要邻接依赖不能按目录前缀裁剪：Feedback application 实际 `file:` 指向仓库外 `../xschema/capabilities/xschema`，由 xschema 继续维护，迁移不复制其实现。目标需消费可重复取得的明确版本/合法 tarball，保留查询/schema/standalone 资源；不可留下依赖作者机器兄弟目录的生产安装。`tools/local-trace` 出现在[旧 Feedback 准备脚本](../../../my-harness/.tools/feedback-development/develop.mjs)，本轮未在主集合源码/manifest 查到直接引用，先保留为待确认的开发/传递前置，不据脚本位置强搬。Vite、React、oRPC 1.16.1、Zod 4.6.7、ws、SQLite 原生依赖及 Pickr patch 均需在新闭包中有明确归属。

## 开发与迁移步骤

目标日常流程是根目录一次 `pnpm install --frozen-lockfile`；根 `dev` 协调业务示例、Workbench 和同一服务，根 `build`/`generate`/`check` 按真实依赖执行，改一个功能不再手动依序进入多个 npm/pnpm owner。以上是建议脚本职责，尚未实现，不能当作现行命令。

选 pnpm 是复用现有 Inspection workspace/filter 和 patch 能力，减少两套包管理器的学习/维护；不是因为它可无成本吞并 npm locks。现行环境见[common-development](../../../my-harness/.tools/common-development/README.md)：Node 24.21.0、npm 11.19.0、pnpm 10.32.1，多份锁且 `file:` 会复制产物、要求先构建。新 workspace 建议固定 Node24 与 pnpm10.32.1，以 `workspace:*` 表达内部依赖；一次性生成并审查新锁、peer/dedupe、构建顺序、patch、schema/CSS/源入口。原锁留在原 owner/恢复证据中，不能拼接或手写新锁。

1. **冻结有限迁移清单。** 按上述映射登记当前 exports/声明/资源/真实消费者和源码摘要。保全嵌套 Git、已有改动及源快照；源根没有 `.git`，不能承诺根 `git mv` 或虚构原根提交历史。固定发行、dist/evidence、凭据、安装、数据库、用户草稿不迁。
2. **先换源码归属，暂保旧包名。** 在隔离目标迁入主闭包与必要资源/测试，先用原声明和相近构建方式建立可回退基线；旧开发锁边界可暂存迁移工作区，不能同时修改共享安装。每一批把选定消费者切到目标公共产物，原位置停止拥有该批实现，避免长期双份维护。此步完成仍不算开发简化完成。
3. **统一 workspace，再按表合包。** 先契约/Feedback，再 Capture/Runtime/Vite，再 API、Page、Workbench、服务配方。修正声明、生成器、测试发现、虚拟导入、源码导出、schema/CSS 复制及发行闭包索引。旧 `Feedback UI → API` 编译次序保留；不是所有步骤能由包管理器自动推断。Workbench 资产在 API JS 构建后生成并装入同版发布目录，发布前才检查 assets 完整，避免构建依赖环。
4. **逐组切换真实外部消费者。** Reading Room/Admin、ui-preview、嵌入式 inspection-service 为首批；随后 Browser、设计浏览器、CLI/watch/MCP、Editor/Native/专用工作台。旧公开包名改为新子路径是显式兼容变更，保留参数/结果和身份，不声称 import 自动兼容。需要过渡时只做有 owner、版本、消费者、删除条件的薄包重导出新公开入口，禁止导回旧私有源码；迁移完删除薄包。Agents vendor 和已安装用户版本按各自升级流程处理。
5. **收口开发与发布。** 新开发入口替代三套 `*-development` 编排，不包裹保留其全部旧流程。Central 的运行/Docker 原生构建 profile 与开发锁分开；本地与服务器仍装同一服务。删除旧可编辑实现和失效接线，保留必要历史说明与原产物。回退恢复上一批源码/包及显式配置，不自动回滚业务写入。

运行环境有独立成本：Inspection Server 的 better-sqlite3 12.4.1 与 Central Node24/SQLite13 选择不能静默合并，Node22 认证安装亦不重建。保留部署产物单独锁定/编译原生 addon 的边界，开发 scripts-disabled 安装不等于可运行 SQLite。新包的 `/sdk`、contracts、`/react`/本地轻入口不能经 root barrel 拉入 fs、ws、数据库或完整 Runtime；必要 Node 构造器显式走 `/node` 等入口。

**首个可独立接受的实施单元**是“新仓库共同服务 + 同版 Workbench + Reading Room/Page 接入”：迁入这条路径所需的真实闭包，完成根 workspace、上述主包合并、临时 files/SQLite 反馈读写、一次真实 Runtime 检查与断连撤回、一次未知请求恢复及包外安装。旧包原样迁入只作为中间基线，不能在此停工。ui-preview 底层公开入口在同批验证，防止先封掉已知真实消费者；Browser/Editor/Native/专用宿主按第 4 步续接，不能把其用户安装或系统注册冒充首批已接受结果。

## 有限验收与未决项

迁移实施的接受条件应是以下完整消费路径，而非仅目录存在或全仓类型检查：

| 路径 | 最小有意义的验收 |
| --- | --- |
| 干净开发与外部安装 | 新目录按固定工具/新锁一次安装并构建；打包后在不访问源私有路径的临时消费项目解析声明/资源。内部公开依赖只指向目标；xschema 供应可重复取得。 |
| 普通 React / Page / Runtime | 保留 `/react` 的 SSR/本地能力及 `/host` 的按需增强；Reading Room 一次 HMR/挂载清理、ui-preview 自有/已有 producer 二选一、截图原关联。导航/重连/旧响应不得继承新 Document 权限。 |
| 生产构建 | 复用 Vite 现有正反检查：zero-wrapper、生产移除调试导入/保留标记/虚拟生成物、按请求取证；设计发布是显式惰性 JSON，不混同调试注入。 |
| 同一服务与嵌入 | 新 Central 本地和 Docker 候选；同版 Workbench；已有后台 `/binding` 不另开 listener，静态资产真实可用，显式外部 origin/权限保持。关闭先停止接纳、取消观察、排空，再释放借用 provider。 |
| 反馈与恢复 | files、SQLite 分别用新的临时数据完成创建→回复/资料→读取；固定资料字节和引用不变，缺失成员/部分结果可见；一次未知提交保留原请求回查，不能重复派发。另验 Inspection 原生认证/历史并未被 HTTP token 或 Feedback 权限替代。 |
| 专用消费者 | CLI 的读取/watch JSONL、有限 MCP、Browser/Editor/Native/专用工作台各按其实际迁移范围验收；未迁平台仍走可取得的新公开包，不使用失效旧私有路径。不要求本轮设计提前执行所有平台验收。 |

尚需实施前确定：xschema 可取得产物和许可/资源清单；原生依赖的两个运行 profile 如何在新锁/发行中表达；哪些已安装用户需要旧包名过渡；`local-trace` 是否仍是有效传递/测试依赖。目标 API 合包的安装成本、Page 共享 UI 子路径粒度需用上述包外消费证据确认，不能仅凭本次静态判断宣布通过。

本设计已确认结构、主要声明链与代表消费者的源码关系；未验证新结构的编译、运行、性能或线上兼容。现有复杂页面性能问题仍归原 owner，不把包合并当作性能修复。本任务完成设计交接，搬迁、安装、数据升级和发布仍是后续工作。


## 实施状态（2026-11-15）

本仓为现行源码 owner：10 个公共 workspace 包、普通 Workbench/Service 应用目录、9 个实际平台宿主。原细包已成为内部目录，没有旧包兼容壳。公开入口精确到 [package manifests](../../packages)，原文件摘要、迁移路径与消费者变更在 [source map](migration-source-map.json)。原仓相关 AGENTS 已冻结为历史快照，现有固定发行、Agents vendor 和用户安装仍由各自升级流程维护，没有在迁移中覆盖。

- 现行工具固定为 **Node24.21+ <25 / pnpm10.33.0**；原建议10.32.1被真实安装生成的根锁替代。根 install/build/build:hosts/generate/check/dev/pack:all 是日常入口；只有 Service 生产候选和外部消费者各自拥有真实安装锁。xschema 独立 owner 的私有 tarball、SHA256、许可现状与更新步骤见 [vendor](../../vendor/README.md)。其 bundled local-trace 是有效传递供给，无需在本仓再造一个内部包。
- 编译采用原生 TypeScript 模块树与声明输出，保持 import.meta.url、YAML/schema、CSS、查询和源码开发入口语义；不把全部包统一 bundle 成单文件。Workbench 在 API/Page 构建后生成，包装进 API 的同版 assets；`bundledWorkbenchDirectory()` 不导入服务或 UI。Capture 的平台公开根全部进入干净编译清单。
- Page 的 HMR 模块从 Vite optimizeDeps 排除；Reading Room 仍去重 React/ReactDOM。根 dev 为每个数据实例选独立优化缓存，避免并发实例互换虚拟配置。认证启动的 authored entry 由 pre HTML 钩子移除，再由公开可信宿主注入。原生 Runtime/Page 连接 ticket 与公共 Feedback actor 各自执行既有授权边界。
- Feedback `/model` 与 `/history-model` 显式区分；API `/sdk`、Page `/react` 保留浏览器/SSR边界。API 对外声明所需 `@types/ws` 由包供给。CLI 原有 endpoint 配置现在能在读回配方中保留前缀，API 原生 Zod schema 同步增加 endpoint 分支；origin 分支保持兼容，双方同时指定仍拒绝，不在 adapter 里丢弃 mount。
- Central 使用新的 `service/prepare.mjs`，只选择 API 的公共依赖闭包 tarball，生成便携 npm 锁。**SQLite12.4.1 开发 / SQLite13.0.3 生产**保持独立选择，Linux Docker 在候选目录编译原生 addon。生产运行直接从 API accessor 取 Workbench，同一个 createHostedApi 亦用于本地开发。没有业务数据迁移或线上发布。
- ui-preview 的真实 owned/external Client 路径切到新入口；Admin/Next 的精确 manifests/adapter入口切到 tarball，均在隔离目录生成实际锁，原共享 node_modules 未改。Admin pnpm 为私有 tarball 显式设置同版 overrides，防止传递依赖回到不存在的 registry 包。Next 停止从旧 runtime-react 私有源码构建 cache，改为检查已安装公开模块。完整 Next 应用运行、系统 Browser/VSCode/Native 注册和已安装用户升级不冒充本轮有限验证。

已执行的有限验证：无依赖/无 dist 副本的 frozen install、全主包和九宿主构建、生成；主包仓外安装与 strict/exactOptional 声明、SSR、资源、files/SQLite；4430模块浏览器闭包无Node provider；真实认证 Runtime/Page交互、业务点击、源码/宿主HMR、单owner与dispose撤回；ui-preview owned的HMR/iframe/撤回/生产排除，以及 external借用/禁止第二producer；Admin3977模块生产构建、Next已安装公开入口；root检查78 Node +28 Vitest、平台11项通过。检查覆盖拒绝、未知结果原请求回查、恢复、认证与事件/旧响应fencing。性能不在本轮声明之内，较大 Workbench chunk 的现有告警不因此消失。

最终9宿主tarball仓外安装/CLI-MCP help已通过；Linux Docker最终候选和容器内4次public/token/原生WS/精确重启回读smoke已通过。当前local Page真实提交→前缀listener→独立SDK与Workbench同记录也通过。原样迁入旧示例3条UX suite仍有2条过时选择器失败，不作为通过项，详见其README。Docker Hub直连超时由同版镜像站解决，未换用较旧本机镜像。实际命令、证据和边界由[实施任务](../../.controller/tasks/inspection-feedback-migration.md)记录。入口与运行步骤见[根README](../../README.md)。历史段落中的“尚未实现/未运行”仅描述原设计时点，不覆盖本节实际证据。

## 后续维护收敛（2026-11-15）

当前职责、保留十个公共包的消费者/环境依据和根命令见[维护地图](../maintenance.md)，执行与验证见[清理任务](../../.controller/tasks/workspace-maintainability.task.md)。Feedback 专用工作台的浏览器 UI 已并入父 host 的普通 `ui/` 目录，统一 manifest/根锁/build/test；旧独立安装快照和失效 candidate recipe 已删除，准确 disposition 保留在 source map。迁移来源摘要与原始 fixture 保持历史语义；实际历史 reader/资料不因清理删除。开发接入方式以根 README 为准。
