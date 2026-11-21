---
schema: task
status: completed
description: 启动可供用户局域网访问的真实 Inspection / Feedback 示例。
---

> 历史记录：其中的 HTTPS/CA/Caddy/浏览器 token 启动步骤已由[现行 HTTP 直连 LAN 方案](../../README.md)替代。当前实现与证据见[工具栏与 HTTP 任务](toolbar-mode-visibility.md)。下文仅保留当时事实，不作为现行操作步骤。


用户要求启动示例、局域网可访问以检查效果。Controller lome，实施为新 coder 会话，不再委派。直接负责必要最小配置修正、实际启动与可达性/功能验证，保持进程供用户使用。

现有 scripts/dev.mjs、service/development.mjs 和 Reading Room Vite 配置绑定127.0.0.1；真实网卡192.168.2.178，另有192.168.10.10。5432/6296/8822目前空闲。Node24.22.2和已构建产物在本机可用。遵循现有native Origin、ticket权限与可信宿主约束，不绕过验证。检查HTTP非loopback是否受合同限制；必要时选既有可用HTTPS局域网方式，勿为演示弱化生产授权。

允许改与LAN演示直接相关dev配置/README，在新的.local/lan-*数据目录初始化测试实例，启动服务/示例并保留可用进程。避免打印私有凭据，不改已有部署与数据。必要专业方法按本项目coder指南。记录实际地址、进程/日志、停止办法以及需要用户完成的准入步骤。可自动配置的演示准入自行完成；保留不同角色边界。只需选定一个完整示例，优先Reading Room+Page和Workbench。

完成前从LAN IP实际请求页面、模块和API，尽可能用浏览器验证该地址真实Runtime/Page可用，不以监听0.0.0.0当作功能成立。报告用户可直接打开URL、实际运行状态及必要操作；进程保持运行。无需重新跑迁移全套测试。


实施：`sumo`（coder，交付给 `lome`）。已完成局域网真实启动与验证；服务进程保留，不注册系统服务，不触碰已有部署或数据。

当前入口（只绑定已选定的 192.168.2.178；192.168.10.10 未配置为入口）：

- Reading Room + Page：<https://192.168.2.178:5432/?dancingai=true>
- Workbench HMR：<https://192.168.2.178:6296/current.html>
- 同版本随包 Workbench：<https://192.168.2.178:8823/ui/>（推荐检查入口）
- API discovery：<https://192.168.2.178:8823/service.json>，locator：`/.well-known/inspection`。

首次操作：访问设备先导入并信任项目本机文件 `.local/lan-example/rootCA.pem`（仅公开 CA 证书；不要分发任何私钥）。在服务机器本地读取 `.local/lan-example/data/private.json` 的 `clientCredential`，通过原有项目令牌输入框进入 Reading Room；此 editor 凭据不放入 URL/聊天/源码。保持 Reading Room 标签页开启。在 Workbench 进入“检查”，在“原生项目凭据”输入该 editor 凭据，点“连接检查”，选“Reading Room”，点“Refresh component tree”，再选组件。Feedback 使用单独的显式 public service actor，不能代替原生授权；runtimeCredential 和 operator secret 不交给浏览器。验证浏览器已关闭，用户打开并准入自己的 Reading Room 后重新产生在线会话。

原生合同与托管决策：`packages/api/src/hosted/host.mjs` 拒绝非 loopback HTTP publicOrigin；`packages/vite-plugin/src/trusted-host/server-ticket-issuer.ts` 与 `client-broker.ts` 只准 HTTPS 或显式 loopback HTTP。当前项目、Page、Workbench 三个精确 HTTPS Origin 在新实例创建时写入项目 allowlist。Node issuer 通过 NODE_EXTRA_CA_CERTS 信任开发 CA。Caddy 在三个 LAN HTTPS 端口终止 TLS，向 127.0.0.1 的对应监听转发 HTTP/1.1，保留 Host 和浏览器 Origin；API 内部端口为8822。没有修改原生权限、ticket 或 broker 实现。

诊断方法及结果：HTTP 页面/模块200不代表准入完成；首个原生 Vite HTTPS 探针的 ticket403 暴露了 Vite8 默认 HTTP/2 的 `:authority` 与 broker 严格 HTTP/1.1 `Host` 检查不匹配。切换到既有 TLS 代理托管方式后，默认浏览器协议下 runtime/client broker 和 Workbench 原生 ticket 均200。保留拒绝机制，未加协议头伪造中间件。源码索引只含旧 xpm 根，故使用已知入口与针对性源码查阅，未引用过期图结论。

最小源配置变更：`scripts/dev.mjs` 增加显式 LAN public host、TLS proxy 和外部 service origin；所有内部监听仍loopback，未配置TLS代理时拒绝LAN模式。`service/development.mjs` 接受三个显式 origin、派生 ws/wss，保持隔离数据和 origin 变更拒绝。Reading Room Vite 配置允许既有 HTTPS API origin。根 README 记录该方式。默认 loopback 开发行为保留。

实际验证证据（2026-11-15，最终进程启动后执行）：

- [HTTP证据](../../.local/lan-example/http-evidence.json)：LAN IP 的两页、两个真实源码模块、随包工作台、discovery 和 locator 全200；无凭据401，runtime凭据试图取得client权限403，未登记Origin403。
- [浏览器证据](../../.local/lan-example/browser-evidence.json)：Chromium 实际打开 LAN URL，secure context；Runtime local lease ready，原组件 ReadingRoom/ArticleReader；业务“已读”按钮切换成功；Page host唯一；Workbench 独立原生准入、选择真实在线会话，刷新后读到 ReadingRoom 组件树。runtime/client/Workbench 三路 ticket200，pageErrors为空。浏览器只固定信任该实例叶证书的SPKI，没有关闭原生准入；远端设备仍需正常信任CA。
- [Reading Room截图](../../.local/lan-example/reading-room.png)、[Workbench截图](../../.local/lan-example/workbench.png)、[浏览器运行日志](../../.local/lan-example/browser.log)。截图已捕获，未做视觉设计评审。浏览器有 favicon404，未改变资源或权限处理来掩盖它。
- 三个修改的mjs配置均通过 node --check。没有重跑迁移套件；本任务未覆盖其他设备到网卡的路由/防火墙、全部业务写入、HMR完整回归与整体UI验收。

进程与运维：Caddy PID **696797**，Node/dev PID **696798**，均独立会话、PPID1，当前仍运行。私有receipt与Reading配置0600，实例目录0700；API/Reading/Workbench内部监听均127.0.0.1，Caddy对外仅192.168.2.178的5432/6296/8823。日志为 `.local/lan-example/proxy.log` 和 `dev.log`；实际 PID 记录为 [processes.json](../../.local/lan-example/processes.json)，配置为 [Caddyfile](../../.local/lan-example/Caddyfile)。停止：`kill -TERM 696798 696797`。已停止后从根目录重启：`python3 .local/lan-example/start.py`（会更新PID记录；不要与现有实例并行运行）。数据与证书均保留在被git忽略的 `.local/lan-example/`。用户检查完毕后由lome/用户决定停止时间。
