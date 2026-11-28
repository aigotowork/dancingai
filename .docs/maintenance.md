# 维护地图

根目录是唯一开发 workspace：一次 `pnpm install --frozen-lockfile`，主包 `pnpm build`，平台宿主 `pnpm build:hosts`，合同投影 `pnpm generate`，核心检查 `pnpm check`。`pnpm dev` 自动准备主包和同版 Workbench，不需要预先执行上述维护命令。开发接入见[开发指南](development.md)。每个包的 `package.json#exports` 是公共入口，`src` 子目录是内部职责；不再为 model/storage/client 等内部模块创建 package。

| 维护对象 | 到哪里改 | 保留公共包的实际理由 |
| --- | --- | --- |
| 原生合同、元数据及调用投影 | `packages/service-contract` | Feedback、Inspection contracts、CLI 都直接消费；保持 Zod/oRPC 基础层不依赖数据库或 UI |
| 命令语法、参数及读取配方 | `packages/cli` | API、Page 和 CLI 使用相同纯语法；并入 API 会让纯调用者承担服务依赖 |
| 值、Inspection 协议、Context、设计发布 | `packages/inspection-contracts` | API、Capture、Runtime、Vite 共同消费；服务不应反向依赖浏览器 Runtime |
| 当前反馈、历史阅读、业务、存储、客户端 | `packages/feedback/src` | API、Capture、CLI/Editor/Native 直接消费；这些职责已是同一包内目录；xschema 供给见 vendor |
| Capture 及平台采集适配 | `packages/capture` (`@icomment/sources`) | Page、Runtime、API 及独立 CLI/VSCode/web-sdk 消费；平台入口按 exports 选择 |
| 公共控件与样式 | `packages/ui` | Runtime、Page、Workbench 两种模式、平台宿主共同消费；不导入业务领域或服务 |
| Runtime、React、Visual、Client、Overlay、Audit、对象内核 | `packages/inspection/src` | 独立页面接入与 Page/平台宿主都消费；不与 Node 插桩工具/数据库服务合包 |
| 开发插桩、可信宿主及虚拟入口 | `packages/vite-plugin/src` | Vite 配置在 Node 中执行；与浏览器 Runtime 生命周期和依赖不同 |
| SDK、binding、Inspection server、hosted | `packages/api/src` | 同一实现支持独立服务与已有后台嵌入；通过浏览器 SDK/Node provider 子路径区分环境 |
| Page 与反馈/检查公共 UI | `packages/page/src` | React 本地/SSR、增强 host、Browser/Workbench 都消费；无需启动整个工作台 |
| 默认组合工作台、服务配方、真实样本 | `workbench`、`service`、`examples` | 普通应用目录；Workbench 资产由 API accessor 同版交付；生产服务独立 SQLite13 锁在准备候选中生成 |
| 部署配置与环境入口 | [`deploy/`](../deploy/README.md) | Docker 配方和 Cloudflare Wrangler 配置；领域与存储适配仍归原有包，`service` 保留 Node 运行和候选准备 |
| 可选平台应用 | `hosts/*` | Browser/VSCode/Native/统一 CLI/离线设计阅读拥有实际平台交付与生命周期；本地 Feedback/历史/恢复 UI 在根 workbench/local 下 |

依赖方向：`service-contract → cli / feedback → inspection-contracts → capture / inspection / api → page → workbench` 表示从基础到消费者的构建顺序；精确依赖以 manifests 为准。Inspection contracts 复用 Feedback 的 Annotation/Response 原生合同与领域行为。Vite plugin 消费 Inspection，并在显式 service 模式动态加载 API 以挂载内嵌服务；API 先于插件构建，UI 不依赖领域。API 的 Workbench 资源在 API/Page 编译后生成，禁止从服务导入工作台源码建立运行循环。

四种接入运行样例见 [examples](../examples/README.md)，Node 公共 handler 为 `@dancingai/api/binding#createDancingAI`；Next 客户端配置为 `@dancingai/vite-plugin/next#withDancingAI`，与 Vite 共用原插桩分析和 Runtime bootstrap。

日常定位：修改反馈规则从 Feedback 的当前/历史模型区分开始；增加 HTTP 接口到 API 的 owning binding；改页面呈现到 Page，应用导航到 Workbench/host；改插桩到 Vite plugin，浏览器生命周期到 Inspection。只在真实包外消费、安装环境或交付要求出现时新增包。

Workbench 服务版的当前导航、连接设置、项目源码和旧链接组合归 `workbench/src/product/application/App.tsx`；反馈主体与材料归同目录 `feedback.tsx`、`feedback-evidence.tsx`，开发工具归 `native.tsx` 与公共组件 reader。当前能力及 profile 差异见 [Workbench 领域模型](../workbench/.docs/domain-model.md#当前服务工作区)，后续维护按[工作区 Block 设计](../workbench/.docs/workspace-blocks.design.md)追踪实际 consumer。开发、联调与局域网查看沿用已有 6237 项目实例，不另设预览代理；静态原型仍只提供独立样本演示。

专用本地服务仍从反馈文件读取和写入记录；讨论等查询使用进程内派生索引，首次使用时重建，避免开发版本复用旧关系计划。已有文件、反馈回执和磁盘索引不迁移；中央服务与通用 Feedback 文件所有者沿用各自配置。

## 命令与验证边界

| 命令（根目录） | 用途 |
| --- | --- |
| `pnpm dev` | 自动构建默认开发所需主包与 Workbench，然后启动同端口 Runtime Playground/API/UI；不构建可选宿主或生产样本 |
| `pnpm dev:reading-room` | 显式启动 Reading Room 接入样例，保留原反馈路径 |
| `pnpm check:playground` | 在同一默认开发应用上运行 Chrome 自反馈场景，使用独立端口和临时数据 |
| `pnpm build` | 主包、同版 Workbench、Reading Room 与嵌入样本 |
| `pnpm build:deploy` | 构建或更新部署共用的主包、Page 浏览器入口和同版服务 Workbench；跳过仓库内独立 Workbench、本地宿主和接入样本 |
| `pnpm cli --help` | 统一 CLI；`file` 本地文件，`local` 原历史，其他命令使用公共 API |
| `pnpm build:workbench` / `pnpm workbench --config FILE` | 构建/启动根工作台本地文件、历史与恢复模式 |
| `pnpm build:hosts [host-name]` | 所有或指定平台宿主；只构建五个平台宿主；工作台由 build:workbench 管理 |
| `pnpm dev:workbench` | 本地配置模式 UI 开发；`storybook` / `build-storybook` 由根应用管理 |
| `pnpm check:workbench` | Node/真实 provider 场景与前端公共边界/生产预览隔离 |
| `pnpm check:dev` | 开发增量构建、回滚、监听、进程重启与稳定手动刷新回归 |
| `pnpm check` | 核心迁移行为检查；先 build + build:hosts，不是全仓历史测试总集 |
| `pnpm check:page` | Page 服务/框架/便携交互/CSS 的当前 scoped suites |
| `pnpm check:page-client` / `pnpm verify:page-client` | 统一页面合同、对象句柄及失效、Notes会话、包外声明检查，以及独立Chrome真实消费；入口与完整方法表见 [Page client](../packages/page/docs/client.md) |
| `pnpm check:agent-docs` | 根 docs 的 llms 入口与任务文档链接检查，及原生Feedback合同/OpenAPI/操作表的无写入漂移检查 |
| `pnpm check:runtime-queries` / `pnpm verify:page-agent` | 具名状态/布局原生边界及隔离真实Vite/API/WS/React/Chrome探索，包含四库Canvas统一句柄/PNG、公开组件操作与Notes材料保存；使用和恢复见[Agent文档](../packages/page/docs/agents/README.md)，统一主体入口见[对象句柄](../packages/page/docs/agents/object-handles.md)，图片见[图片采集](../packages/page/docs/agents/capturing-images.md) |
| `pnpm pack:sdk` | 打包可独立安装的 Node SDK；部署构建同时生成托管项目的 SDK 预览包。 |
| `pnpm build:react-vite` / `pnpm verify:react-vite` | 生成 React/Vite 接入目录，并验证真实包外 React、SSR 和源码点选。项目下载 ZIP 由 `pnpm build:deploy` 生成；[应用接入说明](../docs/guides/project-quickstart.md#react)。 |
| `pnpm pack:all` / `verify:distribution` | 公共 tarball 和隔离包外安装、声明/SSR/资源/SQLite |
| `pnpm pack:hosts` / `verify:hosts` | 宿主 tarball 与包外资源、CLI help；不做系统注册 |
| `pnpm service:prepare /absolute/new-candidate` | 构建并 pack 后生成 API 闭包及独立生产锁；拒绝现有目录 |
| `node --test service/test/preparation.test.mjs` | 真实候选闭包/便携锁/资源和覆盖拒绝；不等于候选 npm ci/native smoke |

## 历史与运行数据

本轮已删除的旧细包配置由[清理任务](../.controller/tasks/workspace-maintainability.task.md)记录。旧路径在来源记录、原始 fixture、历史设计/证据以及测试中的字面输入样例保留；当前可运行入口按根 scripts 及各 host manifest 选择。未选择的旧浏览器验收 recipes 保留历史性质，不能作为本轮通过项；不会全局替换历史字符串或重签固定 fixture。历史 reader、schema、资料和 checksum 校验是当前能力，不能因名字含 history 删除。

`.docs/designs/inspection-feedback-migration.md` 的早期调查是历史设计，文末实施状态和当前源码说明现状。`migration-source-map.json` 保留迁移来源摘要；后续删除项有清理 disposition。已删除旧产品阶段实施计划、候选 Client/Source SDK 文档、MCP 工具说明及无人消费的聚合 operations.json；当前原生声明和此维护地图取代其重复说明。具体删除与验证见[简化任务](../.controller/tasks/tool-simplicity-implementation.task.md)。固定 fixture、原始来源摘要及仍有业务意义的历史读取说明保留。

`node_modules`、`dist` 是安装/构建结果；`.local`、私有恢复目录及用户数据库是持久运行资料。禁止递归按目录名清理整个树：会进入依赖和活动数据。构建脚本只更新明确拥有的输出。备份和数据删除需要独立、明确的用户范围。

## 宿主收敛后的边界

`hosts` 只保留 `cli`、`browser`、`vscode`、`feedback-native`、`inspection-design-browser` 五个应用。`@dancingai/cli-host` 交付 `dancingai`，由同一入口执行公共 API、本地文件及历史命令。原 remote/feedback CLI 已不再有独立 manifest 或锁。

原 Feedback/Governance 工作台现在是根 `workbench/local` 内部的本机配置模式，根 build/lock/test 统一管理。它保留完整文件来源、精确深链、正文/附件/回复、评审固定交接、历史与原操作核对，不作为宿主 tarball 发布。默认服务模式保持现有嵌入式启动。

迁移映射、实际验证与历史测试限制见[宿主收敛记录](../.controller/tasks/host-consolidation.task.md)。

## 浏览器入口收敛

`hosts/browser` 默认交付点击扩展图标直接打开的页面启动器，地址配置位于原生选项页，使用 activeTab/scripting/storage 及本机参考图标菜单所需的 contextMenus 权限。页面已有 DancingAI 时唤起原工具栏，否则向原 Document 注入公共 Page browser/global 产物；不再构建 Sidebar、文件工作区、独立 Inspection UI。后台 Worker 由浏览器手势启用页面入口，扩展原生页确认本机参考的保存及交付，并通过图标报告启动失败，地址留空显式使用公共 Page 的无服务模式。当前命令和验证见[Browser 使用](../hosts/browser/README.md)。旧 Browser 测试/文档保留历史身份，独立 native/capture-preview 配方不属于默认启动器。

页面工具栏统一使用收起到圆圈，移除关闭和 Sidebar；想法面板统一完整展开。原草稿、服务地址、反馈和原请求核对规则由公共 Page/Feedback 保持。

本轮验证：Page 源码构建、Browser 构建/类型检查、启动器 6 项场景、Page 面板组合 8 项和本地面板 3 项通过。实际 Chrome 临时扩展验证新注入 HTML 选择、重复唤起和 Reading Room 原面板复用；原页面验证完整反馈布局及 390px 工具栏。Chrome 原生 action 授予 activeTab 后，在同一 popup 文档的扩展页驱动操作；未改已安装用户 profile，未把测试反馈写入运行服务。

后续入口修正：已移除 popup，真实 Chrome 原生 action 直接验证无服务注入、选项页地址保存/清空、新 Document 生效和已有面板复用。Browser 类型检查、6 项启动器测试和构建通过；未提交反馈或修改已安装 profile。

对象内核公共入口为 `@dancingai/inspection/objects`（纯内核）与 `objects/browser`（Document/全局/扩展注册）。统一全局为 `window.dancingai.inspection`，原生访问为其 `.objects`；JSON 调用使用 `window.dancingai.page.objects`。设计、声明和例子见[全局门面与注册](designs/object-inspection/global.md)。

产品面向Agent的任务入口归 [docs/llms.txt](../docs/llms.txt)，全局对象和 Feedback 工作流正文归 `docs/guides`，当前包内指南直接链接到正文。原生Feedback schema仍是唯一操作合同；API generator同时更新包内OpenAPI、docs副本与简明操作表。方法及发布边界见[Agent文档维护](../docs/maintaining-agent-docs.md)。

Workbench随服务挂载提供 `BASE/llms.txt` 和 `BASE/docs/...`。有限发布清单由 `scripts/build-agent-docs.mjs` 拥有，构建/API打包携带assets/agent-docs，不需要运行checkout；源码/设计/维护规则不通过该HTTP入口开放。根generate同时更新文档包，check:agent-docs检查其漂移。
