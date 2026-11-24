# 浏览器自动化、生命周期与恢复

本页主要描述 Page JSON 客户端、operation 和 Notes。原生对象调用及 retain/release 的范围与错误见[全局 Inspection 探索](../../../../docs/guides/global-inspection.md)；其原生方法调用不自动生成 Page operation trace 或 Notes requestId，结果未知时先观察实际状态。

浏览器 driver 负责导航、点击、键盘、文件选择和滚动；DancingAI client 提供结构化观察、公开组件 operation、原面板控制、CSS 临时预览与 Notes。调用组件方法与真实鼠标点击有不同语义：需要验证浏览器交互路径时使用 Playwright locator/click/fill 等原生动作，再通过 client 观察结果。

发现 HTML/组件目标后可用 `panels.select/highlight/open/focus/startPicking` 控制原面板。`css.preview` 与 `css.theme` 是临时 lease，使用 create/apply/read/reset/release；结束时 release。reset/release 返回的 preserved 表示保留了页面后来修改的值。

每次导航、Runtime 重连或 HMR 后，重新获取 `window.dancingai.page`、getInfo 和当前对象 ID。旧 Document client、旧 scope/session、旧 operation revision 与旧 state-source generation 均不能推定仍有效。不要在失败后把旧 ID 自动映射到同名新组件。`getStatus().current` 观察页面范围；真正能力和对象仍由具体调用核对。describe 的 available 是路由条件，不承诺目标存在或调用必定成功。

SPA 的 URL 变化也会使旧 Page client 失效；如果重新获取的入口仍为 `current:false`，需要等宿主重新建立页面范围，或在任务允许时重载页面再等待安装就绪。仅重新读取旧入口不能恢复它。本轮验证了 pushState 后旧入口拒绝，以及完整重载后的 Notes 恢复；不据此承诺所有宿主都会自动重建 SPA 范围。

操作后的观察可以在明确期限内重复只读查询。等待 React commit 的示例：

```js
await page.waitForFunction(() =>
  document.querySelector('output[aria-label="主面板计数"]')?.textContent === '7');
```

实际自动化应依据本次页面的 DOM/状态事实选择条件；示例 selector 属于验收应用。避免固定延时作为成功依据。

| 情况 | 继续方式 |
| --- | --- |
| 输入 schema 拒绝 | 查看精确方法 describe，修正输入后再调用；原生校验前未派发 |
| 组件同名 / 候选被截断 | 读取来源、props/状态、locator/几何；按 continuation 继续，确定唯一对象 |
| 状态来源 generation 改变 | 重新列举来源，重新决定要读哪个对象 |
| operation stale-discovery | 重新发现当前组件的方法和 revision，核对是否仍要执行 |
| Runtime 断连 / scope 结束 | 等待宿主恢复，再获取新 client/session/对象，保留旧证据的原范围 |
| operation 派发后超时或连接中断 | 保持结果未知；结合已知 traceId、近期 trace 与 UI/状态核对，不能唯一确认时停止重复操作 |
| Notes 写入结果未知 | 保留原 requestId，使用 notes.lookupRequest；不换 ID 重写 |
| Notes expected 版本冲突 | 重新读取正文及 version，将人的未保存编辑纳入下一步决定 |
| flush unconfirmed | 本地接纳尚不等于持久保存；按原 owner 状态核对保存，不视为已提交 Feedback |

Notes 操作复用唯一原编辑器。`accepted` 是本地编辑接纳，`flush.saved` 是存储确认，`submission.submit.saved` 才表示原服务提交结果。已知结果调用 acknowledge 可释放 payload，原 ID 继续不可重放。资源 read/readBytes 读取冻结内容，不重新采集任意 URL。

`notes.read` 的 content.resources 可能包含完整 base64；在页面内提取所需摘要，再传回 agent 上下文。需要校验字节时在页面或调用脚本中计算长度/hash，只输出结论；资源集合的 list/stat/readBytes 支持有界读取，不必反复输出全部附件。

```js
const notesSummary = await page.evaluate(async () => {
  const notes = await window.dancingai.page.notes.read({});
  return {version:notes.version, persistence:notes.persistence,
    resources:notes.content.resources.map(({id, name, mediaType}) => ({id, name, mediaType}))};
});
```

operation trace 中的 before/after 证据可能复用同一 visual 引用；引用存在不证明 React 已完成新一帧渲染。需要确认操作效果时重新读取UI/状态，或按任务要求另行采集。

`api.subscribe(listener)` 在页面内使用并返回取消订阅函数。外部 agent 可用 `events.read({after,limit})` 轮询事件；expired 表示 cursor 超出有界保留窗口，需要重新读取现状。事件日志不是永久操作账本，也不保证记录应用所有状态变化。

不要替页面 client 调用宿主 dispose 或创建第二份 Runtime/Notes 来处理不可用。宿主负责原安装、连接、释放和应用显式接入；自动化借用这些能力。业务方法的原有权限、确认及执行策略仍由领域 owner 实施。
