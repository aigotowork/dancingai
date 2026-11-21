---
schema: task
status: completed
agent: lili
description: 真实Runtime与独立探索agent验收。
---

建立隔离真实Vite/API/WS场景和公开ref操作，完成正常及失败链路；探索agent只用docs和client发现，不预置组件id或操作id。

贡献于[交付](../page-agent-exploration.delivery.md)，当前行为和目标见[模型](../../../.docs/designs/page-capabilities.md)。

完成：隔离真实Vite/API/WS、插桩React、两个真实Zustand及QueryClient的复现应用，根verify:page-agent。实际发现、source/state、三来源、布局、公开方法/UI/trace、真实按钮、原Notes保存/reload、双页面session、主动重连、HMR、pushState旧入口拒绝均通过。standalone Chrome选取改为按真实pick-state有界等待，避免用两帧推定React effect已执行；两套浏览器各1场景通过，无pageerror。

独立agent page-client-exploration-fano仅凭agents文档与公开client完成同名区分、32px布局、主6/对照11三路核对、stale-discovery拒绝、原Notes flush.saved及79271字节SHA256回读一致；见[原始报告](../../../packages/page/docs/agents/exploration-report.md)。发现问题已对应修复或明确文档边界，未以测试实现指导独立探索。

校验：Page便携面板/交互47、client/原会话/包外声明26、原生及producer相关检查均通过，根generate及generate --check通过（135方法）。测试自有服务45357和临时目录已关闭/清理，探索agent自有Chrome/Node已结束；5432和用户数据未操作。实际跨机器部署/生产认证、所有宿主的SPA自动范围重建保留未验证边界。
