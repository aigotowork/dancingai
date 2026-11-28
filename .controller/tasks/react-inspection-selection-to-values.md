# React inspection: selection to values

Status: implemented and verified on the public inline inspector. The [producer performance task](react-inspection-performance.md) is separate: its benchmark does not measure selection-to-values latency.

## Baseline observed path

In the public Reading Room example with the Vite service, open Inspection → React / Runtime Inspection → Browse page structure → ArticleReader. The tree popover closes and the panel stays on Overview. Select Props and State to see data. Opening `article` displays raw JSON in a modal; function and undefined markers appear as serialized objects in the rows. Typing `test-note` into the application leaves inspected `draft` as `""`; Refresh current inspection then shows `"test-note"`. The first read succeeded without manual refresh in this run. A first-read failure in the user's host is not yet reproduced.

## Model and ownership

- [Studio panel](../../packages/page/src/context-workspace/studio-panel.tsx) owns navigation, selected-object presentation, read scheduling, and the generic JSON value view. [Runtime panel](../../packages/page/src/context-workspace/inspection-panel.tsx) binds it to controller selection. [Controller](../../packages/page/src/inspection-ui/control/controller.ts) validates selection with a summary read and can return a command-error snapshot rather than throw; verify its visibility in the Studio before diagnosing user reports.
- [Context capture](../../packages/page/src/context-workspace/capture.ts) serially reads summary, Hook state, and Props/rendered DOM. It supports an evidence artifact, but the interactive reader also waits for this composite result. [Advanced runtime view](../../packages/page/src/v2/investigation/presentation/workspace.tsx) can mount another read path. Do not add a third reader or make frozen evidence live.
- The common read path should preserve scope, component identity, provider capabilities, and explicit freshness. Confirm the user's host mode and failing RPC or command status before classifying retryable problems.

## Proposed delivery and acceptance

1. In the existing Runtime surface, show the tree and values together at usable widths. On narrow overlays, go directly to values on selection with one action back to the retained tree. Selecting from the tree or page picker must start reading without opening a tab or refreshing. Keep source, rendered DOM, checks, operations, and evidence secondary.
2. Use a single selection-scoped live reader, with independent Props and Hook states, and keep evidence capture explicit. Reuse admitted summary data where available. Props must render even with pending or failed Hooks; show no Hooks, unsupported, pending, and failed as distinct states. Surface a rejected selection rather than silently closing the navigator. Discard late responses after switching A → B or leaving scope; retry only a typed transient outcome within a bounded budget.
3. Render nested objects and arrays inline with bounded previews; show native-looking scalar values and keep raw JSON available for copy or diagnostics. Verify `article → paragraphs → [0]` without a modal.
4. Prefer a coalesced invalidation signal where the active provider supports it. Refresh only the selected component while visible; retain its last good values with freshness during the update. Where no reliable signal exists, label the values as a snapshot rather than promise live updates or introduce continuous polling. Verify populated `draft` after a commit in supported mode and avoid background reads after closing.

Verify the real Reading Room selection and draft flow in addition to delayed, rejected, partial, and stale responses in Page tests. Measure click-to-first-Props separately from click-to-complete when validating latency.

## Implementation boundaries

Use the existing Runtime transport for parallel, correlated value reads and keep the original context artifact capture for explicit handoff and Overview. The embedded Vite host can borrow its existing same-Document producer subscription; do not add a network event or background polling to hosts that cannot supply a commit signal. Reuse the Studio value tree in browser-local inspection without claiming named Hook semantics for its slot previews. Keep HTML and retained evidence unchanged.

## Verification and limits

- Reading Room, real Chromium: selecting `ArticleReader` goes straight to Props and Hook values; `article → paragraphs → [0]` expands in-place; typing `automatic snapshot test` updates `draft` without a refresh. Verified both the narrow navigator and wider side-by-side layout. In the no-plugin React browser example, selecting `Counter` directly shows its Props and two numbered slots.
- Runtime reader interaction, inventory and investigation tests cover partial reads, bounded invalidation retry, navigation errors, late replies, and stopping after close. Controller and frame suites cover original-session authority and concurrent choices. Page package build, browser distribution graph, and the Chrome responsive Studio fixture also pass.
- The broad portable suite initially showed three old default-tab expectations, now updated and passing. Its unrelated HTML copy-label and object-picker failures both reproduce with `HEAD` Page sources and matching installed dependencies.
- The source host's isolated Playground run returned a saved receipt but received HTTP 503 on readback. On the migration host, the complete isolated Chrome journey passed, including automatic Hook updates, screenshots, CSS/objects, feedback submission and reading the nine original attachments back through the SDK. The Overview material check now follows the existing core-context contract: it keeps the original component and Hook state while identifying Overview as its originating tab.
- Snapshot auto-refresh is available with the embedded same-Document Vite producer. Other enhanced hosts without that signal remain explicit snapshots; the browser-only observer retains its existing refresh mechanism. The Props RPC still includes bounded rendered DOM; no new protocol was introduced. The user's exact first-read failure and end-to-end latency distribution remain unmeasured.
