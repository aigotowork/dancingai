# Two independent Page tools

Implements the final two-panel and independent-retention contracts in the
[canonical design](../../../products/.docs/inspection-feedback-experience/context-workspace.md).

`v2/root.tsx` owns one original controller, session, journal adapter, ShadowRoot and
style lifetime. `v2/workspace.tsx` only coordinates the launcher and independent
Feedback/Inspection visibility. `v2/layouts/two-panel-layout.tsx` owns sizing and
scroll regions. Closing one tool does not dispose the other. Injected floating
panels consume `bindFloatingPanelDrag` from public `@dancingai/ui/dom` on their outer
headers; floating Feedback uses its dedicated **移动评论** control instead of the
composer's sometimes hidden heading. Each retains its viewport position across close/reopen, picking and
foreground switches without remounting content. React layout effects reconcile
position after layout changes, and viewport resize keeps the header reachable.
Header controls keep their normal actions. Subject panels stay embedded in their
parent container and have no drag binding. The original bottom resize edge remains
available on floating panels outside picking mode.

### Shared DancingAI presentation for local / React

`/react` and `/local` keep the genuine Document local owner and now compose the
same presentation components used by the full Page. `local/workspace.ts` owns
acquisition, HTML scope/epoch, Feedback Session, Ideas/composer, persistence,
service journal and enhancement leases. `local/presentation.tsx` subscribes to
that owner's snapshot and supplies its real actions to `TwoPanelLayout`,
`ToolPanel`, `LightweightLauncher`, `StandardLauncher` and `InlineSubject`.
`StandardLauncher` is extracted from the original full Workspace JSX; both hosts
consume it. Existing v2 styles, native compact/standard disclosure and
`useCommentPlacement` remain their single layout/position implementation.
`local/styles.ts` only embeds the host/service containers; it no longer defines
an alternative local panel or text toolbar.

| Public state/action | Presentation and authority |
| --- | --- |
| Fresh mount | The existing compact ring. Explicit expand starts the original HTML picker; `initiallyOpen`/`open()` goes directly to original writing. Saved mode is a display preference, never a grant. |
| HTML picking | The one local picker owns Window capture, hover and cancellation. The panel is hidden according to the same v2 mode rules. A confirmed capture goes through the existing Feedback Session/add/ack guards. |
| Object details | Actual disclosure dynamically loads the existing `HtmlInspectionPanel`, explorer and copy/capture actions. Its optional selection port delegates IDs, picker and locate to the local owner. It installs no competing picker/highlight. HTML compact/expand remains the original ToolPanel control. |
| Cancel / scope withdrawal | Owner advances its epoch and disposes its picker/paint, including acquiring callbacks. No restored data alone repaints. Closing HTML/mode/foreground, URL/Document and terminal disposal keep their owning boundaries; late captures cannot publish. |
| Comment / modes / movement | The same original editor DOM remains docked. Standard and inline disclosure change through original `setPresentation`; title/body/caret, references/resources/session/save authority are not new layout state. Existing move/viewport/close/reopen position lifetimes apply. |
| Service or URL information | Secondary **功能与服务** holds original status, enhancement and recovery controls. Unresolved original effects retain a summary/ring indicator. Disclosure does not connect, save, acknowledge or replay; those remain explicit original actions. |
| Real full enhancement | Obtain `host.editor()`, take its existing presentation lease and pass `editorPresentation()` to full mount. The local shell is hidden; only the nested full shell is interactive. Release restores the same DOM and local mode, not another composer. |

A delegated HTML panel cannot autonomously cancel the owner's pending input on an
unrelated background render; its owner controls that lifetime. The full Page's
no-port HTML path keeps its original native picker. Neither path installs a
Client/producer or manufactures a Runtime scope. Runtime controls require the
actual admitted full host; local-only comments remain useful without it.
`ready` now observes the first shared presentation commit and is independent of
editor restoration, HTTP location and Runtime readiness. Terminal disposal still
belongs to the Document registry's last lease.

The user rejected the former local shell despite its working content chain.
The structural correction now has finite functional acceptance: 15 necessary
cases, Page strict/8 public ESM+DTS/SSR, formal format, external installation and
seven real public UI checkpoints on the original5312 business scene. Both modes,
object/secondary disclosure, one editor/title/caret/bundle, keyboard/pointer
movement,390px Chrome touch simulation, close/original-record return and a new
reference passed. The service continuation observed initial non-persisted
`pageshow` retaining its descriptor, then explicit disconnect/re-location/connect
with the same editor/material. Persisted restoration is covered by the targeted
scope case; a complete real-BFCache navigation matrix is not established.

The [candidate and independent HTTPS record](../../../products/.controller/inspection-integration/evidence/integration/demo/copyable-example.md)
verify same-record explicit save/reply, original material download bytes and public
SDK/CLI readback. The HTTPS frontend was updated; protected5312 and backend assets
were not replaced. The [public recipe](../test/public-local-ui/README.md) describes
those real actions; the [Page Task](../../../products/.controller/inspection-integration/implementation/local-page.md)
is completed for this finite contribution. Original2050/2120 and failed runs stay
recorded. Author16-source content now matches final accepted source after only
fila's recorded mechanical format deltas were persisted; no performance candidate
was merged. Earlier package size figures describe the previous graph and do not
measure this composition.

The online2284 read-only runner remains `stopped`/`cleanPass=false`: an unphased
discovery `ERR_ABORTED` and a navigation-related response-body recorder error have
no retained per-request/time/frame correlation. The latter proves the recorder
could not obtain that body, not that the server returned an empty or invalid one.
No causal attribution, all-network pass or new browser retry follows from the
independent successful functional facts.

### Comment movement and position ownership

The floating Feedback shell keeps a small **移动评论** grip above its scrolling
content in standard and lightweight mode. Drag that control with a primary pointer
or touch. With it focused, use arrow keys for 20px steps or Shift+arrow for 80px.
Editing, object details, cancel/add and submission controls do not start a move.
Other tool panels keep their existing heading gestures; embedded subject panels
remain in their host's layout.

`lightweight/placement.ts` owns comment placement. It borrows the public drag
adapter for pointer capture, displacement and bounds, and the adapter's existing
`position` option for keyboard repositioning. The lightweight CSS supplies a fixed
origin and size limits, rather than a second anchor-position writer. Content and
visual-viewport changes constrain size and keep the move control reachable.

```text
automatic + initial/new pick anchor -> place near target (narrow viewport: lower shelf)
automatic + explicit drag/arrow key -> manual in this presentation
manual + new target/content change -> retain position; clamp only for reachability
manual + close/picker/details hide -> release gesture; retain position with the shell
mode change -> restore that mode's position, or inherit the last manual position
shell disposal -> release binding and mount-local inline positions
```

Neither movement nor mode changes replace the editor, references, selected object
or session. Inline positions are mount-local; no new reload persistence is added.
Standard mode retains its existing validated appearance preference. A resize
clamps current presentation without saving a new preference. The public input
control and original picker/save authority remain independent of this layout.
The five placement cases and finite panel-drag scene passed in2030. The native2050
candidate11/LAN13 results remain accepted, as do the later2120 lifecycle results;
these were not rerun for the local UI correction. The latest shared local UI adds
its own accepted seven checkpoints and independent HTTPS functional journey above.
The original finite native recipe is retained in
[the lightweight consumer](../test/lightweight/README.md#movable-comment-continuation).

### Shared editor and late Runtime controls

`ContextComposerPanel` mounts the public Ideas workspace and keeps its composer
proxy across late Runtime availability changes. The outer `[data-harness-ideas]`
host also carries `[data-harness-page-context]`; its open ShadowRoot contains the
original composer's own host and open ShadowRoot. In this composition the editor
uses **想法正文**, **编辑想法标题** and **想法标题**. A query for the first page-context
host therefore identifies the workspace, rather than the inner editor.

`setQuickActions` forwards the complete current callback set to that original
editor. The **添加组件结构** icon stays mounted and is hidden while its callback is
absent. Runtime arrival exposes and enables the same real button; removal hides
it again. This update preserves both hosts, the editor nodes, current body/title,
caret and draft. It neither mounts another editor nor runs a capture on arrival.
The Page continuity case traverses both roots, uses the real title-edit action,
invokes the enabled Runtime action once and checks node/content continuity after
both callback changes.

`context-workspace/inspection-panel.tsx` owns native picker adaptation and selected
details. Tree names request the original controller inspect selection. Confirmed
componentId is controlled input to `useComponentLayout`; that hook owns its delivery
to Explorer. Each new surface receives the existing selection through the public
factory option before its first read. On picker/hidden transitions the hook disables
first, delivers any changed selection while disabled, then enables only when the
panel can display. Resuming a retained surface also receives the latest selection
before reading. Later actual changes while enabled still call the original Overlay
`setSelected`, including its busy/unknown-ID epoch and refresh guards. Same-value
React renders do not repeat that action, and selection is not a factory recreation
dependency. Close, scope/Document withdrawal and disposal keep their original
lifetimes. This ordering removes redundant initialization work; it does not remove
the cost of a legitimate cold tree render or reuse old geometry. Explorer focus
only changes browsing scope.
First-reply admission assumes the selected ID is already confirmed when the read
starts. A later real summary or picker restoration may invalidate an earlier idle
read and require a bounded successor; initialization ordering never admits its old
ticket or bypasses the busy, dataset, technical, current-scope or late-reply guards.

### Current selection, previews and highlight completion

The controller's confirmed `componentId`, Explorer's selected row, its temporary
row preview, structure boundaries and Client's pinned component highlight have
separate lifetimes. A panel row requests `selectComponent(id, 'inspect')`; the
controller validates the current Runtime summary before publishing that selection.
The Panel presents an active, confirmed selection only in the original current
scope. A later summary for the same ID or an unrelated snapshot publication is
data, not another painting intent. Controller snapshots clone component data;
their object identity is not a refresh signal. A deliberate tree selection or real
picker confirmation (including the same ID) can renew intent after the controller
validates the current summary. Explicit locate uses the original current-root
query, with no promised scrolling. Opening Runtime with an existing selection
can present it initially; reopening readable details after dismissal does not
renew the dismissed intent. A borrowed picker may complete while Runtime stays
closed, preserving the confirmed ID without opening details.

The 2120 correction projects Client's optional native
`acquireComponentPresentation()` through the original Page session. Each new
painting intent acquires its own `{highlightComponent(id), dispose()}` resource.
The resource is bound to that host and session epoch, and Page additionally fences
it against the admitted transport connection. Host/connection scope replacement
and session disposal release resources synchronously before React cleanup. The
resource is terminal after disposal: it cannot commit a late query, erase another
owner's successor (even for the same ID), or restore an older pin. These guarantees
require the matching Client and Overlay implementation; they are not a new RPC,
Runtime permission or component identity source.

Starting a picker, cancelling it by Escape or its button, idle Escape, leaving the
Runtime foreground, hiding/closing/suspending or disposing the Page withdraws its
owned presentation. Idle Escape also reaches the original editor/disclosure; Page
does not consume that key merely to dismiss paint. Acquisition can be cancelled
before `inspect-selecting` is published. Controller disable/release, current scope,
command generations and summary checks remain authoritative. Cancellation restores
the previous readable ID/summary and enabled pick-button focus, but does not acquire
a presentation resource or automatically highlight that restored ID. A selection
read withdrawn during a foreground change cannot become paint on re-entry. A new
deliberate selection or locate may paint again. Ordinary pointerleave only removes
its hover/row preview; it does not dispose the confirmed presentation.

Older hosts that omit this native port retain the original ID-only
`overlay.highlight_component` request. Absence cannot authorize a global clear;
a present port that cannot acquire does not silently fall back to that RPC. Such
hosts cannot claim the 2120 owned-dismissal guarantee. The actual 2021 close, where
the old installation's shared pin survived Page/overview detachment, remains a
historical observation of that legacy path, not an exemption from the new user
requirement. The matched 2120 Page/Client/producer closure is now verified and
deployed on the original 5312, with the Page1970 exploration surface independent.
The [finite acceptance](../../../products/.controller/inspection-integration/evidence/integration/field/highlight-clear-2120.md)
passed Native45, Page23 (20 unrelated skipped), strict types/public builds and
declarations, formal format and 11 real LAN checkpoints. Idle Escape/new pick and
both cancels withdrew old paint; same/new confirmation and ordinary pointerleave
kept their intended behavior. The original editor/body/reference remained intact.
Second-owner/session/deferred races are supported by targeted cases, not claimed
as additional field actors. Author source now includes the accepted behavior and
the four recorded mechanical format deltas without another check/build run.
Viewport updates still use
Client/Overlay current-root queries; Page does not poll or replay inventory boxes.
Input lease release and true connection/session termination retain the separate
Client/Overlay contracts; Page sends no global reset on either path.

A highlight RPC `ok` is command completion, not a receipt that a visible box was
measured or painted. Missing direct roots, rejected geometry or a withdrawn commit
may leave the confirmed object without current paint. Descendant union geometry
and row previews cannot substitute for those roots. Hover departure retracts its
preview; it is not a request to discard the host's current object. Structure
outlines are also distinct from the selected object, and their default expression
belongs to Overlay.
Explicit locate therefore reports **高亮请求已处理；若未见框，请检查组件是否有当前可见范围。**
after the original successful acknowledgement. Errors and withdrawn-scope replies
keep their existing handling; this wording adds no request, timer or paint receipt.

The [5312 field evidence](../../../products/.controller/inspection-integration/evidence/integration/field/lan5312-1950.md)
records an initial ProjectList highlight gap on the actual cached Page/independent
Client combination. Later 1990 query/commit/paint succeeded without an algorithm
change, and [2020/2021](../../../products/.controller/inspection-integration/evidence/integration/field/default-target-2020.md)
accepted the separately delivered default-outline correction. These observations
do not retroactively repair the 1950 gap. The [owning Task](../../../products/.controller/inspection-integration/implementation/local-page.md#5312page生命周期判读与最小判别交接)
retains the actual-byte distinction, Page causality limits and one bounded commit
diagnostic handoff. Neither this contract nor earlier isolated acceptance implies
that 5312 consumed current author source or has been repaired.

The public default entry's `mountInspectionPage` returns the original `controller`;
an already admitted host may call `controller.selectComponent(id, 'inspect')`.
This performs a current Runtime summary read before publishing a selection. An
unknown or removed ID cannot be injected as a confirmed selection. A legitimate
new ID may have a valid current summary while remaining absent from the last
accepted bounded inventory; Overlay then keeps its original refresh/epoch rules.
The lightweight `/react` local mount and `/host` presentation facade do not expose
that full controller. A consumer needing it uses the default full mount with the
actual Client-provided bridge and admitted connection options.
When this full mount coexists with the React local entry, compose it as a public
local enhancement: the user opens that action, it obtains `host.editor()` and
`host.takePresentation()`, and mounts full Page in `host.container`. Return the
local element to Client as its interaction boundary. Suspend full Page before
releasing presentation on activation close; retain both leases and the original
draft until their actual disposal. A separate full mount appended beside a local
launcher does not acquire this presentation ownership and can overlap its controls.

The nested full Page has its own lightweight/standard presentation preference;
entering the local enhancement does not open Runtime's inventory panel. Expanding
the full lightweight ring also starts the native inline picker asynchronously.
To enter standard tools, use the expanded launcher's **切换标准模式** action directly:
it cancels the owned picker, including acquisition, and changes presentation.
Escape is contextual: an established picker consumes it at Window capture; outside
picking it can close the lightweight comment/details/toolbar according to focus.
It is not a prerequisite for switching modes. Wait for standard mode, no active
picker and released public controller control before explicitly opening **Runtime
Inspection**. Hidden panel text and connection readiness do not establish inventory
readiness. A consumer using saved open/compact preferences must account for those
preferences; the finite author runner starts with a new browser context.

The finite public consumer in `test/public-selection/` uses that native mount and
built package exports, real React business components and original wire replies.
Its browser helper imports into the integration runner; it launches nothing.
Cold-open with an existing selection requires a real prior selection followed by
Runtime panel close/reopen, leaving full enhancement presentation active. Close
disposes that exploration surface; reopening explicitly clicks the launcher rather
than assuming close restores focus. Temporary picking retains the same surface,
clears active rows and geometry, then reads again on resume. Once actual picking
is established, Escape on its focused cancel control cancels it; completion returns
focus to the Runtime pick control when that control is enabled. The Panel owns
this return only for its own picker in the same current scope and active/open
panel. Cancellation may temporarily disable the control while its original
summary is restored; focus waits for the enabled React commit and the latest
controller readiness. A close, foreground/scope change, new picker or deliberate
focus move while waiting withdraws the return. Borrowed inline/CSS pickers retain
their callback-owned focus behavior. No delay or inventory refresh is added for
focus, and no pending return may steal a user's new focus.

First-reply initialization applies when selection is already confirmed at read
start. Real cancellation first publishes idle, then Panel restores the prior ID
through a current summary. If inventory starts before that restoration, the real
selection change must invalidate that reply and require a successor. The author
probe records the public controller snapshot at original WebSocket send to
distinguish these orders; it forwards original messages unchanged. It allows one
such causally witnessed cancel transition, and holds possible follow-ups until
the first reply begun with the confirmed ID visibly restores current. This keeps
initialization failure distinct from legitimate epoch invalidation. Choosing a new
target must publish its ID before resuming. The newly mounted target case covers a legitimate
missing ID while busy; pure idle missing-ID behavior remains a separate authored
case. It does not manufacture invalid controller state to reach that branch.
Both fresh and observation modes distinguish the complete bounded inventory from
its semantic projection. Same-source ordinary composition can remain only in the
raw inventory; expansion cannot reveal filtered nodes. Current or explicitly
focused IDs are pinned through the original surface rules. Public host selection
uses a valid raw ID through `selectComponent`, while a tree-driven user action
uses an actually visible projected row. The public helper's busy witness compares
the raw accepted count, so filtered new rows cannot conceal stale acceptance.
After selecting another object, a previously pinned ordinary node can therefore
leave the semantic tree while remaining in the raw inventory. Use the explicit
**显示全部节点** action to browse supplied ordinary nodes; expanding a semantic
ancestor alone does not change that projection or establish a second selection.
The finite public selection consumer has now passed on the isolated focus1835
built exports. Both cancellation and choice returned focus to the enabled pick
control with Document focus and matching activity through the two closed roots.
Cancellation's idle read was withdrawn, its first eligible confirmed-selection
read restored current on the same surface, and real busy/new/removed target and
held-close cases retained the original guards. The independent observation1714
consumer also passed complete-envelope/current/late-withdrawal consumption. The
[Page Task](../../../products/.controller/inspection-integration/implementation/local-page.md)
records exact evidence and separate candidate boundaries. These finite results do
not merge candidate graphs, update online assets or establish complex-page budgets.

The shared Feedback draft remains independent of that controller selection. `provider.ts` implements InspectionProvider with
scope fences and bounded validated RPCs. Default depth is one; explicit full bounded
capture uses depth 2000 against Protocol's maximum 1000 inventory nodes. Summary/source,
state and structure retain separate timestamps and explicit non-atomic provenance.

Inspection saves via the same host-injected `contextRetention` port as Composer.
It can save and copy with no composer instance or shared draft read/write. Saved
results retain original label/page/time despite later focus changes. Explicit
“添加已保存引用到反馈” mounts Composer lazily, awaits its public readiness and uses
`addRetainedCapture`; no second capture/import occurs. Failed/unknown retention stays
in Inspection; no numeric marker is advertised as a service address.

`feedback-panel.tsx` composes the single shared editor, read-only original-draft
recovery and file results/history. The shared editor owns the editable title and one
resource toolbar for HTML structure, page screenshot, optional Runtime structure,
selected context, files and console errors. Uploaded files and pasted images use the
same numeric reference namespace as captured contexts. Explicit submission
freezes PromptContent and attachments, serializes complete references to a JSON
material, and calls public API `submitFeedback` with no observation or live target.
The original file controller retains request IDs, preparation limits and journal;
compact original intent now survives reload. Unknown blocks subsequent submission,
including after remount; the new panel does not expose the old acknowledgement/reset
shortcut for unknown. The old `save` path remains callable and retains its original
preview semantics for existing consumers.

`persistence.ts` uses origin-local Web Locks plus revision CAS and preserves malformed
raw values. Subject drafts use isolated memory. Composer alone owns the five-second
save cadence and best-effort teardown flush. Root has one module-level HMR style
acceptor and live-style registry; disposal removes entries.

## Inspection reading layout

HTML and Runtime use one bounded tree region above one selected-detail scroll
region. The tree stays usable before and after selection; the HTML host explicitly
enables the public explorer on open. Picking temporarily replaces these regions
and preserves the previous task when it ends.

Runtime selection shows one compact component heading, source-copy and local
structure actions, then automatically read state. Overview and Source are not
separate tabs. Screenshot actions, optional checks and retained results follow in
the same detail scroll; there is no independent tiny checks or state viewport.
Runtime opens the **资料** task by default. **检查** and **操作** mount their own
content only after the user visits them, within this same selected-detail region.
Captured thumbnails belong to the labelled **已采集截图** region independently of
which task has been visited; checking their placement does not require opening checks.
HTML only renders its supplied DOM facts and has no unsupported state/source tabs.

An explicit capture reveals labelled selected-object, parent and visible-page
thumbnails immediately. Each opens the original captured image in the shared
Dialog and offers image copy/download. Preview never recaptures or saves; closing
returns focus to its thumbnail. Missing captures stay visible as actual gaps.

HTML and Runtime consume the same provider-backed action block. A frozen capture
supplies text, structure, previews, local Feedback insertion and explicit service
retention; only an explicit new screenshot/capture refreshes it. Unknown effects
retain their original identity instead of silently dispatching again. HTML omits
unsupported Runtime source/state controls. Successful copying uses a two-second
shared notice; errors and manual-copy recovery remain readable.

DOM facts include computed role/name/description from `dom-accessibility-api`,
bounded explicit ARIA properties, hidden and focusable facts. The same snapshot is
shown, copied and retained. These are computed DOM semantics, not native browser
AX observations. Picking itself selects the actual element; tree filtering only
changes the semantic/technical browsing projection.

`Alt+Shift+C` starts picking only in the current foreground Inspection, excluding
editable input, IME and repeated keys; Escape cancels. Shared UI presentation
markers on existing outer hosts arbitrate the visible panel across closed roots,
without granting Runtime or storage access. Tool-status and row-action popovers
share native top-layer placement with viewport flipping and scoped disposal.

## Verification, 2026-10-30

- Page `tsc --noEmit` passed. Five focused Vitest suites passed 48 tests:
  context-workspace 10, experience 7, file-feedback 14, context 13, mount 4.
- Actual Chrome two-panel A/B, independent close/reopen and preserved prose passed.
  Source fixture evidence: `../.local/two-panel-evidence/`.
- Actual Chrome + disposable workspace `submitFeedback` accepted frozen prose and
  JSON references without an observation; response was saved. Evidence:
  `../.local/two-panel-submit/`. Runner: `test/two-panel-browser.mjs`,
  `PAGE_TWO_PANEL_SUBMIT=true` only against an explicit disposable fixture URL.
- Live 5440 CSS marker update/restoration changed both live tool roots with no main
  frame navigation and preserved A/B prose. Workspace TSX marker Fast Refresh and
  restoration also preserved prose with no navigation. Evidence:
  `../.local/two-panel-hmr/`; runner flag `PAGE_TWO_PANEL_HMR=true`.
- Live 5440 independent Inspection-first save/copy/add: no observer Composer or draft
  mutation before explicit add; exactly one context import even after two copies and
  retained-reference handoff. Closing the page still allowed HTTP summary/structure
  reads. Evidence: `../.local/inspection-retention/`; runner:
  `test/inspection-retention-browser.mjs`. Screenshots were inspected.

Earlier smoke failures came from an adopted old workspace, then the host's duplicated
observer-session rendezvous module, and one HMR probe counting disposed roots. The
host owner fixed initialization; the probe now checks connected roots. No examples
build, capability package edits or installed-profile changes were made here.

## Limits

No cross-origin shared draft or network-recording claim. Web Locks are required for
persistent draft writes; browser teardown cannot guarantee asynchronous flush.
Unknown file submission retains its journal and read-only original-directory recovery;
starting another submission after verifying an unknown outcome currently requires an
explicit recovery workflow outside this new composer mount. Image attachments are
in-memory per panel and are not promised to survive refresh. Floating panels retain
independent positions only for the current mount; positions and sizes are not saved
across reload. The original invisible bottom ns-resize edge and ArrowUp/ArrowDown
height adjustment remain separate from header dragging. Historical v2 browser
fixtures use obsolete mixed-workspace selectors; use the maintained runners for the
new composition. Formal built-output adoption remains controller-owned.

Final targeted checks: `test/inspection-retention.test.tsx` passes 3 cases for
partial/unknown native steps, transport rejection, clipboard denial with selectable
original URL, changed live focus retaining original saved identity, no Composer and
no automatic retry. Existing `panel-layout.test.tsx` passes 2 pointer/lifetime cases.
The actual 5440 retention runner now also verifies Feedback's transparent bottom edge:
ArrowUp reduces height by 40px, real pointer drag reduces another 60px, cursor is
ns-resize, and read-after-close/one-import guarantees still pass. Updated report and
screenshot are in `.local/inspection-retention/`.

`node apps/inspection-page/test/panel-drag-browser.mjs` bundles only the source Page
frames with the prepared public UI dependency and the existing React runtime. Real
Chrome pointer checks pass for independent movement, actual header close/reopen,
compact picking, narrow foreground switches, full-header reachability, unchanged
draft/selection DOM and embedded subject exclusion. This isolated frame check does
not establish the built extension's launcher or Runtime connection behavior.

## Single top-Document Feedback owner

`src/feedback-session/adapter.ts` consumes public `/session` and `/session/browser`.
Ordinary Page root installs only the MAIN bridge; it does not connect/claim or mount a
Composer on readiness. The first explicit show/add operation connects and claims the
sticky owner, or routes to the existing owner. Only the winning handler lazy-mounts the
actual Composer. Unknown outcomes retain their request ID and block additional adds
until querying the original outcome; no fallback editor or automatic new-ID retry.
Known replies are acknowledged through the public session ledger.

Only successful retained captures cross the shared port. Without a retention service,
local `addCapture` remains available only after confirming this Page is the actual
owner. Other-owner handoff refuses instead of manufacturing a saved receipt.
Closing Feedback does not release ownership or migrate storage. Existing legacy
site scratch is displayed read-only and no longer receives automatic write-back;
new origin draft storage is read/written only by an actual Page-owned Composer.

Inspectable subjects use a private pure coordinator per instance and memory draft,
never install or connect a window bridge. Cooperating child Documents use their own
`isolated:frame:*` pure coordinator; they never claim the top Document owner. The
single-owner cross-host promise applies to the top Document tools namespace.

Scoped session adaptation checks: typecheck passed; 19 tests across feedback-session,
experience and mount passed. Tests use the actual pure coordinator for both ownership
orders, subject and child isolation, duplicate IDs/outcome/ack, no-claim-before-intent,
no fallback on failed connection, and actual child-root mounting. Existing actual 5440
Inspection save/copy/add/resize runner also passed with the new public MessagePort
adapter. The controller's cross-host runner owns actual extension isolated-world and
formal built-output two-order acceptance.

Single-owner HMR acceptance (`.local/session-hmr-fixed/report.json` and
`two-panels.png`) verifies styles and Workspace TSX edits preserve the actual
top-Document owner ID, body and one composer, plus close/reopen/edit afterwards.
The isolated subject A/B draft also survives; zero main-frame navigations and page
errors. Both temporary markers were restored. The initial failure is retained in
`.local/session-hmr/failure.json`: a second styles importer, `frames/view.tsx`,
invalidated Fast Refresh and propagated to observer replacement. Both style
consumers now accept updates into their live shadow styles without replacing roots.
Root/adapter replacement remains outside this preservation promise and may require
a full reload.

## Interaction redesign

See the canonical [interaction task](../../../products/.controller/context-workspace/interaction-task.md)
for current acceptance and limitations. Inspection restores the original Client picker
lease, Window-capture Esc and previous-selection recovery, keeps the embedded Explorer
instance while temporarily hidden, and offers overview/state/source details. Feedback
attachments are portaled into the public borrowed footer before submit. Destination
and history remain disclosed secondary controls. Narrow view selects a foreground
through the launcher without disposing either task.

`test/interaction-browser.mjs` drives actual observer pointer input on the inspectable
subject; `PAGE_INTERACTION_HMR=true` additionally probes CSS/Workspace updates with
finally-restored markers. Latest evidence `.local/interaction-final-hmr/` proves
selected/source/tree identity, Esc, attachment order,600px switching and owner/body
HMR preservation. It does not prove automatic target-unmount presentation or
unavailable-connection transitions. Native locate highlights only; offscreen scrolling
requires a public capability not currently supplied.

The tool presentation consumes `@dancingai/ui` React Button, IconButton, Tabs,
Disclosure (`plain`), Badge, Empty, Input and Textarea inside the existing Surface
and installed shared styles. Lucide supplies launcher and action icons. The
two-panel layout owns geometry and token surfaces, not generic button/tab skins;
historical generic control styles are restricted to the legacy shell/frame panel.
Feedback uses content height, while Inspection has separate tree/detail scrolling.
The shared reference-image editor consumes the public `/dom` Surface, Button and
plain Disclosure with a released stylesheet lease; image decoding and draft
ownership are unchanged.

`PAGE_INTERACTION_VISUAL=true` adds two real Runtime references, checks the
borrowed attachment editor with a real image upload, and records desktop,
expanded-attachment and narrow screenshots. It checks computed plain-disclosure
styles and actual shared attachment controls, so stale prepared UI output fails
instead of silently producing misleading visual evidence. Functional assertions
do not constitute visual acceptance; the composed screenshots require review.

The attachment adapter retains one public editor while its own image changes echo
through React. External draft resets and disabled changes use its existing methods;
they do not remount the editor. This prevents revoking just-created preview URLs
before the browser loads them. The interaction runner records failed resource URLs
and console locations, verifies thumbnail decoding, and rejects failed blob requests.
Resource follow-up evidence `.local/visual-resource-fixed/report.json` has no failed
requests; the remaining console404 is the lab's `/favicon.ico`.

`test/attachments.test.tsx` exercises the actual public editor through the React
adapter: echoed uploads, hide/reopen, external replacement/reset, removal, disabled
controls and complete URL release on disposal. Actual Chrome evidence in
`.local/visual-attachment-lifecycle/` also confirms close/reopen retains the same
decoded preview URL and prose, with no failed blob requests.

Page supplies the public Explorer `overlayZIndex` below its own tool-panel layer,
so inventory outlines cannot paint over Feedback controls. The interaction runner
uses actual viewport screenshots, verifies selected-row clipping bounds after a
real resize refresh replaces the tree, and asserts unchanged bounds across capture.
Final built-observer evidence is in the interaction task's
`evidence/interaction/visual-formal-page-final/`; historical full-page captures are
retained separately and are not the final viewport acceptance basis.

## Storage-neutral Feedback service

Mount and experience options accept `feedbackService: PageServiceFeedbackOptions`
from the Page public entry. The host supplies an authenticated `FeedbackClient`
from `@dancingai/api/feedback`, `isCurrent()` and `subscribe(listener)` for its
connection/Document lifetime, and optional `onOpenFeedback({serverId, spaceId,
feedbackId})`. Page consumes the client's admitted discovery; a single space is
implicit, while multiple spaces require an explicit selection. No filesystem root,
path or backend mode enters this option.

Page consumes `createFeedbackServiceAdapter` from the shared composer public entry.
It prepares the exact native request, journals it before dispatch, submits once,
and recovers solely through lookup of the original request. Saved identity is the
server/space/feedback tuple. Refusal with no effects can be acknowledged explicitly;
unknown/not-found never authorizes retry. The composer recovery callback correlates
its frozen original content with the host journal before lookup, preserves newer
prose and uses the shared terminal recovery port to unlock editing. A remounted
unresolved attempt offers recovery without a new submit action.

Endpoint-bound draft CAS namespaces use the unambiguous JSON tuple
`[endpoint,serverId,spaceId,actorId]`. The original endpoint-unbound tuple
`[serverId,spaceId,actorId]` remains readable for in-process/legacy consumers;
the original global/file draft key is untouched. An endpoint-bound attempt cannot
silently migrate an unbound legacy journal.
Switching calls the shared `flush()` and keeps the current mount on conflict or
failure. The previous destination is preserved, and opening another destination
loads its own draft without copying text or references. The unbound local draft
remains separately accessible from the space selector. Subject drafts and attempts
use an isolated in-memory map, including when switching spaces. Attempt journals
use the same tuple in tab session storage, retain the exact native input and frozen
composer content, and preserve malformed storage without overwriting it.

The file-native workflow remains available when explicitly mounted with
`fileFeedback` and without `feedbackService`; its roots, journal and original draft
are not relabeled or migrated. The ordinary service editor does not expose a
compatibility switch. Saved outcomes offer compact feedback copy/open actions;
original IDs and duplicate submitted text stay in collapsed request details. Runtime Inspection, picker admission, context
retention and the Document-local shared composer owner remain independent.

Checks: `test/service-feedback.test.ts` covers pre-dispatch journaling, remount,
lookup-only unknown recovery, correlation mismatch, malformed storage, late scope
loss and subject isolation. `test/service-feedback-view.test.tsx` uses the actual
shared composer to verify unbound/A/B draft switching and terminal recovery without
replay or overwriting newer prose. Existing context-workspace tests cover per-tuple
CAS isolation. API/backend and native Chrome integration remain controller-owned.

Limits: user image attachments before submission are retained in host memory across
close/space/compatibility switches, not persisted across a full reload. Once
submitted their exact bytes remain in the attempt journal. Changing an entire
mounted connection requires the host to dispose/reconnect explicitly. The API's
HTTPS client support does not establish remote Runtime WebSocket authorization.

Actual dual-backend evidence: `.local/service-feedback-roundtrip/` covers files and
SQLite with real pointer capture, two retained markers, prose/image UI submission,
independent public Feedback/Context/attachment readback and exact image bytes.
SQLite additionally drops a response after a real commit, recovers through the
visible original-request lookup action, and asserts exactly one create request.
Final compact editor screenshots use adopted981c1ccf in
`.local/service-feedback-final/files/`; this presentation follow-up does not repeat
the unchanged SQLite recovery scenario. No remote Runtime authorization claim or
installed-profile change follows from these isolated local tests.

## Local / React service composition

### Public dependency preparation

The complete Page package must resolve its static exports and literal delayed
modules. Supply matching original Feedback UI and API artifacts, manifests and
declarations rather than selecting only files reached by the first rendered
screen. Feedback uses `/context-composer/local`, `/context-composer`, `/ideas`,
`/session` and `/session/browser`; the corresponding API browser exports are
`/context/links`, `/service`, `/feedback` and `/local-feedback`. The formatter's
link leaf stays pure. Local service discovery remains a separate branch, explicit
Feedback connection remains an action, and file calls require the existing
host-owned grant. Publishing the complete API artifact does not start its hosted
composition or make its Node entry a browser dependency. See the [Page dependency
contract](../README.md) for the entry and side-effect boundaries.

`src/local` and `src/react` own a real HTML/IdeasWorkspace lifetime, without a Runtime
bridge or socket. Their optional `service` configuration is declared in
`src/service-feedback/local/contracts.ts`. Omitted configuration starts one bounded
same-origin location branch after local shell creation; `false` avoids that module
and network branch. Location is separate from explicit connection and saving.

`service-feedback/local` consumes the public `@dancingai/api/service` locator and layout.
Only connection dynamically loads `openFeedbackClient` and the original journal
controller. Admitted spaces come from v3 discovery. The selected destination borrows
the existing local composer, flushes the local idea before preparing its native
service request, and rechecks identity/grant before dispatch. It does not move or
replace local ideas with destination-specific drafts. The previously documented
`feedbackService` host option remains available for full Page consumers.

The original controller validates input before journaling; malformed/unbound records
are preserved and block dispatch. Endpoint/server/space/actor scope, a disconnected
HTTP lifetime, original unknown lookup and terminal acknowledgement stay independent
from Runtime. Reconnect checks admitted spaces for retained journals first. URL
withdrawal and host logout disconnect the actual HTTP work; neither replays a save.

After a settled/acknowledged destination changes endpoint, server, profile or host
actor, the Page releases that destination's submission adapter and clears its space
selection. A new admitted space must be selected explicitly. A missing grant in the
same identity still withdraws access. Pending, unknown, blocked and unacknowledged
requests keep their original destination/actor fences; switching never clears their
journal. Origin-local ideas remain the original local collection, rather than being
copied into each service's drafts.

`src/host` is the Vite adapter with a real dynamic import of `src/runtime.ts`. The
root entry reexports the full named API and therefore remains a full static graph.
The adapter claims the local editor first, suspends only presentation/read/picking
on close and preserves the original full mount until terminal host disposal.

Existing accepted results and versions are recorded in the
[Page Task](../../../products/.controller/inspection-integration/implementation/local-page.md).
Integration has run the two added picker URL/pagehide cases in
`test/local-entry.test.tsx`, all six affected service cases in
`test/local-service.test.ts`, and the matching Page build. Those cases passed;
their JSDOM/controlled HTTP scope does not establish an actual browser Document
replacement or host session revocation. Integration owns further execution and
actual browser/service/resource evidence.

### Explicit optional Runtime inventory observation

The Runtime toolbar's **组件位置模式** is a controlled, scope-local choice. It defaults
to **当前位置** and does not change any mount/React option. **本轮位置观察** is enabled
only by the exact `COMPONENT_INVENTORY_OBSERVATION_CAPABILITY` from Protocol. Losing
that capability in the chosen observation mode makes it unavailable; the Page does
not silently switch methods. A new scope starts at the original fresh mode.

`inventory-observation/reader.ts` creates one observationId per explicit read, calls
`RPC_METHODS.getComponentInventoryObservation` and validates the entire result with
`isInventoryGeometryObservationV1(result, params)`. It fences the original scope,
Document, URL, capability and local lifetime before/after awaiting and after guard
validation. The complete canonical envelope goes to Overlay's distinct
`createBrowserComponentObservationExploration({readObservation, ...})` public port.
It is never projected into the legacy `readInventory` port or retained as current
highlight/cache input. The two factories share the original Overlay-owned tree,
navigation and presentation rather than a copied Page implementation.

The compact mode control states that these are candidate positions whose current
ownership is unknown. Page's `inventory-observation/details.tsx` consumes only the
surface's public `onObservationChange` accepted-envelope notification, including
withdrawal on refresh, failure, disable or disposal. It shows the actual page-clock start,
monotonic duration, sealed-unit association-before-geometry intervals and root-group
counts, target outcomes and coverage in one local disclosure. A unit may contain
multiple roots; its interval does not claim a common instant or per-root timing.
Unsupported, stale, unmeasurable, unobserved, discarded or truncated
results remain gaps; an absent box does not prove unmount. Exact fields and bounds
remain owned by Protocol, and neutral rendering by Overlay; the
[selected design](../../../products/.docs/inspection-integration/inventory-geometry.md)
explains their temporal meaning.

Selection still calls the original `controller.selectComponent(id, 'inspect')`;
locating/current highlight still calls `overlay.highlight_component`. Current point
hits, summaries, Hook/details, reference acquisition and screenshots keep their
original methods and guards. New candidate boxes are not current hit targets or
effect/capture grants. The original provider's frozen structure reads remain fresh.

```text
fresh + explicit observation [exact capability] -> observation/loading
loading + full correlated envelope [current scope] -> observation/ready (coverage may be partial)
loading + denied/unknown/invalid result -> observation/error; no other entry is called
chosen mode + close/pick -> clear presentation; reject obsolete publication
chosen mode + new scope -> retire old surface; fresh default for the new scope
observation + explicit fresh -> dispose observation surface; call the original entry
```

The Page owns one active surface per mode/scope. Mode replacement disposes the old
surface and re-applies the existing enabled/compact/confirmed-selection state to
the new one. The same hook-owned selection-before-enable rule applies to both
factories; the optional observation reader, complete envelope, accepted notification
and current action paths remain independent from that initialization ordering.
Local AbortSignal checks only fence Page publication: `PageInspectionTransport`
currently has no per-request signal parameter. The Page does not pretend that a
mode change aborted remote work; original connection/session/request cancellation
and budgets remain authoritative. No request cancellation or fallback transport is
invented here.

Author cases in `test/portable/inventory-observation.test.tsx` cover exact version
admission, unique request correlation, complete partial-envelope retention, legacy/
malformed/permission/unknown failure without fallback, late replies after withdrawal,
the actual optional mode control and original current selection/locating callbacks.
Only integration may run them. New observation capability publication requires the
provider, Client, dispatch, canonical validation and real consumer to be ready
together; these source changes alone establish neither runtime availability nor a
performance improvement.

### Public continuation for the remaining integration paths

These retain the public recipes for S1/C3–C4, S2/C2 and S3/C3–C5. Actual HMR, URL
and Document withdrawal, full-bundle recovery, HTML screenshot demand and Runtime
continuation have passed; do not rerun them. Same-Page instance selection, idle
actor change and committed-response recovery have also passed. The focused final
withdrawal/unknown UI continuation below passed as well (#1312); these original
recipes are retained for their contracts, not as a rerun queue. Keep the actual package
versions, original failures and existing 20-second browser guard. No private product
state, replacement Runtime or injected capture provider is needed.

**Export and HMR.** The inline composer places secondary actions inside the native
disclosure named **更多：资料、复制与提交**. **下载上下文 JSON** is an icon button's
accessible name. `details.more-actions` is not this composer's disclosure. Both
source and the consumed integration.3 chunk `chunk-JJXAQUOR.js` use
`composer-more`; class names are not the consumer contract. Opening by the actual
summary name follows the same user action in either layout:

```js
// owned is the integration runner's existing DOM locator across observed ShadowRoots.
async function downloadBundle(output) {
  const more = owned('summary[aria-label="更多：资料、复制与提交"]');
  if (await more.count() && !await more.evaluate(node => node.parentElement.open)) {
    await more.click();
  }
  const action = owned('button[aria-label="下载上下文 JSON"]');
  await action.waitFor({state: 'visible'});
  assert.equal(await action.isEnabled(), true);
  const [download] = await Promise.all([page.waitForEvent('download'), action.click()]);
  await download.saveAs(output);
  return JSON.parse(await readFile(output, 'utf8'));
}
```

The original handler synchronously serializes the current in-memory content to a
`harness.context-bundle` version 1 Blob, clicks an owned download anchor, then
releases its object URL after one second or terminal disposal. Export does not
recapture, persist, upload or acknowledge a Feedback request. Its JSON retains the
body, local marker IDs, original snapshot/structure/visual bytes and resources.
Wait for the actual download and file contents before disposing the owner. The
original HMR case should then keep all its existing assertions: real App source
edit and update frame, no full reload, same Document/host/editor, business state,
unchanged entire exported bundle and subsequent business interaction.

The two original failures recorded button existence/enabled state, not disclosure
state, visibility or a fulfilled click. Because their missing disclosure lookup
skips opening it, `Promise.all` can report download timeout while the click still
waits for actionability. That establishes a consumer assembly error; it does not
establish that a handler ran or that a real browser download now passes. If the
correct visible action still fails, retain its visibility, enabled state, click
completion, console/page errors and native download outcome as separate facts.

**URL and Document withdrawal.** The local provider samples actual DOM synchronously
and yields once before checking its exact URL/Document. After the original public
`mount.pick()` or **选择 HTML 元素** reaches **取消选择**, a deterministic URL boundary
uses the real business Element and history operation in one browser task:

```js
await page.evaluate(({targetSelector, nextUrl}) => {
  const target = document.querySelector(targetSelector);
  if (!target) throw new Error('The original business target is missing');
  target.click();                  // Actual picker starts native HTML capture.
  history.pushState({}, '', nextUrl); // Revoke before that capture resumes.
}, {targetSelector, nextUrl});
```

Do not await a separate browser click before navigating; that lets the provider's
microtasks finish. First freeze and export one valid old-URL capture. The in-flight
capture must add neither a marker nor material; the old bundle stays unchanged.
Then pick a current target and verify its new URL alongside the original frozen
reference. The new native author cases exercise this ordering through the real
picker/provider/session, and non-persisted `pagehide` followed by a new lease. Their
JSDOM event binding does not establish an actual browser Document replacement.

For an actual Document replacement, use main-frame navigation while a real HTTP
operation is held at the host boundary described below. Preserve the old request's
cancellation observation outside its disappearing realm, record the new Document
identity, then use the normal new public mount and visible editor/export. A
same-origin navigation retains the origin-local ideas
and tab's service journals; the old live HTML IDs do not transfer. Other origins
have separate browser storage. A non-persisted `pagehide` ends the Page owner;
BFCache suspends it and still withdraws live acquisitions/HTTP. Do not label a
synthetic `pagehide` or lease remount as actual navigation acceptance.

The initial `pageshow` is not a scope change: the local owner keeps the HTML provider
created during mount, so it cannot abort the first service locator before a descriptor
is published. A persisted BFCache return is different. `pagehide` synchronously
suspends the local workspace and calls `disconnectService()`; service withdrawal
aborts the connection controller supplied to `openFeedbackClient`, and persisted
`pageshow` rebuilds the HTML provider while retaining the Document owner and drafts.
The service remains withdrawn by design. The public recovery is **重新定位服务** and
then **连接反馈服务**, with the normal endpoint/actor/space/unknown guards. It does
not replay a mutation or silently reacquire credentials. A non-persisted event also ends the owner. After that realm ends,
no asynchronous settle callback is required to run: the original request/content
was journaled **before** dispatch. An attempt without a terminal result remains
unknown on reconnection, including an attempt whose result field is still absent.
It is recovered by the original endpoint/server/actor/space/request identity.

The original document-1014 run used console delivery from an old-realm fetch
listener as its only create-signal witness. Neither that witness nor its pagehide
console event arrived. This observation cannot distinguish a missed callback from
lost delivery during teardown. It does not prove the Page failed to abort. The
host's `res.close` observation also lacked a release timestamp/phase, so its final
`clientClosed` flag cannot establish a pre-release disconnect or a JavaScript
AbortSignal transition. Node `req.close` alone is normal after a fully read request.

For a necessary continuation, replace that console-only witness with a synchronous
observer record in the **isolated consumer's own** sessionStorage key. This observes
the existing Request and lifecycle; it never calls abort/disconnect itself, changes
the response, or touches the product's persisted keys. Install it with the existing
ShadowRoot observer before application scripts. Pass a fresh per-run
`observationKey` and the exact owned `createUrl` from the runner; keep that key across
the two same-origin Documents instead of resetting it in each init script:

```js
await context.addInitScript(({observationKey, createUrl}) => {
  const token = crypto.randomUUID();
  window.documentObservationToken = token;
  const record = fact => {
    const rows = JSON.parse(sessionStorage.getItem(observationKey) ?? '[]');
    rows.push({documentToken: token, href: location.href,
      at: performance.timeOrigin + performance.now(), ...fact});
    sessionStorage.setItem(observationKey, JSON.stringify(rows));
  };
  window.addEventListener('pagehide', event =>
    record({kind: 'pagehide', persisted: event.persisted}));
  const originalFetch = window.fetch;
  window.fetch = function(input, init) {
    const request = input instanceof Request ? input : undefined;
    const url = request?.url ?? String(input);
    const method = request?.method ?? init?.method ?? 'GET';
    const signal = request?.signal ?? init?.signal;
    if (url === createUrl && method === 'POST' && signal) {
      record({kind: 'create-start', aborted: signal.aborted});
      signal.addEventListener('abort', () =>
        record({kind: 'create-signal-aborted', aborted: signal.aborted}), {once: true});
    }
    return originalFetch.call(this, input, init);
  };
}, {observationKey, createUrl});
// In the new Document, read this observer-owned key before any further action.
const observations = await page.evaluate(key =>
  JSON.parse(sessionStorage.getItem(key) ?? '[]'), observationKey);
```

Require one old-token create-start and a matching abort entry after navigation,
before releasing the held response and before the existing 15-second API deadline;
retain the observed pagehide/persisted fact and ordering. A deadline-only abort is
not evidence that navigation withdrew the request. Missing observer records or a
storage error remain an explicit observation failure. Do not replace the original
20-second guard, add beforeunload/unload handlers, pre-cancel with a public handle,
or synthesize pagehide in the actual navigation case.

The host can independently record `res.close` while its held response is still
unreleased and `writableFinished === false`, as well as release time/reason and
`req.aborted` for an interrupted upload. A pre-release response close is transport
termination evidence; it does **not** identify which browser signal caused it or
reverse a completed commit. Retain both observations instead of using socket close
as a replacement for the missing signal assertion. Capture the restored whole
bundle and original-request recovery outcomes even if that assertion fails, then
report each required result separately. Do not turn an unresolved witness into a
pass or let it hide unobserved downstream behavior.

The actual `page-document-observer-1232` continuation completed this recipe: its old
Request signal abort was recorded before held release/deadline, the real new
Document restored the entire bundle and recovered/acknowledged the original saved
request with one create, then captured a new target without changing the old
reference. This finite path is accepted. Retain the earlier console-only failure
as an observation limitation, not an outstanding Document gap.

**Actual Runtime facts and screenshot demand.** Reuse the authenticated Vite766/960
producer and public `/host`; click **完整检查**. Select the business component
containing the exercised `useState`, rather than accepting an App tree row as its
state. The native Runtime detail/source controls consume `get_component_summary`,
`get_component_state` and `get_component_exploration` for the selected identity.
Record matching component/session, source location and its actual meaning (often
JSX use site), returned Hook envelope or explicit unsupported reason, timestamps,
coverage and business updates. Missing state is not an invented Hook value.

For the Page's independent screenshot branch, open its full HTML inspector, select
the real business Element, then activate **读取截图** in **HTML 元素详情**. This uses
`createPageHtmlProvider` → its `captureVisual` → the dynamic Page screenshot provider
and DOM renderer. Record module requests before full open, after HTML selection,
and after that action; read/download the actual labelled image bytes in
**已采集截图**, check dimensions and a known business pixel. A screenshot taken by
Playwright, or direct consumer import/call of the provider, does not prove this
loading path. Runtime screenshots instead require the original admitted Runtime
preview capability; absent host support stays an explicit gap. Keep that separate
from this HTML branch and from S6 performance.

Close the full tool through its native close control: the `/host` activation
releases presentation and calls `suspend()`, retaining its full mount for reopening.
Exercise the business button again and reopen to check the retained original draft.
Withdraw only Feedback with public `disconnectService()` or **断开反馈服务** while
the Runtime remains admitted: existing/current Runtime reads and business action
must still work. Terminal Runtime/Client withdrawal is a different boundary and
must retain its original stale/unknown rules.

**Same Page, instances, credentials and actual in-flight withdrawal.** Use one
stable automatic service configuration, with the host's actual locator/metadata
listing the two existing instances. Retain the same `LocalInspectionPageMount`,
host and editor; choose **反馈服务地址**, **连接反馈服务**, then **反馈空间** explicitly.
After saving A, resolve and **确认结果并继续** its request before **重新定位服务**
and selecting B. B requires a fresh space; use distinct space names to expose stale
selection. Compare full endpoint/server/space/actor identities and native readback,
not just a repeated relative feedback ID. The original local idea remains local;
service-specific journals and authorization do not move with it.

For session changes use the application's real login/logout operation with the
public pattern in [`HostSessionInspection`](../examples/local-react.tsx): withdraw
the old HTTP lifetime before logout/change, then explicitly re-locate/connect after
successful login. Keep cookies/headers in the real host; do not mutate the already
snapshotted headers configuration. New idle identity requires a new space. An
unknown request pins the old actor and must not be looked up as the new actor or
cleared to permit a new save. Re-authenticate as the original owner to recover it.
Changing explicit headers/resources requires releasing **all** Document leases and
finishing cleanup before mounting a new stable configuration; changing a React
prop while the Vite lease remains alive cannot replace that owner's resources.

The existing `InspectionFeedbackServiceOptions.fetch` can observe original Requests
and their abort signals while forwarding unchanged to real `window.fetch`. The
host separately owns real session invalidation. Two boundaries must stay distinct:

- Holding a create **before** delegation to the real binding, then calling the
  public disconnect and real host login, cancels its transport. The binding reads
  and validates the body before entering authentication/provider execution. A
  cancelled IncomingMessage delegated afterward may fail there with 400
  `invalid-request`; its attempted response on a closed socket is not a browser
  authentication result. The host's session observation at delegation is not an
  authentication-callback witness. The actual instances1232 fifth request closed
  while held, then recorded this 400. It does not prove business authorization ran.
- Holding delivery of a **real committed response**, then withdrawing the caller,
  preserves a committed effect whose receipt is unknown to that caller. The actual
  fourth request already passed Alice incompatibility and original Bob lookup/ack,
  with no replay. Cancellation does not undo that commit.

Neither boundary requires a canned 401 or fake saved response. A valid parsed
request reaching service authentication is a separate API admission case; do not
change parsing order, reconstruct an aborted body or suppress client cancellation
to turn this Page withdrawal case into one. Independent original-owner not-found
readback does not establish a terminal noncommit result or permit replay/ack.

**Focused remaining consumer case.** The original instances1232 context and host
were cleaned up. Its fourth and fifth requests remain read-only; the earlier run
cannot retroactively gain final object-equality witnesses. Reuse the integration.4
public assets and real B/session configuration in one fresh isolated scenario with
one local draft, explicit original Bob login/space, and one new create. Skip the
accepted A/B saves, idle actor change and committed-response stages.

Before saving, retain the public mount and actual host/editor nodes for final
identity comparison. Arm the existing bounded host gate and register the exact
create observation **before** clicking. Fix request identity from that Request,
rather than reading a request-list tail at host arrival:

```js
const createUrl = new URL(createServiceLayout(endpoint).feedbackPath + 'create', endpoint).href;
const gate = arm('before-admission'); // Existing isolated host gate, not a product factory.
const [request] = await Promise.all([
  page.waitForRequest(value => value.method() === 'POST' && value.url() === createUrl),
  service().getByRole('button', {name: '保存到反馈服务', exact: true}).click(),
]);
await waitGate(gate);
const original = request.postDataJSON();
```

The host can observe arrival before Playwright delivers its request event; that
race made `result.revokedOriginal` misidentify the fourth request as the fifth.
The preserved final request bodies and `readonly-readback.raceCorrection` identify
the actual fifth request as `e0ee02d5-8040-4dd0-a8ec-db3d01c85026`, distinct from
the saved fourth `e911edf5-2eed-4ac5-a1e6-f5dc5edda7a3`. Do not replay either.

Keep the real host login pattern: disconnect the original HTTP lifetime, invalidate
Bob's session and log in as Alice. Observe the unchanged create Request's abort and
held response close/release ordering within the original guard/deadline. Release
to the unchanged binding and retain its actual parser/admission outcome without
requiring 401. Explicit Alice connection must be incompatible with the pinned Bob
attempt; no original lookup as Alice, destination switch or second create is allowed.

Log in as Bob again, explicitly connect, then open **原请求与正文** and check the same
request ID and read-only **原服务提交正文**. Register the real lookup response before
the visible action so the proof is from the Page's own request:

```js
const lookupUrl = new URL(createServiceLayout(endpoint).feedbackPath + 'request', endpoint).href;
const lookupResponse = page.waitForResponse(response => {
  const request = response.request();
  if (request.method() !== 'POST' || request.url() !== lookupUrl) return false;
  const input = request.postDataJSON();
  return input.spaceId === original.spaceId && input.requestId === original.requestId;
});
await service().getByRole('button', {name: '核对原服务请求', exact: true}).click();
const response = await lookupResponse;
assert.equal(response.status(), 200);
assert.deepEqual(response.request().postDataJSON(), {
  spaceId: original.spaceId, requestId: original.requestId,
});
assert.deepEqual(await response.json(), {state: 'not-found'});
// Recovery has settled in the actual UI, rather than merely receiving its HTTP response.
await expect(service().getByRole('button', {name: '核对原服务请求', exact: true})).toBeEnabled();
await expect(service().getByLabel('服务保存结果')).toContainText('原保存结果待核对');
await expect(service().getByRole('button', {name: '确认结果并继续', exact: true})).toHaveCount(0);
await expect(service().getByRole('button', {name: '保存到反馈服务', exact: true})).toBeDisabled();
await expect(service().getByLabel('反馈空间', {exact: true})).toBeDisabled();
await expect(service().getByLabel('反馈服务地址', {exact: true})).toHaveCount(0);
```

Finish in that same active Page with strict equality of the original mount/host/
editor, one host/editor, unchanged body/exported local bundle, no second create and
no page errors. Retain the original endpoint/server/actor/space/request identities
and cleanup. Missing UI lookup or identity witnesses remain unaccepted even if an
independent read-only audit finds nothing. Bound every held request and release it
during cleanup; do not increase the original 20-second guard or rerun prior stages.

The actual `page-unknown-final-1280/output-single-discovery-continuation/result.json`
completed this focused case: one original create, exact UI lookup not-found still
unknown/no acknowledgement, no second create or destination switch, strict equality
of the live mount/host/editor, and the full local bundle preserved. The first
single-service preparation incorrectly expected an endpoint selector and stopped
with zero creates; that failure is retained separately. The successful continuation
used the actual public direct connection, kept the original guard and cleaned up.

**Native Issue capture is a separate public completion.** The current shared
composer's **添加**/service save does not create a Runtime Issue. The old v2 browser
runner's `.dv-result`/Ctrl+Enter submission assertions belong to the former native
editor composition and are not selectors for the current shared composer.
For an explicitly native consumer, the full named `mountInspectionPage` exported
by `@dancingai/inspection-page` still returns public `InspectionPageMount.controller`.
An application-owned Vite `reviewPageHostEntry` can call this named mount with the
**original injected bridge and exact host options** and retain the returned handle.
It must not mount both that full entry and another full Page. This deliberately
full graph is not the local `/host` loading measurement; `/host` does not expose
its private full mount as a controller handle.

With that actual public handle and admitted screenshot provider, the page-wide
native path is `await mount.ready; await controller.ready; await
controller.startPageReview(document.location.href)`, require
`getSnapshot().task === 'review-draft'`, then `updateAnnotation(originalText)`,
`setIncludeScreenshot(true)` and `await submitReview()`. Selection/capture-plan
preparation grants no image and no saved Issue. After submission require the
original `submitted` task and `receipt`; inspect its actual screenshot/evidence
outcomes rather than inferring success from the flag. `await controller.readIssue()`
reads the original `get_review_context` through the same admitted transport and
projects it into `getSnapshot().readState`. The real retained catalogue/history
must independently read the same Issue/image after restart to establish durability.
`outcome-unknown` is not a receipt; `checkSubmission()` is a bounded original
Issue-list check, not proof that a missing Issue was never created or a replay API.
For component inspection, use the actual tree-selected ID and public
`selectComponent(id, 'inspect')`; `mount.suspend()` retains the original controller
and business Runtime until terminal disposal. These caller paths are source-ready,
not newly executed S2/S4 evidence.

## Local owner and full comment presentation

The default native host first mounts the shared local presentation. Its ring
**展开 Inspection** starts local HTML picking; **评论与已有想法** opens the original
library. From visible comments, open **功能与服务** and choose **完整检查**. That
action claims the original editor and takes the local presentation lease before
importing the full Page. `initiallyOpen`/`open()` enters writing directly. The full launcher lives in a
nested tool ShadowRoot. Installation readiness, identity readiness, host mounting
and an owned Runtime picker are separate completion points.

The local Feedback Session remains the sole editor owner. Its `show`/`add-local`
handlers route visible intent through the currently borrowed presentation; a full
proxy's own mount callback cannot replace that owner. `editorPresentation()` lends
the existing editor container and callbacks to `MountInspectionPageOptions`'s
`editorPresentation`. The full feedback surface docks that original DOM and uses
its original composer. Standard/inline changes update disclosure and quick actions
without removing/reinserting an already docked node or resetting title/caret,
materials or unknown operations.

Only the local presentation lease enables docking. Release restores the original
DOM slot and local browse/close behavior, clears full quick actions and aborts their
actual acquisition signals. Even if a provider completes after release/reopening,
that previous presentation cannot append its material. A retired effect's cleanup
cannot revoke a successor using the same slot or callbacks. These are presentation
lifetimes; session generation, request IDs, acknowledgements, service destinations
and pending/unknown retirement guards stay with their existing owners.

The default host supplies this port automatically. A custom enhancement uses
`host.editor()` first, holds `host.takePresentation()`, and passes
`host.editorPresentation()` to its one full mount; it does not mount another local
or Feedback owner. Borrowing preserves the original save/retention configuration,
so simultaneous file/service/retention overrides and the legacy v1 renderer are
rejected. Direct full mounts retain their original configuration and lifetime.
No global Runtime highlight clear, authority grant, socket or persistence policy
is introduced by lending presentation. The finite native consumer is documented
in [the existing browser recipe](../test/lightweight/README.md#native-local-first-continuation).


### Comment disclosure, original-record return and finite completion

The composer owns disclosure independently of the full Page's presentation lease.
Inline writing deliberately keeps title and secondary actions inside **更多：资料、
复制与提交**. Open it before **编辑想法标题** or **下载上下文 JSON**; finish title
editing with Enter, wait for the real download, then restore the prior disclosure.
Standard presentation removes that details node and exposes the same controls
directly. No missing inline default control or new product failure was established
by the 2050 title lookup timeout.

For a same-mount return, close the standard Ideas workspace with **关闭想法**,
reopen it with launcher **想法**, enter **查看想法**, wait for its selected tab and
visible list after safe flush, and open the original titled record. The original
active ID does not remount its composer; **写想法** selected and list hidden mark
the return to writing. Inline **取消** instead resumes the current picker and is
not an equivalent close. Creating or reloading an idea is a different operation.

Position means x/y at the same viewport and writing view. Mode, library and
supporting disclosure can change panel size; viewport/content changes can clamp a
manual position for reachability. A new target retains the current manual point
within the same viewport while adding a new frozen reference, rather than
replacing the previous target's material. The existing editor, title, original
references/resources and session must survive this addition.

The complete consumer/helper and exact 2050 runner delta are described in the
[bounded native journey](../test/lightweight/README.md#complete-native-comment-journey-after-2050).
2050 established the new presentation source's three author cases, strict type,
public builds/format/optimizer and real original local editor in the full surface
with a real Runtime reference. The subsequent retained native viewport runner passed the complete finite
movement/title/bundle/mode/return/touch/new-target candidate journey. After a
viewport shrink the reachable grip can move the fixed panel upward with ordinary
arrow keys before accessing lower controls; internal scrolling alone need not
move the shell. The newer author helper includes this operation but has not itself
run. Final 5312 LAN acceptance remains separate. Its existing direct full host
does not promise the default host's local-first entry. No additional product
behavior change was needed for these consumer prerequisites.


A direct full host with `feedbackService` composes the same Ideas/composer through
`ServiceFeedbackPanel`; destination/space changes are explicit content lifetimes,
not layout events. Service submission adds secondary controls and can change the
panel height. Its download still serializes current full content through the
original Blob/download action, independently of service submission. Do not choose
a new destination, submit or recover an operation just to reach that control.

After either mode changes or supporting disclosure opens, a reachable grip does
not guarantee that every lower control is inside the viewport. The public route
is to move the shell upward through that grip, then scroll within its actual
content ancestors. Verify restored positions before deliberately moving to access
controls. A new explicit movement establishes a new manual point. The bounded
consumer records these actions and arms both click and download promises only
after the real target is ready/reachable, preserving separate outcomes and the
original failure cleanup. That earlier5312 attempt did not establish download completion and was rolled
back; its failure remains historical. Later2050/LAN13 and2120 acceptance, and the
separate2274/2276 candidate plus2280/2284 HTTPS material completion, are recorded
above. They do not rewrite the earlier failed attempt as a pass.
