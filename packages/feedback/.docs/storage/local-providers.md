---
schema: document
description: SQLite 与目录/YAML 公共工厂的选择、配置、生命周期和限制。
links: ["../src/.archive/providers.ts", "../src/options.ts", "../../core/src/ports.ts", "../.controller/controller.md"]
---

# 本机存储工厂与边界

Storage 提供 SQLite 与独立目录/YAML 两种权威实现。接口以 [公共类型](../src/options.ts)、[工厂](../src/.archive/providers.ts) 和 [Core 端口](../../core/src/ports.ts) 为准；当前验收与限制见 [SQLite 元数据](../.controller/local-metadata-history.md)、[附件](../.controller/local-evidence.md) 和 [文件系统后端](../.controller/filesystem-backend.md)。Product 的完整双后端 CLI 验收单独由 Product 维护。

## 选择和打开

```ts
import { openStorage, type StorageOptions } from "@icomment/storage";

// 这些数值仅为调用示例；实际策略由 Product 明确配置。
const options: StorageOptions = {
  backend: "sqlite", // 切换为 "filesystem" 时必须选择另一个空的私有目录。
  dataDir: "/absolute/private/project-data",
  receiptRetentionMs: 86_400_000,
  querySnapshotRetentionMs: 3_600_000,
  busyTimeoutMs: 5_000,
  stageRetentionMs: 3_600_000,
};
const opened = await openStorage(options);
if (!opened.ok) throw new Error(opened.error.message);
try {
  // 将 opened.value.metadata 和 opened.value.evidence 注入 Product。
} finally {
  const closed = await opened.value.close();
  if (!closed.ok) throw new Error(closed.error.message);
}
```

`openLocalMetadata` 保留 SQLite 元数据入口和原四项配置；`openLocalStorage` 固定选择 SQLite；`openFilesystemStorage` 固定选择目录/YAML。完整工厂始终返回同一个生命周期中的 MetadataRepository、EvidenceStore 和幂等 close。公共入口按需加载实现，单独使用 filesystem 不加载 node:sqlite。目录必须是绝对、本机、私有、稳定的真实目录；保留期与等待时间必须为明确正整数毫秒且不超过 2,147,483,647，没有隐藏 TTL。

打开提供方不创建领域 Project。首次初始化必须经 `metadata.initializeProject` 提交完整固定 plan；其他查询不会隐式初始化。一个进程对同一规范数据根只持有一个 live handle；独立进程通过各自机制仲裁。close 拒绝新操作并等待已接受的 callback/上传结束；不要在 metadata callback 内调用 repository、EvidenceStore 或 close。

## 目录身份与计划恢复

Review/Packet 项目发现通过 [Core `MetadataRepository`](../../core/src/ports.ts) 的 `listReviews` / `listPackets`。两者沿用已有 query snapshot 表/目录 bucket 和事务，固定 Review 历史版本或不可变 Packet 元信息；续页不会读取更新后的 Review。快照签名区分查询种类、schema、完整 actor 与可选 Review 筛选，旧 Annotation 快照表示保持不变。创建至多保存 10,000 个匹配 header，超过时返回明确 validation；每页最多 1,000 项。SQLite 有界读取 header 后再解析本页值；Filesystem 使用既有 generation 装载和恢复机制，仅另外保留有界 header 集合。Packet 的 expiry 保留在元信息中，不控制目录存在性。定向双后端、重开、上限和消费证据见[任务](../../../../v1/icomment/.controller/tasks/workbench-discovery-api.md)。

SQLite 使用 `metadata.sqlite`，保留 WAL/SHM；目录/YAML 使用 `storage.yaml` 及 [文件系统目录说明](./filesystem-backend.md) 中的版本化内容。二者都拒绝不兼容目录和未知非空根，不会将别的后端或损坏材料作为空项目覆盖。SQLite 旧配置由 Product 规范化为 `backend: "sqlite"`；新的配置和持久计划应写明 backend。Product 必须在打开前核对有效 backend/dataDir 与原 plan 一致。自动切换、迁移、双写、外部手改合并均不在本次范围。

## 既有项目登记另一来源

两种 factory 的 `metadata.mutate` 均支持 [Core 的 sourceRegistrations](../../core/src/ports.ts)，调用方冻结完整 active SourceConnection 和原 key，以 `{source}` 作为普通 request；没有新增 provider 方法或工厂选项。公共包消费示例：

```ts
// source 与 key 来自调用方已固定的计划；sourceVersion 和 profile.version 独立。
const outcome = await opened.value.metadata.mutate(
  { key, request: { source } },
  async () => ({ ok: true, value: { writes: { sourceRegistrations: [source] }, value: source } }),
);
const associated = await opened.value.metadata.read(source.projectId, async view => {
  const project = await view.project();
  if (!project.ok) return project;
  const registered = await view.source(source.sourceId);
  return registered.ok ? { ok: true, value: { project: project.value, source: registered.value } } : registered;
});
```

SQLite 在现有 BEGIN IMMEDIATE 中查验权威来源/Project，追加新增 ID，并与 receipt 同 COMMIT；目录/YAML 在同一代次发布，竞争失败时读取赢家代次并完整重判。登记先于同一写集中的 graph 写入，因此该原子 mutation 也能引用新来源。原 Project 顺序及 resourceIds、Review、历史、旧 receipt 均保留；成员关系矛盾返回 provider integrity，不自动补关联。完整身份、冲突、确认和恢复规则以 [D-021](../../../../v1/icomment/.docs/designs/phase-0-interface-issues.md#d-021既有项目登记另一来源)及 [Core 用法](../../core/.docs/application-contracts.md#既有项目来源登记d-021)为准。

匹配原 key 的 receipt 先重放；不同 key 的同全值确认只产生它自己的 receipt，不能恢复已 expired/unknown 的另一个命令。来源关联可经一致 `read` 确认，读取失败不等于不存在。两后端均保留 v1 存储形状；[ST-N01](../.controller/source-registration.md#callable-completion-evidence)使用改动前已接受 provider 实际生成的 CLI 来源、Review/资源/历史/receipt 字节，验证新增后重开及旧调用。该证据不承诺旧二进制降级、任意混版或自动迁移；旧实现的未知写组拒绝不能回退为 initializeProject。

## 字节与恢复

附件使用相同的冻结 manifest 和原始 bytes。调用 `begin` 后 `put`，只将真实 ready handle 带入 metadata mutation；伪造 ready 值不会替代权威 ledger。绑定、graph/history 和 receipt 一起提交。绑定后首次 read 不依赖 finalize，不会改为读取当前文件、猜测路径/URL 或访问网络。后续文件损坏/丢失会明确失败或 unavailable，已保存的历史 completeness/digest 保留。

SQL 与目录后端均使用同一个 [不可变字节文件帮助层](../.controller/evidence-files.md)，附件位于私有 `evidence-objects` 目录。不得手工写入或删除该目录。清理由后端权威 ledger 决定；不能依据文件名、receipt 到期或一次 ENOENT 判断安全。SQLite 在打开时至多处理 128 个过期/已退役 stage 和 128 个未选中的 attempt，保留重试 tombstone；更多积压可留待后续打开。绑定字节不属于删除候选。所有操作是本机同步/显式恢复路径，没有后台服务。

## 已验证环境

当前真实文件和多进程验证环境为 Node v24.21.0、macOS arm64/APFS；SQLite 3.53.4 采用 WAL/FULL，YAML 库固定 2.8.3。测试覆盖进程 SIGKILL、重新打开、并发及受控 IO 失败。它们不证明硬件断电、设备缓存持久化、网络文件系统或其他操作系统行为。数据目录祖先须受信任并保持稳定；不承诺在恶意祖先替换环境中提供沙箱隔离。完整执行证据、资源清理和剩余限制保留在各任务记录。
