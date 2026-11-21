> 历史合同（2026-10-30 退役）：下述 PageRecording 类型和 recording/scenarioTask/persistentTask 挂载字段已经移除，不再用于当前宿主。当前用法见 [页面上下文复制](inspection-feedback-experience.md)。本文件保留原实现依据。

# Page 借用录制会话

[J55 Page Task](../../../tools/journeyx/.controller/page-recording/page.md) 采用显式会话注入。
公共入口 `@dancingai/inspection-page` 导出 `PageRecordingSession`、`PageRecordingSnapshot`、
`PageRecordingPhase`、`PageRecordingReference` 与 `PagePreparedSubmission`；精确声明分别在
[录制合同](../src/recording/contracts.ts)、[反馈合同](../src/file-feedback/contracts.ts) 和
[挂载入口](../src/index.ts)。Page 不导入 JourneyX 或旧 Journey 录制模型。

```ts
import {mountInspectionPage} from '@dancingai/inspection-page';
import type {PageRecordingSession, PagePreparedSubmission} from '@dancingai/inspection-page';

// 宿主在自己的入口实现这两个所需能力，不把资源关闭交给 Page。
declare const recording: PageRecordingSession;
declare function prepareSubmission(input: {signal: AbortSignal}): Promise<PagePreparedSubmission>;
const mount = mountInspectionPage(bridge, {
  ...pageOptions,
  recording,
  scenarioTask: optionalScenarioContent,
  persistentTask: optionalOngoingContent,
  fileFeedback: {client, root, isCurrent, subscribe, prepareSubmission},
});
// 只关本次 UI/连接；录制会话的排空/关闭仍由实际宿主负责。
mount.dispose();
```

宿主的 `getSnapshot()` 返回稳定不可变快照，变化时换对象并通知 `subscribe`。
Page 只转发 Promise 命令 `start()`、`mark({capture,title?})`、`pause()`、`resume()`、
`stop()` 和 `check()`。最后一项仅核对原未知操作回执，不是业务 Check。
宿主持有原 Document 准入、观察器、序号、队列、暂停空隙、原回执和截图来源，
不能用新 Document 恢复旧会话；Page 没有 `dispose` 会话方法，也不在展开/收起/卸载时发 stop。
两个 renderer 保留标记、明确附图、暂停、停止、原记录入口与已确认状态。
无 session 时不提供录制入口；独立展示 slot 仍可用。

## 反馈固定依据

1. 用户明确提交后，Page 固定当前草稿/参考图并取得原 preview。
2. `prepareSubmission({signal})` 由宿主固定原录制截止位置及必需依据；没有录制可返回 `{}`。
   录制存在但发布/读取未确认、超预算时应拒绝，不能以缺少 context 的结果降级保存。
3. 返回已有 API `{context: {path,digest}, materials?}`。`context` 的原 `readContext`
   先核准必需依据，失败则 API 不写 Annotation；可选材料可能产生 gaps，不能替代此保证。
4. Page clone 返回值，与原 preview 和用户图片合并；合计超过原 API 12 项时保存前拒绝，
   不静默截断。用户图片保持 `purpose:content`，自动证据不会使空草稿可提交。
5. 原 save 未知时不重新准备或发送，包括取消等待和重挂载。准备阶段取消则 abort 并丢弃迟到结果，
   正文和参考图保留。宿主负责原准备操作的独立恢复；新点击不授权重发未知依据写入。

Page 挂载同时配置 `recording` / `fileFeedback` 时必须提供回调。Page 不从 presentation
phase 推断必需依据是否完整；只有宿主知道已接纳观察和固定位置。

## 迁移与检查范围

旧 `journey`、`fileFeedback.context`、`fileFeedback.prepareContext` 在资源创建前显式拒绝。
旧 Page 自有录制 controller 与其直接 Journey/runtime-browser 依赖已移除。
宿主需更新 `examples/harness/file-page.mjs`、Admin/Reading Room `journey-page-host.mjs`，
以及独立 `examples/harness/journey/recording.mjs` / `recording-wrapper.mjs`；这些实现由
[宿主 Task](../../../tools/journeyx/.controller/page-recording/host.md) 负责。

从 Page 目录运行 `node test/recording-declarations.mjs`：它在自有临时目录发射当前声明，
用外部目录公共包名消费，关闭 `skipLibCheck`，禁止读取旧 Journey，并清理产物。
这项检查显式链接本机已准备公共依赖，不证明可移植安装。Page 直接 d.ts 闭包与
API manifest 的更广依赖图分别处理；此片没有宣称 API 全图已退役旧 Journey。

`test/file-feedback.test.ts`、`test/recording-presentation.test.tsx` 和
`test/recording-mount.test.ts` 检查准备/未知/取消、原命令、订阅寿命及迁移拒绝。
纯类型和 jsdom 检查不构成真实录制或可见浏览器接受。完整素材构建、锁和 examples
最终 `build:ui` 由独立准备/接受 Task 负责；原固定证据不重写。
