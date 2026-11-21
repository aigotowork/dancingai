# Native schema 与原始关联校验

Owner / implementation: [Inspection contract Task](../../../../products/.controller/inspection-contract-upgrade/tasks/inspection.md)。

原问题：公开值、方法类型表和 guards 分别可编辑；抽 TypeScript 无法表达 request correlation，也不能形成单一可执行投影源。

当前承接：`src/contracts.ts` 是 oRPC router；`src/schema/` 是原生公开值；原公共 DTO 已转 schema infer，86 公共 guards 消费 schema。原 finite/canonical/唯一性/trace 与 scope 规则保留为明确 refinements/correlation，不伪称 JSON Schema 完整表达。`src/contract/operation.ts` 将结果约束与操作绑定，同进程/原 WS 调用共用。仅保留两个未实现 catalog 身份，完整覆盖当前 75 RPC、四事件。原 TS 抽 schema 不再是本域公共生成权威。

集中验证仍必须覆盖模块 ESM 装载、全部既有专业边界回归、projection 与真实 API 消费；状态以 Task 为准。
