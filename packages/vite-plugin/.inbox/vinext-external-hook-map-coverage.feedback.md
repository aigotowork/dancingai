---
schema: document
status: open
description: Vinext 真实应用外部 custom Hook 映射覆盖边界及后续所属合同。
---

# Vinext 外部 Hook 映射覆盖

来自统一服务的 xsaas 消费验收；当前集成已交付，此记录说明未支持的观察范围，不将其伪装为可用状态。消费者证据为 xsaas 的 .controller/inspection-integration/vinext.md 与 tmp/inspection-integration/vinext-mavuse/{new-service-final,hook-diagnostics}.json。实际版本为 Vinext1.3.0、同一冻结源码与真实新服务。

LocaleSwitcher、AnalyticsCollector、EmailVerificationDialog 可以索引；读取状态的外层为 observed，内层明确 error / unsupported / source-map-incomplete。真实 resolver 可展开本地 useMessages；useTranslations、usePathname、useSessionStore、useAction 和动态 Hook 引用使 map incomplete。组件身份、页面复制功能及设计工作台16个具名Hook均已独立验证；这些成功不能替代上述应用Hook值。

责任归 [Hook analyzer/import resolution](../src/hooks/) 与 [Runtime React resolver](../../runtime-react/src/state/HookSourceMapResolver.ts)。后续若扩展覆盖，须对明确版本的外部Hook得到实际 primitive sequence，并验证来源/运行序列一致；不能猜offset、把 incomplete 标 complete、任意展开 node_modules 或新增业务 wrapper。当前 unsupported 是保守合同，不是应被关闭的诊断。

Shared callable metadata 和 Client/Vite 初始应用就绪时机的具体缺陷已在原source修复；不要把它们当本记录仍待修的问题。产品12包发行与开发Runtime17包安装边界见统一集成Task。本记录没有授权新的全依赖映射改造或重复生产验收。
