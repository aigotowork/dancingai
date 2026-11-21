# 原生合同与 CLI 投影

`src/metadata.ts` 声明操作说明、效果、权限提示和 CLI 参数；领域包拥有 Zod/oRPC 合同，服务实现负责执行校验与权限。

```ts
import {describeContract, projectCLI} from '@dancingai/service-contract';
const description = describeContract(router);
const commands = projectCLI(description);
```

`describeContract` 从原生 router 派生输入、输出、错误和 JSON Schema。`projectCLI` 校验诊断后派生命令；原生路径中的 literal dot 保留为一个 segment。命令重名、无效参数字段和不能表达的 schema 明确失败。缺省输入为空对象；`cli: false` 关闭命令暴露。CLI host 负责解析、I/O、输出、退出码及实际调用。

默认使用官方 Zod JSON Schema 2020-12 转换；`SchemaProjectionOptions.convert(schema, io)` 允许 owner 的严格适配器处理自有节点。自定义 refinement 与 `projectionNotes` 保留为诊断；不能把转换失败降为无约束 schema。原生校验始终是权威。

构建与检查从[根 workspace](../../../.docs/maintenance.md)执行；公共入口以 `package.json#exports` 为准。
