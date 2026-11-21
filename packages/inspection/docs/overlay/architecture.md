---
scope: module-architecture
module: "@dancingai/overlay-agent"
status: active-development
owner: overlay-agent maintainers
related:
  - ../README.md
  - ../AGENTS.md
  - "../../docs/architecture.md"
  - ../.controller/README.md
last_updated: 2026-11-12
---

# Overlay Agent Architecture

This document is the stable architecture authority for `@dancingai/overlay-agent`.
It describes the package's owned model and invariants. Read
[the module README](../README.md) first for use and public-boundary context. Read the
[module Controller](../.controller/README.md) for task state, Requests, and historical
evidence rather than treating those records as architecture.

## Scope And Boundary

The overlay translates injected, component-first queries and supplied visual evidence
into page-local browser presentation. Its unit of ownership is the overlay lifecycle:
mode selection, event-policy scoping, current presentation, evidence refresh, and
deterministic teardown.

Picking and layout overview are separate lifetimes. Ordinary Inspect/Review resolves
one pointer point and draws that component's supplied root rectangles without an
intentional hover delay. A host may separately create `createBrowserComponentExploration`
for an explicit overview; it consumes neutral inventory/summary ports, reports bounded
coverage and leaves business clicks untouched. Its 300ms summary delay does not gate
ordinary hover geometry. Page hosts remove the overview before picking and on scope
withdrawal. Both surfaces use isolated fixed overlays without wrapping or styling
business elements; CSS alone cannot establish React identity or multi-root association.

An admitted `resolveNodeAtPoint` port supports pointer hover anywhere inside a real
subject. Page supplies the existing native `get_component_at_point` operation and its
scope/correlation guard; Explorer retains the exact supplied identity even outside the
painted depth. A shallow drawing never substitutes an ancestor for a point hit. At most
one point read runs, with one newest queued point and epoch/revision checks. Selection,
focus, depth/filter changes, tool interaction and disable withdraw transient work. Runtime
consumers without this port retain stroke hover: merged fragment coverage is not an
association. Native HTML element bounds may expose their interior directly.

The optional “显示全部名称” control names the current painted depth. Labels use bounded
collision avoidance and connector lines when displaced; dense overflow remains in the
structure tree and is reported by the control. Only one summary opens, on pointer,
keyboard or touch. Hover and label visibility never select, capture or mutate the
subject. Host-selected root rectangles remain independently pinned; their own identity
labels stay inside the viewport when a root begins above/at the viewport edge, and
withdraw when the whole root is outside it. Moving the pointer does not clear selection.

Embedded exploration row menus borrow `@dancingai/ui/dom` anchored popovers in their
existing Surface/root. Shared presentation owns native top-layer placement, keyboard
navigation and dismissal; Explorer owns the actions and binding lifetime. The private
`exploration/row.ts` owns each keyed row's controls and explicit presentation inputs;
the surface retains graph, navigation, selection, refresh epochs and row reconciliation.
Embedded base rows always contain their supplied identity/name and discoverable action
trigger, while hidden menu content and the original anchored binding are prepared only
on that trigger's first focus or activation. Focus preparation makes the first keyboard
ArrowDown/Up work through the original shared primitive; an unfocused native click can
prepare and open synchronously without replaying an event. `aria-haspopup=menu` and
`aria-expanded=false` exist from the base row; the original binding sets `aria-controls`
only once its real panel exists. Labels use the latest supplied row presentation, even
when a rename precedes first use. Floating rows keep their immediately visible actions.

A row that has never had children does not allocate a hidden expand control. The first
real branch creates it with the correct expanded state; a later branch-to-leaf transition
hides and retains that same control, preserving identity when children return. Once
prepared, controls, menu and binding remain keyed to the original row across redraw.
No rows or labels are omitted, and no viewport virtualization, deferred inventory commit
or retained old inventory is introduced. Each row retains its last
rendered primitive presentation inputs and writes only changed fields; supplied graph,
geometry and refresh-currentness decisions remain independent of that DOM state.
Reconciliation aligns current DOM cursors on either side of the open/focused row without
moving that live row. Already ordered siblings stay connected: an ordinary leaf insertion
or removal does not move surviving siblings whose relative order is unchanged. Real
reorders move other rows as needed. The full projected row set remains present, owned
scroll positions are restored and bindings refresh placement without reopening. Removed or
unprojected IDs, failed inventory replacement, disable and disposal release bindings
before removing their DOM; stale row actions remain inactive. Tool-only child insertion
and removal are presentation changes, while subject changes retain the normal refresh
epoch and geometry update. Every deferred preparation/action still checks the surface's
original enabled/disposed, connected row, exact row-map identity and supplied-inventory
membership guard. Row disposal becomes terminal before releasing a binding, so focus
restoration cannot re-prepare a removed menu. This does not alter selection, capture or
host admission.

The surface keeps a finite set of detached icon templates, one per used existing glyph,
and clones them for each control. Templates never move into multiple live controls or
cross a surface/Document; terminal surface disposal clears them. Hidden menu preparation
is proportional to visited triggers rather than every cold row, but a fully visited tree
can still own a menu per row. Complete base-row/style/layout cost remains proportional
to the projected tree. Resource counts alone establish no latency/CPU or budget result.

Host-confirmed selection remains an ID through the existing surface setter. A changed
missing ID requests a fresh supplied inventory through the current refresh epoch; a
newer selection invalidates an in-flight prior projection. Once supplied, observed
ancestry expands/reveals the original selected row and exits an unrelated browsing
focus. Depth, expansion and filtering remain surface state. Omitted IDs do not create
rows or retry loops. Owned tree scroll and detached row-cleanup mutations are not
subject-page invalidations. Hosts own provider selected inputs and all capture authority.

It does not identify components, traverse Fiber, collect layout/style/provenance facts,
persist review Issues, or communicate across the wire. Those capabilities reach this
package only through injected ports composed by the Client owner. This keeps browser
DOM and React internals outside the module's public contracts and preserves package
dependency direction from the project [architecture](../../docs/architecture.md).

```mermaid
flowchart LR
  C[Client composition] --> F[createBrowserOverlayAgent]
  Q[Component query port] --> O[OverlayAgentController]
  V[Optional visual-context port] --> O
  F --> O
  O --> M[OverlayModeController]
  O --> I[BrowserOverlayInteraction]
  O --> S[BrowserOverlaySurface]
  I --> B[Document and window events]
  S --> R[Fixed isolated overlay root]
  X[Runtime React/Core/Visual adapters] -. provide facts through ports .-> Q
  X -. provide facts through ports .-> V
```

The dotted adapter paths are integration seams, not dependencies of this package. No
Server, DevTools, Protocol, Runtime React, or Runtime Visual module is imported here.

## Layers And Ports

`model/` owns mode and presentation orchestration through injected ports. `browser/` implements those ports and composes the browser facade; the model never imports a browser adapter.

| Layer | Owns | Must not own |
| --- | --- | --- |
| `contracts.ts` | Public facade, component-first inputs, supplied evidence, state, callbacks, and injected port shapes | DOM nodes, Fibers, measurement algorithms, transport |
| `model/overlay-mode-controller.ts` | Pure lifecycle and mode transitions | Listeners, rendering, browser objects |
| `model/overlay-agent.ts` | Orchestration, presentation precedence, selection callbacks, revision guards, viewport refresh, ordered disposal | DOM hit testing or visual-evidence collection |
| `browser/browser-overlay-interaction.ts` | Capture-phase listeners, gesture normalization, pointer policy, and listener removal | Component identity policy or drawing |
| `browser/browser-overlay-surface.ts` | Isolated root and bounded rendering of supplied boxes, relations, and statuses | Collecting, repairing, or inferring evidence |
| `browser/browser-overlay-agent.ts` | Browser construction and rollback if construction fails | Cross-package composition policy |

### Public And Internal Ports

- `OverlayComponentQueryPort` resolves a component at a viewport point and resolves a
  component highlight by ID. It is the component-first association seam.
- `OverlayVisualContextQueryPort` optionally refreshes already-owned `VisualContext`
  after scroll or resize. The target must still describe the requested component,
  element, or region.
- Internal `OverlayInteractionPort` owns browser listener installation/removal and reports
  normalized gestures to the controller; internal `OverlaySurfacePort` owns actual drawing.
- `OverlayAgent` owns the consumer-facing lifecycle: inspect/review/region modes,
  copied selection evidence, explicit Review transitions/reset, component or visual
  highlighting, clear, state subscription, and disposal.

The browser facade creates both browser ports. Alternate hosts may compose the stable fact
ports directly, but browser adapters and concrete controllers remain package-private. A
new concrete export or subpath requires an explicit module-owner API decision and
consumer/declaration checks. See the [README contract table](../README.md#supported-contracts).

## State And Interaction Policy

`OverlayModeController` is the only semantic mode authority. `OverlayAgentController` owns
the private lifecycle/target commit epoch and layer-local revisions; Interaction revisions
remain gesture-local stale-work guards and must not introduce a second mode state machine.

```mermaid
stateDiagram-v2
  [*] --> Idle
  Idle --> Inspect: enableInspectMode
  Idle --> Review: enableReviewMode
  Inspect --> Idle: disable or Escape
  Inspect --> Review: enableReviewMode
  Review --> RegionSelect: startRegionSelect
  RegionSelect --> Review: selection complete
  RegionSelect --> Idle: cancel, error, reset
  Review --> Idle: disable, Escape, complete, error, reset
  Idle --> Disposed: dispose
  Inspect --> Disposed: dispose
  Review --> Disposed: dispose
  RegionSelect --> Disposed: dispose
```

| Mode | Pointer policy | Browser behavior |
| --- | --- | --- |
| `idle` | pass-through | No component gesture listener; presentation may remain programmatically controlled. |
| `inspect` | block | Explicit component picking suppresses business pointer/mouse/click activation until cancellation or completion. |
| `review` | block | Component gestures are observed while application pointer activation is blocked at capture phase. |
| `region-select` | block | Drag previews and produces copied viewport/page rects; selection returns to Review, while cancel/error/reset exits to Idle. |
| `disposed` | none | The agent accepts no further work. |

Presentation is orthogonal to mode. A caller can programmatically highlight a component
or supplied visual context while mode is idle. A selected component stays pinned when
hover leaves it; mode changes clear hover state and install a replacement listener set.

Review is a deliberate session boundary. Enabling it reports `enter` then `active`.
Consumers finish through `completeReview`, report terminal failure through `failReview`,
or abandon through cancel/Escape. Connection owners use `reset` on session loss. Every
terminal path replaces blocking listeners before reporting `complete`, `cancel`, or
`error`; selected visuals may remain pinned in idle without intercepting the page.

Selection callbacks expose bounded copied DTOs. A component attempt records an explicit
`associated` or `missing` result and an `available` or `missing` geometry result. Available
geometry contains separate viewport and page rectangles derived from the browser gesture's
bounded scroll-offset snapshot. Region selection contains both rectangles plus an optional
center-point component association. Browser objects never cross these contracts.

### Owned component presentation

`acquireComponentPresentation()` is an optional additive facade for a caller that must
withdraw one presentation intent independently of its readable selection. The returned
`OverlayComponentPresentation` uses the original component query and commit gate; it grants
no input, identity, Hook or operation authority. Each new intent acquires a new resource.
`dispose()` is terminal and idempotent: it removes the pin only while that exact resource
still owns it, invalidates its pending pinned commit and never restores an older resource.
Target IDs alone do not establish ownership. Another owned presentation, a legacy
programmatic highlight, a visual context or a real gesture replacement supersedes the old
owner, including replacement with the same component ID. Old disposal cannot clear it.

Disposing an owned base pin leaves an unrelated active hover intact; leaving a hover still
returns to a currently owned base pin. Ordinary pointer leave does not dispose a confirmed
intent. A consuming Page releases its old intent before a new Pick and on Escape/cancel,
suspension or close; restoring readable target details after cancel must not reacquire a
presentation implicitly. Mode transitions continue withdrawing temporary hover/region work,
while the caller owns release of its confirmed intent. Reset/disposal remain independent
terminal boundaries and reject all older pending commits. Older adapters may omit the new
facade; callers cannot emulate conditional withdrawal through global `clear` or `reset`.

Input-control release is narrower than connection termination. The optional facade
`releaseInteraction()` exits blocking modes, withdraws temporary interaction/region work
and removes a still gesture-owned pin; it preserves committed and pending independent
programmatic replacements without repeating their geometry queries. This input-only boundary
invalidates hover/region layer revisions and the released gesture owner instead of the shared
target epoch. It rotates the gesture owner before notifying mode observers, so synchronous
new input/owner work is not withdrawn by the old release. A callback's mode replacement
also prevents the old release from reinstalling stale listeners or rendering its old mode.
Client uses it for an input-lease release/expiry, while connection terminal/unbind still uses
`reset()` to revoke the entire session presentation. Other mode replacements, target changes,
clear/reset/dispose retain the shared epoch boundary. No earlier query gains permission to
cross those boundaries; input release grants no new identity/currentness authority.

Native cases in `test/component-presentation.test.ts` cover same-ID re-entry, later owners,
gesture/legacy replacement, hover coexistence, delayed geometry/viewport refresh,
programmatic pending work across input release, input-owner re-entry and released hover/region
work, later real boundaries, and synchronous withdrawal during hover notification. Query denial still yields no paint through
the original query/commit path; no retained browser roots or geometry cache are added.

## Evidence And Refresh Flow

```mermaid
sequenceDiagram
  participant B as Browser event
  participant I as Interaction driver
  participant O as Overlay controller
  participant P as Query port
  participant S as Surface
  B->>I: pointer, scroll, or resize
  I->>O: normalized gesture or viewport change
  O->>P: component/highlight or visual-context request
  P-->>O: supplied result or no result
  O->>O: mode, epoch, revision, and target checks
  O->>S: render bounded evidence or unavailable status
```

Visual context is the authoritative evidence path for component, child-component, and
key-DOM boxes plus supplied size/distance relations. The surface validates finite,
positive geometry, bounds rendering volume, checks viewport compatibility, and renders
only supplied directional measurements. Invalid, empty, partial, mismatched, missing,
refresh-unsupported, or capture-failed visual evidence is explicit; no geometry or
provenance is guessed. Every asynchronous component or visual result passes the
orchestrator's shared epoch, layer revision, and requested-target checks before it can
mutate presentation state.

Scroll and resize clear the current visual context, request a refresh only when the
optional visual-context port exists, and accept only the newest response for the same
target. This prevents a late response or a prior viewport's geometry from repainting the
overlay. Component highlights use revisions, requested-ID correlation, bounded geometry
copying, and fail-closed clearing. A target replacement or viewport refresh clears the old
layer before querying; mismatched, empty, rejected, stale, or post-disposal results never
restore it. Pointer hover input is coalesced to one active lookup and one newest pending
point so stale suppression is not misused as workload control.

`showAnomalies` is currently metadata-only: the browser surface stores the supplied count
but renders no anomaly evidence. Rendering anomaly evidence is a deferred capability,
not an implied visual-context layer.

## Isolation And Disposal

The browser surface appends one fixed, pointer-transparent host beside application
content. It uses Shadow DOM where available, has no intrinsic layout contribution, and
never wraps, reparents, styles, or otherwise mutates business nodes. Only the browser
adapter accepts `Document`, `Window`, or `HTMLElement`; those values do not cross the
component-first ports.

Construction creates the interaction driver and surface, and disposes either one if a
later construction step fails. Mode replacement removes the previous listeners before
installing the next set. Disposal is idempotent and ordered:

1. Stop accepting new work and invalidate display/selection revisions.
2. Remove interaction listeners and release gesture state.
3. Clear and remove the isolated surface root.
4. Publish the terminal mode state and release subscribers.

Calls that require an active agent or browser adapter fail after disposal. Query failures
for hover/selection resolve to no component; visual-context refresh failures become
explicit unavailable states. Creating a browser adapter without the required browser
objects fails immediately rather than installing a partial surface.

Explicit Inspect/Review capture blocks pointer and mouse activation, click, double-click,
auxiliary click and context-menu activation only while selection owns the gesture. Region drag
preview stays inside the `aria-hidden`, pointer-transparent surface. A one-shot trailing
click blocker belongs to the completed drag gesture and self-removes immediately, so the
gesture cannot activate application UI after the semantic mode changes.

The browser facade optionally accepts `isToolUiTarget`, supplied by the browser composition owner for its current tool roots. Before forwarding or blocking an event, the browser driver checks its retargeted target; tool events neither trigger component queries nor get blocked, including the transient trailing-click listener. Active Escape is the exception: it cancels the existing mode even when keyboard activation left focus on the original tool button. Other keys and pointer/mouse activation remain excluded. Idle/disposed modes retain no cancellation listener. A region gesture ending on tool UI discards its pending start without producing a region selection. Closed shadow roots therefore need only expose their host identity to the composition owner. This predicate belongs to browser options, never component fact ports; Overlay does not infer ownership from attributes, selectors, or arbitrary Shadow DOM.

## Extension Rules

- Keep collection and identity upstream. New React/Fiber, registry, layout, style, or
  provenance behavior belongs in its owning runtime package and is adapted through the
  Client into an existing or deliberately approved port.
- Keep the surface presentation-only. A new visual layer needs a supplied evidence
  contract, validation/bounds, clear unavailable semantics, and lifecycle behavior
  before it can render.
- Keep modes semantic and finite. A new interaction policy belongs in the mode
  controller first, then in the browser listener driver; do not add ad hoc blocking at
  the surface or callback layer.
- Preserve disposal and stale-result invariants for every new asynchronous path.
- Route public export changes through the module owner. The root barrel exposes the
  stable component-first facade only; any new concrete export requires an API decision
  and a real consumer before it becomes a compatibility contract.

## Verification And Related Records

Use the focused checks in [the README](../README.md#verification) after source or
contract work. Build output and real-browser alignment require separately authorized
work. The Controller contains current task state, Requests, implementation reports, and
integration-gate evidence; it is deliberately not duplicated here.

## CSS workspace presentation

Visual controls remain private children of this presentation: inline plain-DOM Pickr plus Color.js load with the color editor; local option tiles, scalar ranges and draggable easing report draft strings only. The locked upstream patch removes drag listeners on disposal, binds keyboard handling to the local slider/root focus and retains the current cancellable initialization frame. The adapter owns destruction at editor disposal. No custom-element registry or inspected-page globals are required; the same control works in extension isolated worlds. Row specimens disclose same-root enlarged previews on hover/focus without moving focus, with explicit click/touch pinning and owned dismissal. Editor specimens share all current sibling draft values. Each control registers its pointer/animation/media cleanup with its editor field; field reprojection, side replacement and editor disposal release it deterministically. Local layout/motion demonstrations never animate or measure the subject as a mutation target.

`createBrowserCssWorkspace` receives already collected CSS groups, compact/full copy text, structured declaration/reference facts and optional observed theme choices. `summaryHidden` marks routine values without deleting raw rows. The selected-style toggle and copy project that same observation; they never request another collection. Dense rows provide bounded visual samples, image previews on explicit request and local source/count disclosure. The row editor uses typed scalar/enum/color tools and local composite drafts for box, border, radius and background properties. Motion samples animate tool nodes only and honor reduced motion. Raw expressions remain lossless until explicitly edited; Apply sends only changed longhands through the host's original preview lease. Cancel discards the local draft without resetting earlier effects. Compact retains the target/draft/effects while closing the editor. Hosts supply independent style/theme preview leases and retain all mutation authority. Theme controls offer only supplied choices, with reset and disposal on tab/target/Document changes or close. File images remain bounded session object URLs; compare-restore precedes URL release and concurrent preserved references retain their resource. Unresolved root variables and read-only Runtime targets have no edit action. Page and Browser compose this same presentation with their original providers.

## Supplied-graph exploration

The public `src/exploration.ts` entry delegates to colocated `exploration/browser.ts`, which owns one browser-local exploration lifetime: inventory refresh, effective-parent projection, outline depth, independent technical visibility, focus/breadcrumbs, individual tree expansion and hover. It retains the public factory and existing lifecycle methods; the [native options and returned methods](../src/exploration/adapters.ts) add initial focus, focus notification, explicit reference notification and programmatic focus. [Usage](../README.md#component-exploration) defines depth and recovery semantics.

Effective ancestry walks supplied parents across filtered technical nodes. Missing parents remain roots; cycles are broken for presentation. Geometry never determines membership in the tree, and only finite positive in-viewport supplied rectangles draw. A focused technical node is retained as the local root even when technical visibility is off. Expansion does not change depth or focus, and no operation expands the entire tree automatically.

The host alone owns snapshot acquisition and scope fencing through `onReference`; `onFocus` and read-only hover never initiate reference acquisition. No transport, composer state, storage or application dependency enters the capability. Refresh preserves existing focus and expansion; missing focus emits `undefined` and a visible root-reset notice. Disable retains navigation preferences while clearing observations; disposal releases all listeners, timers and the mutation observer, invalidates pending reads and permanently rejects further enable/focus work.

Ordinary subject mutations retain the last accepted outlines while one inventory read runs; a coalesced trailing refresh bounds work without restarting a debounce on every mutation. Viewport/scope invalidation clears unusable geometry and rejects late results. Keyed boundary labels show only a short tag/component identity. Label hover, focus or touch reveals supplied details and adjacent focus/depth actions; whole subject text is never used as the default page label. Label/action DOM remains stable during ordinary refresh so pointer and keyboard interactions survive page updates.

Cold row creation is part of that same pending read lifetime. When the live row map is
empty, `row-preparation.ts` prepares at most32 new, detached row resources per real
timer task. It replans from the copied result and current navigation between tasks;
it does not read the subject, call a provider, share Runtime proof or publish a partial
tree. Only the complete current resource set transfers to the existing live row map,
followed by the original synchronous row update/order/layout and accepted callback.
The private32-row preparation unit changes no graph, geometry or display limit. One
expensive row or the final commit may still be long; this is no total CPU or timer
latency guarantee. Existing live rows continue the synchronous reconciliation path,
including stable popover/focus/scroll identity.

Selection/technical/viewport epoch changes, disable and disposal abort the outstanding
preparation timer and release all untransferred rows. A detached row is outside the
live row map and cannot pass the original current-action predicate. Host callbacks
can revoke during final reveal; the read fence is checked again before resource
transfer. Errors before transfer dispose detached resources; errors afterward use
the original live-row cleanup. Observation withdrawal at replacement-read start and
full-draw-only acceptance remain unchanged. Native controls still come from the
public UI adapter with their original disabled/busy guards and listeners; row shells
do not clone or bypass those controls.

The focused `test/exploration/row-preparation.test.ts` covers bounded task preparation,
final-unit scheduling, navigation changes, cancellation, failure and reentrant
scheduling withdrawal. The maintained menu lifecycle browser case adds actual33-node
DOM preparation with a business task before full publication, disable/restart and
disposal. Existing selection and observation browser cases retain the current-ID,
late-read and complete-envelope notification boundaries.

`exploration/contracts.ts` owns the supplied DTOs; `exploration/hierarchy.ts` owns pure semantic filtering and effective-parent/ancestor/depth projection. It does not mutate navigation or accept DOM/geometry/capture dependencies. `browser.ts` retains focus, depth, expanded IDs and refresh epochs together in one closure because callbacks, rendering and disposal share that lifetime. Splitting those small fields into a second state owner would add synchronization without a second consumer. Buttons, hover and outline drawing remain together rather than becoming tiny mechanical files. The hierarchy helper remains internal; existing public exports are unchanged.

### Ordinary DOM provider boundary (proposal, not a callable API)

The current component contract represents Runtime identity and source facts; a DOM adapter must not manufacture `ExplorationComponent`, component source, React role or component geometry basis from HTML. The Browser's current DOM capture route already returns `ElementContext` through permitted `readElementContext`; keep that provenance.

If DOM hierarchy browsing is required, the minimum shared presentation input should be neutral `nodes: {id, parentId?, label, semantic, provenance}[]`, `boxes: {nodeId, box}[]`, `truncated`. Let `provenance` be a discriminated union: `{basis: "runtime", componentId, source?}` or `{basis: "dom", tagName}`. IDs are opaque within one supplied inventory/admission lifetime, not CSS selectors or remotely resolvable identities. The provider sets `semantic` using its own rules; the surface must not apply Runtime source-transition heuristics to DOM nodes. Runtime's existing projection adapts into this neutral graph; DOM uses observed element ancestry and element rectangles, excluding tool roots and reporting inaccessible frame/shadow scope as gaps. Presentation labels follow the discriminant (DOM element versus Runtime component).

A neutral surface would keep `focus(nodeId | undefined)`, `onFocus` and explicit `onReference(nodeId)`; the host maps that scoped ID back to its admitted provider and captures the existing `ElementContext | ComponentContext` union. It needs no generic plugin registry, transport, snapshot store or DOM handle in the surface DTO. Extract the existing graph parent/depth algorithm for this second concrete consumer when that work is authorized; this delivery deliberately preserves the component API rather than prematurely publishing a new generic explorer.

### Shared neutral structure adapter

Controller request #27996 realizes the neutral provider seam through public `createBrowserStructureExploration` in `exploration/adapters.ts`. It imports Inspection's `InspectionStructure` as a type, preserving the owning context contract. Component source policy is applied by the existing component adapter; neutral provider inventories are already filtered and never run that policy. Both feed the same internal `ExplorationNode`/inventory, pure `projectNodeHierarchy` and browser surface. There is no second tree UI or capture/state owner.

The public neutral callback IDs are node IDs. DOM provenance and labels remain DOM facts; node datasets avoid component identity claims. Explicit references notify the host, which owns capture, admission and retention. A mismatched provenance inventory fails closed. Provider acquisition depth is a host binding choice and must obey the concrete provider; surface depth is independent. This realizes the earlier ordinary-DOM proposal without introducing another ContextSnapshot contract or generic plugin registry.

### Embedded Inspection composition

The canonical two-panel composition adds only `container?: HTMLElement` to both factories. The existing shared surface mounts its interactive section directly inside that borrowed container and suppresses fixed placement, section Shadow DOM, local close/Escape handling and summary cards. The existing isolated viewport host remains pointer-transparent and draws supplied geometry only. No third interactive panel or duplicated tree is created. Host-owned Inspection handles size, scroll, details and close; Feedback remains independent. Disposal removes only owned nodes/resources and never the container. Floating callers retain their previous behavior.

### Authoritative selection versus browsing focus

The interaction redesign separates host-owned selection from surface-owned browsing root. `selectedId` and `setSelected` synchronize confirmed host state; name clicks emit `onSelect` requests without self-confirming. Only explicit focus actions and breadcrumbs mutate the browsing root. Ancestor expansion reveals a confirmed selection within the current focus while preserving depth and root. Existing inventory refreshes preserve selection identity; missing nodes do not fabricate facts or erase host-retained details. `onLocate` delegates permitted scroll/highlight to the host's original provider; no second picker lease is acquired here. Public native options remain in `exploration/adapters.ts` and the shared lifetime remains in `browser.ts`.

### Supplied HTML detail lifetime

The public `createBrowserHtmlInspectionDetails` factory owns a selected object's useful property list, depth-controlled content structure and exact displayed-result copy. Native declarations are colocated in `html-details/contracts.ts`; `browser.ts` owns the single mount/read/copy/disposal closure and `presentation.ts` owns only its detail-flow layout. It borrows the container's Document and existing public Context formatter/property projection, UI controls, stylesheet lease and transient notice.

The host binds an original `ElementContext`, `readStructure(depth)`, `isCurrent` and `copyText` once per selected ID/provider/Document. The provider owns subtree selection and observation; the block neither traverses the subject DOM nor reinterprets supplied semantic inclusion. Formatting retains all supplied nodes. Default depth3 and bounded1–6 changes create a new read epoch; only the latest current epoch can publish. A read clears the previous displayed result and disables copy until a current result is available. Copy passes that displayed property's values/depth/structure text to the original port without rereading. Late copy feedback is fenced by the same epoch and mount lifetime.

Properties come only from canonical `elementContextProperties`; omitted/default facts and duplicate aliases do not create UI placeholders. Canonical gaps remain structured data, while actual failures and concise truncation remain visible. Terminal idempotent disposal releases only owned nodes/styles/notices and rejects pending completion. Host capture, frozen references, clipboard authority, retention and selection identity stay outside this presentation lifetime.


## Selected and hierarchy presentation

`browser/presentation.ts` owns `INSPECTION_LAYERS`: precise selection paint < structure
preview/disclosure < Page tools. Client and Page consume this contract instead of choosing
independent near-maximum z-index values. Structure sits above pointer-transparent selection
so its active summary remains legible; every Page panel and control stays above both through
its existing host stacking context, including during drag and resize. Custom mounts may
supply an explicit stacking level and retain responsibility for that composition.

Confirmed selection uses the solid blue outline and translucent fill. Transient hover and
browsing focus use an unfilled dashed preview, a pale identity and an explicit “预览” cue;
they cannot publish selected paint. All-depth overview paints quiet strokes and deduplicates
coincident wrapper coverage. Exactly one boundary
identity/disclosure is current: transient tree/boundary hover takes precedence over hierarchy
focus, measured surface-owned selection, or the sole standalone boundary identity. Surface-owned
selection paint uses the supplied inventory independently of overview depth, filtering and the
200-boundary overview limit; transient previews retain that selected outline. Missing or
offscreen selected geometry never falls back to an ancestor outline. Automatic
point/stroke hover suppresses ancestors of a confirmed selected descendant so background
movement cannot overshadow the selected object. Explicit tree/label preview and confirmed
ancestor selection remain available. Point identities outside the current focus are not
promoted into that focus. Stroke hover observes pointer coordinates without acquiring
input control or turning merged fragment interiors into hit targets; tree focus offers the same
summary to keyboard users. Label/source/state/events and focus/depth actions remain available.
Page's `selectedHighlight: "host"` preserves precise native selected roots and suppresses the
exploration's merged selected coverage. Fresh host-highlight exploration also starts with
passive structure strokes off, so an unrelated ancestor union does not compete with the
current target. Tree pointer/keyboard previews remain temporary supplied inventory evidence;
they cannot become pinned current paint. The existing “显示结构轮廓” control explicitly
restores overview strokes at the chosen depth and its names control; turning it off does
not clear host selection. Ordinary refresh and disable/re-enable retain that presentation
preference. Standalone surface-owned selection and the explicitly selected historical
observation mode keep their overview defaults. No geometry provenance, graph membership,
selection, point association, references or leases change.

```text
confirmed selection <- host controller / Client exact roots
hierarchy focus     <- explorer navigation; independent of selection
transient hover     <- exact supplied point / tree / label / painted stroke; no capture
current disclosure  <- hover ?? hierarchy focus ?? surface selection / sole boundary
selection/focus/depth/filter/compact/viewport/disable/dispose -> clear transient hover; invalidate pending point reads and summaries
```

Tool targets and active page drags cannot activate boundary hover. The existing keyed
boundary/row resources and summary revision fence remain the disposal authority; no second
producer, registry, interaction lease or subscription is installed.

### Historical component geometry presentation

`createBrowserComponentObservationExploration` is an explicit additional public
factory sharing the existing tree and browser lifetime. Its neutral
`ComponentGeometryObservation` type describes minimum supplied presentation facts;
it does not duplicate Protocol schemas or import React/transport. The host validates
its canonical envelope before `readObservation` resolves. `observation.ts` adapts the
original graph and candidate boxes with `basis: "runtime-observation"`, keeping the
complete original object, including extra intervals, outcomes and coverage fields.

The surface labels candidate positions and visibly states that current ownership is
unknown, including missing-target counts. Candidate rectangles never supply selected
solid paint or body/stroke fallback current-hit identity. Optional exact point,
summary, selection, locate and reference callbacks remain independent host-owned
current interactions; explicit tree/label preview remains a historical position.
No observation geometry is sent through the original current highlight port.

`getObservation()` and `onObservationChange(value)` expose the same accepted complete
object only after the current read epoch has committed its draw. A replacement read,
refresh invalidation, error, disable or disposal withdraws it with undefined; late
epoch/disposal results cannot notify. Observer exceptions are isolated from surface
acceptance. This is a mount-local notification, not a replay store or subscription
to Runtime identity. The old component and neutral HTML factories keep their original
semantics. Pure metadata and one browser presentation/lifecycle scenario cover this
additional boundary without duplicating the tree UI.
