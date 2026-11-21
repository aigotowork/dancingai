---
schema: task
status: completed
agent: lili
description: 原生布局关系和具名状态来源查询。
---

复用原Visual collector、relation analyzer和adapter registry/context，补输入输出及实际Runtime handlers；保持session/result关联、生命周期和有界结果。

贡献于[交付](../page-agent-exploration.delivery.md)，当前行为和目标见[模型](../../../.docs/designs/page-capabilities.md)。

完成：Inspection原生get_state_sources/get_global_state/get_layout_relations，原registry/context和Visual collector/analyzer实际供给；Page自动组合为135方法。sourceId选择具体handle，generation异步前后检查；布局端点/预算与scope关联由合同校验。标准Vite补通adapterContextEntry和projectId，不另建状态对象或执行action/fetcher。

证据：原生来源/状态/布局2项，原RPC/context/生态adapter26项、Visual25项、Vite2项和原生合同8项通过；相关源码隔离tsc通过。真实Runtime和独立agent均实际读取两store及Query缓存和布局，见[验收说明](../../../packages/page/docs/agents/verification.md)。搜索text投影已补非空/最大长度/pattern，原生合同与生成JSON核对通过。
