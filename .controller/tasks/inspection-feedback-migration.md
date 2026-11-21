---
schema: task
status: completed
description: 实施 Inspection / Feedback 精简结构迁移并集成有效消费者。
---

# Inspection / Feedback 迁移实施

依据[提案](../proposals/inspection-feedback-migration.md)与[Delivery](../deliveries/inspection-feedback-migration.md)，落实用户授权的规划、设计及迁移。专业 owner 为新启动的 domain-contracts 实施会话，并组合本项目 coder 方法；Controller/接收者 lome。不再委派。原设计会话 nori 已完成只读设计边界，不再拥有实施资源。

开始条件已满足：[设计Task](./inspection-feedback-migration-design.md)已交付结构、包边界、旧新映射、消费者与验收基线；lome 已接收作为实施基线。用户随后明确说“好，你做好规划和设计，然后去推动吧”，授权实施。直接启动本Task并更新状态，无需等待新消息。你持续负责设计修正、实现、构建与真实消费者集成；遇到普通迁移缺陷继续修正。nori 最初会话的只读范围仅约束已结束的设计Task，不约束本Task。

写入范围：当前项目内与此次迁移直接相关的源码、根package/workspace与锁、构建开发脚本、测试、应用/SDK/平台打包和文档/必要上下文。保留用户已有工具与配置，不覆盖无关工作。源 `../my-harness` 默认只读，只有在新入口实际可用后，可修改确切相关的维护导航、消费者manifest/入口，转向新维护产物；不删除整个源目录、不改固定发行、用户数据、安装或活动部署。不要为了保留旧路径复制一套并行维护实现。

原始规则/协议应先保留，再收拢内部边界；不要将改目录当成完成或将所有旧包原样搬入后结束。若某些包/可选宿主必须暂留，设计记录实际理由、消费者与后续处理，不暗中缩小整体迁移承诺。跨仓库 xschema 保留独立依赖，明确开发与分发供给。外部包名调整及当前消费者接入属于授权内工程工作，避免为每个内部目录生成兼容壳。

允许在本项目或你的隔离临时目录安装依赖、生成真实锁并构建；不要修改原仓库共享安装、native addon或固定构建。网络、原生SQLite、不同宿主等前置按实际证据处理。测试按受影响场景/机制选择：独立安装/构建、浏览器与Node入口隔离、页内接入与生产插桩排除、服务/工作台、反馈持久化与恢复、实际打包/外部消费，以及迁移涉及的可选平台。使用现有有效测试，避免逐包例行重复或另建测试框架。必要的短期本机测试进程使用新临时数据、可用端口并清理。

结果必须可供新维护者从本项目入口安装、开发、构建和理解模块；把规范、资源、schema、patch、生成输入及相关测试随实际实现一起迁入。设计记录实际支持与目标的差异；本Task保留检查命令/结果/限制、剩余消费者和下一行动。完成时向 lome 发送一次可接收交付及证据位置；重大跨域/权限问题及时报告，独立工作继续。

## 实施绑定与当前状态

- 实施 owner：kira（domain-contracts + coder），接收者：lome；2026-11-15 接受绑定。
- 基线：已接收的迁移设计；源仓默认只读，不委派。
- 当前：实现、真实接入、证据与临时资源清理均已交付，lome 已接收；以下早期进行中记录属于实施历史，实际结果以“最终候选与交付边界”为准。

### 首轮源码与依赖结果（历史）

- 已按设计建立 10 个 workspace 包（原细包成为内部目录），迁入 Workbench、Central 配方及 Reading Room/embedded/watch 样本；精确映射与原源码摘要见 `.docs/designs/migration-source-map.json`。原仓实现尚未切换，待新入口真实可用再改其维护导航/消费者。
- 根 pnpm 10.33.0 / Node24 已完成真实安装；新版锁由 pnpm 生成。保留 Pickr patch；SQLite addon 只在本仓安装。
- xschema 从独立 owner 已构建产物取得 tarball（包含其 bundled local-trace/service-contract），保存于 vendor；不复制 xschema 实现为 workspace。当前没有覆盖本仓/源仓的 CBM 索引，调查使用源码与 manifests，未借用无关 xpm 索引。
- 当前进行合包后的声明/运行产物构建，随后修正生成资源、统一 dev/check/pack 和实际消费者。

### 实施接入与收口（历史）

- 十个公共包已真正合并并编译；额外九个宿主保留平台边界，根 build:hosts 已全通过。Root dev 使用同一个 createHostedApi、同版 Workbench 和 Reading Room/Page；真实 Runtime 可读原 ReadingRoom / ArticleReader 身份，Page 使用独立原生 Client authority，并单独接 Feedback/Context 服务。
- root frozen install 已通过；另在 `/tmp/dancingai-clean-kira` 无 node_modules/dist 副本完成固定锁安装，正在全量干净构建/宿主生成复验。主包曾暴露 Capture 根文件清单缺项，已按 public exports 补齐而非依赖旧 dist。
- 独立 tarball 消费已通过 SSR、浏览器不含 Node provider、schema/Workbench 资产、files/SQLite 写读。严格声明检查发现 API exported ws types 未供给，已补到 API dependencies，正在复验。
- Central prepare 已重写为公共 tarball 闭包；独立实际 npm 锁和 SQLite13 native rebuild/query/公共资产检查通过。开发 SQLite12 和生产 SQLite13 明确分开，Docker 候选仍待最终产物验证；未部署。
- ui-preview 已实际改用新公共导入和 tarball；隔离副本完成自有 producer（HMR/iframe/清理/生产排除）及 external-client 借用/禁止第二 producer/撤回路径。原共享安装未改。Admin/Next 精确消费者 manifests/入口已切换并隔离生成新锁；Next public-entry 供给已通过，Admin 隔离安装仍在执行。
- API/watch/CLI/MCP/恢复组合首次53/54，唯一失败为 MCP 旧 coverage.scope 夹具，修正为原生 selection 后 MCP16/16。Browser/Native/Editor 有限检查首次8/11，Editor旧观察夹具缺 selection/resource version，修正后4/4。最终 root check 尚待收口。
- 旧相关 owner 已加只读历史快照维护导航，转到新源码，不删除固定发行/用户安装。旧开发编排标为历史入口；本仓没有细包兼容壳或第二套可编辑实现。当前文档/原始摘要映射持续随修复更新。

### 主链最终验证（已通过）

- `pnpm check`：78/78 Node + 28/28 Vitest；认证、listener-free嵌入、files/SQLite、不可变重启恢复、unknown不重发、SDK/CLI watch、MCP真实stdio/远程wire、事件fencing、Page旧选择和Vite生产排除。首次并行运行曾有冷启动超时；统一检查改为文件串行，不放宽领域超时，全部通过。
- `node scripts/verify-browser.mjs`：全新临时SQLite、独立端口/缓存，原组件读取→Page展开→业务点击→源码HMR→宿主HMR→同版Workbench→dispose撤回全部通过；宿主仅剩一个，原借用lease变revoked，公开Runtime撤下，工具DOM清空。临时进程与数据由脚本finally清理。测试探针只保留closed shadow引用用于观察，不改变产品shadow权限。
- `node scripts/verify-distribution.mjs`：独立tar安装、strict/exactOptional声明、SSR、schema/Workbench资产、files/SQLite、4430模块浏览器图无Node provider全部通过。
- `/tmp/dancingai-clean-kira`：不含源仓安装/既有dist的副本，`pnpm install --frozen-lockfile`、`pnpm build`、`pnpm build:hosts`、`pnpm generate`均成功。初装尚无构建CLI时的bin链接警告不代表缺依赖；产物构建与仓外实际CLI入口已另验。
- 平台有限检查：Browser受控DOM/闭包、Native实际协议、Editor会话/原观察详情共11/11；`pack:hosts` / `verify:hosts`完成所有9宿主tarball仓外安装、实际CLI/MCP离线help和运行资源检查。未对用户浏览器/VSCode安装、native messaging系统注册或旧已安装版本执行升级。
- ui-preview隔离副本：owned真实浏览器HMR/实例状态/旧epoch/iframe/Pick/清理/生产排除、external借用Client/无第二producer/撤回均通过。Admin隔离frozen install + 3977模块Vite build通过；Next工具独立npm ci与公开入口resolve通过，未声称完整Next应用运行。消费者锁已在最终tarball后重新生成并回写；原共享安装未改。
- Docker Hub直连HEAD超时；相同官方Node24.21镜像通过`docker.m.daocloud.io/library/node:24.21.0-bookworm-slim`镜像站成功取得，正在执行完整Linux候选构建。生产profile本机隔离npm ci + SQLite13 ABI query/公开资产此前通过；Docker完成与否另记，不将镜像拉取当作运行通过。

### 最终候选与交付边界

- Docker最终公共tarball候选已构建成功：`docker build --build-arg NODE_IMAGE=docker.m.daocloud.io/library/node:24.21.0-bookworm-slim -t dancingai-inspection:kira-migration /tmp/dancingai-service-release-kira`。同一Node24.21官方镜像经镜像站取得，Linux内编译SQLite13。`docker run --rm --name dancingai-kira-migration-smoke dancingai-inspection:kira-migration smoke`通过4次public/token启动、优雅退出、Feedback/Context/原附件图像精确重启回读、原生WS ticket分权与私有配置不变检查。没有部署、发布或系统注册。
- `service/package.production.json`、`service/package-lock.production.json`保留实际验证的独立生产profile；prepare会从新tarball重建真实锁，不以根开发锁替换。最终私有tarball consumers锁已重新生成，未修改原仓共享node_modules。
- 当前嵌入式真实路径 `pnpm verify:embedded`通过：local Page选择原HTML对象、填写、只提交一次，前缀existing listener提供同一个服务，独立公开SDK读回相同正文/引用，Workbench读取同一个feedbackId。示例场景真实浏览器build和公开声明检查已通过；缺失的场景直接依赖lucide-react补在根开发依赖，并由统一build构建场景资产。
- 原样迁入的三条旧示例UX suite不作为通过项：2条失败、1条通过，失败断言使用现已移除的“反馈服务已连接/连接与保存设置”等控件。相关README已明确其历史边界；没有通过修改产品恢复过时控件、放宽结果或把旧suite冒充本轮通过。当前主链由上述真实Page提交与Runtime/HMR、服务重启回读分别证明。Next完整应用、用户已安装Browser/VSCode/Native注册及升级、现有复杂UI性能不在已验证范围。
- 源码、设计、资源、patch和原始生成输入已入本仓；schema/YAML/CSS/queries与公开声明均按实际入口打包。旧复制的安装锁/目录索引退入migration-history，原型固定distribution不迁为实现。source map记录原摘要、当前路径、排除固定产物和确切消费者切换。
- 日常入口见[根README](../../README.md)，持久证据见本Task下[evidence](./evidence/inspection-feedback-migration/)：clean-install/build/hosts/generate、check、platform、browser、distribution、host-distribution、ui-preview、Admin/Next、Docker及embedded日志。关键有限结果：78 Node +28 Vitest、11平台项、2读配方项通过，严格包外安装与真实浏览器主链通过。没有声称全面UX、跨平台安装或线上兼容已经覆盖。


### 完成与接收

kira于2026-11-15完成本Task授权的迁移实施并交付lome。当前入口不是只读设计或旧包复制：源码owner、10公共包、9宿主、统一开发/构建/生成、真实Page/Runtime/嵌入式/Workbench、仓外安装、Linux生产候选均可使用。Docker候选本机镜像为`dancingai-inspection:kira-migration`（image ID `sha256:95f095b359c566fafdc3b6723b9b5bd2d3c93120ca42f8a542d64b252484a8e0`），保留供接收者审阅，不是活动部署。

任务自有开发进程、浏览器、容器已退出，私有`.local/development`和隔离临时安装/数据已清理；日志保留在上述evidence。根dist/tarball与本机候选镜像是可审阅构建产物，不提交用户凭据。没有进行npm发布、原仓共享安装改造、线上迁移或系统注册。旧UX suite与完整Next应用/已安装平台的未验证边界如上，接收者不应从有限通过推断这些范围已接受。
