# 用自己的 bot 消费当前反馈

这个 Node 24 示例把公开 SDK 或 CLI 的当前反馈页交给你自己的规则，再调用你自己的派发端口。可供脚本、bot、插件改用；不需要我们的 Agents Host、Team、role、codex-exec 或模型进程。它只读取 Feedback，示例 HTTP dispatcher 是否运行 Agent、如何运行和写回由调用方决定。

将本目录放在已安装公开 `@dancingai/api` 及其依赖的 Node 工程中。SDK 模式只消费该包的 `/sdk`、`/sdk/watch`、`/service` 和 `/contract`；CLI 模式额外需要普通 `dancingai` 可执行程序。不导入内部 receiver 或 Agents Client。导入本目录模块不会连接服务或启动循环。

准备一个准确的 Feedback endpoint（保留挂载前缀）、一个已准入 space，以及自己的 HTTP dispatcher。Feedback 身份需显式获得该 owner 完整 population 的观察授权，普通记录读取权限不够。服务要求认证时在环境变量 `DANCINGAI_TOKEN` 提供 Feedback token；自己的 dispatcher 可独立读取 `FEEDBACK_BOT_DISPATCH_TOKEN`，两者不会互相转发。

```sh
FEEDBACK_BOT_DISPATCH_ENDPOINT=https://your-bot.example/dispatch \
node examples/feedback-watch-bot/bot.mjs \
  --endpoint https://feedback.example/team/inspect/ --space review \
  --adapter examples/feedback-watch-bot/http-adapter.mjs --once
```

省略 `--once` 后持续消费。SDK 的实际 `watchCurrentFeedback` 逐页调用这个例子的公共消费核心，等待当前规则和 dispatch 返回后才推进 continuation。首次读取包含已有的当前待办。

普通 CLI 的 JSONL 可以喂给完全相同的核心；详情仍由公开 SDK 读取：

```sh
set -o pipefail
export FEEDBACK_BOT_DISPATCH_ENDPOINT=https://your-bot.example/dispatch
dancingai --endpoint https://feedback.example/team/inspect/ --space review feedback watch |
  node examples/feedback-watch-bot/bot.mjs --stdin \
    --endpoint https://feedback.example/team/inspect/ --space review \
    --adapter examples/feedback-watch-bot/http-adapter.mjs
```

两端须使用相同身份与选择；例如两端都传 `--input '{"selection":{"statuses":["open"]}}'`。页不单列 actor；CLI 模式额外用当前认证 Client 做一次有限观察，比对页的原生 `binding.epoch/scope`，不解析 scope，不接受另一身份或已失效的绑定。改变授权/owner 后若旧管道绑定不匹配，停止并从当前轮重启。SDK 模式的页直接来自同一认证 Client，无须重复探测。

`--once` 最多消费一页，便于接脚本；不是“全部处理完”。stdout 是 `observation`、`skip`、`duplicate`、`dispatch` 的 JSONL，保留每页原观察证据。stderr 是 SDK reset/读取诊断与失败。SDK 自动在 reset 后重扫，临时观察读取失败按原 SDK 退避；详情、规则或 dispatch 失败不自动重试。SIGINT/SIGTERM 传到实际读取和 dispatch，等已进入的调用/输出返回，再关闭 SDK；中断返回 130，闭管 141，其他失败 1。

## 改成自己的规则和派发

[`http-adapter.mjs`](http-adapter.mjs) 可直接运行：正文包含 `[backend]` 的 Annotation 路由到 `my-backend-agent`，其余路由到 `my-triage-agent`。目标只是你自己的 dispatcher 识别的字符串。

调用方模块导出这两个函数：

```js
export async function route(task, reads) {
  // task.detail 是真实 readFeedback 结果，不用 preview 充当完整输入。
  const record = task.detail.record.record;
  if (record.metadata.author === 'ignored-bot') return null;
  return {
    ruleId: 'my-annotation-rule-v1',
    target: record.content.includes('[backend]') ? 'my-backend-agent' : 'my-triage-agent',
    inputVersion: task.detail.record.fingerprint,
  };
}
export async function dispatch({key, task, target, ruleId}, {signal}) {
  // 进入你的现有调度系统；由它持久化 key，并提供原 key 的结果查询。
  return myDispatcher.accept({key, task, target, ruleId, signal});
}
```

`route` 返回 `null` 表示本次不派发。`ruleId` 随规则含义变化；`inputVersion` 是这条规则实际使用输入的版本，由规则负责。附带的 body 规则只读 Annotation 正文/元数据，以该记录的原 `fingerprint` 为版本。若规则依赖讨论、材料内容或外部状态，必须扩展自己的版本策略；不能继续声称 Annotation fingerprint 已覆盖所有这些变化。

目标必须是非空白字符串，非法值在进入 dispatch 前拒绝。字符串对应的 Agent 是否存在、是否归你管理，由你的 dispatcher 校验；明确返回 `refused` 时原回执保留，同一 key 不自动换目标或再次派发。无匹配和本地非法目标不会占用去重 key；容量满时停止进入新效果，保留已接纳 key，不通过淘汰旧 key 恢复拉取。

`task` 包含 `source:{endpoint,serverId,actorId,spaceId,address}`、原 summary、真实 detail，以及原页除 items 外的 observation。`reads` 提供现有公共 `readFeedback`、`readResources`、`readAttachment`、`readContext`、`observeDecision`、`compareDecision`，均绑定所选 space 和实际 signal。它们是读取能力，不授予 dispatcher 任何 Feedback 凭据。要发送选定材料的原字节，由规则显式读取和选择；默认不会把所有附件自动传给 Agent。

HTTP reference 发送一次 POST，JSON 为 `{key,target,ruleId,task}`。你的 endpoint 返回 `{state:"accepted",receiptId:"..."}`、明确的 `{state:"refused"}` 或 `{state:"unknown"}`。accepted 只表示你的系统接纳，不能当作 Agent 已完成。连接丢失、非成功 HTTP、失配回执或取消进入 unknown；它输出原 key 并停止，不自动再次派发。示例不实现 dispatcher 服务、队列或第二套本地 inbox。

## 公开信息与恢复保证

| 信息或行为 | 真实来源与限制 |
| --- | --- |
| 当前候选 | `portable.feedback.observeCurrent`：地址、可选 fingerprint、状态/作者/目标/preview、omittedFields；preview 有界，target 可为 unchecked，不能当已解析材料 |
| 完整记录 | `readFeedback`：server/space/feedbackId、CurrentRead、讨论与附件引用；仅 valid Annotation 才派发；与页不是原子快照 |
| 输入版本 | summary/detail 的 fingerprint 是原生记录/载体版本，字段允许缺失。同载体其他记录变化也可能令版本改变；正文级去重需规则选择自己的输入版本。SQLite 当前页主动不发 fingerprint，示例改用真实 detail 的版本；缺少 detail 版本则 skip，不伪造版本。页若有版本且与详情不同则跳过，等待下一轮；路由后再次检查 root 版本/状态 |
| 材料和讨论 | detail 保留各自 coverage、diagnostics、attachments.complete 和 unresolved refs；读取材料需另用现有能力。已有 observeDecision/compareDecision 提供选定原记录/材料的非原子 basis/复核；示例不把它们改造成新的观察 schema，也不承诺材料改变必然改变 root fingerprint |
| 连续读取 | continuation 是 owner/scope/selection 绑定的 opaque 值；SDK 整轮结束等待，reset 后重扫。CLI stdout 只输出成功页，reset/错误在上游 stderr；不要合并 stderr 到管道 |
| 覆盖与消失 | `roundEnd` 只结束本轮遍历；coverage 不完整仍保留。不从空轮、缺席或重扫推定删除/退出，也不清除已接纳工作的事实 |
| 去重 | 内存最多 1000 个 key，每个最多 64 KiB，满后停止；key 由来源/actor/地址、ruleId、target、规则 inputVersion 组成，不含 observedAt、continuation 或 owner 临时代次。有限内存只避免本进程重复进入相同派发 |
| 重启和未知 | 不保存 checkpoint，重启从当前轮重扫。自己的 dispatcher 应在进入 Agent 效果前持久接纳原 key，重连查询原 key；派发 unknown 后先查明结果再恢复。若没有此能力，重启会有重复效果风险；示例不声称 exactly-once |

两次读取间创建又删除、未观察到的退出后重进同一输入可能漏过，不提供历史事件重放。即使重读 root，外部效果与记录也没有原子租约；任务保留所见输入，dispatcher 应按自己的规则复核。没有材料全局版本或跨读取 snapshot 不妨碍正文规则使用，但材料驱动的高级工作流必须明确这些界限。

## 有意义的验证接点

集成已执行 `test/consumer.test.mjs` 的五项受控机制与 `test/public.test.mjs` 的一个真实 SDK/CLI 案例，合计 **6/6 通过**。五项机制覆盖详情驱动规则、同输入重复/版本变化、页后与派发前竞态、partial coverage/材料缺口保留、foreign binding、取消/unknown 不重放；受控端口只证明这些机制。

真实案例在仓库外的公开依赖工程运行，使用全新临时 files owner 与含前缀 HTTP endpoint，SDK watch 和普通 `dancingai feedback watch` 读取同两条记录，实际向调用方 HTTP mock 派发四次，核对两个自有目标、原地址、完整详情/页证据及重启稳定 key。端口、CLI 子进程和 owner 均清理；无内部 Agents 包或模型。该结果证明存量双入口接线，不能当作持久去重或 Agent 已完成。运行者的 `FEEDBACK_BOT_CLI` 指向已准备的公开 dancingai Node bin；源码只需公开 `@dancingai/api`，真实 source fixture 另需 `@dancingai/feedback`。精确证据与未测范围在原 [watch Task](../../products/.controller/inspection-integration/implementation/watch-consumers.md)。

该存量案例的两个入口均使用 `--once`，不证明运行期间新增。独立的 `test/public-live.test.mjs` 现已 **1/1 通过**：同一个普通 SDK bot 持续运行，初始空轮之后，通过公开远端服务实际创建 Annotation，随后取得该 bot 的真实详情/规则/key 与 HTTP accepted 输出，最后取消并排空。端口及 owner/writer 关闭。无预存反馈、伪造页、轮询 sleep 或重新打开 watch；45 秒场景保护未改变 SDK 默认预算。此结果补上 SDK 运行期间新增，不能扩称 CLI live-create 或模型完成。

`test/consumer-boundaries.test.mjs` 已单独 **3/3 通过**：无匹配/非法目标不进入效果且不吃掉原输入；明确拒绝保留原 key，不换目标重派；容量满停止新效果，不淘汰已接纳 key 后重放。它们使用受控端口，未重复旧六例或 SDK live-create，也没有修改消费核心。

已验证的采用方式是 SDK/CLI 存量消费、自有正文规则与 HTTP 派发，以及同一 SDK watch 接住运行期间新增。CLI live-create 未单独执行；HTTP accepted 不等于 Agent 已完成。材料/讨论全输入版本、持久去重、未知派发原 key 查询和可选 Feedback 回写由你的系统提供；本示例不提供历史事件、竞争队列或 exactly-once 平台。
