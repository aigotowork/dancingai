# 同 Document Feedback 会话

公共 `@dancingai/feedback-ui/session` 提供纯协调器、规范合同和校验；`/session/browser` 提供同一协议的 MAIN/isolated MessagePort 适配。准确 API 以 [contracts.ts](contracts.ts) 为准，浏览器安装实现位于 [browser.ts](browser.ts)。没有第二编辑器、持久化库或通用插件注册系统。

宿主根只 `installFeedbackSessionBridge({window, namespace:'tools'})`，准备自己的 handler，不读取草稿。首次用户明确打开反馈、添加本地材料或已保存引用时，调用 `connectFeedbackSessionBridge({window, namespace:'tools', owner, handler})`。主世界同步 connect 选定先到 owner；后来者是代理，不能自行创建 Composer。handler 的 `show` / `addLocalCapture` / `addRetainedCapture` 才懒加载原编辑器，并等待其 ready、检查返回值。accepted 仅表示 UI 接纳，不代表草稿持久化或业务提交。

```ts
const client = await connectFeedbackSessionBridge({
  window, namespace: 'tools', owner: {ownerId, host: 'page'},
  handler: {show: openOriginalComposer, addLocalCapture: appendLocalCapture, addRetainedCapture: appendOriginalCapture},
});
const requestId = nextHostRequestId(); // 唯一 ID；沿用宿主普通 HTTP 可用的安全随机生成器。
const reply = await client.request({requestId, operation: 'show'});
// unknown: keep the original ID/materials, query client.outcome(requestId); never automatically resubmit.
if (reply.state !== 'unknown') await client.acknowledge(requestId);
```

纯 subject/子frame 使用显式 `isolated:<instanceId>` scope 的 `createFeedbackSessionCoordinator`，不进行 window 发现或广播。工具浏览器桥只允许顶层 Document 的固定 tools namespace。Document generation 是本 Document 短期隔离标识，不授予 Chrome、Runtime、文件、网络或提交权限；宿主继续原有准入。

## 状态与限额

同 requestId 仅派发一次，等待中重复观察原 promise；5 秒超时为 unknown，原 promise 晚到可更新 outcome。handler 抛错保留 unknown，不再次调用。owner 断连保持原 ownerId，无自动抢占或备用 Composer。同身份重连只恢复后续请求，不重放原 unknown。

128 个未 acknowledge 结果、8 个在途操作、4096 个本 Document 生命周期 ID。满时拒绝新请求，原 outcome 仍可查询，不驱逐未知结果。acknowledge 仅接受已知结果，释放大 payload，保留 ID+小结果 tombstone；之后同 ID 即使带不同 payload 仍返回原结果、不执行，也不再比较已释放内容。调用者永远不得复用 requestId。Document 销毁才清空 ID 账本；不承诺跨浏览器崩溃去重。

Coordinator `release(ownerId)` 只有无 pending/unknown 时可明确释放 owner；client.dispose 只断开当前连接，不释放别人的编辑器。安装租约 dispose 不销毁 Document 协调对象，即使最后租约退出也保留原 owner、端口和未知结果。重复安装复用 generation 和唯一 listener；非 BFCache pagehide 销毁，persisted pagehide 保留会话，避免恢复旧 UI 时选择新 owner。

MAIN 宿主正常销毁原编辑器时，先显式调用其安装 lease 的 `releaseOwner(ownOwnerId)`。
它复用上述 coordinator 规则：别人的 owner、pending/unknown、已失效 Document/lease
均返回 false；成功则撤销旧 owner client，下一次明确 connect 才能认领新 owner。
原 generation、结果/tombstone、其它代理连接继续保留；旧 client 的迟到 call 不能
转而派发给新 owner。单独 `client.dispose()` / `lease.dispose()` 仍只断连/退租，
不隐式释放或抢占。初始化握手仍未结束的宿主必须在握手返回后再次检查自身生命周期，
不继续派发 show/add，并安全清理自己的候选；不能用新安装覆盖旧账本。

## 有限传输

[contracts.ts](contracts.ts) 是 wire 的唯一声明。握手绑定单一 MessagePort；所有后续消息固定协议版本、scope、callId。只允许查询 owner、show/add-local/add-retained、原 outcome、acknowledge 与连接释放；owner invoke/result 只承载原 UI 方法。JSON、字节/复杂度预算、原 ContextCapture 校验及 add-retained 的 saved retention 校验在共享实现完成；不允许 DOM/函数/任意命令。安装方还校验来源是当前顶层 Window，双方固定 namespace/generation。这些是防串线校验，不是身份认证，不能替代宿主业务授权。

现有原生测试验证双加载顺序、owner 断连、同 ID 重复、迟到结果、全部限额、孤立 subject、两 MessagePort 路由、未知 handler、JSON/权限字段拒绝、安装租约重装以及 BFCache 保留。测试使用真实 MessageChannel 与受控 Window，不声称已验证 Chrome MAIN/isolated world；实际宿主与加载顺序验收由产品 Task 管理。

浏览器桥内部 UUID 优先使用 `crypto.randomUUID()`；普通 HTTP 缺少该方法时，用平台 `crypto.getRandomValues` 生成 RFC4122 v4 ID。未安装全局 polyfill，也不改变 wire 校验、Document 隔离或恢复语义。宿主自己的 ownerId/requestId 仍须独立使用可用的安全随机 ID 生成器。受控 Window + 真实 MessageChannel 回归覆盖 randomUUID 缺失时 MAIN/isolated 连接、show 路由与同 ID 去重；实际普通 HTTP Chrome 准入由宿主验收。

`{requestId, operation: 'add-local', capture}` 只调用原 owner 的 `addLocalCapture(capture): Promise<boolean>`，不携带 retention，也不获得服务写权限。共享验证拒绝 add-local 的额外 retention 字段；clone、原 requestId 去重、超时 unknown、lookup、ack tombstone 与既有操作完全一致。宿主 handler 等待唯一原 Composer ready，再调用其同步 `addLocalCapture`。本地接纳不保证宿主草稿保存，也不表示已提交 Feedback。
