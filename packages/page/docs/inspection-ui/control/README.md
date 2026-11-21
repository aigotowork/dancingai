# Page inspection control

`@dancingai/inspection-page-control` provides the existing page-local Pick/Review task as a headless feature. It consumes an injected Client host bridge and dedicated Protocol transport; it imports no React, browser roots, server or terminal implementation. [Public declarations](src/contracts.ts) own the exact contract.

```mermaid
flowchart LR
    Host[DevTools page host] -->|composes| Feature[Page inspection controller]
    Host -->|owns| UI[React presentation / DOM / navigation]
    Feature -->|required identity and lease port| Client[Client page-host bridge]
    Feature -->|required dedicated connection port| Transport[Host transport]
    Feature -->|validates facts| Protocol[Inspection Protocol]
    Transport -->|RPC| Runtime[Server / Runtime]
    UI -->|actions / snapshots| Feature
```

```ts
import { createPageInspectionController } from "@dancingai/inspection-page-control";

const feature = createPageInspectionController(clientBridge, dedicatedTransport, {
  onNavigate: ({ view, sessionId, componentId, issueId }) => {
    // Ask this host to open the exact component/Issue or the review workspace.
  },
});
await feature.ready;
const unsubscribe = feature.subscribe(() => render(feature.getSnapshot()));
// UI actions call startInspect/startReview, updateAnnotation, submitReview, etc.
// The host owns the transport implementation and its final disposal.
unsubscribe();
feature.dispose();
```

The port deliberately returns unknown RPC results; the feature validates Protocol DTOs and correlation before publication. Supply a **dedicated connection lease**: the controller calls connect/disconnect during initial preparation, session replacement and disposal. The host chooses endpoint/authentication and owns terminal transport disposal. Sharing a connection owned by another feature violates this lifetime contract. This slice preserves the existing local Server mode; it adds no authenticated authorization path.

The bridge accepts Client's public `ClientPageHostBridge` structurally. Client remains the only page-host/session/interaction authority. The controller owns copied selection, capability preparation, task/draft/receipt state, request generations and frozen uncertain mutation input. It does not interpret a URL as a current Document, infer current identity from retained records, recollect saved context or equate Inspection resolution with common feedback acceptance.

## User task and lifetime

| Visible state | Available action and guarantee |
| --- | --- |
| Waiting/unavailable | Wait for the Client host or explicitly retry capability preparation; no interaction lease is acquired without current support |
| Ready | Pick or Review prepares current-session events/runtime capabilities before acquiring a lease |
| Selecting | Cancel or select an exact component/region; mode is disabled and matching lease released before result/draft publication |
| Inspect result | Show the bounded exact component summary and emit navigation intent; the destination revalidates identity |
| Review draft | Edit bounded annotation/type; Screenshot defaults on and capture occurs on submission |
| Submitting | Preserve frozen target/input; suppress changed-generation completion |
| Unknown/unbound unknown | Keep original intent; read-only checking never blindly recreates an Issue |
| Submitted | Keep canonical receipt; read its saved context, retry failed reading, emit Issue navigation intent or dismiss |
| Disposed | Invalidate pending work, release owned interaction, unsubscribe and disconnect the dedicated transport |

`getSnapshot()` returns a fresh projection; subscribe and cache only on notification for React `useSyncExternalStore`. Repeated disposal is inert. Session/host replacement invalidates late preparation, selection, submission and reads; safe unknown-outcome text remains explicit without executable old target authority.

## Existing consumers

[Inspection page](../../../apps/inspection-page/README.md) composes this controller with public [React presentation](../page-ui/README.md) and [client transport](../client-transport/README.md). It owns the sibling DOM, connection and mount lifetime; navigation is an optional application callback. A new development page selects `@dancingai/inspection-page` directly, without standalone DevTools.

[DancingAI page Control](../../../apps/inspection-console/README.md#explicit-vite-page-host) retains only its public name and standalone URL adapter over that application. The standalone console consumes the same public transport and presentation foundation. Existing controller names map through a small [terminal adapter](../../../apps/inspection-console/src/page-control/controller-adapter.ts), with no copied state; retire that adapter with those public consumers.

Vite selects a page host explicitly and excludes it from production. This controller stays headless; React dependencies and browser lifetime belong to the presentation/application packages. Full standalone DevTools retirement remains outside these slices.

## Verification

From `.tools/inspection-development`:

```sh
corepack pnpm --filter @dancingai/inspection-page-control typecheck
corepack pnpm --filter @dancingai/inspection-page-control build
corepack pnpm exec vitest run ../../apps/inspection-console/test/page-control.test.ts ../../apps/inspection-console/test/cross-surface-integration.test.ts
```

After the documented workspace builds, run the composed browser journey from the workspace root:

```sh
node capabilities/inspection/vite-plugin/test/page-host-browser.mjs
```

The existing consumer suites exercise guarded DTOs, stale generations, capability withdrawal, controlled-elsewhere, uncertain submission, context recovery, terminal navigation and ordered cleanup. The [browser journey](test/browser-journey.mjs) is composed by the [public Vite fixture](../vite-plugin/test/page-host-browser.mjs): it clicks the real page/terminal UI, verifies canonical Issue and state retention through public server reads, opens saved details and removes the feature while preserving the business Runtime. Closed-shadow access is a test probe; no production export exposes private DOM. [Task evidence](../../../.controller/tasks/v1-migration/inspection-experience.md) distinguishes fixtures, real data and remaining limits.

The terminal's [declaration consumer](../../../apps/inspection-console/test/declaration-consumer.ts) also composes the built Client bridge, DevTools transport and feature declarations without source-path mappings.

## Shared Review submission values

`@dancingai/inspection-page-control/submission` 导出 `ReviewSubmissionIntent`、`freezeReviewSubmission`、`isReviewSubmissionResult` 和 `copyReviewSelection`。这是页面 controller 与[独立 Review composer](../workspace/README.md#standalone-review-composition)共用的纯机制：按 canonical Protocol 验证并冻结原 session/input，再校验回执与原请求的对应关系。宿主已知 project 时还必须检查 project correlation。它不发送 RPC、不采集证据，不提供连接、交互 lease 或重试权限；保存的值也不构成当前权限。实际采集与有界重复请求语义仍归 Client/Core，页面 controller 的 dedicated connection 生命周期保持不变。

`startPageReview(anchor)` starts a real page draft in the current admitted session,
without a component ID, synthetic rectangle, or interaction lease. The canonical target
is `{type:"page",anchor}`; the bounded anchor (<=512 chars) describes the original URL
and supplies no authority. Component review still uses its actual selection. Both freeze
the original input once, preserve unknown outcomes, and never replay a lost reply.

### User reference pictures

A Review may include explicit user pictures separately from the automatic screenshot. `setReferenceImages(drafts)` validates and copies at most four PNG/JPEG/WebP originals (2 MiB each, 6 MiB total); submission freezes them with the original mutation. `getReferenceImageDrafts()` is an explicit editor read; ordinary presentation snapshots contain no byte payloads. A lost reply retains original input and permits only the existing result lookup. The page UI mounts `mountReferenceImageEditor` from the Page UI foundation, owning paste/file selection, decoded dimensions, preview URLs and removal.

After a saved receipt, `readReferenceImage(referenceId)` borrows the current exact page binding and reads the selected original Runtime image. A changed page/session revokes this read; project history uses the Server's retained reader independently. Neither path treats a reference image as a sampled screenshot.

## Object selection, scratch recovery and evidence planning

`startReview(mode?)` accepts `"component"`, `"region"` or `"component-or-region"`
(the unchanged default). Mode disable still completes before the original lease is
released. `selectComponent(componentId)` reads and validates a current component
summary, then opens a Review draft without acquiring an overlay lease. A missing,
malformed or replaced component never becomes a live target. `startPageReview(anchor)`
and reselection preserve editable annotation, severity, screenshot choice and reference
pictures. Explicit discard clears those fields; starting after a saved receipt starts
a fresh draft.

`restoreDraft({annotation, severity, includeScreenshot})` restores bounded scratch fields
even while waiting or unavailable. It never installs a target, restores a receipt or
changes frozen submission input. `PageInspectionDraft` is exported for this input.
Hosts own sessionStorage and its lifetime; no storage access occurs in this package.

`reconnect()` uses only the original bridge and dedicated transport. A disconnected
Review draft remains editable through the existing field setters, while `canSubmit`
stays false. Its same-session selection remains visible as retained context, and a
component is reread before restoring submission authority. A changed host epoch clears
the target while preserving scratch fields and pictures. Unknown submissions stay
frozen and are never replayed by reconnect or draft restoration.

Snapshots additionally expose optional `selection`, full guarded `component`,
`capabilities`, `capturePlan`, `capturePlanLoading` and `capturePlanError` fields.
`refreshCapturePlan()` reads the canonical plan for the current target and screenshot
choice; selection and screenshot changes refresh it automatically. Plans collect no
evidence and promise no successful capture. Session, lifecycle and request generations
fence late results, including a previous screenshot choice or component. Unavailable
plans retain their canonical reason; malformed or failed reads expose a bounded error.

`cancelSubmissionWait()` changes a pending submission to unknown, releases presentation
busy state, and retains its original frozen input. It does not abort or undo the
request. This controller ignores all replies arriving after cancellation, even known
replies, so they cannot reopen the mutation lane. The existing bounded check remains a
read, and no unknown-create retry is offered.

The focused [selection/recovery tests](test/selection-recovery.test.ts) exercise these
state and RPC boundaries with an injected transport; actual v2 browser composition
belongs to the [application task](../../../apps/inspection-page/.controller/runtime-ui-v2/task.md).

Host bridge interaction acquisition/release may return either the original synchronous
result or a Promise. The controller awaits remote control, fences both sides of the
await and releases a lease acquired after cancellation/disposal without enabling Pick.
A remote bridge must revoke control on channel/session loss and must not replay effects.
`selectComponent(id, 'inspect')` reads the current summary into an inspect result without
creating a Review selection, capture plan or draft; the default remains Review selection.
