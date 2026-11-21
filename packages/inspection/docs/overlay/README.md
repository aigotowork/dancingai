---
scope: module-overview
module: "@dancingai/overlay-agent"
status: active-development
owner: overlay-agent maintainers
related:
  - "docs/architecture.md"
  - "AGENTS.md"
  - "../docs/architecture.md"
last_updated: 2026-08-09
---

# Overlay Agent

`@dancingai/overlay-agent` provides a page-local, component-first inspect and review
overlay for DancingAI. It turns injected component and visual-evidence queries into
bounded browser presentation; it does not discover React components, collect visual
evidence, route messages, or own DevTools UI.

This package is development-only. Its browser surface is isolated from application
content and must preserve DancingAI's zero-wrapper boundary. For the layer model,
state machine, failure semantics, and extension rules, read
[the architecture guide](docs/architecture.md).

## Use

The normal browser integration is the `createBrowserOverlayAgent` facade. The Client
composition root supplies the component query port, and may supply a request-time visual
context query port.

```ts
import { createBrowserOverlayAgent } from "@dancingai/overlay-agent";

const overlay = createBrowserOverlayAgent({
  query: componentQueryPort,
  visualContextQuery,
  onSelection(selection) {
    // Forward component- or viewport-region evidence to the owning workflow.
  },
});

overlay.enableInspectMode();
// Review is an explicit blocking session; complete, fail, cancel, or reset it.
overlay.enableReviewMode();
overlay.completeReview();
// Later, during browser teardown:
overlay.dispose();
```

The returned `OverlayAgent` owns mode changes, highlighting, clearing, and disposal.
It requires a component query port; `OverlayVisualContextQueryPort` is optional because
measurement and evidence collection stay in their owning runtime packages.

## Supported Contracts

The intended integration boundary is:

| Contract | Role |
| --- | --- |
| `createBrowserOverlayAgent` and `BrowserOverlayAgentOptions` | Browser composition facade. |
| `OverlayAgent` | Mode, presentation, state subscription, clear, and disposal API. |
| `OverlayComponentQueryPort` | Component-first hit testing and component-highlight lookup. |
| `OverlayVisualContextQueryPort` | Optional refresh port for already-collected visual context. |
| `OverlaySelection`, `OverlayState`, and related evidence types | Callback and state values for the integrating owner. |

The root barrel deliberately does not export concrete controllers, browser drivers,
surface types, internal options, or rendering limits. Package-local source and tests may
use those implementation seams by relative path; a future alternate host needs a separate
module-owner API decision and declaration checks before any new subpath is added.

## Behavior Boundaries

- The overlay renders supplied component boxes and visual context only. React/Fiber
  association, DOM measurement, styles, provenance, sessions, and transport are owned
  elsewhere.
- `Inspect`, `Review` and `Region Select` deliberately block pointer/mouse activation
  while selecting. Passive highlights/overview use idle and remain transparent.
- Review entry, active, complete, cancel, and error outcomes can be observed through
  `onReviewTransition`. `completeReview`, `failReview`, cancel/Escape, and `reset`
  deterministically restore idle/pass-through input policy.
- Component and region callbacks contain copied, bounded evidence only: explicit
  associated/missing outcomes, viewport/page geometry, timestamps, and component IDs.
  They never expose DOM nodes, Events, selectors, Fibers, or private handles.
- The browser surface uses one fixed, pointer-transparent root with Shadow DOM when
  available. It is `aria-hidden` and neither wraps nor reparents business DOM.
- Scroll and resize refresh supplied visual context only on demand. Missing, invalid,
  mismatched, or failed visual-context refreshes produce an explicit unavailable state
  rather than inferred geometry.
- `showAnomalies` currently records anomaly count metadata; it does not render anomaly
  evidence. Anomaly presentation is outside this package's delivered visual contract.

Component-highlight lookups are identity-correlated, geometry-bounded, copied, and
fail-closed. Target replacement and viewport refresh clear old boxes before querying;
mismatched, missing, rejected, or late results cannot retain or repaint stale geometry.
Hover hit testing keeps at most one active lookup and one newest pending point.

## Non-Goals

This package does not own:

- React component registration, Fiber traversal, hook/state inspection, or DOM-to-Fiber
  association;
- visual measurement, computed-style collection, provenance, or cache management;
- Protocol messages, browser/server transport, session routing, DevTools panels, or
  Issue persistence;
- application DOM mutation, a wrapper component, or production behavior.

## Verification

```sh
pnpm --filter @dancingai/overlay-agent typecheck
pnpm exec vitest run ../../capabilities/inspection/overlay-agent/test
pnpm exec biome check ../../capabilities/inspection/overlay-agent
pnpm --filter @dancingai/overlay-agent build
```

The build writes `dist/`; do not run it from a docs-only lease unless generated-output
writes are explicitly authorized. Browser geometry/alignment and Client composition are
separate integration gates, not a substitute for these focused package checks.

## Further Reading

- [Architecture and lifecycle](docs/architecture.md): stable ownership, ports, data
  flow, state, isolation, and extension rules.
- [Agent guide](AGENTS.md): required reading, ownership routing, and scoped checks.
- [Module Controller](.controller/README.md): transient tasks, status, Requests, and
  historical evidence.
- [Project architecture](../docs/architecture.md): package dependency
  direction and cross-package ownership.

集成者用法与恢复场景见[使用指南](docs/usage.md)；准确 API 以本页所链接的公开声明为准。

## Component exploration

`createBrowserComponentExploration` borrows a bounded inventory and read-only `readSummary` port. Its [native callable contract](src/exploration/adapters.ts) remains the public root export. It starts with one effective layer and technical nodes hidden. Depth −/+, all-depth and the technical filter are independent; changing any of them does not expand the tree. Tree rows expand individually, request selection by name, focus through a separate action, highlight on hover and offer an explicit “引用” action only when the host supplies `onReference`.

```ts
const explorer = createBrowserComponentExploration({
  document, readInventory, readSummary, cancel,
  initialFocusId: componentId, // optional
  onFocus(id) { /* id is undefined when returning to the graph root */ },
  onReference(id) { /* host acquires a snapshot using its admitted scope */ },
});
explorer.setEnabled(true);
explorer.focus(componentId); // undefined returns to root
// Existing setEnabled(value, inspect?), resolveTarget(id), dispose() remain available.
```

Depth 1 means the effective graph roots, or the focused node itself; subsequent layers follow the nearest retained ancestor through omitted nodes. Breadcrumbs include supplied ancestors, even technical ones. Focus, expansion and depth survive refresh and disable/re-enable for the instance; absent focus resets visibly to root. Unknown IDs supplied to `focus` while an inventory is available are ignored. A focused technical node remains visible when the technical filter is off. Missing parents become roots; missing geometry stays readable in the tree without invented outlines.

Drawing is bounded to 200 viewport boundaries. Observed-node, measured-range and drawn counts distinguish missing geometry, upstream truncation and renderer limits. Page hover requests one summary after 300ms on a stable target; tree hover only highlights supplied geometry. Only explicit “引用” calls `onReference`; browsing, focusing, expanding and closing never acquire or save snapshots. The host owns capture, persistence and asynchronous acquisition errors.

Scroll, resize, pointer leave, disable and disposal clear hover and fence late results. Disposal is terminal and idempotent. The surface leaves business clicks untouched and is independent of picking; hosts include it in tool UI exclusion, own admission, and dispose it on scope withdrawal. `resolveTarget` remains optional ancestor projection; ordinary Client picking uses the original hit identity directly.

Source-only browser check (installed Chrome and inspection-development dependencies required):

```sh
node capabilities/inspection/overlay-agent/test/exploration.browser.mjs
```

This runs the explorer from in-memory TypeScript transpilation without writing package output. Product browser composition and formal output adoption remain separate gates.

`npm run test:exploration` in this package runs the maintained selection/preview regression,
body/name interaction, selection-refresh and layer/fragment browser checks. The normal
Inspection development `pnpm test` runs it after the unit suite. It requires installed
Chrome and the existing inspection-development/UI tooling dependencies. The regression
covers both Runtime and neutral DOM adapters, exact child hits at shallow drawing depth,
confirmed selection versus ancestor/sibling preview, delayed replies after newer intent,
label keyboard access, business input and cleanup. It checks the actual visual role/fill
and retained selected details/roots, as well as selection callbacks.

The `src/exploration.ts` public entry preserves existing exports. Colocated `exploration/contracts.ts` owns supplied values, `exploration/hierarchy.ts` owns pure graph projection, and `exploration/browser.ts` owns the DOM surface and its single navigation/refresh lifetime.


## Provider structure exploration

`createBrowserStructureExploration` consumes `InspectionStructure` from `@dancingai/inspection-context` using the same hierarchy and DOM surface as the existing component facade:

```ts
const explorer = createBrowserStructureExploration({
  document,
  readStructure: technical => htmlProvider.readStructure({technical, depth: Infinity}),
  onFocus(nodeId) { /* optional host notification */ },
  onReference(nodeId) { /* explicit host acquisition; never called by browsing */ },
  cancel() { explorer.setEnabled(false); },
});
explorer.setEnabled(true);
explorer.focus(nodeId); // undefined returns to root
explorer.dispose();
```

Options also support `initialFocusId`, `initialTechnical`, and `isToolUiTarget`. Native options/return signatures live in [adapters.ts](src/exploration/adapters.ts). The provider supplies the full bounded hierarchy for each technical filter state; all returned nodes are eligible. HTML semantic filtering belongs to the HTML provider, without Runtime source-transition heuristics. Depth, individual expansion, focus and references retain the existing independent surface behavior. DOM labels and IDs are used directly, with an explicit “HTML / DOM” provenance label; Runtime structures display “Runtime”. Inconsistent node/structure provenance is rejected. No component/source identity is invented and no summary or capture callback is called on hover.

The example's `Infinity` is supported by the HTML provider, not a universal provider depth contract. Runtime adapters must request a supported finite depth sufficient for their bounded inventory. The adapter only passes a boolean to `readStructure`; it makes no assumption about omitted provider depth. Source provider defaults differ until the owning Inspection contract unifies them. Surface depth always starts at one regardless of acquisition depth.

`exploration/adapters.ts` maps component and neutral provider contracts into internal node values. The shared surface accepts only node identities/labels, semantic eligibility and supplied geometry; component naming and summary compatibility stay in the existing facade. The component facade keeps original public exports and selectors; neutral DOM consumers use node selectors instead of pseudo-component identities.

Both explorer factories accept `placement?: 'left' | 'right'` for the toolbar's bottom corner. Neutral structure defaults to left; the existing component facade defaults to right. Hosts can explicitly choose the opposite corner when composing independent surfaces; this changes placement only, not focus or lifetime.

## Embed in the Inspection panel

Both factories accept `container?: HTMLElement`. Supplying a same-Document container mounts one owned section directly in the host's Inspection panel, without section Shadow DOM, fixed positioning, its own close button or hover summary card. Counts, depth/filter controls, breadcrumbs and tree remain in that section. The host owns panel sizing, scrolling, styling and close/Escape handling; `placement` applies only to floating mode. `onFocus` lets the host show its existing object details in the same panel.

Page geometry still uses an independent pointer-transparent viewport overlay appended to body/documentElement, not a third interactive panel. `setEnabled` shows/hides both owned surfaces. `dispose` removes only the owned section, viewport overlay and listeners; it leaves the borrowed container and sibling content intact. Embedded hover highlights geometry but does not call `readSummary`. Include the whole Inspection panel in the host's tool-UI exclusion predicate. Omitting `container` preserves the existing floating contract.


## Selection, focus and locating

### Compact exploration and boundary Tooltips

Both exploration factories accept `compactContainer?: HTMLElement` and return `setCompact(boolean)`. The compact slot borrows the original toolbar controls; it retains selection, expanded nodes, depth, filter and focus without a new inventory read. `setCompact(false)` returns those controls to the existing tree section. The same-Document host owns the compact panel shell and source label. Compact controls expose structure visibility, depth and focus selected/return to page; selecting and capturing remain explicit host actions.

Page structure paint contains outlines and short top-left identity labels (HTML tag or Runtime component name). Label hover, keyboard focus or touch reveals supplied details/source and nearby focus/depth actions. Embedded and compact Tooltips do not invoke `readSummary`; standalone expanded component exploration retains its existing optional state summary. The overlay never derives labels from application DOM. Ordinary subject mutations retain accepted paint while one bounded inventory read and one coalesced follow-up update it; viewport/scope invalidation and disposal still reject old work. Keyed labels retain pointer/focus continuity through refresh. Tool roots, including a borrowed compact slot, are excluded from hit tests and mutation-driven inventory refresh.

The CSS workspace accepts optional host-owned `pickHtml`/`pickRuntime` callbacks. It renders only available picker icons and receives their results through `setTarget(target, {activate: true})`, which activates selected styles without opening another Inspector. `setPickers` updates those callbacks without replacing the workspace, result, tab, search or preview. `setCompact(boolean)` keeps the existing target/result and owned preview while showing the small selection/read/reset toolbar. A hidden or compact workspace does not restore previews; explicit reset, target/scope withdrawal and `dispose` own cleanup. Native contracts remain in [css-workspace/contracts.ts](src/css-workspace/contracts.ts).

Both factories accept optional `selectedId`, `onSelect(nodeId)` and `onLocate(nodeId)`; returned `setSelected(nodeId | undefined)` synchronizes the host-confirmed selection. Clicking a tree name requests selection only. The host owns the authoritative object and confirms it with `setSelected`; that method never calls `onSelect`. It expands the selected node's supplied ancestor path and reveals its row. An incoming selection outside the current focused subtree returns browsing to root and reports `onFocus(undefined)`; a focus containing the selection is retained. Existing expansion, depth and technical-filter settings survive this reveal.

When a changed selected ID is missing from the current inventory, `setSelected` schedules one new read through the existing inventory/structure callback. The host must update the selected input to its provider before calling `setSelected`. A changed selection also invalidates an older read still in flight. Reconfirming the same absent ID does not start another read; an omitted ID remains selected host state without an invented row or automatic retry loop. Provider ancestry determines focus membership only once that ID is supplied. Owned tree/panel scrolling and mutations on detached replaced rows do not invalidate the inspected page. The host retains unloaded-object detail and live-action availability.

Each row has a separate focus action. `focus`/`onFocus` and breadcrumbs only change the browsing root, never selection or frozen references. A locate action appears only when `onLocate` is supplied; the host uses its admitted provider/Runtime lease for scrolling and temporary highlighting. Explorer does not create a new picker or DOM identity path. The existing geometry hover remains read-only.

After actual page picking, feed the original confirmed node ID to `setSelected`; do not use `resolveTarget` to replace picker identity with a shallow drawn ancestor. Cancelling a picker should leave host selection untouched. Initial depth remains one, technical visibility remains false, and the initial selection is empty unless supplied by the host.


## Shared presentation components

Explorer imports actual `createSurface`, `createButton`, `createIconButton`, `createBadge` and `bindAnchoredPopover` from `@dancingai/ui/dom`, with the canonical generated stylesheet installed via `@dancingai/ui/styles`. `lucide` supplies original icon nodes through `createElement`; no local SVG path library or React runtime is introduced. Embedded row actions use native top-layer menus under their original Surface, escaping tree clipping and flipping at viewport edges. Rows and their borrowed bindings retain original node-ID identity across inventory redraws, label/selection updates, reorder and resize. Reconciliation keeps the open/focused row connected and refreshes its anchored placement; removed or no-longer-projected rows, failed inventory replacement, disable and disposal release bindings. Detached row actions cannot invoke a withdrawn target. Tool-only child insertion/removal is excluded through the existing host tool predicate; actual subject mutations still refresh inventory. Each style lease is released with the explorer; embedded roots receive the same scoped styles as floating roots. `presentation.ts` owns only Explorer layout (toolbar, flat tree rows, scrolling and trigger visibility), not popup positioning, themes or keyboard/dismissal behavior.

Hosts can set `overlayZIndex?: number` on either factory to place viewport outlines below their own tool panels. The default remains unchanged for existing consumers. This controls paint stacking only; it does not change selection authority or surface enablement. Embedded inventory redraws preserve the owned tree and borrowed container scroll positions so refresh cannot silently undo a confirmed selection reveal.

## Selected HTML details

`createBrowserHtmlInspectionDetails` mounts the same supplied-data block in Page and Browser. Exact options and disposal live in [html-details/contracts.ts](src/html-details/contracts.ts):

```ts
const details = createBrowserHtmlInspectionDetails({
  container,
  context: selectedElementContext,
  readStructure: depth => provider.readStructure({rootId: selectedId, selectedId, depth}),
  isCurrent: originalSelectionIsCurrent,
  copyText: text => writeOriginalDocumentClipboard(text),
});
// Selection replacement, scope withdrawal, inspector close or host teardown:
details.dispose();
```

The host supplies one original `ElementContext`, admitted provider callback and clipboard port. Bind once per original selected ID, provider and Document; ordinary foreground/capture rerenders must preserve this instance and its chosen depth. Hosts own their selected-object heading and separate frozen capture/retain actions.

The block renders canonical `elementContextProperties` once and one nested structure, initially depth3 with controls bounded to1–6. It omits an empty property section. The provider chooses the subtree/projection; formatting retains all supplied nodes, including a selected wrapper. Copy uses the displayed property values, selected depth and exact formatted result, with no additional read. Only actual read/copy failures and concise omission markers appear. Canonical gaps/provenance remain in original supplied data.

Depth epochs and the original `isCurrent` fence reject stale async completion. Idempotent disposal releases owned UI, style lease and notices without altering the borrowed container or siblings. The block has no DOM observation, picker, capture/store, transport or retention authority. Native focused checks are `test/html-details.browser.mjs` and `test/exploration-breadcrumbs.browser.mjs`; neither writes package output.

Explorer breadcrumbs remain a single44px navigation row with horizontal overflow. Each ancestor button clips visually at180px with ellipsis while preserving its full supplied text and title, so long content labels cannot grow over the focused row actions.

## Historical component position observations

Use `createBrowserComponentObservationExploration` only for an explicitly opted-in
`association-before-geometry/v1` result. Supply `readObservation` with the complete
validated envelope, plus the original current summary/select/locate/reference ports.
The surface displays candidate positions, unknown current ownership and target gaps.
`getObservation()` and optional `onObservationChange` retain the accepted full result
for host disclosure; invalidation/disable/disposal withdraw it. Candidate rectangles
do not become current selected paint or fallback hit identities. See
[the native contract](docs/architecture.md#historical-component-geometry-presentation).
The existing component factory remains available for its original inventory contract.
