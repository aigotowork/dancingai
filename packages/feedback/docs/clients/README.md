# Feedback Clients

`@icomment/clients` 保留纯历史类型、DTO/结果校验、单次调用边界和固定Packet读取。Core拥有领域值及校验，实际当前业务使用独立current服务；本包不打开数据库、不建立历史Project写会话、不拥有认证或进程。

| 入口 | 当前供给 |
| --- | --- |
| 根 | `parseClientQueryResult`、原command/receipt纯校验、Capture graph/preview、历史context、discovery、`readPacketPages`、`parsePacketPage`、`parseEvidencePayload`、单次call helpers |
| `bridge` / `bridge/contracts` | 纯 `BridgePeer`、`BridgeLimits`、`BridgeScope` 声明；Native当前通道借用，字段及完整Actor结构不变 |

原 `connectProjectClient` / `bindProjectClient` 完整session、registry/protocol执行链已退出公共出口和默认编译。根的 `bridge/query-codecs` 是独立纯校验，保留原格式与scope核对，不加载session。调用纯parse或保留command类型不等于重新授权旧业务写入。

`readPacketPages(client, packetId, {pageSize, signal})` 保留原item/gap顺序，失败后停止；`parseEvidencePayload(ref, value)` 保留原revision、明确不可用状态与Uint8Array。Packet tools只借三种原历史query，不用当前Share替换固定Packet协议。`callClientCommand` 仍是无存储的单次调用边界，未知结果不重试；历史intent reader用原结果校验，无provider执行。

BridgePeer提供 `send/onMessage/onClose`；BridgeLimits五项原预算保持 `maxMetadataBytes/maxBinaryBytes/maxInFlight/requestTimeoutMs/closeTimeoutMs`。通道发送完成不是业务成功证明；当前host负责实际资源与动作授权。

在准备好的Feedback工作区运行 `npm run build --workspace @icomment/clients`、`npm run check:types --workspace @icomment/clients`、`npm test --workspace @icomment/clients`。默认检查保留纯边界/Packet/历史/query/call测试，原session专属示例和进程测试作为历史recipe交归档；构建不会遍历 `.archive`，也不会把旧session生成文件留在开发dist。旧证据仍在[历史controller](.controller/README.md)，本轮实际退出见[Task](../../../products/.controller/inspection-feedback-experience/tasks/feedback-public-retirement.md)。
