# 当前文件 Native 会话

`createBrowserFileHostPort` 直接提供部署允许的当前文件根；真实 Node 入口为 `@dancingai/feedback-native/current/stdio`。目录型配置无需 Project、Actor、来源注册或旧 journal。固定 r4 保留自己的历史范围；源码旧 Project 写入口和 `--native` 构建选择已经退出。原记录使用独立 recovery v2。

配置使用 [current-config.template.json](../../browser/profiles/native/current-config.template.json)，沿用原开发 extension ID `knldjmfmopnpolahpmmgbagdohdnhkik`、host `com.icomment.browser_project` 与原字节/期限预算。`runtimeExecutable` 必须匹配实际 standalone Node24.21+（24.x），每个 `target.workspaceRoot` 必须是已存在的物理绝对目录。调用者只能选择配置中完整 profile/target；不能借页面传入路径重新配置进程。当前候选采用默认 `.icomments` 放置和 memory index，不搜索祖先或加载 `.icomment.yaml`。

```sh
npm --prefix apps/feedback-native run build
node apps/browser/scripts/build-feedback-host.mjs /absolute/new-native-current --native-current
/absolute/node apps/feedback-native/dist/current/main.js \
  --config /absolute/current-native-config.json \
  chrome-extension://knldjmfmopnpolahpmmgbagdohdnhkik/
```

新 profile 的 action 打开可信扩展页 `extension/current-view.html`。它提供明确保存目录/对象、意见与回复、材料副本导入/关联/原字节读取/下载、当前读取及关闭；新候选只有 `nativeMessaging`，没有页面采集、HTTP fallback 或 page-accessible resources。当前源码不再提供旧 native Project profile 构建路线。构建不会写用户 launcher、manifest 或浏览器注册；模板不能建立 installed lookup。

## 合同与寿命

唯一 Native 调用类型在 [current/contracts.ts](../src/current/contracts.ts)，保留公开 `@dancingai/feedback/node` 的原位置参数与 typed bytes 语义。Node root 通过 `createFeedbackProvider().client` 调用共同 oRPC/Zod 契约，只在 Native 边界转换位置参数和 Uint8Array；不会复制领域 schema 或绕过共同校验。`session.call` 的外层结果只说明 Native 交付结果，内部仍是原领域成功、失败、partial 或 unknown。调用 `createAnnotation`、`createReply`、`importResource`、`attachResource` 等不会创建旧业务前置。

```ts
const port = createBrowserFileHostPort({...configuration, runtime: chrome.runtime});
const offered = await port.listProfiles(); // 用户明确选择其中一个原目标
const acquired = offered.ok && await port.acquire(offered.value[0]);
if (acquired && acquired.ok) {
  try {const original = await acquired.value.call('read', '.icomments/comments.yaml#comments/c100');}
  finally {await acquired.value.close();}
}
```

`initial → opening → ready → closing` 单向寿命；不自动 reconnect。两端完整预算在 acquisition 前相等；8 MiB 资源使用原 fragmentation 的独立 `Uint8Array`，ACK 只表示片段流量。直接读、索引读及写共享当前 owner；close 停止 admission、等待已进入的调用、关闭 index/owner，再回应并终止通道。EOF/SIGINT/SIGTERM 用同一路径，超时独立报错；OS 退出须单独观测。

原根 `.harness-native-files.lock` 以独占创建阻止两个 Native 会话同时成为 writer；正常 drain/close 后仅删除本会话的 marker。SIGKILL 留下 marker 时由操作者先核对原进程/写入，不自动破锁。此 marker 不约束其他 current host；同目录其他写入仍须遵守领域的单 writer 使用约束。它不是 journal、receipt 或已提交证明。

## 未知结果与旧恢复

丢回复、期限或断开后，写结果携带原 `profileId/target/sessionId/requestId/method`，没有自动重放。重新 acquire 原 current profile 后明确读回原地址或列出原保存目录；没有找到意见不证明未执行。这条当前文件读回路径与下述旧记录 recovery v2 分开。UI 在发出写之前保存精简原尝试到自身 `localStorage`，原 root/目录/正文与资源摘要留存，未知/partial 后暂停写入。重载仍保留；人读取核对后才能显式解除暂停。材料 bytes 不进入该记录。已知导入 bytes/descriptor/关联各步骤仍保留领域独立效果。

旧未决操作入口为 `extension/legacy-recovery.html`，公共端口为 `createBrowserRecoveryPort`。独立 [recovery v2](original-recovery.md) 只提供 `list/inspect/observe` 原 family/reference 和 `lookupReceipt`；完整原目标与实际关闭副本路径分别配置。

```sh
/absolute/node apps/feedback-native/dist/recovery/main.js \
  --config /absolute/native-recovery-v2-config.json \
  chrome-extension://knldjmfmopnpolahpmmgbagdohdnhkik/
```

原本地准备/发出/结果与 provider 历史副本观察分别呈现，不写恢复 sidecar，不执行/重放，不加载旧可写应用/provider。一个 host name 同时由哪个 launcher 提供服务属于明确部署选择；UI 不修改安装注册或静默切换。缺少原资料显示不可用；缺失 receipt 仍是未知。

## 验证与可证范围

当前 [Task](../../../products/.controller/inspection-feedback-experience/tasks/native-adoption.md) 和 [证据](../../../products/.controller/inspection-feedback-experience/evidence/native-adoption/README.md) 区分三项：真实 Node framed stdio、真实隔离 MV3 使用受控 native-port 适配连接该进程、installed Chrome lookup。前两项已执行，第三项未验证。MV3 的适配不进入候选代码，不安装 native manifest，不是 Chrome installed native messaging 验收。

后续独立原记录reader和source产品最终验收见 [recovery-reading](../../../products/.controller/inspection-feedback-experience/evidence/recovery-reading/README.md)，默认source入口与普通测试已退出旧writer。
