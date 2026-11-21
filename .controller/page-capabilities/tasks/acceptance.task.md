---
schema: task
status: completed
agent: lili
description: 验证统一页面能力的实际消费、恢复和分发边界。
---

消费者场景和决定性失败用例见[模型](../../../.docs/designs/page-capabilities.md)。运行有依据的合同/集成测试、必要构建和生成一致性检查；补真实浏览器调用。只清理本任务创建的运行资源。报告未支持的方法和未执行环境，不能把声明或单元测试等同真实浏览器验收。

已执行并通过：

- Page 全源 tsc（输出到 `/tmp/lili-page-capabilities-dist`），service-contract/API 编译及 API noEmit；独立 browser ESM/global bundle 构建。
- `pnpm check:page-client`：26 项通过，涵盖原跨 MessagePort owner、旧 owner 拒绝、未知结果/去重预算、Notes 人工编辑冲突、冻结材料、原 Runtime 关联、Ideas 库、包外 TypeScript 客户端声明。
- `pnpm check:page`：32 + 34 + 115 + 12，共 193 项通过；保留原服务/框架/便携面板/CSS 行为。
- `PLAYWRIGHT_CHROME_EXECUTABLE=/opt/google/chrome/chrome pnpm verify:page-client`：真实 Chrome 通过。实际 React 19 组件 state、HTML 冻结材料、Console 原 reader、原 Notes/IndexedDB、CSS/theme 竞争修改、选择/高亮、事件和释放均走通。
- `pnpm generate` 与 `pnpm generate --check`：132 个原生方法的 JSON/Markdown 已生成且与现行可执行合同一致；原 API/Hosted 投影检查也通过。

验证边界：未启动新的远端 Runtime/认证服务；原 Runtime 的 session/result 关联使用受控集成 transport 验证，真实浏览器使用实际本地 React observer。跨 world 使用原 MessagePorts 的集成检查，不声称完整浏览器扩展安装验收。页面、临时 HTTP server、浏览器 context 已自动释放；未碰现有 5432 实例、用户 profile 或 `.local` 数据。并行工作期间采用暂存构建和只同步自有文件，不清空共享 dist。
