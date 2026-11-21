---
schema: task
status: complete
agent: mobe
---

# 原页面反馈入口

2026-11-18 用户评审：以 6237 Runtime Studio 为视觉基准。删除 HTML 宿主自行组装的反馈面板、Workspace 的替换插槽，以及仍可手动挂载的旧版 Page 归档。各入口使用同一个 Studio 反馈面板，宿主提供编辑器、存储和连接能力。保留「新建草稿」「反馈记录」，连接配置移到标题栏图标；已保存的请求重载不再显示待核对。

复验：6237 正式示例在 1440px 和 390px 只读检查标题栏、历史的草稿/已发送和退出焦点。隔离页通过服务发布的 Browser SDK 跑完 [10 项 Chrome 断言](/tmp/dancingai-page-feedback.uzqpWZ/ui-review/distribution/result.json)，包括重载、精确 URL 重新准入、圆标和窄屏交互。比对了[正式示例](/tmp/dancingai-page-feedback.uzqpWZ/ui-review/official-editor-1440.png)与[隔离页](/tmp/dancingai-page-feedback.uzqpWZ/ui-review/distribution/feedback-editor.png)截图。连接和留存请求 16 项通过；编辑器借用及归位通过。local-entry 整组仍有 4 项原有问题（旧工具栏断言和 JSDOM 选取），未计入通过项。未向正式示例写测试反馈。

用户授权完整规划并推进；[设计](../../../.docs/designs/page-feedback.md)拥有规则。实际消费者为公共 Page 的 Runtime 与无插桩本地 Workspace，共用 FeedbackClient。

已确认：原 DOM snapshot 只保存裁剪 URL 和 CSS locators，必须在原观察点显式生成锚点；服务原 list 有界但按全空间截断，不能用它在前端翻附件。新增 portable page-feedback 读，files 按已观察 metadata SQL 筛选，SQLite 参数化 json_each 筛选后才限量。没有数据库格式升级或新依赖。圆标为 Annotation 状态投影，详情复用原历史 reader。

本轮交互调整：定位移至反馈底部工具区，移除已关闭/已操作筛选；Inspector 的全局叉关闭检查和反馈，保留草稿。

本轮验证：6237 Chrome 实测 [1440px](/tmp/dancingai-page-feedback.uzqpWZ/ui-review/compact/studio-1440.png) 和 [390px](/tmp/dancingai-page-feedback.uzqpWZ/ui-review/compact/studio-390.png)，验证定位开关不改变顶部工具条尺寸，单次关闭后再次打开保留同一草稿。隔离 Browser SDK [10 项流程](/tmp/dancingai-page-feedback.uzqpWZ/ui-review/compact/markers-final/result.json)通过，包括已处理状态撤去圆标和窄屏详情可点击。Workspace 16 项、圆标 3 项和发布入口检查通过。

6237 内嵌复查：内嵌和浮动挂载已经共用 Studio 和准入 FeedbackClient；原定位条件额外排除了内嵌角色。移除该限制，保持顶层 Document、当前服务空间和精确锚点规则。同页多个挂载只让最近开启者展示标记；内嵌圆标脱离宿主裁剪，工作区保留最小可用高度以避免窄屏下编辑器折叠。详情用公共 Dialog、徽标和历史列表样式显示标题、状态、元素、日期、正文、附件与管理入口；已有历史复制内容继续经同一读取投影生成。

内嵌验收：在现有 6237 Chrome 只读点击核对 [1440px 入口](/tmp/dancingai-page-feedback.uzqpWZ/ui-review/detail/6237/embedded-1440.png)、[390px 入口](/tmp/dancingai-page-feedback.uzqpWZ/ui-review/detail/6237/embedded-390.png)，确认两个挂载都查询顶层原地址，开启一个会关闭另一个。隔离服务的实际 Browser SDK [10 项流程](/tmp/dancingai-page-feedback.uzqpWZ/ui-review/detail/anchors/result.json)通过，含多条评论列表、原正文、管理深链与关闭后的焦点回归；Page service-feedback 62 项、历史 reader 2 项、发布入口检查和增量编译通过。未向 6237 写入测试反馈。

隔离 Playground 用同一 SDK 写入带附件的新反馈，在 [1440px](/tmp/dancingai-page-feedback.uzqpWZ/ui-review/detail/fixture/page-feedback-detail-1440.png) 与 [390px](/tmp/dancingai-page-feedback.uzqpWZ/ui-review/detail/fixture/page-feedback-detail-390.png) 操作真实计数按钮旁的圆点，核对位置、正文、附件链接、管理入口和 Escape 后焦点。标记层透明且位于浮动控件下方。复跑入口为 `playground/test/studio-feedback-controls.browser.mjs`；`STUDIO_LOCATOR_ONLY=1` 可单测现有实例的定位，`STUDIO_SEED_ISOLATED=1` 仅用于临时回环实例。

场景与验收：
- PF1 唯一 DOM ID + 完整URL → 新提交每评论锚点 → 重载后从圆标读取原正文和管理深链。
- PF2 不同 path/query/hash、重复ID、元素删除、iframe/shadow/无ID → 无错误标记；不追溯旧记录。
- PF3 一元素多评论/一评论多明确元素 → 只聚合 `open` 意见；原状态不复制，原历史的已处理意见仍可查看。
- PF4 路由/服务/空间切换撤销旧请求与圆标；滚动、布局和 DOM 增删更新位置；关闭入口释放观察者。
- PF5 files/SQLite 服务筛选先于结果上限；授权和 partial coverage 保留；无锚点普通提交不变。

已交付：合同、HTML/单根React采集、逐评论材料传播、files/SQLite页面筛选及公共Page圆标闭环。详情读取原Annotation及材料/管理深链；状态不复制。浏览器验收发现并修正通知Event跨realm导致已保存结果被误报unknown，以及详情Escape冒泡收起工具栏的问题。末轮另核对关闭项过滤、窄屏圆标边界及本地React材料旁路的锚点传播。

验证结果（2026-11-18）：
- 移除旧版 Page 归档后，现有 iframe、公共挂载和控制用例 46/46 通过；三个正式浏览器入口均通过同一 Studio/FeedbackPanel 模块检查。
- Page service-feedback套件61/61通过；最后涉及的圆标用例单独复验3/3通过。
- React浏览器观察器10/10通过，覆盖唯一单根、无ID、重复ID和多根不推断。
- API真实files/SQLite服务9/9通过，含持久化/重启、精确URL、服务空间授权、筛选先于限量、原请求恢复与原有反馈回归。
- Chrome实际公共browser mount完成8条流程：DOM选择/提交/刷新读取、Escape焦点、工具栏移动、重复/缺失/隐藏/删除ID、query/hash换页后重新准入、三态、独立评论聚合与多ID、390px详情及关闭清理；无pageerror。
- Page类型编译、相关包构建、合同生成及`pnpm check:agent-docs`通过；`node --test packages/page/test/panel-distribution.test.mjs`通过；`git diff --check`通过。

执行证据：[结果](/tmp/dancingai-page-feedback.uzqpWZ/evidence/result.json)；本机日志及desktop/mobile截图目录 `/tmp/dancingai-page-feedback.uzqpWZ/`。浏览器可复跑入口 `packages/page/test/page-feedback.browser.mjs`，需要指向临时数据的`PAGE_FEEDBACK_ORIGIN`；不会向默认用户实例写测试数据。

资源：独立Playground预览 http://192.168.2.178:18674/feedback-anchors.html?order=42#details 保留运行，临时数据 `/tmp/dancingai-page-feedback.uzqpWZ/data`。最终产物由现有构建监视器发布；未停止其他运行实例或改用户数据库，无提交/部署。

明确限制：最多200条同页Annotation并报告partial coverage；完整URL含query/hash；本地SPA换页按原规则断开服务，需要重新连接。Canvas/iframe/shadow、无唯一ID、历史回填、模糊匹配和ID语义漂移检测不在支持范围。Runtime单根链路已编译，单根采集的动态证据来自React观察器测试；真实Chrome全流程使用HTML模式，未声称额外执行插桩Runtime端到端。
