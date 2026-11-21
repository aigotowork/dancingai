> Migration note: the original three-scenario UX suite is retained as historical acceptance detail. Its connected-status text and disconnect-settings selectors predate the current local Page presentation, and the migration run did not pass that suite. Current migration checks use root `pnpm verify:embedded` for real Page submission, prefixed listener, independent read and same Workbench; `pnpm verify:browser` covers authenticated Runtime/HMR/withdrawal. Do not use the old suite result as evidence of current UI acceptance or install a separate browser dependency tree here.

# 用户旅程与端到端检查

打开运行中示例的 `/scenarios/`，先选场景，再逐步查看操作、预期、实际结果和原始截图。选择历史运行可回看失败，点击“后台记录”核对本次真实反馈；也可打开 Playwright 完整报告。没有运行的场景明确显示“未运行”。报告页只读取结果，不提供远程执行按钮。

## 安装与运行

先按示例根 README 安装、构建公共依赖。浏览器工具独立锁定在本目录，不增加示例运行时依赖：

```sh
npm --prefix test/e2e ci
npx --prefix test/e2e playwright install chromium
npm run test:e2e
```

也可设置 `E2E_CHROME=/usr/bin/google-chrome` 使用已有 Chrome。默认每次启动随机 loopback 端口、新专用文件数据和新浏览器上下文；结束关闭服务，数据及报告保留。运行结束后，用正常示例服务访问 `/scenarios/` 查看 `.local/e2e` 的历史。

显式检查正在运行的示例时：

```sh
E2E_BASE_URL=https://works.longalong.cn:8830 E2E_CHROME=/usr/bin/google-chrome npm run test:e2e
```

这会保存一条带 `E2E <runId>` 的真实反馈和一条回复；不会删除既有数据。若测试从另一副本运行，用 `INSPECTION_EXAMPLE_REPORTS` 指向运行中示例的专用报告目录。报告包含本次填写的评论、请求与截图，只应对预期读者提供访问。

## 组织与判断

- `scenarios.mjs`：唯一场景目录，测试与操作指南共同使用；六步反馈闭环、五步桌面状态、三步窄屏状态。
- `flows.spec.mjs`：真实页面操作和语义断言，不 mock 保存、后台或下载。SDK 独立读回同一记录和唯一回复，下载与上传逐字节比较。
- `support.mjs`：只观察原 closed ShadowRoot，按步骤捕获截图、控件状态和错误，不改变产品数据或根模式。
- `run.mjs`、`config.mjs`、`reporter.mjs`：Playwright 官方 runner；单 worker、零自动重试；独立数据生命周期、原始失败、截图与 trace、运行历史。
- `../report/`：只读场景查看器；场景未执行、失败和通过分别展示。截图失败会记录 captureError。

保存和回复各点击一次，未知结果不重试。重跑产生新 runId/新记录，保留旧失败；局部测试通过不等于完整闭环通过。390×844 是浏览器窄屏模拟，不是真机键盘验收；本组不代表性能预算或全部 Runtime 用例通过。

当前发送旅程直接点击精简小面板的“发送反馈”，不展开隐藏服务保存按钮。增加断开连接后“保存到本地”并重开本地列表的检查，该段POST数必须保持不变；后台入口在面板内始终可见。
