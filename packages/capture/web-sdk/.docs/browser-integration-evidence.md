---
schema: document
description: WS-C03 实际已加载扩展与页面 SDK 的联合宿主验收、精确产物来源及清理证据。
links: [../.controller/browser-integration.md, ../test/browser-integration.test.mjs, ../test/pages/browser-integration.html, ../../.controller/browser-local-review-wave.md#affected-navigation-correction-publication]
---

# WS-C03 实际 Browser / 页面 SDK 联合验收

2026-09-24，执行人 `browser-wsc03-ravi`，授权为 vome 的 `web-sdk-browser-integration-1`（#16959；确切范围接受 #16914）。**15 个场景组均有实际通过记录**，组合自同一公开产物的 run 03（12 组）、run 04（2 组）及 run 06（1 组）。这不是声称最后一个单次进程执行了全部 15 组：已有通过项没有重复执行，修正夹具后仅重跑受影响项。最后剩余的跨文档组在 run 06 以退出码 0 通过。随后收到 vome #17403 的窄范围 supplied-history 修正，仅在新公开产物上重验 canonical/history 组（run 07），也以退出码 0、Node 2/2（含父级容器）、无 skip 通过；其余已接受 SDK 组保留原始精确来源。

验收调用 [集成测试](../../../../apps/browser/test/feedback/web-identity-host.test.mjs) 和 [受控页面](../test/pages/browser-integration.html)。公共语义分别由 [Browser 公共入口](../../browser/src/index.ts)、[Web SDK 公共合同](../src/contracts.ts)、[Sources 1.1 声明](../../src/index.ts) 与 [Task 矩阵](../.controller/browser-integration.md#acceptance-matrix) 持有；本文只记实际证据。

## 实际边界与版本

| 项目 | 实际值 / 证据 |
| --- | --- |
| Browser | Chrome/153.0.8010.53；CDP 1.3；本机已安装 Chrome |
| Node | v24.21.0 |
| 扩展 | MV3；manifest version 0.1.0；仅 `activeTab`、`scripting` |
| Sources / 页面协议 | 实际公开 `SOURCE_SDK_CONTRACT_VERSION = '1.1'`；`WEB_IDENTITY_SCHEMA_VERSION = 1` |
| Browser 实际入口 | `@icomment/sources/browser` → `modules/sources/dist/browser/src/index.js` |
| Web SDK 实际入口 | `@icomment/sources/web-sdk` → `modules/sources/dist/web-sdk/src/index.js` |
| 15 组矩阵的 Browser 基线 | 48 个文件；聚合 SHA-256 `8d1def99583a64840319629ef3b95d427efc8f1700da9ec12b6870f09e62ad05`；与 vome #17217 一致 |
| 最后 affected-history 复验产物 | 48 文件；SHA-256 `d7e1a68afdaaba1b6b4dfb989ebdd888bbc11a6fbde48d1419b15c4f435ed55f`；vome #17403，run 07 |
| SDK 产物 | 聚合 SHA-256 `cc1a8377722515ff7e7ceaea58e9a027bbd03e990e6e3b2b2a91f49711f01424`；所有运行相同 |
| 最终测试文件 SHA-256 | `0f04a1baca7332aa4804e556e7f3dba364f23d160a35b4ab197d201bdee11b20` |
| 最终页面文件 SHA-256 | `740e9b535af02abed060dd1a3273efd7f3895ef3e793efdf909aacc0f3680876` |

聚合摘要算法：按相对路径字典序排列 `[path, fileSHA256]`，对无空格 JSON 的 UTF-8 字节计算 SHA-256。每次把实际 `dist/browser` **逐字节相同**地复制到已登记的私有根，并比较全部文件摘要后加载；没有生产重新编译、源代码别名、私有生产 import 或修改原产物。HTTP 只提供实际已发布 Web SDK JavaScript 字节；没有为页面写另一套 registry / decoder / publisher。

测试源文件版本核对（响应 #17476）：先前 `a6e934f34ce954ba76b65502f469b29acf1cb469db2ab90405589fb8a05215f8` 是 run 06 后、收到 #17403 之前的版本。唯一后续代码改动位于 canonical/history 组：记录实际历史视图是否已附加，断言返回 `presented`、视图存在，以及 dispose 后视图消失。**run 07 执行的正是表中 `0f04a1…` 最终版本**。run 07 后没有改动测试或页面代码，只更新本文、Task/Meta 的完成/来源/清理记录和 Markdown 表格。页面摘要始终为表中值；未因文档核对重跑任何场景。

使用 CDP `Extensions.loadUnpacked` 加载实际 MV3 扩展，再 `Extensions.triggerAction` 触发真实 native action。Browser 公共入口在该扩展的实际 isolated world 运行，验证 `chrome.runtime.id`；页面主 world 的实际 `register` / `createWebIdentityPublisher` 只经 DOM descriptor 属性被消费。扩展 world 中 `typeof fixture === 'undefined'`，页面不能读封闭 shadow panel；没有把页面 registry handle 作为 Browser 权限。另一个 `/plain` 文档没有任何 script 或 SDK import，仍通过 native action 完成普通采集。

## 通过矩阵

| # | 实际组名 | 运行 | 结果 |
| --- | --- | --- | --- |
| 1 | native extension action consumes actual page publisher across isolated worlds | 03 | passed |
| 2 | ordinary no-SDK capture omits all prior identity and reports the exact fallback | 03 | passed |
| 3 | a separate ordinary page has no SDK import and still captures through the native action | 03 | passed |
| 4 | saved v1 remains frozen while full current A/B and reordered presentation explicitly open B | 03 | passed |
| 5 | malformed, mixed, altered and foreign observations are invalid-input without a landing | 03 | passed |
| 6 | actual publisher changes during capture and cancellation reject late work | 03 | passed |
| 7 | unknown protocol malformed descriptors mixed generations and finite budgets fall back honestly | 03 | passed |
| 8 | foreign DOM ownership closed shadow and frame roots cannot supply top-document authority | 03 | passed |
| 9 | unmounted identity returns not-found and a changed build never promises exact | 03 | passed |
| 10 | canonical compatibility validates complete preassigned fixture bindings and preserves history forms | 03；07 最新产物复验 | passed |
| 11 | native review retains draft history and explicit B selection then shows genuine expiry | 03 | passed |
| 12 | real document-root replacement expires B and removes every retained landing | 03 | passed |
| 13 | same-build remount and DOM reorder require a new observation and explicit instance choice | 04 | passed |
| 14 | real content node build generation session and association changes expire a formerly valid B | 04 | passed |
| 15 | real cross-document navigation destroys old host and rejects its observation in the new document | 06 | passed |

### 选择、错误与真正失效

- 冻结本机 v1 文本 `Saved v1 Pro` 保持不变；当前未保存页面产生完整 A/B、两套不同 `instanceKey`、完整本地 revision 引用。仅反转展示数组，保留原完整 observation，明确选择 B 并重复 open，焦点始终落在 `#b`。无 canonical current ID 被加入这一观察流程。
- 14 种无效输入均为 `invalid-input`：未知 key、cross-attempt、错误 target / original revision / source、重复 key、缺失 revision、修改 locator / observedAt / validity、重排原 observation、缺候选、伪 observation，以及另一 host 的观察。均无 landing；冻结 target/evidence/workflow JSON 不变。
- 以下 **18 种原先能成功打开 B 的选择**，变化后均返回 `selection-expired`，live landing 为 0、highlight 为 false，并且没有转到 A：content, detached node, same-id remount, build, registration generation, publisher dispose, registration dispose, same-URL navigation generation, capture session cancel, navigation cancel, review session switch, source switch, resource switch, project switch, permission revoked, observation release, resolve signal abort, source dispose。
- 实际 documentElement 替换也返回 `selection-expired`。真正跨文档 `Page.navigate` 则销毁旧 isolated execution context；调用旧 context 被 Chrome 拒绝，新文档无旧 panel/highlight/descriptor，新 host 收到旧 observation 为 `invalid-input`。**不声称已销毁的 realm 还能返回正常 API 结果**；也未通过 synthetic pagehide 来代替导航。
- 同 build remount 使用新的真实注册 element handle / instanceKey；旧观察失效。重新 resolve 全量 A/B 后，按新的 B instanceKey 明确选择，正常打开 B。仅剩不同 build 单个匹配时为 `candidate`，不声称 `exact`；全部卸载时为 `not-found`，不触发业务动作来制造候选。

### 不可信描述、回退与兼容

未知 major、畸形 root/node JSON、混合 generation、foreign registrationKey、root `updating` 均明确不可用；普通 Browser capture 仍成功，缺口说明原因，facts 不泄漏旧 build/sourceRef。只允许 1 个候选的 reader 返回 `incomplete`；含 SDK selector 的 resolver 不把它当唯一候选。root 字节与 capture 字节预算也明确拒绝。真实 main-world publisher 在 capture 异步边界更换注册/build，旧采样返回 `context-changed`；capture / resolve / open 的 abort 都返回 `cancelled`。

foreign Document/Element 与 frame root 被 Browser 自己的 ownerDocument / top-frame 判断拒绝；实际跨 origin iframe 不可访问；closed-shadow 和 frame 内部 capture 返回 `unsupported`，无伪造空 selector。页面自称的 projectKey 不改变明确关联的 host project/source。页面 JSON 始终是未认证提示，不构成权限或 canonical 身份；这里不声称能鉴别一份完全自洽、恶意复制的页面 JSON 来源。

Canonical compatibility 单独使用**预先命名的受控 canonical 兼容性 fixture**，检验 legacy candidate Open 的完整 Core selection / ObservationBinding：B 正常打开，6 种缺失/篡改绑定、locator、revision、validity 或 selection 均拒绝。该 fixture 不代表真实保存，也没有被用来绕过 unsaved/current 的 Source-only 分支。已授权 supplied-history 与 current-resource 形式保留；run 07 额外验证 historical Open 返回 presented 时确实附加自有冻结历史视图，调用方 dispose 后移除该视图；没有 supplied history 时历史项明确 unavailable，不用当前页面冒充历史。

## 零业务写入与资源清理

所有完成检查的 actual page counters 均为 `clicks=0, submissions=0, storageWrites=0, databaseOpens=0`。没有提供 Client/provider/business port；没有获取或保存项目。原 target、原 evidence、workflow 及冻结本机 history 不变；native review 的正文在选择和 expiry 后保留。HTTP 请求只有自有 fixture 和公开 SDK 模块的 GET；最终 harness 另外约束实际页面 Network 事件只访问本次两个 loopback host 或已加载扩展。没有业务 storage permission。此处的零写入结论针对实际执行的采集/只读定位路径，不是 provider 或耐久队列验收。

run 03、04、06、07 的全部已创建 source 在最终检查中 listeners/liveObservations/liveLandings 均为 0，highlight 为 false，CSS highlights 为 0；native panel 关闭，publisher 的自有 root/node 描述清理。跨文档后另建的 source 也 dispose，新 panel 关闭。七次运行均卸载自己的扩展、关闭自己的 Chrome/listener，并移除自己的 profile/产物副本；没有停止、复用或清理其他 Agent 的资源。

全部根目录均为 `/tmp/icomment-browser-wsc03-ravi-20260924-NN`，在 host 使用前写入 [Task ledger](../.controller/browser-integration.md#execution-model-and-resource-ledger)。CDP 全部使用本进程匿名 pipe，**无 TCP debugging port**。端口为 127.0.0.1 上分配的实际独立 fixture listener；fixture 中 localhost iframe 只复用同一自有 server。

| 运行 NN | runner PID / Chrome PID | fixture port | 当次通过组数 | 当次失败 |
| --- | --- | --- | --- | --- |
| 01 | 89196 / 89205 | 58352 | 2 | none |
| 02 | 25352 / 25353 | 59901 | 9 | partial; see history |
| 03 | 37012 / 37014 | 60738 | 12 | partial; see history |
| 04 | 42411 / 42412 | 61138 | 2 | partial; see history |
| 05 | 49215 / 49294 | 61397 | 0 | partial; see history |
| 06 | 60025 / 60026 | 62134 | 1 | none |
| 07 | 78642 / 78729 | 63252 | 1 | none |

完成时逐一核对这七对 PID 均不存在、七个 fixture port 均拒绝连接。证据提升到本文后，这七个精确私有根均删除。run 03–07 的原 Sources dist 全部逐文件不变，包含所有 52 个非 Browser accepted 文件。run 02 期间发生 vome 后来在 #17217 公告的四文件定向发布，旧私有副本仍稳定；该次不能声称整个共享 dist 不变。未接触 Product `unknown6761259148`、原 queues/bytes/data、配置/lock、CLI/P8/provider 或其他独立工具。

## 复现与尝试边界

完整复现只需新的唯一私有根，且不运行旧套件：

```sh
WS_C03_PRIVATE_ROOT=/tmp/icomment-browser-wsc03-ravi-NEW-UNIQUE-RUN \
  node --test modules/sources/web-sdk/test/browser-integration.test.mjs
```

`WS_C03_CASE_PATTERN` 可选，仅供针对失败项复验。实际 run 03 未设过滤；run 04 使用 `same-build remount|real content node|real cross-document`；run 06 使用 `real cross-document`；run 07 使用 `canonical compatibility`。测试会在 Task 记录实际根、PID、端口和清理，生成私有 `result.json`；没有 `WS_C03_PRIVATE_ROOT` 时显式 skip，不能作为宿主通过。

run 01 是最先完成的真实增强/无 SDK smoke。run 02 修正 CDP 表达式和 isolated-context 匹配，并保留公开产物同时更新的事实。run 03 的 12 组结果保留，remount 克隆旧属性导致的正确 publisher ownership 拒绝在夹具中修正；run 04 通过剩余 remount/18 状态迁移。run 03/04 尝试经已销毁 realm 运回 pagehide receipt 不可靠，最后改为断言真正的 context 销毁/新 host 拒绝，且明确上述证据边界。run 05 仅有生成的 replay 表达式语法问题；改成结构化请求一次 JSON 序列化后 run 06 通过。vome #17403 后，run 07 只复验其 affected canonical/history 调用，确认新实际视图存在及 cleanup。**WS-C03 没有提出新的生产缺陷，当前没有待修生产项。**

临时 JSON 的原始 SHA-256 留作此次记录的索引；运行细节/有效结果已经提升到本文，清理后不再依赖这些临时文件：

| 运行 | result.json SHA-256 |
| --- | --- |
| 01 | `edc321eb508af1afa44b60b6828b3b6460c944b6388a84baecb6b39db659323b` |
| 02 | `71cd8d8c84a9a02cbcb69de39cd80add4c403f38ee084f395ab9789202f3d575` |
| 03 | `508b2dd278b7c12786487138210c3154b10f2962052f0b5ee15328e1298d2ae4` |
| 04 | `006aa665990be0f7145fbf385be0c8a32a214cb5860bcc1f3bec93f45664b770` |
| 05 | `9bd419ef09e08b4090e4e9f7b5c87aeddaa115a26cbb64aa2a2b5df31c65613b` |
| 06 | `08ed2ff9e4b193cc86afb29991eb9ae39bff30690de3b103457ecc0428ed2eda` |
| 07 | `32f7d664c99b3678b9c038807db83fee6d75503bb51a219454886dccd625afa1` |

完成的是 WS-C03 实际 extension/page SDK 联合边界。没有截图、其他浏览器兼容、SDK 身份认证、持久历史获取、项目关联/保存/恢复、队列耐久性、上传或 provider 验收；父 BR-C02 未选中的 persisted-history 义务仍由其原 Task 持有。
