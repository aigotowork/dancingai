# Current page and marker integration

This is the Browser-owned integration boundary for the authorized local multi-project delivery. The canonical observed context is [`currentPageContext`](../src/common/current-page-context.ts), derived solely from the current [`TargetRegistrySnapshot`](../src/common/target-contracts.ts). It does not grant a read or effect. Browser owns Server/project selection, native-action intent, target registration, current Document proof and Worker lifetime. The marker contribution owns saved-Issue marker presentation and its own finite requests, not a second authority/connection registry.

## Selection and invalidation

The native extension action supplies its actual `tab.id`; Browser resolves that exact Document against the selected Server's published project/session directory, then uses the original target registration/proof path. A URL or Runtime marker only narrows candidates. Only one exact proof selects a project/session; ambiguity is presented for a user choice. Focus changes, messages and polling never select the foreground tab. A project switch replaces the volatile Worker graph, so old `workerInstanceId`/CommandRef values are invalid. Preferences do not preserve proof across Worker/Server restart.

The marker contribution consumes `CurrentPageContext | null`. Its identity includes the complete CommandRef and binding: Worker, selection revision, target revision, Chrome document, content document/generation, project and runtime session. Null, any identity change, suspended content, navigation, target removal, project switch or disposal immediately revokes presentation and late publication. The component ID belongs only to that exact project/session/Document. A same URL or component name does not revive an old anchor.

## Existing callable operations

The sidepanel sends to `chrome.runtime.sendMessage`; Browser admits only its own sidepanel sender, then dispatches [`worker.handle`](../src/background/worker.ts). Background contributions call that same Worker entry. Use the current context's `ref` as `target`; each operation still checks current selection and performs the original Document/Runtime transaction proof. Marker code must not call a gateway directly.

| Intent | Existing private contract | Meaning |
| --- | --- | --- |
| Observe selection | `dancingai.sidepanel.targets.request`, `action: "snapshot"`; changed notifications | No evidence collection; use `currentPageContext(state.registry)` |
| Read current saved Issues | [`WorkflowRequest`](../src/common/workflow-contracts.ts), `action: "issues"`, canonical `GetIssuesParams`, limit 20 | Original exact project/session page, bounded cursor; not whole-project scanning |
| Read original Issue | `action: "context"` / `"trace"` with previously returned issueId; trace limit 20 | Existing known-Issue guard and saved evidence reader; unavailable anchors remain readable facts |
| Confirm current component | `action: "summary"`, current componentId | Canonical Runtime component identity; a summary alone does not supply geometry |
| Open saved Issue in panel | Marker contribution emits exact `{ref, issueId}` after validating its original content sender | Sidepanel contribution consumes only when its current ref still matches, then reuses the saved Issue reader; never replace create/draft identity |

No existing Browser message safely locates a saved Issue or returns marker geometry. The marker owner adds a cohesive finite marker action contract and runtime/overlay capability under its Task, following the existing per-operation Worker proof. It must obtain geometry from the public Runtime capability, not inspect React Fiber in the extension or reconstruct selectors from historical labels. A result must distinguish current component located, old session, removed component and unavailable capability.

## Shared edit integration

Marker-owned new leaves may live in `src/markers/` (shared private marker contracts/guards and background/sidepanel coordination) and `src/content/issue-markers.ts` (DOM presentation). Browser owns ordinary connection/selection code. Coordinate shared edits to `background/worker.ts`, `background/service-worker.ts`, `common/contracts.ts`/validation, `content/script.ts` and `sidepanel/app.ts`/`workflow-view.tsx` directly with ravi before editing. Marker implementation should expose an installer/disposer and the smallest proved-operation handler required by those entries.

Ordinary marker display must not enable interception of business clicks. Preserve the existing [`review-overlay-session`](../src/background/review-overlay-session.ts) owner: explicit component picking and saved-Issue marker display are separate modes; cleanup must target the original exact Document. Switching/replacing the connection disposes both. Multiple Issues at one component retain their actual IDs and remain selectable. Page reflow/scroll updates geometry without collecting state, creating records or changing a selection.

Generic text Feedback and page-review historical Feedback have no current component marker in this first delivery. An old-session Issue may receive a current marker only through its retained locator and exact page match; its original evidence remains historical. New create/unknown writes are never replayed by reconnect, marker refresh, click, or selection.

## Delivered marker contribution

[`markers/contracts.ts`](../src/markers/contracts.ts) owns the finite `refresh` / `locate` actions, exact content measurement/render/highlight/clear messages and marker selection notification. [`markers/session.ts`](../src/markers/session.ts) retains up to 100 actual saved records returned by proved Issue pages or confirmed creation. Geometry refresh resolves at most 20 distinct component targets; individual locate can resolve another loaded record. The UI makes these bounds visible, and counts refer to the loaded set rather than an implied whole-project total.

The Worker calls canonical `get_component_summary` and `get_component_box` in one Review transaction and validates each result. `COMPONENT_NOT_FOUND` becomes `not-mounted`; other failures remain unavailable. No state, screenshots, Issue scanning or writes occur during marker refresh. Automatic refresh runs separately after a saved read or confirmed creation commits, and yields to the next explicit user operation. Its failure cannot delay or erase the write receipt.

Cancelling a passive marker read releases its waiting lane immediately; the underlying read may finish later, but its aborted lane cannot publish. A passive read/proof/transport failure clears marker presentation without declaring the observed page disconnected; original authority still governs each later read. The next explicit operation must perform its own original proof. An actually observed Document, Runtime, project or binding mismatch still follows the Worker's ordinary invalidation path. Cancellation does not replay any request or claim remote cancellation.

[`content/issue-markers.ts`](../src/content/issue-markers.ts) renders count buttons in an isolated Shadow DOM and composes the public `@dancingai/overlay-agent` for supplied-geometry highlighting in idle/pass-through mode. It owns/reset/disposes this overlay with its original Document. A count with multiple records opens individually labeled saved-Issue buttons. The admitted selection notification opens that actual record through the existing panel reader; neither draft nor create identity changes.

Scroll, resize, viewport change and DOM reflow clear stale presentation immediately, increment a local layout revision, and coalesce a fresh geometry hint after 100 ms. A 2-second geometry-only cadence is active for loaded current or recoverable component targets in a visible Document, including offscreen or temporarily unavailable geometry. Empty sets, hidden Documents, suspension and disposal stop it. Presentation expires after 5 seconds without a fresh response; that removes stale geometry while keeping finite refresh hints eligible, so a transient failure cannot permanently hide the marker. Old layout responses cannot repaint a cleared marker. Unmounts are removed on the next invalidation/geometry read.

The first render reply also establishes recoverable targets when its layout has already changed. It cannot paint that stale geometry, but remains eligible for a fresh read under the same admitted content/ref. This prevents an initial layout race from stopping all automatic recovery. Exact same-session instances query their own geometry first; a complete bounded component inventory is read lazily only when a retained locator must resolve an old-session or unmounted instance, and is reused within that refresh.

Locate compares the proved box with the exact content viewport. Visible targets receive a highlight; offscreen targets report a manual scroll direction, hidden targets report that no visible highlight is possible, and unavailable mappings explain the reason. The selected public Runtime/Overlay APIs do not provide scrolling, so the panel explicitly states that automatic scrolling is unavailable. It never reports a visible highlight for an offscreen target.

The panel's current reader still admits its current session. Historical marker selection carries the original project/session/Issue/revision and opens the existing exact history destination; it never feeds the old Issue into a new-session reader. Locator matching requires the original complete URL, current project admission, an untruncated current component query and exactly one equal versioned locator. Missing, duplicated or removed targets remain readable without a marker. No names, occurrence numbers or guessed DOM selectors participate.

The local shell now exposes “项目历史评论” even after Document loss. Confirmed saves show the original Issue ID, `inspection:<projectId>:<sessionId>:<issueId>:<revision>` Agent reference and an original-history link: `/#/projects/<projectId>/observations?view=history&session=<original>&issue=<id>&version=<revision>`. The destination independently admits retained reads. The current-page list explicitly covers only its current scope; it is not all project history. A refresh revokes the old mounted anchor; a fresh admitted page may independently resolve its retained locator, while the record and original image stay unchanged. Unknown submissions retain receipt-only recovery and never gain a create retry from a missing marker.

## Retained marker recovery

`markers/history.ts` borrows the admitted Browser API retained catalog. One pass reads a
20-session page, chooses at most five by newest observation and reads at most 20 Issues
each. It returns exact-URL component records with locators plus explicit session/Issue
coverage, truncation and unavailable-session facts. The host rechecks current authority
before remembering the values. The local host lends its already admitted Browser API and
checks the selected project, instance and connection again after the read. The first proved
snapshot reads once per complete binding and URL; later proofs of that same binding reuse
the bounded volatile result. Withdrawal cancels the wait and late values cannot publish.
This read never creates a second feedback store; Worker restart uses original persistent
reads, and the geometry cadence does not rescan history.
