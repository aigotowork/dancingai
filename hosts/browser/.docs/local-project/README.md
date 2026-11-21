# 本地多项目 Browser 源码验证

权威执行范围见 [Browser Task](../../../../products/.controller/local-project-workbench/tasks/browser.md)。[结果](result.json)来自 `test/local-project-browser.mjs` 的真实 Chrome **154.0.8037.58**、Node **24.21.0**、真实 API 双项目存储、React/Vite producer 和独立 MV3 扩展，不是模拟 transport。

验证一次 Server 地址、原生按钮自动匹配 Alpha/Beta 的精确 Chrome/Content/Runtime Document、首次组件概要读取、两个功能共用项目、真实 Worker 停止/恢复、Server 单独重启后的新实例/会话，以及显式断开跨 Worker 重启保持。Server 停止期间业务按钮仍可使用。该场景验证原生文字捕获和 Feedback 绑定；实际两项目保存、标记定位/点击与最终 examples 路径下的安装验收归集成 Task。

[构建来源与逐文件哈希](provenance.json)记录 `apps/browser/dist-local-project` 的候选目录和源码输入范围。[面板截图](connected.png)记录重启后的 Beta 场景。扩展 ID 来自测试复制目录，不代表最终 examples 安装路径的 ID。所有专用 Chrome profile、临时项目数据、Vite/API 进程均已关闭并删除，未改用户配置或旧固定发行。

重跑使用 README 中的 `BROWSER_PROJECT_ARTIFACT` / `BROWSER_PROJECT_EVIDENCE` 参数；选择新的证据目录。macOS 临时根使用 `realpath` 后交给 Vite，避免 `/var` 与 `/private/var` 的来源归一化差异导致没有组件注入。

2026-09-29 后续集成发现被动标记刷新超时会误断开整个目标。gina 已在原 Marker Task 修复并通过 36 项 Worker 测试及类型检查；ravi 重建后的[修正候选来源](marker-fix-provenance.json)记录当前 `dist-local-project`。原 result/provenance 保留先前真实见证，修正版的最终 Chrome 场景由 levi 记录，不能将旧结果视为修正版验收。

修正候选的[最终路径真实标记复验](../../../../products/.docs/local-project-workbench-evidence/extension-working.json)已由 levi 记录在 `markerFix`：Chrome 154 下三轮标记→原保存详情→返回列表→重读，结合滚动刷新，均保持 ready、原记录身份且无需顶部 Refresh。旧故障没有原始响应，不能由复验倒推出其根因；最终 Worker/Server 恢复以集成证据为准。
