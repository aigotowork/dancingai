# 文件原生页内反馈：真实消费证据

范围来自 [F4/F6/F8](../../../../products/.controller/dancingai-file-feedback/scenarios.md)，源码入口和交接见 [本应用场景](../file-feedback.md) 与 [Page handoff](../../../../products/.controller/dancingai-file-feedback/handoffs/page.md)。消费者使用公开 API、正式 CLI、真实 Inspection Runtime/Vite 和一次性 Chrome；没有旧 Feedback Project/Actor/数据库初始化。

## 执行与读取

```sh
cd apps/inspection-page
npm run build
./node_modules/.bin/tsc --noEmit
./node_modules/.bin/vitest run test/file-feedback.test.ts test/v2-history-ui.test.tsx test/v2-session.test.ts
cd ../..
node apps/inspection-page/test/file-feedback-browser.mjs
```

integration 先准备独立公共包依赖。应用的 API/CLI 是 `link:`，不在 Page 内安装另一份 npm 依赖树。运行器创建独有测试目录、文件根、一个合并 API/Runtime listener、Vite 与临时浏览器，最后全部关闭并移除临时目录。保存的 `files/` 是原文件快照；录制画面不依赖旧 Session 仍在线。

## 已验证行为

- 真页面点选 OrderCard，附一张参考图，保存 `.icomments/comments.yaml#comments/c100`；同时保留真实状态、视觉、时间线、组件/父级/页面 PNG。独立 Inspection 查询为 **0 条 Issue**，文件侧为一条当前 Annotation。
- 正式读取命令来自公共 CLI recipe。关闭原页面后，CLI `file reply` 写原 c100；新页面回看显示原内容和回复。再次 CLI 回复后，页面显式刷新看到第二条回复。
- 当前读取反映手工改正文。集合文件改名后原地址显示不可读诊断；恢复文件名后仍使用原地址，不猜同号。
- 服务端实际 Document admission 撤销拒绝保存，正文保留且提示可见。重新加载并重新绑定目录后继续。该撤销是终止原 grant，恢复宿主条件不会复活旧 grant。
- 拦截并丢弃一次**已由真实文件 API 保存成功**的响应：UI 显示 unknown，刷新后保留正文且不出现重发按钮。原保存调用仅一次，文件只新增 c101。测试不以中断 HTTP 断言文件未写。
- 320px 和 390px 窄屏检查目录/地址/复制入口；实际滚动到两条回复可见，正文区域无水平溢出。截图已由 Agent 打开检查。
- 聚焦单元检查覆盖取消等待后的迟到响应、采集阶段撤销、确定拒绝与保存区分、unknown 重开，以及宿主 Context 未确认时阻止 Annotation。共 11 项（5 项新文件流程、6 项原 Session/历史回归）通过。

每个浏览器 checkpoint 同名 PNG 与 JSON 对应：JSON 包含可见文字/控件、几何及原公开 Page controller snapshot；`saved.json` 和保留的真实文件独立证明效果。自动观察不代表人工验收。

## 范围与诊断

CLI `get` 能读取有效原文，但 PNG 不能作为 UTF-8 文本查询，默认全根查询 coverage 会显示 unsupported_format，命令按正式语义返回 exit 2。`cli-read.txt` 保留诊断；Page 显示部分覆盖并折叠细节，图片由专用 `readMaterial` 读取，不以 metadata 当作图片。

本应用完整场景没有录制 Journey，保存文件不伪造 Context/Run。实际已有录制的 Context 由 integration 的真实 adapter 与 bire 的 prepare/receipt 合同验收；Page 提供并构建了 `prepareContext({signal})` 接缝，Context 失败时不保存意见。服务重启/跨根查询由 API 与 integration 场景覆盖；此处证明关闭原页面和新 Runtime 下回读。未触碰用户 Chrome/Code profile。

早期运行保留其 failure/error 或摘要用于解释实际修正（CLI partial exit code、缺失地址诊断及已撤销 grant 的重新绑定）；它们不作为当前接受版本。当前完整运行在下方指定，其他运行只代表当时输出。

## 当前实际运行

最终运行：[2026-10-06T19-18-50.478Z/result.json](2026-10-06T19-18-50.478Z/result.json)，12 个 checkpoint 全部通过，`pageerror=[]`。本机时区 Asia/Singapore 为 2026-10-07。源码/输出身份见同目录 `build.json`（该次在完成后记录；后续运行器在执行前记录）。

| 证据 | 内容 |
| --- | --- |
| [saved.json](2026-10-06T19-18-50.478Z/saved.json) | c100、真实 3 张 Runtime 图、参考图、原事实、0 条 Inspection Issue |
| [files/](2026-10-06T19-18-50.478Z/files/) | 原 YAML、Resource、PNG/JSON 字节和两条 CLI 回复；没有 Journal 业务数据库 |
| [320px 回复](2026-10-06T19-18-50.478Z/05b-narrow-reply.png) | 原讨论刷新后的两条回复可读，无水平溢出 |
| [原地址失效](2026-10-06T19-18-50.478Z/06b-missing-address.png) | 文件改名后的不可读诊断 |
| [拒绝且保留草稿](2026-10-06T19-18-50.478Z/06c-refused-draft.png) | 服务端原 Document grant 撤销，未写 Annotation |
| [unknown 刷新恢复](2026-10-06T19-18-50.478Z/08-unknown-after-reload.png) | c101 实际已存、响应被丢弃，页面保留正文且只读核对，不自动重发 |
| [图片失败仍保存](2026-10-06T19-18-50.478Z/09-partial-without-image.png) / [partial.json](2026-10-06T19-18-50.478Z/partial.json) | fixture 明确让截图 provider 返回 capture-unsupported，真实 API 仍保存整页 c102 并显示缺图；未请求的组件 state/visual 不伪装为失败 |

保留文件可以用正式 CLI 对副本读取：`node apps/feedback-cli/dist/local/cli.js file get --workspace apps/inspection-page/.docs/file-feedback-evidence/2026-10-06T19-18-50.478Z/files --format text -- '.icomments/comments.yaml#comments/c100'`。原 UI 配方中的临时 workspace 已按资源退出规则移除；此命令显式选择保留副本，不声称恢复原运行身份。
