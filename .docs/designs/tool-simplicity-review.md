# DancingAI 工具简洁性审查

审查：guru，2026-11-15。状态：审查完成，建议未实施。当前维护模型沿用 [maintenance](../maintenance.md)，不另建架构、任务或流程体系。

## 产品判断

**默认本机／可信局域网工具不需要 token。建议页面、Workbench、保存记录、CLI、MCP 都直连同一个工具服务，默认无认证。** 当前默认 `lan` 免去了部分浏览器输入，却仍依赖完整认证基础设施；这不能称为取消认证。用户要完成的是打开页面、检查组件、提交反馈、读取／处理记录，现有源码没有证明这些默认场景需要租户隔离、凭据轮换、角色授权或短期票据。

最主要的过度设计是把共享远程服务的授权模型放进日常工具的必经路径，然后给每种消费者补免输入通道。问题不在“十个包太多”，也不在有类型合同、状态管理和持久化，而在简单任务必须维持多种准入语义，且不同消费者的通行条件不一致。

无认证意味着能够访问监听地址的人可以使用所暴露的工具能力，不提供用户间隔离；这正是此处单人／可信协作 LAN 的产品选择。默认监听 loopback，用户选择 LAN 地址时向可信局域网开放即可，不再要求项目 token、证书或 operator 操作。Host／Origin／跨站请求限制可独立保留，用于阻止浏览器误调用；它们不是身份认证，不能据此再引入票据。公网多人托管如有明确消费者，再单独选认证配方；其假设不能反过来决定默认工具架构。

## 依据、方法与抽样边界

读取根规则、共享原则、项目补充、Coder／implementation、`architecture-quality-review`、工具体验与界面审查入口；以当前 manifest、启动脚本、原生合同和真实消费者为依据。采用责任关系、主路径和失败分支的静态走查；用户是能启动开发工具、希望少配置的本机／可信 LAN 使用者。以下体验成本是源码可推导的步骤或专家判断，不是用户测试或耗时测量。

应用 [codebase-memory](../../.agent-guides/local/skills/codebase-memory/SKILL.md) 查询绑定时，只返回旧根 `/home/long/works/longwork/xpm`，没有本 checkout `/home/long/works/longwork/dancingai`；因此没有使用旧索引证明调用、缺失或未使用关系，也未新建索引。以维护地图定向读取源码回退。下列行号以本次读取版本为准；所有证据均为源码／公开文档，不读取运行配置内容或凭据。

覆盖十个公共包、根 scripts、service、workbench、examples、vendor，以及九个可选 host 的 manifest／构建选择；深入默认认证、路由、SDK 和 CLI/MCP，其他区域做入口／责任抽样。没有逐行审查 React/Visual 算法、所有存储迁移、编辑器恢复、浏览器权限、CSS/无障碍、所有历史格式或每个测试。不宣称发现全部问题、模块无循环或可直接删除整个子树。旧 Task、旧目录名和历史 recipes 只作背景，不作当前默认行为证据。

本轮只写本文：未修改源码，未安装、构建、测试、启动／停止服务、迁移或读取活动数据库，未清理 `.local`、`.recovery-private`、`node_modules`、`dist`，未 stage／commit，未委派 Agent。Mermaid 仅检查文本结构，未渲染。建议的未来验证列于后文，不冒充本轮执行结果。

## 当前真实调用链

下图是调用／组合关系，不是所有静态 import 的完整依赖图；虚线是用户或可选消费者入口。

```mermaid
flowchart TD
  D[根 pnpm dev] -->|startDevelopment| S[同一 Hosted API + 两个 SQLite]
  D -->|启动 Vite| R[Reading Room]
  D -->|启动 Vite| W[Workbench HMR]
  S -->|bootstrap| P[operator / project / review / credentials]
  R -->|私有配置| V[Vite 角色票据 broker]
  V -->|Bearer 换票| S
  R -->|票据认证再注册| N[Inspection WebSocket]
  S -->|组合| N
  R -->|public HTTP| F[Feedback / Context]
  S -->|组合| F
  U[API 挂载的 /ui/] -->|public discovery| F
  U -->|LAN 自动换票| N
  L[保存记录直链] -.->|仍需项目 Bearer| B[saved-record binding]
  S -->|组合| B
  C[CLI / MCP] -.->|共同 SDK| A[native 与 portable 两套调用表面]
  A -->|项目 Bearer RPC| B
  A -->|nativeCredential + clientOrigin 换票| N
  A -->|portable public HTTP| F
```

| 路径／分支 | 当前源码依据 | 对用户的真实影响 |
| --- | --- | --- |
| `pnpm dev` | `package.json:12`；`scripts/dev.mjs:8–30` | 根命令默认 `lan`；先启动服务，再 Reading Room 和 HMR；有统一关闭入口，这是应保留的简化。 |
| 首次实例初始化 | `service/development.mjs:12–34,46–57` | 创建 Inspection 和 Feedback 两个 SQLite，operator secret、project、review、runtime/editor 凭据，以及两个私有 JSON；多数自动执行，但维护／恢复负担存在。默认反馈已经是 `public`。 |
| 已有数据库缺私有回执 | `service/development.mjs:15–20` | 明确拒绝启动；必须恢复 `private.json` 或换数据目录。对“继续用原记录”的工具用户是额外门槛，不能推荐换目录掩盖数据连续性问题。 |
| 换 IP／端口 | `service/development.mjs:36–43` | origins 数组变化默认拒绝；要求备份后显式 `DANCINGAI_DEV_ADOPT_ORIGINS=1`，再用 operator 修改持久项目 origins。即使没有新身份需求，网络位置变化仍变成管理操作。 |
| 页面接入 | `examples/reading-room/vite.config.mjs:11–18`；`packages/vite-plugin/src/trusted-host/remote-development.ts:42–58,64–97,113–118` | 读取 owner-only、非符号链接且位于 Vite root 外的配置；匹配端口；LAN 仅令 `authorizeDocument` 返回 true，仍为 runtime/client 分角色签发票据。样本自动接入，不代表接入任意用户项目不需这组配置。 |
| 实际票据链 | `packages/vite-plugin/src/trusted-host/broker.ts:44–46,69–110`；`packages/inspection-contracts/src/protocol/service/auth.ts:24–27,58–79`；`packages/inspection/src/transport/connection/runtime-authentication.ts:20–35,40–79` | broker 持有文档／票据状态、重复票据摘要，客户端验证绑定、30 秒票据和时钟；连接后还有认证注册。隐藏输入没有移除这些失败面。 |
| Page 反馈／Context | `examples/reading-room/src/inspection-page-host.mjs:17–28`；`service/development.mjs:55–57` | 页面 discover/openFeedbackClient 和 Context 留存都不传 token；这是已有可复用的直接访问方向。当前挂载仍等待原 runtime ready，不能只删 token 表单便声称页面链已简化。 |
| API `/ui/` 工作台 | `packages/api/src/hosted/binding/service.mjs:81–85`；`workbench/src/service-feedback/admission.tsx:45–51,99–101` | API 注入入口并自动 public 连接；用户不需要再手填凭据。 |
| HMR `6296/current.html` | `workbench/current.html:1–2`；`workbench/vite.config.ts:6`；`workbench/src/service-feedback/connection/bootstrap.ts:7–17`；`admission.tsx:48–51,139–144` | HTML 没有 API bootstrap；Vite 仅代理请求，没有注入入口。按这些源码，首次打开会进入连接设置，需填写服务地址并选择 public；不是 `/ui/` 的自动接入体验。此项未以浏览器运行验证。 |
| Workbench 检查与内部历史 | `workbench/src/service-feedback/NativeInspection.tsx:24–43,51–63`；`native-transport.ts:26–42`；`packages/api/src/inspection/server/transport/http-control.ts:125–139` | LAN 自动连接，浏览器不带凭据，服务代用 editor 凭据换 client 票据；内部“保存的 Review / Issue”沿该连接读取。不可误报为这里也必须输 token。 |
| **保存记录直链** | `packages/api/src/hosted/binding/service.mjs:51–70`；`binding/saved-records.mjs:34–37,44–60,70–84`；`hosted/record-page.mjs:6–9`；`hosted/reader.mjs:11–28,40–53,81–85,104–105` | **默认 LAN 也阻塞。** 默认 portable 项目仍注册 saved binding；页面展示 token 表单，没存 token 不发读取，数据路由始终 `authenticateNative`，没有 LAN/public 分支。Workbench 内部历史能读，不代表直链能读。`hosted/client.mjs:19–32` 仍公开生成此类链接；未断言当前 Page 的每条复制动作都使用它。 |
| CLI 与 MCP | `hosts/remote-cli/src/cli.mjs:12–25`；`hosts/feedback-cli/src/current-files/client.ts:56–67`；`hosts/feedback-mcp/src/service/main.ts:29–34`；`service/catalog.ts:44–50` | 都消费共同 Client，复用方向正确。但工具目录同时暴露 native 与 portable，访问条件不统一；并非所有命令都需 token。 |
| CLI/MCP 的具体阻塞 | `packages/api/src/sdk/client.ts:20,30–46,58–70,88–89`；`sdk/runtime.ts:25–39,47–60`；`packages/cli/src/connection.mjs:5–34` | portable public 反馈可不带 token；原生 `feedback.*` 走项目 RPC，其服务仍验 Bearer；Inspection SDK 无视浏览器 LAN 便利路径，硬要求 `nativeCredential` 和批准的 `clientOrigin`。`icomment file` 使用前者的 native Feedback，不能把 public discovery 成功当作该命令已可用。 |
| MCP 首次配置 | `hosts/feedback-mcp/src/service/configuration.ts:16–23,35–52` | 当前 service 入口必须绝对 `--config`、schemaVersion、显式 profiles、connection。无参数仅 help；对简单连接，这是比 endpoint 更重的配置成本，属于宿主策略，不是 MCP 协议天然要求。 |

## 优先简化方案

### P0：默认改为真正的无认证直连，整组收敛

不是继续增加 `lanAccess`、自动代填 token 或一个永远通过的授权回调。目标调用链是：**启动本机服务 → 页面／Workbench／CLI／MCP 连接 endpoint → 原生校验后的领域操作 → 保存／读取原记录**。runtime/client 仍是两种连接职责，但不是两种凭据角色；project/review 可保留作数据分组，不作为用户先取得权限的条件。

| 成组处理的文件簇 | 应删除／收敛的内容 | 影响与保留项 |
| --- | --- | --- |
| `service/development.mjs`、`scripts/dev.mjs`、Reading Room Vite 接入 | 默认链移除 operator bootstrap、runtime/editor credential 创建、`private.json`／`reading-room.private.json` 认证依赖、adopt-origins 管理步骤、token/lan 访问模式选择。只保留监听地址、端口、数据目录和非秘密实例／分组标识。 | 旧数据库不能因为私有认证回执缺失而无法打开；不能为了省配置重新创建 project/review 或换空数据库。初始化／迁移仍需检查真实 schema。 |
| Vite `trusted-host/{remote-development,server-ticket-issuer,broker,document-approval,options,contracts}` 及其启动生成代码 | 默认页面不经过票据 broker、文档批准 socket、Bearer 检查或认证后动态加载入口。源码插桩、Runtime 注入、Page host 和 screenshot provider 接入继续保留。 | 减少配置权限、文档审批、时钟、票据、角色两套插件参数；专属 token／批准模式若无实际消费者可连同独立 CLI/测试删除，有消费者则移至显式可选接入。不要直接删整个 Vite 插件。 |
| API `hosted/{composition,access,binding/service,binding/saved-records}`、Inspection `authenticated-binding`／`transport/{http-control,connection-authority}`／`application/{auth-service,context}` | 默认组合不再要求 `hosted + durable-v1` 等同认证模型；不签发／消费票据、不复查 credential revision、不以 operator 授权本地所有操作。保存直链和附件与 Workbench 走同一无认证读取。 | 保留 durable 数据服务和事务；默认使用固定本地行为人即可，不伪造一张永久 credential 来迁就原接口。原认证实现如保留，只进显式远程配方；默认不应启动其工作。 |
| Inspection contracts `service/{auth,model}`、浏览器 runtime/client 的认证 lifecycle、SDK `runtime.ts`、Workbench `native-transport.ts` | 默认连接删 acquire-ticket→authenticate→authenticated-register 前置步骤，统一普通注册／会话查询；去掉默认必须的 nativeCredential/clientOrigin 和 token 存储／清除 UI。 | 保留 sessionId／连接代次、角色消息分流、输入与结果校验、超时、取消、重连和资源释放。认证 freshness 与真实页面 freshness 是两回事，后者不能跟着删。共享类型文件只移除认证专属成员，不能整文件删除。 |
| CLI connection/parser、MCP service config/catalog、Workbench admission、saved reader/client | 默认只需 endpoint；同一领域动作选一条常用路径。reader 自动读取，CLI/MCP 无需去找隐藏 editor token，免去独立 origin。普通入口不展示四种访问模式或重复 native/portable 工具名。 | 旧凭据字段仅属于可选远程兼容配置；MCP 允许简洁 endpoint 启动，默认提供常用反馈／检查工具，profiles 留高级选项。先统一调用语义，再删重复投影，避免现有命令被悄悄映射成不同效果。 |

**持久化与认证要一起解耦，不能简单切到 legacy-local 就宣布完成。** `hosted/composition.mjs:16,39` 当前强制 durable authenticated binding；`inspection/server/authenticated-binding.ts:51–62,89–94` 把 SQLite foundation、权限上下文与持久 Issue 服务绑在一起。已有 `inspection/server/local-binding.ts:50–67,118–124` 是无认证参照，但其 volatile/file 存储和既有 durable Review/Issue 数据不是已经证明可互换的模型。应复用持久领域服务，让本机组合直接调用；不新建一套“简版数据库”，不降级历史读取。

迁移影响应明确：保留原 project/review/runtime/issue/feedback/resource ID、数据库、附件、Context 引用和旧直链；读取旧数据不要求恢复秘密。已有 credentials/tickets 可先留在数据库中成为不使用的旧记录，不能把认证简化变成破坏性删表或顺手清理活动数据。旧记录 actor 是历史事实；新的固定本地 actor 不回填／重签旧记录。将来删除远程认证源码，不等于必须删除其历史数据或历史 reader。

### P1：缩短首次使用和默认维护路径

1. **入口一致。** `/ui/`、HMR 页面由同一非秘密 endpoint 供给自动连接；Page 接入只需插件／一个工具 endpoint，默认分组自动选择。HMR 用代理和开发 bootstrap 解决地址供给，别让用户了解“宿主会话／公开／服务凭据”才能开工。
2. **默认安装后启动，不先跑全交付矩阵。** 根 README:7–17 把 build、全部 hosts、generate、check 排在 dev 前；`scripts/dev.mjs` 不自动构建，而 API/Workbench 需要构建产物。建议保留必要的主包／工作台准备，做到首次 `pnpm install` 后 `pnpm dev` 自行完成必要准备，后续直接启动；不要声称当前已支持全源码免构建。
3. **可选宿主退出日常必经路径。** `scripts/build-hosts.mjs:5–8` 无参数构建全部九个 host；默认 web 工具不消费这些独立平台产物。选择某宿主才构建／验证该宿主。`scripts/check.mjs:5–18` 当前核心检查还含 CLI/MCP 迁移场景，维护时应按受影响边界选择，而不是让用户开工具先运行全部验收。
4. **减少同义协议面。** `sdk/contract.ts:11–19` 同时有 native `feedback/context/inspection` 与 portable；`sdk/client.ts:58–89` 为它们选择不同传输，`hosts/feedback-mcp/src/service/catalog.ts:44–51` 同时投影两组。默认以当前服务的反馈、Context、会话／检查动作组织一套调用；native project 表面只留已确认的兼容消费者，逐步移除重复授权、locator 转换和重复命令。不是把底层文件路径、space ID、runtime session ID 混为一个无类型字符串。

期望首次使用路径：源码开发者一次安装后 `pnpm dev` → 打开输出的业务页和工作台 → 检查／提交／读取；LAN 仅选择监听 IP（数据目录可选）；CLI 指定 endpoint 后调用，MCP 在其宿主中注册 stdio 命令和 endpoint。业务工具里的选择页面、输入反馈正文、选择目标是必要步骤；领取凭据、项目授权、origin 迁移、填 MCP schemaVersion 不是默认任务步骤。以上是目标，不是本次交付的新命令。

### P2：生产能力与交付能力逐项处置

| 能力 | 当前事实／证据 | 专业建议 |
| --- | --- | --- |
| 独立服务／嵌入后台 | `hosted/host.mjs:9–16`、`binding/service.mjs:26–32`，有 listener 与 listener-free 组合、owned/borrowed 实际区别 | 保留。两种真实部署需要不同资源所有权，不能按层数判定冗余；默认组合仍应直接。 |
| Central 多项目、凭据轮换、HTTPS 管理 | `service/run.mjs:23–41,54–55`；`service/admin.mjs:28–54,80–87` | 从默认工具剥离。若确有当前远程多人消费者，可作为显式受保护服务配方维护；若没有，建议删除该配方和专属授权代码／命令／测试，而不是永远承诺支持。仅凭源码存在不能认定有在用部署，本轮未访问活动实例。 |
| S3、webhook、worker／retention | `inspection/server/infrastructure/blob-s3.ts:8–17`、`webhook-publisher.ts:12–18`；`service/run.mjs:27–40` | S3/webhook 的存在有扩展含义，但当前 Central 配方明确选择 filesystem；默认开发配方未配置 operations。默认不应引入这套配置。无明确外部消费者则删未使用的远程 provider、签名／投递专属能力；有消费者则保持可选。清理期限和本地附件完整性单独判断，不能连数据保护一起删。 |
| 独立候选与 SQLite 双版本 | `service/prepare.mjs:8–9,26–45`；根 `package.json` 的 SQLite 12 与候选 override 13 | prepare 确实要求 build+pack、全新目录、生成独立 npm 锁；它没有被 `dev` 调用。可选交付不算普通用户现有强制步骤。固定候选／拒绝覆盖很合理；双 native 版本带来兼容矩阵，未见必须分叉的源码理由，建议统一一个已验证版本。无独立交付需求时删除候选专用配方，不让它影响日常启动。 |
| 十个 tarball、版本配套 Workbench | `scripts/pack.mjs:14–37`；`scripts/build.mjs:9,48–53` | 维护地图已合并内部细包，SSR／Node／Vite／独立消费边界合理。暂不再次全仓合包。tarball 与同版资产对仓外安装有价值；主 build 顺带构建样本可拆成按需命令。避免另造分发系统或要求日常 dev 先 pack。 |
| schema／CLI／MCP 生成 | `scripts/generate.mjs:4–6`；`service-contract/src/projections.ts:18–49,53–79` | 保留单合同投影，优于手写三套 schema。先收敛产品表面再减少生成项；不以“生成了很多文件”作为删除 Zod/oRPC 的理由，也不替换成新框架。 |

“留可选”不是默认认可全部生产代码永久存在：被默认工具使用的领域功能保留；有明确消费者的远程能力隔离；仅推测将来会用的功能应删除。删除前只需核对相应实际消费者和兼容承诺，不新增全仓治理／审批体系。

## 主要维护区域的覆盖与保留判断

| 区域（沿维护地图） | 本次抽样／判断 |
| --- | --- |
| `service-contract`、`cli` | 读原生投影与连接语法，追至 remote CLI、icomment、MCP。共同合同合理；配置优先级和两类 token／origin 在默认场景过重；收敛调用表面比重写 parser 更有价值。 |
| `inspection-contracts` | 读 binding／ticket 守卫、TTL、preset 数据模型；认证和 durable 混合是重点。保留普通 RPC schema、Context／证据身份，设计发布仅作公共入口抽样，未深入算法。 |
| `feedback` | `src/composition/node.ts:11–19,21–45,55–68` 实际选择 files/SQLite、守护代次和生命周期；`src/history-reading/node.ts:9–17` 保留只读原始快照。多存储服务 CLI／宿主真实需求，不建议因默认 SQLite 删 files 或历史 reader。资源、分享、处理意见按现有模型保留；旧模型不应重新成为默认操作概念。未审计全部 provider 内部。 |
| `capture` | `src/index.ts:19–45,48–67`、`src/node.ts:12–18` 区分采集失败／缺口与原始字节完整性；manifest 提供 browser/CLI/VSCode/web-sdk 子路径。有真实平台差异，保留适配；本轮未覆盖每种采集权限／算法。 |
| `ui` | `src/index.ts:1–7` 的 primitives／patterns 与 manifest 独立 styles/dom 出口；维护地图禁止业务依赖。暂无需要推翻其边界的证据；不做界面美观或无障碍通过声明。 |
| `inspection` | 深读认证准备与注册链；保留 Runtime/React/Visual、真实组件身份及连接生命周期，删除默认认证握手。不是删除状态管理。React fiber／视觉算法只按公共边界抽样。 |
| `vite-plugin` | 深读 remote config、broker、issuer 和样本 consumer。插桩有 Node／浏览器真实边界；同一局域网内的多级授权供给不应是默认。document-approval 是显式选项，未谎称默认需要人工批准。 |
| `api` | 深读 hosted 组合、public/native 访问、saved reader、共同 SDK。主要问题是访问／传输模型并存；HTTP 与 WS 分别服务持久反馈和实时检查，本身合理；listener-free binding 为嵌入真实复用，不是应消灭的抽象。 |
| `page` | 追实际 Reading Room host、反馈 submission 和 console-client。`src/service-feedback/controller.ts:17–38,74–105` 的未决请求、防重发、恢复；`console-client.ts:18–34` 的页面有效性检查有真实效果。可改善默认 UI 术语，不能把写入未知和页面过期一起当过度设计删掉。 |
| `workbench` | 深读 admission、native transport、在线检查／内部历史、HMR bootstrap。默认自动连接应贯通；当前多访问模式属于高级设置，不能要求初次用户先理解。未运行界面，不推断视觉密度或布局质量。 |
| `service`、根 `scripts` | 深读 dev、build、build-hosts、generate、check、pack、prepare、生产 run/admin 入口；区分默认启动与可选部署。生产双 SQLite、构建样本和宿主全选是维护成本，未冒充当前全部必经成本。 |
| `examples`、`vendor` | Reading Room 是实际接入证据；inspection-service 只抽样根构建入口。`vendor/README.md` 的固定 xschema 是既有私有供应，保留可复现输入；没有证据支持另写 schema 引擎或增新依赖。未解包供应物。 |
| `hosts/remote-cli`、`feedback-cli`、`feedback-mcp` | 深追共同 Client 和原生／portable 调用，MCP 配置与目录投影。Packet／fixed-share 各有 manifest bin，它们是有区别的只读历史／固定分享入口，不等于当前服务应有三套登录。 |
| `hosts/browser`、`feedback-native`、`vscode` | manifest 和代表入口：browser `src/background/service-ticket.ts:5–10` 还有 HTTPS/loopback 与 extension-origin 规则；native `src/current/configuration.ts:14–30` 绑定扩展和物理根；VSCode manifest `exports`／current build。保留平台权限／文件根隔离，按需构建。浏览器 host 尚不能视为已支持普通 LAN HTTP；本轮未执行插件或系统注册。 |
| `hosts/feedback-workbench`、`governance-workbench`、`inspection-design-browser` | 读取 manifests／代表配置：前者 `src/focused/configuration.ts:12–24,29–45` 需要独立 roots/history/ui/port，治理工作台有独立 composition，设计浏览器是单独应用。它们不由 `dev` 启动，不应该把其启动步骤算进默认链；若无独立实际任务，优先合并重复连接／列表 UI 或下线宿主，保留历史读能力。本轮未证明三者的全部业务重叠，不能宣布整宿主可安全删除。 |

## 工程质量维度的结论

| 维度 | 结论 |
| --- | --- |
| 方案选择／复用 | 有问题：本机工具复用了过重授权模型；继续复用现有 HTTP/WS/Zod/oRPC/SQLite，不引入新依赖。 |
| 领域边界／层次 | 反馈、实时检查、采集／UI 边界大体合理；认证与持久数据组合耦合应解开。 |
| 目录／粒度 | 已沿十包维护地图收敛；无证据支持重新全仓拆合。问题是跨多个文件簇同改准入规则的成本。 |
| 封装／exports | 子路径区分 Node/browser、独立 host 是合理封装；抽样未构成完整依赖守卫或深导入审计。 |
| 公共合同／类型 | schema 投影有益；native/portable 双表面和 access/profile 概念向消费者泄漏，需收敛。 |
| Service／Entity | 数据分组和原始证据身份合理；本机调用不需要 Credential/Ticket 作为业务先决实体。 |
| 协议／SDK／包 | 同动作不同鉴权是实质问题，CLI/MCP 跟浏览器 LAN 不一致已有源码证据。 |
| class／factory／生命周期 | 读到的 owner/borrowed 和关闭机制有资源依据；不按类数量评判，不建议把它们全部改写。 |
| 依赖关系 | 构建顺序和 browser/Node 分离有依据；API 打包同版 Workbench 有交付理由；未用过期图宣称完整无环。 |
| 抽象／复用 | 值得保留共同合同和宿主适配；应删除默认票据中介及重复访问投影，避免再包一层“简化 facade”。 |
| 状态／失败／资源 | 身份认证状态可退场；页面代次、有限读取、附件校验、写入 unknown/partial 和关闭仍有真实需求。 |
| 验证／演进 | 现有 scoped suites 和包外验证是可复用资产；README 将维护矩阵呈现为开始使用步骤有问题。本轮仅静态，不宣称运行通过。 |

## 后续实施应如何证明变简单

在后续获授权实施时，用既有 scoped 测试和消费者验证以下结果即可，不新建流程：新目录安装／启动不生成认证秘密；同一数据目录换监听 IP／端口不需要 operator 迁移；Page、`/ui/`、HMR、保存直链及附件都无 token 可用；CLI 的常用反馈与检查、MCP 的相同动作只需 endpoint；断线／重连不混用旧页面，未知写入不自动重发。

旧数据验证应使用明确复制的隔离样本，比较原记录 ID、内容、关系、Context、附件和旧 URL 可读性，特别覆盖“数据库存在、认证私有文件缺失”。先保留只读兼容和原身份，再考虑停用认证专属源码／表；不接触活动数据。显式远程认证配方若决定保留，单独验证，不能迫使默认用户重新领票。

实施优先顺序：先在默认组合中把持久数据访问从认证上下文解耦并贯通全部消费者（P0），再缩短首启与命令表面（P1），最后按明确消费者决定远程、分发和可选宿主的保留／删除（P2）。只隐藏 token 输入框或再增加一种访问模式，不满足本次产品建议。
