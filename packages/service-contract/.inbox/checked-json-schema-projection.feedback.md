---
schema: feedback
status: open
description: xschema 的完整既有 JSON Schema 校验需要显式的精确投影接点，不能复制契约或静默放宽。
---

# Checked JSON Schema adapter projection

Consumer: [xschema contracts Task](../../xschema/.controller/service-contract/tasks/contracts.md). Shared owner: [Foundation Task](../../../products/.controller/inspection-contract-upgrade/tasks/foundation.md). 用户授权双方交流设计并统一本轮 oRPC 1.16.1 / Zod 4.6.7；这些版本尚未在 Inspection/Feedback 集中验证。

## 实际缺口

`src/schema.ts` 当前只使用官方 Zod 转换，不能表示的 schema 留 error diagnostic，`assertContractProjection` 随后拒绝。这应保留；checked `z.custom<T>(validator)` 可以执行完整校验，却不能自动导出 JSON Schema，不能因此投影为 `{}`。

xschema 的 [protocol.ts](../../xschema/src/contracts/protocol.ts) 已用原 AJV validators 绑定 checked schema，通过 `.meta({jsonSchema: {$ref: absoluteURI}})` 指向原声明；`protocolDocuments()` 返回绝对 URI 对应的完整资源。原加载/验证归 [src/schema.ts](../../xschema/src/schema.ts) 和 `schema/query*.schema.yaml`，包括 SQL、所有结果分支、coverage/provenance 与原错误。自定义声明仍是数据，不是新静态 Service shape。

## 建议与约束

评估显式、以 native schema object 身份关联的精确 projector，覆盖 input/output/error-data，并保留完整引用资源和 base URI；不维护第二份 operation inventory，不凭 metadata 内任意 `$ref` 假设资源已可解析。共享接口还必须说明 `projectMCPOutput` 的完整 envelope/递归引用如何使用相同来源，避免先投影再直接嵌套导致 `$ref` 根变化。

当前没有已发布的 projector hook 或 Standard JSON Schema 扩展 API。xschema 继续在自己的 reference generator 中做有限桥接，保留严格校验与原资源，不等待共享扩展、不请求 MCP/HTTP。Foundation owner 已收到评估请求，先完成现有 grant-adapters；新源码改动须明确协调写范围。CLI 需求另见[现有反馈](../../../apps/cli/.inbox/xschema-host-policies.feedback.md)，避免把不同问题扩成统一调用框架。

## Foundation 有限评估（仅设计，未发布接口）

grant-adapters源码已交接。核对 xschema `protocol.ts`、`lifetimes.ts` 和 `.tools/service-contract/reference.mjs` 后，确认缺口发生在 **nested checked schema**，只给 operation 最外层加映射不够。现行 `projectServiceSchema(schema, io)` 与 `protocolDocuments()` 已足够支持 xschema 自己的 reference；共享包无需成为本轮交付依赖。Owner已将原资源base改回 `packageFile('schema/').href`，应使用当前源码，不沿用早期虚拟URI示例。

若另行授权共享实现，最小候选为同一份 `ProjectionOptions` 传入 `describeContract(router, options?)` 和 `projectMCPOutput(procedure, operationId, options?)`，内部官方Zod转换在遇到不可表达节点时调用：

```ts
type CheckedSchemaResolver = (
  nativeSchema: AnySchema,
  context: {io: 'input' | 'output'; operationId: string; location: string},
) => {
  schema: JSONSchema;
  resources: Readonly<Record<string, JSONSchema>>; // absolute retrieval URI -> complete resource
} | undefined;
```

这是候选签名，不是现行export。Resolver由domain/composition显式提供，按 **native object identity** 识别其拥有的checked节点；未知节点返回undefined，官方严格转换失败仍为error。共享包不因任意metadata含`jsonSchema`就信任它，不维护operation清单，不依据类型名/内容hash匹配。Resolver返回的schema可保留原绝对`$ref`或精确额外约束；resources必须是完整引用闭包，包括原相对refs，不能只复制某个`$defs`片段。输入用input方向，结果和每个`errors.CODE` data用output方向，诊断保留真实operation/location。

资源组装是发布前的必要实现条件：最终每个descriptor的JSON Schema须可独立解析，不能要求MCP调用者另行下载原文件。可把完整资源放入root `$defs`，为原本无`$id`的资源绑定其**原retrieval URI**，已有`$id`则按原规范保留；跨资源/递归refs不手工重写。检查重复URI、缺失资源、base和draft不一致。此处绑定原retrieval URI是保留原解析身份，不是给原资源换虚拟base。

`projectMCPOutput`仍先构造完整native `{operationId,result}`，用同一resolver完成整棵转换和资源组装。不得拿已投影的result直接塞入envelope；其中`#`会改指新根。xschema `jsonSchemaSource` wrapper必须由owner提供独立有根的精确projection资源（其nested checked依然走同一resolver），不能把递归source的无根结果直接内联到新位置。已有普通Zod递归输出路径保持官方转换。没有安全闭包或converter不支持时继续error，不退化为`{}`。xschema eventIterator/yield属于另一类串行化能力，此候选不授权新增MCP stream适配。

未来若实施，最小验收应包含同形不同identity不匹配、nested checked input/output/error、原相对跨资源和递归refs、complete-only SQL约束，以及普通output与完整MCP envelope的相同结果验证。oRPC1.16.1/Zod4.6.7官方callback行为与资源组装尚未运行验证。本轮只记录评估，不改公共源码、descriptor或generator，不阻塞当前xschema或Inspection集中验收。
