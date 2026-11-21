# 用户流程与截图

`node packages/page/test/experience/studio-responsive.browser.mjs` 使用实际 Studio、组件检查器及 ContextComposerPanel→Ideas/Composer，检查唯一反馈标题栏及操作、空选择→长状态选择、320/380/446px 容器、详情键盘关闭、主题同步和草稿连续性，不写入服务。结果与截图保存在 `.local/studio-responsive/`；加 `--preview` 可在6248端口操作同一实际组件场景。

`node packages/page/test/experience/feedback-records.browser.mjs` 在原 Playground 入口验证“反馈记录 → 草稿 / 已发送”：1440/390px、本地草稿、真实服务列表/正文/管理深链、键盘分层关闭和入口焦点、返回同一编辑器及刷新保留。`EXPERIENCE_URL` 可指定入口，默认为 `http://192.168.2.178:6237/`；使用隔离浏览器上下文，只读取服务，不提交测试反馈。结果和截图在 `.local/feedback-records/`。

当前 Inspection Studio 的正式接入配方为 [inspection-studio-browser.mjs](inspection-studio-browser.mjs)。对独立临时数据目录运行 Playground 服务后，使用 `STUDIO_TEST_ORIGIN=http://127.0.0.1:6237 STUDIO_TEST_ISOLATED=1 node packages/page/test/experience/inspection-studio-browser.mjs`。它会真实提交一条标记反馈，验证组件/命名状态、五层结构及外部标签、三截图范围、PNG复制/下载、加号直接收集、原生图片粘贴、CSS预览/影响/当前过滤材料、对象关系/非视觉对象，以及SDK读回正文与九份材料。默认证据位于 `.local/inspection-studio-integration/evidence/`；`STUDIO_TEST_EVIDENCE` 可指定新目录。2026-11-16 六组通过，页面错误为空，320/390px动作可达；设计与宿主限制见 [正式设计](../../../../.docs/designs/inspection-studio.md)。

当前 Reading Room 直连 HTTP 入口与启动见[根 README](../../../../README.md)。当前工具栏回归见文末。以下 Self Feedback／5440 流程与 2026-11-14 证据为历史夹具记录，不是当前 LAN 默认配置。

使用已启动的 [Self Feedback](../../../../.tools/inspection-development/examples/self-feedback/README.md)。
以下 Self Feedback/SDK、runtime-feedback 与 runtime-highlight 说明及 5440 地址属于 2026-11-14 历史证据；它们保留原始复现命令，当前 LAN 验收入口见文末 HTTP 工具栏与 HTTP journey。

| 场景 | 操作顺序 | 结果与截图 |
| --- | --- | --- |
| `mode-switch-browser.mjs` | 在内嵌 Runtime 填写草稿 → 切精简 → 收起 → 重开 → 切标准 → 关闭评论再切模式；含窄容器和手机视口 | 工具可达、无横向溢出、草稿保持；15 个检查点截图 |
| `panel-toggle-browser.mjs` | 想法／HTML／Runtime／CSS 各自打开 → 再点关闭 → 键盘重开 → 标题栏关闭；精简评论开关 | 按钮状态与面板同步，草稿保留；5 个检查点截图 |
| `sdk-service-browser.mjs` | SDK 配置自动连接 → 标准模式发送一次 → 公共客户端核对 → 精简模式点击同一后台入口 → 后台读到同一正文 → 断开 → 本地保存 → 重连 | 只有一个编辑器；后台入口一致；离线和重连都不增加远端写入；每步截图与 `result.json` |
| `runtime-feedback-browser.mjs` | 真实 Self Feedback 页面选中组件 → 提交 → 新建想法 → 再选中并提交 → 后台逐条读回 → 刷新后新建草稿 | 恰好两次发送、不同请求与反馈 ID；正文和组件引用保留；无错误的“结果未确认”；刷新后仍能提交 |
| `runtime-highlight-browser.mjs` | Runtime 选中真实组件 → Esc → 调整视口 → 重新选中 → 关闭面板 → 重开 → 重新选中 → 关闭全部工具 | 蓝框按拥有它的面板生命周期清除；资料保留且重开不自动重新高亮；无反馈写入 |

SDK 场景在独立浏览器上下文中打开一个业务页面夹具，真实加载当前 SDK/UI 源码，
实际访问原 HTTP 服务和后台。只替换夹具 HTML，不模拟服务；保留一条带验收标记的新反馈，
不改已有反馈。它复用原只读 closed ShadowRoot 观察器，不改变根模式或产品状态。

从仓库根目录执行对应 runner；环境变量如下：

```sh
EXPERIENCE_URL=https://192.168.2.178:5440/ EXPERIENCE_IGNORE_HTTPS_ERRORS=true node apps/inspection-page/test/experience/sdk-service-browser.mjs
```

连续提交场景直接操作 Self Feedback 现有页面、原组件选择器和后台，不使用业务页面夹具：

```sh
EXPERIENCE_URL='https://192.168.2.178:5440/?dancingai=true' EXPERIENCE_IGNORE_HTTPS_ERRORS=true node apps/inspection-page/test/experience/runtime-feedback-browser.mjs
```

该场景会在配置的真实服务新增两条带“连续反馈流程验收”标记的反馈，保留原有数据。
它为每条提交保存截图、原回执和后台截图，并检查刷新后新草稿仍可提交。
它不把刷新后的草稿再次发送，也不重复发送已成功的请求。

高亮释放场景不发送反馈，直接检查实际 Overlay 的绘制框：

```sh
EXPERIENCE_URL='https://192.168.2.178:5440/?dancingai=true' EXPERIENCE_IGNORE_HTTPS_ERRORS=true node apps/inspection-page/test/experience/runtime-highlight-browser.mjs
```

预期是选中时出现一个蓝框；Esc、关闭 Runtime 面板或关闭全部工具之后为零。
取消高亮保留已读组件资料；重开面板和调整窗口不能重新绘制旧高亮。
`EXPERIENCE_HIGHLIGHT_TARGET=subject` 选择被调试工具自身的 `IconButton`；默认选择
真实业务示例 `ExampleOrder`。两者均使用原生鼠标选择，不调用私有选择方法。

2026-11-14 原局域网入口复现了 Esc 和两类关闭后蓝框残留，
`/home/long/.cache/inspection-self-feedback-lan/runtime-highlight/before-lifecycle/` 保留六步结果和截图。
修正后先在隔离宿主通过，再于 5440 原入口通过全部六步；页面错误和反馈写入均为空。
[结果](/home/long/.cache/inspection-self-feedback-lan/runtime-highlight/lan-after/result.json)、
[Esc 后](/home/long/.cache/inspection-self-feedback-lan/runtime-highlight/lan-after/2-escape-clears-paint.png)和
[关闭全部工具后](/home/long/.cache/inspection-self-feedback-lan/runtime-highlight/lan-after/6-close-all-tools-clears-paint.png)。
工具自身 `IconButton` 的同六步也已通过：
[结果](/home/long/.cache/inspection-self-feedback-lan/runtime-highlight/lan-iconbutton/result.json)。
另有新上下文在进入场景前卡于“正在连接反馈服务”的记录；后续只读探针可正常就绪，
原因尚未确定。这些启动失败没有合并进高亮通过结果；关闭想法面板的独立 Runtime
补查也在此前置阶段停止，不能记作已经执行。原记录均在同级 evidence 中保留。

`EXPERIENCE_EVIDENCE_DIR` 指定新的证据目录；`PLAYWRIGHT_CHROME_EXECUTABLE` 指定 Chrome。
默认使用开发组合的 `@playwright/test`；已有独立 `playwright` 安装时，
`INSPECTION_BROWSER_PACKAGE` 指向该消费者的 `package.json`。
开发证书检查显式配置 `EXPERIENCE_IGNORE_HTTPS_ERRORS=true`。

本场景验证源码组合。Browser 现使用同一组工具栏、面板壳和模式组件；[插件注入场景](../../../browser/test/page-tools/README.md)验证实际 MV3 候选。已安装插件的更新和性能预算不由这组检查代替。

若一次发送已成功、后续检查工具中断，`EXPERIENCE_RESUME_RESULT` 可指向那次保留的
`result.json`：仅使用原回执和正文核对后台，并继续离线／重连流程，不再次发送。
结果明确标为接续，不将它冒充新的一次连续发送旅程。

本次实际证据：

- 原始 SDK 发送已保存为 `.icomments/comments.yaml#comments/c101`；其后回读检查器误把嵌套 record 当成顶层 body 而停止，原结果保留在 `/home/long/.cache/inspection-self-feedback-lan/sdk-service-journey-location/result.json`。
- 修正检查器后只读接续 6 项通过、页面错误为空、远端新增写入为 0；截图及结果在 `/home/long/.cache/inspection-self-feedback-lan/sdk-service-journey-continuation/`。
- 24 项源级服务检查通过；匹配源码的严格类型和隔离 SDK ESM/DTS 构建通过。共享 dist 未更新。

面板开关 5 项通过，页面错误为空；截图及结果在 `/home/long/.cache/inspection-self-feedback-lan/panel-toggle-state/`。

连续提交于 2026-11-14 通过全部四个检查点，页面错误为空，实际发送恰好两次。
后台独立读回 `.icomments/comments.yaml#comments/c103` 和 `c104`，两条正文和组件引用完整。
截图与原回执在 [本次结果](/home/long/.cache/inspection-self-feedback-lan/repeated-submission/runtime-journey-reference/result.json)、
[第二条提交后](/home/long/.cache/inspection-self-feedback-lan/repeated-submission/runtime-journey-reference/2-feedback-2-saved.png)、
[后台第一条](/home/long/.cache/inspection-self-feedback-lan/repeated-submission/runtime-journey-reference/admin-1.png)、
[后台第二条](/home/long/.cache/inspection-self-feedback-lan/repeated-submission/runtime-journey-reference/admin-2.png)和
[刷新后新草稿](/home/long/.cache/inspection-self-feedback-lan/repeated-submission/runtime-journey-reference/4-reload-new-feedback-ready.png)。
首次选择后的断言过早执行，未发出请求；失败记录独立保留在 `repeated-submission/runtime-journey/`。
修正为等待真实组件引用进入编辑器后，上述完整流程通过。

`toolbar-visibility-browser.mjs` exercises a running Reading Room consumer using fresh isolated Chromium contexts at 1440px and 390px. It drags the standard launcher, switches modes repeatedly with React open, collapses/reopens, checks draft continuity through reload, and restores an old offscreen position. Every checkpoint checks the entire launcher and each control against the viewport and actual pointer hit targets. It writes screenshots and `result.json` under `EXPERIENCE_EVIDENCE_DIR` (default `.local/lan-http/toolbar`). `EXPERIENCE_URL` selects the running consumer; `PLAYWRIGHT_CHROME_EXECUTABLE` selects Chromium. The default URL is `http://192.168.2.178:5432/?dancingai=true`; no TLS override is configured. No token is injected and no feedback is submitted. It only retains references to closed shadow roots for automation.


`react-panel-visibility-browser.mjs` targets the current HTTP Reading Room without submitting feedback. It clicks the React text entry, expands ReadingRoom and selects ArticleReader at 1440px/390px in both modes. Native panel collapse, close, reload and reopen cover persisted compact preferences; each route must show the full tree and real Props/Hook data. Evidence defaults to `.local/lan-http/react-panel-final`.

`html-screenshot-browser.mjs` exercises current HTTP HTML tools at 1908px and 390px with ordinary/nested open shadow roots, local reset rules and adopted stylesheets. Native selection and “读取截图” produce selected/parent/page images, compared to the live heading dimensions and ink bounds before adding the capture to an isolated local feedback draft. It submits no remote feedback. Evidence defaults to `.local/lan-http/html-screenshot-final`; screenshots must also be visually inspected.

`react-connection-browser.mjs` covers independent React Client admission failures and later socket loss on the current HTTP Reading Room at 1440px/390px in both modes. It temporarily rejects only Client tickets, verifies the persistent entry and recovery action, restores the real broker, reads ArticleReader Props/Hook values, then closes the actual routed Client socket and reconnects. Collapsed lightweight mode must retain its ring and React entry. The same editor and draft survive; no feedback is submitted. Evidence defaults to `.local/lan-http/react-connection-final`; visually inspect the failure/recovered screenshots as well as `result.json`.

`lan-direct-browser.mjs` validates the current default LAN connection without route interception or credentials: desktop1440/390, ten consecutive refreshes per width with persisted modes, two live tabs, actual browser Client/Runtime socket close and automatic fresh-session recovery, real ArticleReader Props/Hook reads, collapsed launcher reload. It asserts zero ticket requests and zero authentication frames; it submits no feedback. Evidence defaults to `.local/lan-http/lan-direct-final`. The separately guarded `lan-http-browser.mjs` single-write journey uses a new output directory for one feedback plus Workbench readback; an existing receipt blocks resubmission. Older ticket-failure injection runners document the historical authenticated design and do not establish current LAN startup reliability.
