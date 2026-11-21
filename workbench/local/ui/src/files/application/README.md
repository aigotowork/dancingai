---
schema: document
description: 工作台定位、导航、范围会话的公共合同与原类型消费责任。
---

# 应用合同

入口为 [index.ts](index.ts)，语义以 [contracts.ts](contracts.ts) 为准。基础层没有 React、HTTP、领域对象副本或通用动作调用器。host 在编译期导入各 feature，直接注入各自公开 reader/client；registry 只登记位置 codec，不储存业务服务。

```mermaid
flowchart LR
  Host[宿主配置与当前准入] --> Scope[范围与借用会话]
  Host --> Feature[原类型领域工作区]
  Feature --> Original[文件 Feedback 原公共能力]
  Feature --> Location[模块codec与ObjectLocation]
  Location --> Navigation[返回位置与内存上下文]
  Scope --> Fence[读取结果围栏]
```

## 现在可消费的定位合同

每个领域提供 `WorkbenchModule<原Locator>`：`id`、显示名和 `codec`。codec 的 `decode(unknown)` 同时验证原 locator 与从链接解析的 JSON；`encode(locator)` 返回无凭据/草稿的 JSON；`key(locator)` 给出其完整身份（包含版本、发生位置、完整载体/key，不能只取标题或局部 ID）。locator 的 JSON 版本归模块所有，平台链接只给 envelope 版本。

`objectLocation(module, source, locator)` 保留原 locator 类型。`createModuleRegistry()` 的 `register / encode / decode / key / resolve / list` 已可调用。`moduleLocation(module, location)` 在工作区入口通过模块 codec 恢复原类型。registry 的异构边界使用 unknown；它不把领域内容转成全域 DTO。

`source` 是 host 配置中准确、稳定的来源身份；不同根/服务不可因为名字相同而复用一个身份。`WorkScope` 只选这些身份，实际文件根/client/credentials 在 host 的独立配置与内存准入中；深链读取不会自动授权来源。

## 公开领域消费

| 消费者 | 原类型与责任 |
| --- | --- |
| 文件Feedback | `@icomment/core/model` 的 `FeedbackAddress` / `CurrentRecord`，`@dancingai/feedback/service` 的 `CurrentQueryResponse` / `CurrentRead` / `CurrentDirectoryQuery` 原样使用；完整 carrier 地址/key 与来源共同定位，同名 c100 不合并；无 Run 的模块完整成立。 |
| Host | 各领域给 codec 和 feature props；host 显式注入原 readers，声明范围并建立准入，释放的是借用资源；业务执行 stop、unknown receipt 恢复仍走原 owner。 |

不得把 QueryError/partial/diagnostics 折成空数组，把 unknown 写入结果改成可重试失败。原模型结果直接交领域 UI；基础层的围栏只决定能否发布到当前视图。

## 导航与生命期实现接缝

`NavigationEntry<C>` 保存精确 scope、对象/首页/不可用状态和内存上下文 C；context 供恢复筛选、选中项与焦点，不进链接。领域草稿仍在原 feature，以原 ObjectLocation 身份为键，切 B 不修改 A 草稿。`createNavigation<C>({scope,target,context}, limit?)` 提供 open/back/forward/replace 的有限内存历史（默认100项）；`remember(context)` 更新当前展示上下文，`openResolution` 将非法/缺模块深链作为可返回的条目保留。locator 快照保护原选择，context 的内容和寿命仍归调用方。浏览器 hash/history 和刷新后的 feature 恢复归 host；模型不会保存正文或许诺恢复未保存状态。

直接加载深链时，host 先以 `target:{kind:'home'}` 建立入口，再调用 `openResolution(scope, registry.decode(hash), context)`，这样首次地址无效或缺模块仍有首页返回路径。浏览器导航到旧范围只恢复选择，必须重新建立当前 admission；历史条目不保留lease或token。

`BorrowedSource<P>` 的 P 是原 client 类型；release 仅移除这个借用的订阅/读取资源，不能停止原执行。scope 选择/当前 admission 撤回使读票失效，并先撤本地资格再清理；取消读取等待不证明外部停止。正在提交的领域操作应先在原 owner 保存结果/unknown，再决定当前 UI 是否展示，不能把写入回执交给读取围栏丢弃。

`createScopeSession(scope)` 接受 `admit<P>(borrow)` 并返回 `SourceLease<P>`，保留原 ports 和 `isCurrent()/signal`；`select(scope)` 即使选回同一来源也撤旧资格，必须重新 admit。`withdraw(selection, {kind:'offline'|'withdrawn'|'unconfigured',reason})` 保留原因。`select/withdraw/close` 立即撤本地资格，返回等待 cleanup 的 Promise，失败以 `ReleaseFailure[]` 保留；不恢复资格、不自动重放 release。未成功 admit 的资源依然归 host，host 自行释放。close 会等待已在清理的借用资源。客户端 reference 本身不等于能强制撤权，原 provider 必须检查自己的资格。

每个独立读面（正文、资料、列表）建立一个 `createReadFence(lease, location, registry.key)`。`begin()` 使前一票失效，`select(location)` 使原对象读取失效，`dispose()` 只撤该读面；同一来源旧 session 票在重新准入后仍无效。原 reader 不支持 AbortSignal 时仍可运行，但其迟到值无法通过 `ticket.isCurrent()`。

```ts
const session = createScopeSession(scope);
const lease = session.admit({ selection: { module: 'feedback', source: 'files-a' }, ports: client, release: releaseBorrow });
const fence = createReadFence(lease, originalLocation, registry.key);
const ticket = fence.begin();
const result = await lease.ports.read({ address });
if (ticket.isCurrent()) publishOriginalDiscussion(result); // 保留原查询结果和缺项
// 页面卸载：fence.dispose()；切范围：await session.select(nextScope)。不调用原运行stop。
```

| 触发 | 当前视图资格 | 原业务含义 |
| --- | --- | --- |
| 同读面再次 begin / 改选对象 | 旧票失效 | 不撤销已提交意图 |
| A → B → A / 原来源重新准入 | 原lease全部失效，新lease重新建立 | 旧草稿、unknown、回执继续属于原A |
| release失败 / provider离线 | 资格已撤回，显示原原因 | 不说明执行失败或未发生 |
| 缺模块 / 非法深链 | 导航保留不可用条目，可返回 | 不猜测新位置、不获取权限 |

## 有限验证

在app目录执行 `node --test test/application/model.test.mjs` 与 `node node_modules/typescript/bin/tsc -p test/application/tsconfig.json`。有限反例消费文件领域实际codec与只读模块，检查原位置往返、同ID不同来源/载体、只读独立模块、返回和错误地址、范围切换/重新准入、读取覆盖、原草稿/unknown继续归属和借用释放。类型消费在 [original-types.ts](../../test/application/original-types.ts)，直接使用原公共接口和结果，不创建替代业务服务。

这些是应用模型和类型证据。它们不证明真实文件写入、真实后台执行在浏览器切页后的寿命、实际hash/history/焦点恢复或安装产品行为；上述由F4实际宿主验收。测试中的unknown是原类型值的局部恢复示例，不冒称一次外部写入已发生。
