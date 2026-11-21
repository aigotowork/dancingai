# Inspection Issue workspace

`@dancingai/inspection-workspace` provides the existing bounded live and retained Issue reading features. `@dancingai/inspection-workspace/react` renders its queue/detail, Facts/Evidence/Activity, named saved state/source, captured screenshot retrieval and Summary/Complete evidence copy. The common [Workbench](../../../apps/workbench/README.md) composes the canonical Investigation and authenticated-history features. Other hosts can consume the same public readers or low-level ports; the former standalone Console has been retired.

```text
Independent reader                     Existing host adapter
  validated session/borrowed transport     host state/freshness
  createIssueWorkspaceReader             createIssueReadCommands + readIssueContext
               \                          /
             original read reducer and projections
                       IssueWorkbench (React)
            host URL + optional New Review/detail slots
```

The [contracts](src/model.ts) own scope, readiness, resources and required services. Protocol owns wire DTOs/guards. Root exports contain no React runtime. The `./react` entry requires host React/ReactDOM peers and the public page-UI foundation. Hosts own connection creation/admission, trusted session/capability publication, navigation and mount cleanup. The feature does not discover a connection from a record URL.

```ts
const reader = createIssueWorkspaceReader({
  session, // validated RuntimeSession from the exact admitted host
  capabilities, // validated RuntimeInfo capabilities
  transport, // borrowed request port; host fences connection lifetime
  readLiveSessionIds,
  refreshReadiness,
});
await reader.commands.refreshIssues();
await reader.commands.selectIssue(issueId);
// Subscribe/getState/getView expose the same store and projection to React.
reader.dispose(); // no transport disconnect and no later publication
```

Mount `IssueWorkbench` inside a `[data-dai-surface]` element with a `[data-dai-portal-root]` child. Install the foundation/design-system styles plus `ISSUE_WORKSPACE_STYLES` using the public foundation style lease, and release the lease on unmount. Supply `components`, `narrow`, `active`, optional host-created `recordUrl`, `onNewReview` and `detailActions`. Hosts receive no implicit DOM/URL/global connection ownership. A host supplies component choices from its loaded canonical summaries.

Filters restart traversal; append is bounded to ten pages of fifty by default. Search covers loaded rows only. A selected record may remain outside filtered rows, but must match trusted project/session and Issue ID. Saved context must match the exact record revision. Copy uses only loaded facts; source inspection does not collect evidence. Screenshot reads use an existing captured reference and canonical scope. Unknown or unavailable evidence remains explicit.

The unified Workbench keeps Inspection reading separate from portable Feedback handling. Explicit Review and Resolution are separately admitted contributions. [Resolution](#explicit-issue-resolution) never establishes Feedback acceptance. A connection label or saved record does not prove the current browser Document. Read operations alone grant no mutation authority.

Build/typecheck in the DancingAI pnpm workspace: `corepack pnpm --filter @dancingai/inspection-workspace build`. The [Task](../../../.controller/tasks/v1-migration/inspection-workbench-experience.md) retains relocation, contract decisions and actual consumer evidence. No independent release product is claimed.

## Retained history

`@dancingai/inspection-workspace/history` owns the original retained scope → Issue queue → trace scene's state, commands, bounded traversal and pure projections. [Contracts](src/history/contracts.ts) define the `HistoryReadPort`, `HistoryContext`, `HistoryAdmission`, canonical result mappings and state; [React props](src/react/history/contracts.ts) define the presentation boundary. `IssueHistoryWorkspace` uses the same `IssueReadingWorkspace` as live detail, explicitly in retained read-only mode.

The optional `presentation="workbench"` makes retained scope titles date-first, discloses exact technical identity on demand, and keeps the original body before secondary read controls. The default presentation remains available to other hosts. `InspectionLanguage language="zh-CN"` selects shared reading/status labels; it does not change query, copy or recovery authority. [Workbench evidence](../../../products/.docs/workbench-usability/README.md) covers actual original records and isolated producer continuation.

```ts
const reader = createIssueHistoryReader({authorization, reads});
await reader.commands.refreshRetainedScopes();
// Select only a scope returned in the loaded discovery window.
await reader.commands.selectRetainedScope({retainedSessionId});
await reader.commands.selectRetainedIssue(issueId);
// React consumes reader.getState()/subscribe, commands, and reader.authorization.
reader.dispose(); // clears readable state, suppresses pending results; never closes borrowed I/O
```

A host chooses one real admission policy:

- **Legacy local RPC:** current live `EvidenceScope`; `createLegacyHistoryReadPort` validates the original persistent-recovery guards and authorization. The host excludes authenticated transport, owns current-session resets and revokes access when that live authorization disappears. No-live authenticated Review history remains separate.
- **Configured common local project:** `{kind: "local-project", projectId, instanceId, authorityId}` from the verified API/workflow session. Its adapter uses the existing project-bound catalogue and retained reader. Original Runtime liveness is not a prerequisite. A stale instance response revokes the reader; reopening is an explicit host operation.

The `HistoryResult` mapped type reuses canonical persistent read outcomes while substituting the explicit admission field; it is an in-process scene contract, not a second RPC protocol. Hosts validate wire schemas, canonical payloads, exact query and identity before returning. The feature also fences admission, selected original scope, request object, query, Issue and loaded summary revision before publication. Ten pages of fifty, duplicate Issue revisions, repeated cursors and prior-results-on-error follow the original behavior. Revision changes require refreshing/reselecting, never silent substitution.

Mount `IssueHistoryWorkspace` with the same surface, descendant portal root and style lease as live reading. `originalRuntimeConnected` is optional host observation; omitted means unobserved, not disconnected. Optional `continuation(trace)` receives a validated exact original trace and can render an explicit navigation action. The feature exposes no collection, Resolution, Audit or Feedback write callback. Trace references do not supply context/screenshot bytes: retained copy and detail report those gaps.

This retained local-project reader is separate from the current Workbench's authenticated Review history. Former Observation catalogue and `view=history` routes are retired. [History Task/evidence](../../../.controller/tasks/v1-migration/inspection-history-experience.md) records source preservation, real producer/disconnect/restart/browser checks and limits.

## Authenticated Review history

`@dancingai/inspection-workspace/authenticated-history` owns durable Inspection Review → original Issue → trace and explicit timeline reading. Its [contracts](src/authenticated-history/contracts.ts) restrict the required transport to five canonical no-session reads. Its [reader](src/authenticated-history/reader.ts) binds one history slice to the public authenticated transport; `createReviewHistoryFeature` and the pure reducer allow an existing host to adapt its own state slice. `ReviewHistoryWorkspace` from `/react` presents the shared retained detail.

```ts
import {createAuthenticatedHistoryReader} from '@dancingai/inspection-workspace/authenticated-history';

// Host creates/approves the public authenticated transport and owns its ticket supplier.
const reader = createAuthenticatedHistoryReader({transport});
await transport.connect(); // explicit host operation; construction performs no read
await reader.commands.refreshReviews();
await reader.commands.selectHistoryReview(reviewSessionId); // must be in a loaded Review page
await reader.commands.selectReviewIssue({runtimeSessionId, issueId});
await reader.commands.refreshReviewTimeline(); // separate explicit read
// React: subscribe/getState supply {connection, history}; pass commands, active and narrow.
reader.dispose(); // clears state and pending publication; does not close the borrowed transport
transport.dispose(); // host cleanup, followed by supplier disposal
```

Current transport generation, approved project/origin/target binding, expiry and advertised methods grant access. Selected durable Inspection Review identifies membership; original Runtime/Issue/Timeline IDs identify records. An Inspection Review is separate from a Feedback Review. URL selectors, retained records, live selection and local-project admission cannot grant authenticated access. Empty live inventory does not prevent these reads.

The unique loading-resource object in each state slot fences publication together with current authority and selection. A host using the low-level context must preserve this resource identity in updates and clear the slice on authority withdrawal/replacement. The independent reader already subscribes and performs those resets. The public transport owns expiry/generation notification, acquisition and connection lifetime; this feature owns no ticket supplier, socket, timer, epoch map or broad Console store. React gates current access and resets detail/copy UI on authority replacement. Mount with the same surface, descendant portal root and styles described above.

Review, Issue and timeline traversal preserves at most ten pages of fifty, stable cutoff, strict ordering, composite original identities, cursor-cycle rejection and explicit retry. Direct trace lookup still requires loaded Review selection and canonical Server membership checks. Retained context and bitmap bytes are unavailable; copy includes only loaded original facts. No collection, mutation, Runtime selection or automatic ticket retry is exposed. Host navigation and lifecycle remain outside the feature; local-project admission cannot substitute for authenticated authority.

[Authenticated Task](../../../.controller/tasks/v1-migration/inspection-authenticated-history.md) owns provenance and evidence. The focused suite is `test/authenticated-history.test.ts`, with public consumer/declaration fixtures in `test/authenticated-history/`. The former standalone Server/Console browser verifier is retired. Current Workbench coverage uses [the canonical hosted runner](../../../apps/workbench/test/service-feedback/native.mjs); actual product acceptance belongs to the unified product Task.

## Explicit component Audits

`@dancingai/inspection-workspace/audits` owns the original explicit component execution → retained run/findings → canonical Issue promotion flow. [Contracts](src/audits/contracts.ts) borrow current host admission, selected component, transport, freshness and Issue navigation. [Model](src/audits/model.ts) separates execution, saved run, anomalies and promotion; Protocol remains the wire/DTO authority. An independent host can bind the implementation without an application-private store:

```ts
import {createAuditWorkspace} from "@dancingai/inspection-workspace/audits";
const audit = createAuditWorkspace({
  session, capabilities, component, transport, // validated current host facts
  refreshReadiness, // returns current advertised method tokens
  refreshIssues, selectIssue, // existing canonical Issue reader/navigation
});
// Construction, mounting, lookup and URL restoration do not collect.
await audit.commands.runComponentAudit(); // deliberate new request identity
await audit.commands.retryComponentAudit(); // deliberate exact original operation
await audit.commands.loadAuditRun(runId); // one retained run; no run discovery
// React: AuditWorkspace({viewModel: audit.getView(), commands: audit.commands, ...})
audit.setComponent(nextMountedComponent); // revokes prior source and pending work
// On any session/connection/authority replacement, dispose before borrowed I/O.
audit.dispose();
```

Use React `AuditWorkspace` with the existing foundation and `ISSUE_WORKSPACE_STYLES` plus `AUDIT_WORKSPACE_STYLES`. The host supplies `onChooseComponent` and `onOpenIssue`; finding classification and run-ID input stay presentation-local. The advanced `createComponentAuditCommands` / `createAuditDiagnostics` ports support an existing store and freshness authority, for hosts with an existing state slice. They are alternative bindings of one implementation, not additional writers.

Completed/existing, conflict, expired, not-found, unavailable and errors remain distinct. A page audit with `projection-unavailable` did not save a component result and never means the component passed. Limitations/truncation remain visible. Audit lookup reads Runtime-retained sources; it is neither durable Audit storage nor a catalogue. Explicit retries preserve exact request scope, component, options and identity; no automatic retry follows unknown completion.

Promotion requires the currently loaded completed source, an open/unreviewed finding and current scope/capabilities. Canonical taxonomy wins; visible classification supplies missing values. The explicit request uses the canonical promotion identity. Created/existing opens the returned Inspection Issue through the existing Issue reader; it creates no parallel store and establishes no Feedback acceptance. Source reload, target replacement, capability withdrawal or disposal revoke pending publication and Issue navigation, including a result awaiting the host's Issue queue refresh. Unchanged capability publication preserves pending reads; terminal diagnostics survive withdrawal.

The [Audit Task](../../../.controller/tasks/v1-migration/inspection-audit-experience.md) records extraction and real producer/consumer evidence. The former standalone Server audit runner is retired; ordinary canonical consumers remain. Authenticated Review history remains a separate read-only surface; component reading has its own admitted feature below.

## Page audit comparison

`comparePageAudits(baseline, current)` is available from `/audits`. Pass original complete `GetAuditRunResult` values selected by the host. It returns `compared` with `still-failing`, `new`, and `no-longer-observed` findings, or `incomparable` / `unavailable` with a reason. Each difference retains its original finding and run identity. The function performs no collection, promotion, resolution or Feedback decision.

The producer's `AuditRun.page` fixes ruleset, URL, Document installation, definition generation, viewport and finding limit. Registry generation records capture freshness and can change between rechecks; it is not build identity. Same-installation reconnects may compare across different sessions; replacement Documents/definitions lack a trusted continuity contract and are incomparable. Missing, expired, partial or truncated runs cannot establish disappearance. Browser's explicit page task consumes this contract; the component Audit scene keeps its own current source policy.

## Live component reading

`@dancingai/inspection-workspace/components` owns the original component tree → lazy children → verified selection → source → explicit named Hook-state journey. [Contracts](src/components/contracts.ts) distinguish current host admission from component identity; [reader](src/components/reader.ts) binds one component slice. Canonical Protocol DTOs and guards remain authoritative. Construction and rendering collect nothing.

```ts
import {createComponentWorkspaceReader} from '@dancingai/inspection-workspace/components';
const reader = createComponentWorkspaceReader({
  session, runtimeInfo, transport, // exact currently admitted Runtime + canonical metadata
  isCurrent: () => hostStillOwnsThisAdmission(),
});
await reader.commands.refreshComponents(); // bounded depth 1
await reader.commands.expandComponent(parentId); // lazy default limit 50
await reader.commands.selectComponent(componentId); // outside-tree ID needs exact summary first
await reader.commands.refreshComponentState(); // explicit observation, never a live subscription
reader.dispose(); // clears facts and fences replies; borrowed transport stays open
```

The host owns connection, validated project/session publication, credentials, event association, capabilities and lifetime. It must reject requests outside the current scope and dispose the reader whenever that admission changes, before closing its transport. RuntimeInfo is validated against the canonical Protocol version; tree/source/children require `component-index`, state requires `hook-state` and verified identity. URL IDs alone establish no component identity. Missing source, absent component, unavailable collector, bounded errors and truncated roots/children remain visible facts.

`createComponentReadCommands` and `reduceComponentState` adapt the same implementation to an existing store. Preserve the unique resource objects in untouched state slots; current session/project/selected ID plus loading-slot identity fence publication. Changed selection drops pending lazy children and resets detail; the same selection preserves applicable pending Hook state. Tree/session/connection resets revoke the slice. Source retries reserve their slot before summary validation, preventing an earlier source from winning during a newer identity lookup. Hosts own broad Review/operation/visual invalidation and any overlay enable/disable/event selection in their adapters.

From `/react`, `ComponentNavigator`, `ComponentHeader`, `ComponentOverview` and `ComponentStatePanel` provide the original presentation. `ComponentWorkspace` composes them for an independent reader, including narrow tree/detail navigation and focus return. Opening State or changing its verified component while State is active reads once; use **Read current state** after a business change. Overview never requests Hook, operation, visual, Audit or Review data. Mount under `data-dai-surface`, with the existing design/foundation/`ISSUE_WORKSPACE_STYLES` and `COMPONENT_WORKSPACE_STYLES`; the host owns the style lease and supplies `narrow`.

The common Workbench's public Investigation uses this implementation under its exact authenticated project/session admission. It has no overlay control or event lease. [Component Task](../../../.controller/tasks/v1-migration/inspection-component-experience.md) records original provenance and evidence. Focused independent tests live in `test/components.test.ts`; strict built declarations in `test/component-browser/declarations.mts`; [The current Workbench native runner](../../../apps/workbench/test/service-feedback/native.mjs) verifies the composed UI with a canonical SQLite host and an explicitly synthetic Runtime tree. Historical real-producer evidence retains its original scope. No authenticated authority or retained state is substituted for current Runtime observations.

Browser hosts may set `limit` on the reader or low-level read context to preserve a smaller
Protocol-validated root/direct-child budget. Omission preserves the original default. A loaded
child branch remains cached unless `expandComponent(id, { refresh: true })` explicitly rereads
it; truncation and resource identity fences apply to both paths. The actual MV3 browser uses
50-item reads and adapts only five named Worker actions. Browser registration/Document proof
and current selected intent remain outside this feature; see its
[composition evidence](../../../.controller/tasks/v1-migration/browser-inspection-composition.md).

## Component operations

`@dancingai/inspection-workspace/operations` provides operation discovery,
parameter drafts, explicit confirmation, invocation and trace reading. React consumers
use `OperationsPanel` (also exported as `OperationWorkspace`) and
`OPERATION_WORKSPACE_STYLES` from `/react`, with the existing public foundation and
`ISSUE_WORKSPACE_STYLES`. This is one feature within the workspace package.

```ts
import { createOperationWorkspace } from '@dancingai/inspection-workspace/operations';
const operations = createOperationWorkspace({
  session,                 // host-validated current project/Runtime session
  componentId,             // current mounted component, or null
  capabilities,            // current Runtime advertisement
  transport,               // borrowed connected public transport
});
// Construction and rendering issue no requests.
await operations.commands.refreshOperations(); // explicit discovery only
// Bind operations.getView()/subscribe and operations.commands to the shared panel.
// Host changes invalidate the old catalog and any confirmation:
operations.setComponent(nextComponentId);
operations.setCapabilities(nextCapabilities);
// On connection/session/project replacement, dispose before closing host I/O.
operations.dispose();
```

An existing host can instead bind `createOperationsFeature` to `OperationContext` and
its own store/freshness authority, reduce only `OperationAction` with
`reduceOperationState`, and project with `projectOperations`. Keep application state
outside the public package. Host resets must replace the operation
slice when connection/session/component or Runtime readiness changes; freshness epochs
must fence pending reads/invocations. Project/session admission remains host-owned.

Discovery keeps canonical empty/unavailable/not-found/error outcomes, provider failures
and opaque revision. Editing does not execute. Read/local-state operations are allowed;
network-read/mutation requires **Confirm once** for the current draft and catalog.
Cancelling confirmation sends no invocation. Dangerous operations are shown as denied
and never sent. Protocol validates bounded arguments and correlated terminal/trace facts;
Runtime owns current discovery validity, safety, effects, settlement and evidence.

Pending edits and duplicate requests cannot start overlapping invocation. **Stop waiting**
fences publication but does not cancel or undo the Runtime effect. Transport failure or an
invalid receipt is displayed as unknown delivery, with explicit trace reading and no
automatic replay. A new invocation is another effect, even with identical arguments:
there is no idempotent request/replay identity. A stale Runtime revision is shown as a
canonical rejection; rediscovery is always explicit. Successful invocation retains the
original automatic *read* of recent traces. Trace reads never execute or establish Feedback
acceptance.

The feature retains only current in-memory state. Target/readiness replacement or disposal
clears that state and prevents late publication, but does not establish the outcome of a
previous effect. Runtime traces are bounded volatile history; no durable receipt recovery
or rollback is implied. See the [wire lifecycle](../protocol/docs/operation-wire-lifecycle.md),
[Runtime lifecycle](../runtime-core/docs/operation-lifecycle.md) and
[real consumer evidence](../../../.controller/tasks/v1-migration/inspection-operation-experience.md).

## Visual evidence and comparison

`@dancingai/inspection-workspace/visual` owns the selected component's bounded geometry,
computed style, style provenance/attribution, measured anomalies and explicit before/after
comparison. Canonical DTOs and guards come from Protocol; Runtime Visual retains measurement,
snapshot retention and comparison algorithms. Session-wide Adapter health remains host-owned.

```tsx
import { createVisualWorkspace } from '@dancingai/inspection-workspace/visual';
import { VisualPanel, AnomaliesPanel, ComparisonPanel } from '@dancingai/inspection-workspace/react';

const visual = createVisualWorkspace({
  session: admittedRuntimeSession,
  componentId: validatedComponentId,
  capabilities: currentRuntimeCapabilities,
  transport: connectedPublicTransport,
});
// A React host subscribes with useSyncExternalStore(visual.subscribe, visual.getView).
// Pass getView(), commands and (for ComparisonPanel) getState() to the panels.
await visual.commands.refreshVisualEvidence();
await visual.commands.createVisualSnapshot('before');
// An explicit user action changes the observed page.
await visual.commands.createVisualSnapshot('after');
await visual.commands.compareVisualSnapshots();
visual.dispose(); // Revokes local publication; the host still owns transport.
```

The host validates project/session/component authority, supplies the connected transport and
current capabilities, and disposes this binding before connection/authority replacement. The
feature is inert until a command; `setComponent` clears evidence on replacement, and
`setCapabilities` revokes unavailable or pending evidence. Pending replies cannot publish after
a target, readiness or lifetime change. Disposal does not undo remote collection or close the
borrowed transport. An existing host adapter can instead borrow its own store/freshness through
`createVisualFeature` and compose `reduceVisualState`, `retainVisualCapabilities` and
`projectVisualView`; see [ports](src/visual/contracts.ts).

`VisualPanel`, `AnomaliesPanel` and `ComparisonPanel` accept a narrow view plus commands.
Compose the public page foundation styles with `ISSUE_WORKSPACE_STYLES` and
`VISUAL_WORKSPACE_STYLES`. Panel callbacks may be async feature commands or void host delegates
that own error reporting. Construction and rendering never collect. Hosts own any bounded
Visual/Anomalies first-load policy; before/after captures remain explicit everywhere.

Original bounds are 32 boxes, 24 CSS/source entries, 16 anomalies and 100 changes. Independent
resources can succeed when combined context fails. Missing/unproven styles, missing snapshots,
incompatible viewports/targets, truncation and screenshot limitations remain visible; a measured
diff never proves Feedback acceptance. The historical real fixture had no screenshot bitmap, so its
comparison establishes measured box changes only. [Task and acceptance](../../../.controller/tasks/v1-migration/inspection-visual-experience.md)
link the historical two-consumer journey, focused regressions and cleanup; the old host runner is retired.

## Explicit Issue resolution

`@dancingai/inspection-workspace/resolution` exposes the original resolve/reopen action separately from Issue reading. [Contracts](src/resolution/contracts.ts) require current host mutation admission, a canonical displayed Issue, one action state slot, synchronous host-change notifications, borrowed transport, unique mutation IDs and a guarded current-read continuation. The [independent public composition](test/resolution-browser/consumer.jsx) demonstrates this implementation without the retired Console adapter. The common Workbench's existing reader stays read-only.

```ts
let resolution = createInitialIssueResolution();
const action = createIssueResolutionAction({
  transport,
  getAdmission, // null denies; otherwise { authority: opaqueLifetime, issue: canonicalSelectedIssue }
  subscribeHost, // synchronously notify every selection/authority withdrawal/replacement
  state: { get: () => resolution, set: value => { resolution = value; render(); } },
  nextMutationId: () => crypto.randomUUID(),
  refreshCurrent: async isCurrent => {
    if (!isCurrent()) return;
    await reader.commands.refreshIssues();
    if (isCurrent()) await reader.commands.refreshIssueTrace();
  },
});
await action.resolveIssue(displayedIssue.id, true, note); // false explicitly reopens
// Dispose before the borrowed reader/transport. Retain the recovery slot as appropriate.
action.dispose();
```

A grant is an explicit host policy decision, not proof derived from a readable record. Replace its opaque authority object after reconnect, session/credential replacement or re-admission; notify all intermediate withdrawals even if the final selected ID is unchanged. A mutation host must validate its current live-session `review-issues` capability and exact selected canonical record; authenticated Review reading alone remains read-only. An independent host must apply its own equally explicit admission policy. The action rechecks admission after state publication and immediately before dispatch.

`IssueResolution` (React) retains the original controlled note field, visible canonical revision, resolve/reopen button and known result notice. Render `IssueResolutionRecovery` outside selected detail so selection replacement cannot hide an uncertain effect. Both use the existing public foundation/styles. Inspection resolution describes handling an observation; Feedback human acceptance is visibly separate.

The action sends once, validates Protocol result plus exact original project/session/Issue/revision, and refreshes current facts only while the grant remains current. Conflict preserves the attempted revision/note and never automatically retries. Result loss, malformed correlation, disposal or replacement after dispatch yields `unknown`; the original request may have committed. `pending` stays true until the request/continuation settles, preventing overlap. Explicit current reads cannot turn unknown into success. `acknowledgeIssueResolution()` clears only the local uncertainty notice after waiting settles; it never sends a mutation or proves success. A new action is a new explicit decision against the then-displayed revision.

Hosts that reset read state use `interruptIssueResolution()` to preserve the original unknown attempt. Recovery holds the original scope/Issue/note and must stay within the host's original local recovery context, never exposed to a replacement credential as newly admitted data. Dispose removes the borrowed host subscription and fences late publication; it preserves the recovery slot and does not close transport. A pending transport should have a host-owned timeout; disposal does not cancel a remote commit.

Server FileStorage privately retains bounded resolution results (up to `maxIssues × 4`), persisted with its transaction, keyed by project/session/Issue/clientMutationId. That lookup does not compare note/action/revision, and the public Protocol exposes no resolution-receipt query. Direct Client/Runtime resolution does not use that ledger. This feature promises no durable receipt, replay or restart recovery facility. Canonical wire/storage owners remain unchanged.

[Focused tests](test/resolution.test.ts), [historical browser evidence](test/resolution-browser/README.md) and the [Task](../../../.controller/tasks/v1-migration/inspection-resolution-experience.md) record actual evidence and limits.

## Standalone Review composition

`@dancingai/inspection-workspace/review-composer` 提供原 Console 的 New Review：固定当前目标、编辑批注和严重程度、查看创建时的采集计划、显式创建 canonical Issue，并保留原请求和回执以便恢复。`./react` 提供 `ReviewComposer`（兼容名称 `StandaloneReview`）、窄命令接口及 `REVIEW_COMPOSER_STYLES`。这与读取历史 Issue 的权限分开；宿主必须先认可当前连接、Runtime session、project 和 capabilities。[公共契约](src/review-composer/contracts.ts)及[独立绑定](src/review-composer/composer.ts)定义具体端口。

```ts
import { createReviewComposer } from "@dancingai/inspection-workspace/review-composer";

const composer = createReviewComposer({
  session, // 宿主已验证的当前 RuntimeSession
  capabilities,
  selectedComponent, // { id, displayName } 或 null
  transport, // 借用 request；宿主拥有连接
  refreshIssues: reader.commands.refreshIssues,
  selectIssue: reader.commands.selectIssue,
});
await composer.commands.openReview(); // 固定选中目标，读取计划，不采集
composer.commands.updateReviewAnnotation("Literal <text>\nsecond line");
// 用户明确点击创建后：
await composer.commands.submitReview();
composer.dispose(); // 撤销异步发布；保留恢复事实，不关闭借用连接
```

React 通过 `subscribe/getView` 订阅；传入 `commands`，并将 `startReviewWithSelected`、`startReviewRegion` 分别绑定 `openReview()`、`openReview(null)`，将 `refreshIssues`、`onOpenIssue` 绑定宿主的读取及导航。安装公共 foundation 样式和 `REVIEW_COMPOSER_STYLES`，放入 `[data-dai-surface]` 容器；实际组合见[独立消费者](test/review-composer-browser/consumer.jsx)。区域选择只在宿主提供 `beginSelection/endSelection` 时可用，宿主将已验证的 selection 交给 `commands.setReviewTarget`。已有宿主可使用 `createReviewComposerCommands`、`reduceReviewComposer` 和共享 projection 适配自己的 store/freshness，不另建一份状态。

| 边界或事件 | 保证 |
| --- | --- |
| 目标及输入 | 选中组件变化不改写已固定的草稿；UI 明确确认脏草稿替换/丢弃。保留原始文本；提交沿用 Protocol 要求的首尾空白裁剪，内部文本、换行和标记保持字面值。Screenshot 默认关闭。 |
| Capture plan | 只说明提交时会请求什么；不采集，也不把其他页签读过的证据当作创建结果。计划不可用仍可按 canonical Protocol 提交批注。 |
| 显式提交 | 冻结 scope、selection、mutation ID、批注、严重程度和截图选项；pending/unknown 不能编辑或改目标。Client/Core 是唯一证据采集和四态结果来源。 |
| 原回执 | 验证 canonical created/existing、原输入和 exact project/session；创建后的列表读取或导航失败保留已知回执，不能变成“创建结果未知”。 |
| Unknown | 用户查阅 Issues 后，`acknowledgeReviewOutcome` 仅允许同次 admission 的完全相同请求。读取列表不是成功证明；不会自动重试或分配新 ID。Runtime 的 mutation cache/tombstones 有界，不承诺跨重启、跨权限或无限期重放。 |
| 权限替换及销毁 | 宿主调用 `replaceAdmission` 或 `dispose`；旧异步结果不能发布。保留文本、原 scope/intent/receipt 为恢复事实，不继承旧执行权限。未知原请求不能通过恢复文本变成新请求；未发送草稿可明确采用到新目标。已知回执在明确采用文本或丢弃前保留原 Issue 引用。 |

Composer 不订阅或接管连接：宿主必须在断连/权限撤回时立即销毁，在重新认可 session/capabilities 时替换 admission。页面 Pick/Review 的 dedicated connection 和交互 lease 仍由 [page-control](../page-control/README.md) 拥有；两者仅共用其纯 `/submission` 输入复制和结果校验机制。Inspection Issue 创建不表示 Feedback 提交、接受或 Task 完成。

[历史证据入口](test/review-composer-browser/README.md)保留独立消费者与原 Console 当时的真实 React producer、原请求恢复、精确 Issue/evidence 身份及 cleanup；旧宿主 runner 已退出。没有安装截图 provider：真实测试验证截图为 `not-requested` 或 `unavailable`，不声称采集过图片。


A remount may supply `createReviewComposer({ initialRecovery, ... })` with the previous disposed composer's recovery facts. It restores neither pinned target nor submission authority. Unsent text requires a newly selected target and explicit adoption; an unknown original attempt cannot become a retry on the new admission. The embedding host owns that in-memory lifetime outside the selected bundle. The [current Workbench model](../../../apps/workbench/.docs/experience.md) describes its actual composed features.

## Narrow saved-Issue consumers

`IssueReadContext` and `IssueWorkspaceReaderOptions` accept optional `traceLimit` and
`pageTraversal: "replace"`. Omission preserves the original 100-event trace and ten-page
accumulation. Replace traversal retains only the latest successful canonical page; failed next
page keeps the original loaded page/cursor available for explicit retry. Issue query `limit`
still supplies the canonical per-request bound. The browser uses 20 rows/20 trace events under
its exact Worker/Document admission and known-Issue restriction; it borrows the low-level commands
and reducer without exposing screenshot or mutation commands. Its
[real consumer evidence](../../../.controller/tasks/v1-migration/browser-issue-composition.md)
records original creation, saved reads, no-collection copy, narrow navigation and withdrawal.


## Host reading language

The public React entry exports `InspectionLanguage`. Wrap the reading scene with `<InspectionLanguage language="zh-CN">…</InspectionLanguage>` for Chinese task labels; without a provider the existing English labels remain. It does not translate saved user text, canonical producer facts or diagnostics. Issue queue/title summaries are bounded while detail renders the complete original body, and technical identity stays available through disclosures. The common Workbench consumes the shared reading features; [actual consumer evidence](../../../products/.docs/dancingai-improvements/workbench/README.md) covers long content and narrow viewports.

## Independent investigation experience

`@dancingai/inspection-workspace/investigation` exports
`createInspectionInvestigation(options)` and its [canonical contracts](src/investigation/contracts.ts).
It composes the existing component reader and operation workspace for one exact
host-admitted Runtime. Construction is inert. Explicit `components` and `operations`
commands retain the original Protocol validation, revision, safety and receipt rules.

The host supplies `ComponentWorkspaceReaderOptions`, including borrowed transport
and `isCurrent`. On Document/mount/session/project/connection/capability withdrawal,
the host must synchronously call `dispose()` before admitting a replacement.
`isCurrent` fences command admission but does not replace this active notification.
Disposal does not close the borrowed transport. Do not use the facade beside another
feature that independently owns the same host component selection.

`snapshot.activity` retains original attempts in memory across component selection,
view hiding and disposal. Leaving a target interrupts pending waiting as unknown,
fences late publication and never repeats an invocation. A completed attempt retains
its original result; a confirmation with no invocation has no recorded effect.
The host owns how long the facade lives and whether to preserve its record on a
broader navigation. This is not a durable receipt ledger or fresh execution authority.

`@dancingai/inspection-workspace/react/experience` exports `InvestigationWorkspace` and
`INVESTIGATION_WORKSPACE_STYLES`. Supply that facade, a display-only `pageTarget`,
optional host clipboard callback, `narrow` presentation, and an optional
`originalScene` containing already-readable original materials. Wrap in `@dancingai/ui`
`Surface` and install its styles plus `INSPECTION_EXPERIENCE_STYLES` from
`@dancingai/inspection-page-ui/experience` in the actual root. Rendering and switching
tabs do not read, discover, capture or invoke. Narrow return restores tree focus.
The React component never disposes its borrowed facade on unmount.

Existing hosts with combined Audit, Visual, Review and Issue selection can keep
their existing adapters and adopt only the new target/material components. Those
public capabilities and React exports remain supported; the standalone Console implementation is retired. Inspection outcomes
never imply a Feedback reply, saved Annotation or human acceptance.

See [historical browser evidence](test/experience-browser/README.md) for original real-producer
verification and its limits. Current native composition is covered by the canonical Workbench runner linked above.

### Native service paths

Workspace history and evidence readers consume the selected service endpoint and its retained identity. A deep native mount changes URL location only: history, images, Context references, saved links, and live session checks remain scoped by the original project/session/Document and current generation. Workspace actions never infer authority from a URL or replace a missing original Runtime.
