# 文件原生 Browser 的实际证据

2026-10-07，owner `native-browser-bole`。任务：[Browser](../../../../products/.controller/dancingai-file-feedback/tasks/browser.md)，场景：[F5/F6/F8](../../../../products/.controller/dancingai-file-feedback/scenarios.md)。使用说明：[file-feedback.md](../../docs/file-feedback.md)。

完整真实 Chrome 运行：[accepted/result.json](accepted/result.json)，精确执行脚本：[accepted/driver.mjs](accepted/driver.mjs)。`candidateHashes` 固定实际 `dist-v2` 的 Worker/sidepanel/capture/content/manifest。`final`、`run-15` 是此前完整通过的运行；`run-1` 到 `run-14` 保留探索失败和实际修复轨迹，不冒充最终结果。run-5 去掉重复 state 轮询消息，只保留非轮询 wire 与原总数量。

实际软件：Node 24.21.0、仓库已安装的 Playwright/Chrome MV3、`@dancingai/api/local-feedback/node` 原生文件 listener、正式 `apps/feedback-cli/dist/local/cli.js`、真实 Inspection/Vite/React fixture。两个临时根，目录配置由 Node host 提供；没有 Feedback Project/Actor 初始化，没有旧数据库或用户 Chrome profile 改写。

| 场景 | 实际动作与独立结果 | 证据 |
| --- | --- | --- |
| F5 普通页 | 真实选文和 PNG 采集，切 root 保留正文/选区但禁写，重采后单次保存原生 c100 | `ordinary-draft.png`、`root-switch-stale.png`、`ordinary-saved.png`、`carrier-after-cli.yaml` |
| F5 复制 | 系统 clipboard.writeText 成功；模拟权限拒绝后同一正式命令可手工复制；CLI 真实读取原文 | `clipboard-write-confirmed.png`、`manual-copy.png`、`recipe.txt`、`cli-read.txt` |
| F6 页面关闭 | 关闭原页，正式 CLI 回复/独立改状态；Browser 刷新见原回复和 addressed，按需读回原 PNG | `cli-reply-after-close.png`、`carrier-after-cli.yaml`、result checks |
| F6 服务重启 | 关闭并排空原 listener，用同一根启动新实例；显式重连/选根后读原意见与讨论 | result checks；新 root handle 不替换文件地址 |
| F8 外部编辑/改名 | 直接编辑 YAML 后刷新见新正文；载体改名时原地址不可读，恢复后再读原地址 | result checks；不搜索同号或猜改名身份 |
| F5 Runtime | 真组件树选择 InspectionChild，`capture_review_preview` 保存 reviewCount=7、src/App.tsx 与三角色 WEBP 为 c101；独立 Inspection storage 读取确认 zero Issues | `runtime-draft.png`、`runtime-saved.png`、`runtime-materials.json` |
| F5/F8 页面生命周期 | 真实 DOM 元素点选、Esc 取消清理覆盖层；导航撤销原 Document；新页拖动区域取得实际图像 | `document-stale.png`、`region-capture.png`、result checks |
| F8 回包丢失 | 真 C3 save 完成后丢 Chrome 回包；UI unknown 锁定原文，独立文件列表只有一条 c102，没有重发 | `unknown-save.png`、result checks |

图片位于上述 accepted 目录。实际截图已检查：384px 侧栏有清晰根路径、导航、选区、正文、当前讨论与 unknown 状态，长路径折行，内容在自身滚动区。截图不是 provider 的替代证明；每个写场景另有真实文件/API/CLI 断言。

本包检查：`npm run typecheck`；5 个 focused suites 共 50 tests；`npm run build:v2`。测试包括 root/Document 撤回、原请求 no-replay、未知讨论跨 sidepanel 生命周期、真实 Capture 原模块及 Native Screenshot quota。没有把受控 transport 单测称为真实 API 验收。

限制：CLI 对完整目标正文的读取可返回 exit 2，因为扫描 PNG 的 UTF-8 文本 coverage 不完整；证据保留原 unsupported_format 诊断，不称全树完整。未获取系统剪贴板 read 权限，只证明真实写入返回成功与手工回退。未安装用户 profile；未验收所有辅助技术或所有网页。Native Browser 本任务未装配旧 Project Journey 录制面板，未造 Run；F7 由 Journey/Page owner 执行。Runtime 草稿保留在当前 sidepanel 生命周期；普通草稿/unknown 讨论另有 session storage。

每次运行 finally 关闭 Chrome、Vite、普通 HTTP、API 与 Inspection/file provider，等待 drain，移除临时 profile/根；accepted/result.json 中 `providersClosed/transportClosed/drained` 为 true，errors 为空。只有本应用证据目录留存。
