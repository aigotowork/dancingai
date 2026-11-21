---
schema: task
status: completed
description: 局域网示例默认免令牌，并核查修复实际样式。
---

> 历史记录：其中的 HTTPS/CA/Caddy/浏览器 token 启动步骤已由[现行 HTTP 直连 LAN 方案](../../README.md)替代。当前实现与证据见[工具栏与 HTTP 任务](toolbar-mode-visibility.md)。下文仅保留当时事实，不作为现行操作步骤。


用户最新明确指令：“默认不要令牌，不应该要令牌，这都本机在用，不要令牌啊。然后样式上看看是不是有问题，样式要保证是对的。”“都是局域网当中的，不要令牌，明白吗？”此指令改变之前LAN演示要求手动editor token的体验，授权必要接入模型与实现修正，不得再以旧Task保留原生准入为由拒绝或停在解释。

实施owner：新coder会话，Controller lome，不再委派；专业方法组合domain-contracts的接入模型及Web/interface-design与真实渲染检查。完整负责免令牌与样式可用，写范围为相关packages服务/插件/Page/Workbench、service/scripts/示例配置、README及本Task。不影响未启用本地/LAN模式的现有部署。不得把secret或runtime credential塞到URL、聊天、源码或普通页面脚本。选明确本机/LAN免令牌模式，用户无需复制任何token、无需输入凭据；可信宿主内部是否用短期ticket是实现细节，不能让工作台仍有一层手动令牌门槛。具体专业设计与必要原生合同扩展由你负责，不止隐藏输入框或全局放开认证。

已有可用LAN实例见[原Task](./lan-example.md)，HTTPS Reading Room192.168.2.178:5432，随包Workbench8823/ui，HMR6296/current.html。进程与启动脚本在.local/lan-example，允许协调停止重启该实例、保留示例数据与证书。完成后保持实际可访问。若能消除不必要的首次设置，在当前指令下主动简化。无需询问用户重复批准。

样式必须实际看：问题是迁移后Reading Room业务页面、Page工具（含展开面板）、Workbench的CSS/主题/tokens/字体/组件布局是否正确加载，是否出现全局reset污染、Shadow DOM样式丢失、Tailwind内容扫描/资源路径错误、溢出/遮挡/无样式控件。先说明要核对的UI问题，实际截图检查桌面及合理窄屏，操作主流程，修复有依据的缺陷，沿用现有设计而非另做产品重设计。可以使用本机浏览器/Playwright截图与view_image，既然是UI评审，应实际阅读图片并说明观察结论/范围。不要仅捕获图片或HTTP200后宣称样式正确。

验收：全新浏览器上下文访问LAN URL，不提供token，Page能连真实Runtime，Workbench能直接发现/选择相同在线页面并读组件；不存在强制凭据输入步骤。反馈主流程可用。免令牌边界用少量针对性正反验证，不复跑整迁移套件。实际CSS网络/计算样式与截图支持修复结论，记录证据、URL、仍有局限和服务PID。更新README免令牌操作，旧流程标清历史，任务完成再交付lome。过程中若需专业模型修正自行完成，重大产品冲突才报告。

用户实际缺陷追加：点击提交显示“提交结果未确认，请核对原请求。”这不是完成可用体验，优先诊断其根因，保留原request/actor/record身份和现有恢复事实，未知效果不自动重发。最终验收须在当前LAN、免token、全新浏览器上下文真实走填写→提交一次→服务原记录→Workbench同条详情→刷新读回，明确之前受限验证不代表当前提交完整通过。既有用户未知提交按原合同可回查/解释，不能通过清空草稿掩盖。

实施身份：`meha`，coder + domain-contracts；2026-11-15接手。当前源码索引仅覆盖旧xpm根，故结构结论使用当前源码。

接入模型：开发入口`pnpm dev`在本机及LAN均默认选择显式`lan`，可用`DANCINGAI_DEV_ACCESS=token`退回原行为。Vite独立Runtime/Page broker继续固定Host、Origin、Fetch Metadata及角色；Node内部保留角色凭据。API只对明确私网origin、配置项目和client角色的连接票据请求启用LAN准入；原生管理HTTP仍要求凭据，生产未启用时行为不变。discovery声明ticketAccess=lan，Workbench以此自动连接并不要求填写凭据；实际票据和WebSocket沿用原原生协议。

视觉审查问题：业务CSS是否受Page全局样式污染；展开Page工具是否在Shadow DOM拿到主题、字体和布局；Workbench同版本样式和窄屏是否溢出。旧桌面图片已实际查看：业务纸色与双栏、反馈浮层和Workbench树布局存在样式；旧令牌按钮是需删除的门槛。尚需新浏览器、展开面板和窄屏取证。

新增用户实际阻碍（lome #1437）：提交显示结果未确认。数据库只读证据确认原request `ebd8cd6e-c39a-4e48-8122-a1e1143f62db` 的journal为saved，记录`annotations/annotation-f0556be7-9ec1-477a-b450-b664ef8cb675`及context附件已保存。原因是共同hosted binding漏掉`Access-Control-Expose-Headers`，跨源Page无法读取客户端强制核对的actor/request响应头；原authenticated-bindings已存在相同暴露策略。修复归属共同binding，不改变请求身份、不重发原请求。验收追加原请求只读回查、新请求提交一次→原记录→Workbench同条详情→刷新读回。

样式实读发现390px标准工具栏的管理入口单独换行，增加无效高度。采用窄屏隐藏“精简”的冗余文字（保留图标与可访问名称），并将窄屏Runtime/反馈默认面板对齐当前工具栏，消除桌面多列偏移在小屏的残留；保留可拖动行为。Reading Room纸色、Georgia标题/正文、业务控件正常；Workbench 1440/390均无文档横向溢出、主题和组件身份块正常。最终修复后再截图。


验收与交付（meha，2026-11-15）：

- 全新Chromium上下文，未填任何凭据、未预置localStorage：Reading Room真实Runtime `ready`，组件ReadingRoom/ArticleReader；业务已读切换和本页笔记保存成功；Page独立client ticket与Runtime ticket均200；Workbench自动连接相同session、选ReadingRoom读出组件身份/源码。Workbench密码输入框为0，页面storage仅工具偏好，无令牌。证据：[浏览器报告](../../.local/lan-example/lan-browser-evidence.json)、[完整可复现脚本](../../.local/lan-example/verify-lan.mjs)。
- 新反馈请求`25c355f7-0e16-441b-8c8a-d3bc068b349c`只提交一次，Page显示“已提交”，返回记录`annotations/annotation-d2a83be0-1010-4ec6-9f4d-88f9727ddb9a`；Workbench详情显示相同正文，整页刷新后仍读回。原用户未知请求`ebd8cd6e-c39a-4e48-8122-a1e1143f62db`经同一浏览器跨源公共客户端lookup恢复saved，保留原actor、requestId和recordId。SQLite只读复核两次请求均各1条原记录、1份saved journal，用户原附件保留，无重发：[数据库证据](../../.local/lan-example/lan-database-evidence.json)。旧用户标签页可用“核对原请求结果”恢复；已验证公共回查路径，没有操作用户仍开的标签页。
- 针对性边界：[HTTP报告](../../.local/lan-example/lan-http-evidence.json)。精确LAN client200；无Origin/非登记Origin/错项目/runtime角色/cross-site均403；错误显式凭据401，runtime凭据冒充client403，管理HTTP无凭据仍401；长secret未出现在响应。开发以外未启用lanAccess时仍401，由测试保护。
- 样式实际读图：Reading Room桌面/390px的纸色、Georgia标题、Arial控件、列表/正文和笔记区正常；Page Shadow DOM的sage tokens、字体、图标、树及提交回执有样式；Workbench的导航、队列/详情/材料三栏及窄屏详情/返回/回复布局正常。390px工具栏由两行修复为一行，Runtime面板修复后left16/top66/bottom706，完整位于390×844视口内。业务与工作台文档scrollWidth等于viewport宽，无横向溢出；未见reset跨Shadow污染、CSS/字体失效或无样式控件。截图不是全功能/全浏览器CSS认证。
- 已实际查看最终图：[业务桌面](../../.local/lan-example/reading-desktop-final.png)、[业务窄屏](../../.local/lan-example/reading-narrow-final.png)、[Page展开桌面](../../.local/lan-example/page-expanded-desktop.png)、[Page展开窄屏](../../.local/lan-example/page-expanded-narrow.png)、[Page已提交](../../.local/lan-example/page-feedback-saved.png)、[Workbench检查桌面](../../.local/lan-example/workbench-desktop-final.png)、[检查窄屏](../../.local/lan-example/workbench-narrow-final.png)、[反馈详情桌面](../../.local/lan-example/feedback-workbench-desktop.png)、[反馈详情窄屏](../../.local/lan-example/feedback-workbench-narrow.png)。工具图使用视口截图以免fullPage将视口外skip-link错误合成进画面；业务长页截图仍为fullPage。
- CSS网络与计算样式同浏览器报告：业务styles.css200，随包workbench CSS200；业务标题58px/窄屏40px Georgia，Workbench21px/18px系统字体，Shadow根sage文本rgb(48,75,57)；pageErrors为空。Tailwind工作台生成样式与共同UI CSS在实际消费者正常加载。
- 构建/检查：API、Vite-plugin、Page定向构建通过；Workbench current声明及浏览器闭包构建通过，最终产物与随包目录diff一致；原生投影generate通过。LAN HTTP回归+旧token浏览器测试共6例通过；共同binding files/sqlite及宿主生命周期测试5例通过，新增断言暴露跨源actor/request头并只读恢复同条反馈；5个改动mjs均node --check通过。日志在实例目录build-*.log、test-lan-token.log、test-binding.log、generate.log。未运行迁移全套/其他宿主验证。

服务保持运行：Reading Room <https://192.168.2.178:5432/?dancingai=true>，推荐Workbench <https://192.168.2.178:8823/ui/>。HMR <https://192.168.2.178:6296/current.html> HTTP200；完整自动bootstrap及提交流程验收使用推荐的随包`/ui/`入口。Caddy PID **696797**，Node/dev PID **1161061**，均PPID1；[processes.json](../../.local/lan-example/processes.json)记录当前值。仍使用原data/SQLite和原TLS证书；无需人工项目令牌或逐Document批准。访问设备仍需信任现有rootCA.pem；未验证其他设备的路由/防火墙。停止`kill -TERM 1161061 696797`；均已停止后用`python3 .local/lan-example/start.py`重启，会更新PID。无系统注册变更。所有代码为当前工作区变更，未commit。

补充展开详情审查：已实际选中Page中的ReadingRoom组件，桌面与390px图中的属性、渲染内容、资料/检查/操作tabs、复制/保存/添加反馈动作有完整样式；小屏关闭反馈面板后仍保留组件选择与详情，主体无横向溢出。[选中组件桌面](../../.local/lan-example/page-selected-desktop.png)、[选中组件窄屏](../../.local/lan-example/page-selected-narrow.png)、[补充浏览器报告](../../.local/lan-example/selected-probe.json)（errors为空）。

任务已完成，交付lome。README与原生transport/remote-development文档已更新；原LAN任务保留历史，不再作为当前手工token要求。运行入口默认lan也覆盖本机`pnpm dev`；通用remote helper及未配置lanAccess的部署保留旧准入行为。
