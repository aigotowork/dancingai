> Current composition: `/local` and `/react` render the original `v2/Workspace` directly; local code only owns editor, scope, service and lease resources. The default Runtime host source mounts the original Runtime directly, without a nested “完整检查” entry. SDK artifacts/LAN are adopted; full Runtime artifacts and Browser injected-surface migration are not yet accepted. [Current scope and checks](../../products/.controller/inspection-integration/evidence/integration/demo/local-ui-review/runtime-workspace/README.md) supersede the older local-shell/default-enhancement descriptions below.

# Local inspection page host

The [current page experience](.docs/inspection-feedback-experience.md) uses a quiet
entry, shared target presentation and scoped UI controls. Picking hides the panel;
cancel and collapse preserve the draft. Single-key shortcuts apply inside the tool.
Optional `fileFeedback.onOpenFeedback(address)` continues from a saved result using
the complete original address and destination-owned admission.

## Local React entry

Import the browser-safe subpath in an existing React client tree:

```tsx
import Inspection from '@dancingai/inspection-page/react';

export function Page() {
  return <><BusinessPage /><Inspection /></>;
}
```

Both public entries compose the same DancingAI ring, toolbar, panels and draggable headings. They share `TwoPanelLayout`, `ToolPanel`, styles and comment placement with the full Page. Local selection, Add and copy use the original HTML picker, Feedback Session, composer and ideas; they need no service or Runtime.
The ring's **展开 Inspection** reveals the toolbar without opening the editor or selecting a target. The toolbar's quick picker explicitly selects a React component when Runtime is available, otherwise an HTML element; Escape cancels. **想法** opens the original list in the complete panel, while HTML, React / Runtime and CSS open their panels directly. The feedback composer always uses its full layout; toolbar collapse does not simplify its contents. **收起 Inspection** closes the panels and returns to the ring while retaining the draft. `initiallyOpen` or `mount.open()` still opens the original editor directly. These actions reuse the existing editor, store and picker. There is no separate page-tools close or Sidebar action. Runtime-only actions appear only in a real full
host with the corresponding capability. The shared presentation has passed the
finite public UI and same-record service journey in the
[copyable example](../../examples/inspection-service/README.md), which reuses the
5312 ProjectWorkspace scene with public SDK injection. The
[Page Task](../../products/.controller/inspection-integration/implementation/local-page.md)
records the accepted scope and original failures.

Inline title, download and secondary actions retain **更多：资料、复制与提交**;
standard mode exposes those original controls directly. Drag the shared **想法** heading or focus
it and use arrow keys (Shift accelerates); title actions remain independently clickable. Placement follows the existing mount-local
inline and standard preference lifetimes, including mode/close/reopen and viewport
clamping. **状态与工具** only discloses connection or unresolved-request messages and
host enhancements. It does not render a second service settings panel. An unresolved
original save stays indicated in its summary/ring dot, with lookup and
acknowledgement controls in the same Runtime Workspace. This disclosure does not
grant authority or replay an operation. Clipboard denial leaves
the original selectable text fallback. `Inspection` renders no business markup and
acquires resources in an effect, so server rendering has no Document/network effects.
The equivalent command entry is `mountLocalInspectionPage` from
`@dancingai/inspection-page/local`.

By default, a separate HTTP branch locates an optional feedback service without
holding `ready`: explicit endpoint, page `inspection-service` metadata, the root
`/.well-known/inspection` locator, then only `/_inspection/service.json` when the
locator is missing. Automatic hints stay same-origin. Ambiguous instances require explicit endpoint configuration; missing, unreachable, unauthorized and incompatible states stay visible.
No timer retries or socket connection run in this branch. `service={false}` disables
the service module and all discovery, for a fully local consumer.

To locate a known prefixed service, supply stable configuration:

```tsx
import Inspection, {type InspectionFeedbackServiceOptions} from '@dancingai/inspection-page/react';

const feedbackService: InspectionFeedbackServiceOptions = {
  endpoint: 'https://app.example.test/team/tools/inspection/',
  credentials: 'same-origin',
  // Set spaceId when the service offers more than one writable destination.
  spaceId: 'product-feedback',
};

export function Page() {
  return <><BusinessPage /><Inspection service={feedbackService} /></>;
}
```

Location is only discovery; it is not a grant. The SDK no longer renders a
connection/settings surface of its own. By default the host performs one bounded discovery and admission attempt
(`service: {autoConnect: false}` limits this to discovery), and the existing Runtime
Workspace remains the only feedback editor. When the connection is current, its
primary action submits through the original service journal; when no service is
available, the same editor finishes a local idea. A failed or unknown remote result
keeps the original body and request for recovery and is never silently converted to
local success.

The shared Runtime Workspace owns the draft, submission result and management
link. The SDK uses `service.spaceId` when several destinations are offered; it
does not guess. Without that option it can use the sole writable space on explicit
send. A retained original request stays pinned to its original destination. The link in the shared toolbar opens the same
configured Workbench URL. `refreshService()` performs bounded discovery and reconnects after
login or a host configuration change; `disconnectService()` withdraws the HTTP
lifetime on logout. Neither operation replays a mutation. Cross-origin configuration
is explicit and follows the service's CORS policy; headers remain in memory.

The earlier first-load continuation observed non-persisted `pageshow` with a
published descriptor and the then-existing connect action; explicit disconnect/re-location/connect
preserved the editor and material. The persisted branch has a targeted scope case,
not a claimed complete real-BFCache navigation matrix.

The [consumer example](examples/local-react.tsx) uses only these public entries.
Its `HostSessionInspection` variant binds the application's real login/logout
actions: it withdraws the old HTTP lifetime first and re-locates after login.
With an idle journal, changing admitted service/actor clears the old destination
and applies the new admitted configuration. An unresolved original request stays pinned.

Both entries require the actual HTTP(S) Document (or an admitted embedded
blank/srcdoc/blob Document) and share one owner per Document. The first lease owns `parent`, persistence, ideas and service configuration;
subsequent leases cannot replace them. React StrictMode's same-turn cleanup and
reacquisition retain that owner and its editor. `ready` means the shared presentation has committed and can
accept commands, independently of editor restoration or remote readiness. URL
changes revoke old HTML acquisition; late captures are discarded and previously
frozen material remains in the original draft. Keep resource options stable.

Final release explicitly retires an idle Page Feedback owner before disconnecting
it, so a later fresh mount can claim an editor. The Document coordinator and its
request ledger survive; pending/unknown prevents retirement. A new Page candidate
waits for the previous Page's handshake cleanup, and disposed candidates never
dispatch late show/add intents. Borrowed leases and BFCache keep the existing owner.

The Vite recipe uses `@dancingai/inspection-page/host`. With an actual Client bridge,
`mountReviewPageHost` mounts the full Runtime directly. SDK `/local` and `/react`
mount the same `v2/Workspace` with HTML acquisition and optional HTTP feedback
capabilities. They do not render a second launcher, service settings panel or nested
**完整检查** entry. Browser injected-surface migration remains separate.

An explicit custom enhancement may borrow an SDK editor for a full Runtime mount.
Such a custom host passes `host.editorPresentation()` to the full mount after
`host.editor()` succeeds. This lends the original editor DOM and show/browse/close
callbacks. It keeps the original Feedback Session owner, persistence, title, caret,
materials and unresolved operations; no second composer is mounted. Releasing the
presentation restores the same editor to the local panel. Mode changes update its
disclosure/actions without moving the node again. A withdrawn presentation aborts
its acquisition signal and discards late capture results, including after reopening.
Custom local enhancements composing a full Page pass that same port as
`mountInspectionPage(bridge, {...options, editorPresentation: host.editorPresentation()!})`
while holding `host.takePresentation()`. The borrowed editor keeps its original
save/retention configuration, so this option rejects `fileFeedback`,
`feedbackService`, `contextRetention` and v1 overrides. Ordinary direct full mounts
continue to own their existing composer configuration.
Only that action imports the full Runtime Page module. It first claims the original
local editor; full Inspection sends references through the same Feedback Session.
Closing pauses owned pickers/reads and hides the same full mount, preserving its
connection, draft and unknown effects for reopening. Host disposal and connection
withdrawal keep terminal cleanup and `closeHost`. It installs no Client or producer.
The root package retains its full named API and default adapter for compatibility;
its static graph includes the full Page, so use `/host`, `/local` or `/react` when
requiring the local graph without initial full Runtime logic.

The local graph retains the original editor, ideas, resource handling, HTML
accessibility reader, styles and canonical Context validation. A local mount still
has a download/parse cost; absence of Runtime, screenshots or sockets is not a size
budget. Local selection retains its acquisition owner and shares the pure observer-target
boundary. Opening HTML details separately imports the original full HTML explorer
and delegates its selection/picking/locate actions to that owner. The local graph
now also shares the v2 presentation React components, styles and placement; reusing
the interface does not install a Runtime or connect its transport. Retained-link formatting consumes the API's synchronous
`@dancingai/api/context/links` leaf, keeping the Context HTTP client and its transport
contracts outside that dependency. Production measurement must use the published
package and include the host's shared React separately; compressed file estimates
do not establish actual HTTP transfer sizes.

The matching Feedback UI release must expose `/context-composer/local`, `/ideas`,
`/session` and `/session/browser`; the full Page also consumes `/context-composer`
with its service adapter. The local composer port provides validation and
formatting without that adapter; its formatter requires the API's public
`/context/links` export. The browser session lease must implement
`releaseOwner(ownerId)` with the same coordinator's safe-retirement checks. Page
uses it on terminal disposal so a later mount can claim the original Document
ledger without replaying pending or unknown work. An older package with matching
index files alone does not establish these transitive contracts. Consume the
provider's matching exports, implementation and declarations together.

The complete public graph includes literal dynamic imports, even when a particular
capability is disabled at runtime. A bundler can resolve those imports while
preparing dependencies. Provide the API's complete matching public artifact,
manifest and declarations; the Page's browser consumers use these four exports:

| API export | Actual consumer and activation boundary |
| --- | --- |
| `/context/links` | The original Feedback formatter synchronously creates canonical retained links. It performs no HTTP request and retains the pure link boundary. |
| `/service` | Local/React/host mounts load a headless connection adapter separately from local readiness. Unless `service: false`, it performs one bounded endpoint/metadata/locator/default discovery; it renders no service settings UI. |
| `/feedback` | The Runtime Workspace and its public service adapter consume the same feedback contract. Service submission, local fallback, recovery and management navigation stay in that one Workspace. |
| `/local-feedback` | The full Page's file controller statically consumes the original save-intent helper. File operations require the host-supplied `fileFeedback` client/grant; importing the module neither opens a directory nor starts a listener. |

`/local` and `/react` keep the local editor graph and delayed service branch.
`/host` loads the full Page when its Runtime host is mounted. The compatibility root
statically reexports that full graph. These boundaries change when code executes;
they do not permit missing published modules. The screenshot provider remains a
separate literal import used by explicit capture.

The API browser entries retain their original endpoint/descriptor/HTTP transport,
Feedback schemas/validators and local-file contract/resource-transfer modules.
Their public transitive dependencies include Feedback contract and schemas,
Inspection Context, Core value helpers, Zod and oRPC. Feedback UI also consumes the
original UI DOM/styles and Lucide ports. Keep those matching provider artifacts;
do not replace browser exports with API root, `/node`, hosted composition or CLI
startup. Some public declarations reference provider/host types transitively;
that type-resolution requirement does not authorize importing their Node JS into
the browser. The dependency preparation and actual browser resolution remain
integration-owned; this contract does not establish a new size or performance
result.

The earlier accepted external production sample, before shared-presentation reuse
(`service={false}`, `initiallyOpen`,
React/ReactDOM 19.1.1) loads **5 JS files / 849,500 bytes**, including the application
and shared React, down from 1,310,778 bytes with the same consumer and minification.
The loopback server served uncompressed files; offline gzip 218,515 / brotli 185,149
are estimates, not observed transfers. The full candidate tarball is 9,966,744 bytes.
Canonical validation, resource handling, the original editor and shared styles
remain included. These historical figures do not measure the new shared-presentation graph. They
establish the earlier composition's cost, not a universal
size target or a complex-page latency/CPU improvement.

Custom enhancements receive `InspectionPageEnhancementHost`: the shared editor,
abort signal, explicit capture/status ports, presentation lease and `close()`.
Import heavy code inside `open()`, check cancellation around awaits and release
only acquired resources. The original HTML screenshot adapter also imports its
screenshot implementation inside the explicit capture action.

The shared-presentation/scope correction has 15 accepted necessary cases, Page
strict/public builds, matching external installation/SSR and seven real UI
checkpoints, including both modes and Chrome touch simulation at 390px. The
[candidate and HTTPS evidence](../../products/.controller/inspection-integration/evidence/integration/demo/copyable-example.md)
independently verifies explicit save, same-record management reply, original
material download bytes and meaningful public SDK/CLI readback. The HTTPS frontend
uses the shared UI; the original backend and protected 5312/5314/previews were not
replaced. Author source includes the accepted mechanical formatting.

The online read-only continuation still ended `stopped`: one discovery
`ERR_ABORTED` and an unavailable response body after navigation lack request/phase
correlation. Its recorder `cleanPass=false` is retained alongside the independent
functional results. This does not establish all-network success, a cancellation
cause, real-device compatibility or performance/size acceptance.

[Consumer/lifecycle cases](test/local-entry.test.tsx),
[bounded location cases](test/local-location.test.ts) and
[HTTP save/recovery cases](test/local-service.test.ts) accompany the public entries.
Integration has accepted the external single-package install, strict public types,
SSR, actual local HTML/copy flow, borrowing/final-release remount, session guards
and four controlled v3 service cases. Actual Vite composition has demonstrated one
React/local owner and on-demand full Runtime loading. Real files/session service
consumption has demonstrated default and metadata discovery, explicit selection
between two owners, save/management readback and connection refusal after session
revocation. Full paths and exact coverage are retained in the
[Page integration Task](../../products/.controller/inspection-integration/implementation/local-page.md).

Actual App HMR and same-Document in-flight URL withdrawal have now passed with the
original full export retained. The integration.4 Runtime continuation also passed:
actual selected App source/Hook state, explicit HTML screenshot bytes and loading,
and Runtime continuation after full close and Feedback disconnection. Its HTML
image does not establish native Runtime Issue persistence.

Actual Document replacement has also passed: the original Request signal was
observed before held-response release and its deadline, the new Document restored
the entire frozen bundle, recovered/acknowledged the original saved request without
another create, and captured a current target while retaining the old reference.
Same-Page service consumption has passed explicit selection/save/readback across two
instances, a fresh space choice after an idle actor change, and original-actor-only
lookup/ack after a committed response was lost during real host login.

The focused in-flight withdrawal continuation has also passed: public disconnect
and real host login withdrew the old Request, Alice could not recover Bob's pinned
attempt, and Bob's actual UI lookup of the exact original request returned not-found
while retaining unknown/no acknowledgement and disabling another save/destination
change. One create, the same live mount/editor/host and the entire local bundle were
preserved. The earlier consumer's mandatory-401 assertion remains a recorded failure:
that transport closed before binding delegation, which then recorded 400 at body/
schema parsing. This does not establish an authentication refusal, permit replay,
or undo a previously committed effect.

The earlier local/React/service scope, explicitly optional inventory observation and
selection/focus continuation completed their required finite acceptance in the
[Page integration Task](../../products/.controller/inspection-integration/implementation/local-page.md).
Observation still requires matching protocol, provider and surface contracts before
capability publication. The actual public observation consumer preserved fresh as
default, rendered the complete same-request envelope, used current summary/highlight
for a visible row, and rejected late observation publication after switching fresh.
Its one unphased well-known discovery `ERR_ABORTED` remains recorded.

The separate public selection consumer verified first-inventory restoration of an
existing selection, same-surface picker cancel/choose and keyboard focus return
through both closed ShadowRoots to the Document. Cancellation's earlier idle read
was withdrawn before the first confirmed-selection read restored current. Real
busy changes, newly mounted and removed IDs, and closing with a held reply retained
their original summary/epoch/lifetime guards. The deferred-focus author cases,
Page types, public ESM/DTS build and three-source formal formatting check also passed.
These isolated results do not establish 934-node performance, automatic merging of
the observation/selection/cold candidates, replacement of online assets or release
compatibility across the framework matrix.
The separate frozen Page401 initialization-only consumer also passed eight new and
six affected cases, strict type/five-entry ESM/DTS/format checks and four native
checkpoints. With the same ID already confirmed, two close/reopens each accepted
the first original inventory reply directly while a successor was held. This does
not promise one read when a real summary arrives later or establish a performance
gain. [Exact inputs and finite acceptance](.docs/selection-initialization/README.md)
preserve the independent candidate and online boundaries.
Verified versions are
Linux/Node 24.22.2, Chrome 147.0.7727.101 and React/ReactDOM 19.1.1. The peer range
remains `^19.1.1`; React 18, Next/RSC, edge and other browser/version combinations
are not established by these results. No fixed release or user installation was
upgraded by the isolated integration runs.

The live 5312 host has the separately verified default-outline correction and the
delivered Page2050 comment/editor behavior, retained by the 2110 entry recovery;
the later matched 2120 Page/Client/producer repair is also deployed and accepted.
The original ProjectList gap remains a bounded observation: later unchanged
query/commit/paint succeeded, without proving its earlier cause or a highlight fix.
The [selection/presentation contract](.docs/context-workspace.md#current-selection-previews-and-highlight-completion)
keeps RPC acknowledgement distinct from visible paint.

Floating comments use the shared panel heading in both presentations. Drag the title bar or
focus it and use arrow keys (Shift accelerates). Manual placement survives target
changes, temporary hiding and mode round trips on the same mount; viewport changes
keep the entry reachable. Inline placement adds no reload persistence. See the
[position contract](.docs/context-workspace.md#comment-movement-and-position-ownership).
The placement/locate author cases, panel-drag browser scene and public type/build
checks passed in 2030. The 2050 native path also reached the original local editor
in the full comment with a real Runtime reference. The complete two-mode comment
candidate journey has since passed in the retained native viewport continuation.
The subsequent direct-full LAN journey passed 13 checkpoints and was delivered;
the earlier unsuccessful attempt and rollback remain recorded. The 2110 module
recovery preserved this Page2050 behavior and surface Overlay1970. The subsequent
2120 ESC/reselection correction has now passed its own finite acceptance on 5312.

The independent 2120 source correction separates readable selection from painting
intent. With Client's optional native `acquireComponentPresentation()` port, each
confirmed selection/explicit locate owns one disposable presentation. Repick,
cancel, idle Escape, foreground/close/suspend and scope withdrawal release it;
cancelled summary restoration preserves data and focus without repainting. Normal
pointerleave preserves a confirmed frame. The native host adapter forwards this
port automatically; consumers do not assemble another picker or clear RPC.
Legacy hosts keep ID-only highlighting and cannot claim precise dismissal. A
present port that declines acquisition is not downgraded. See the
[owning contract](.docs/context-workspace.md#current-selection-previews-and-highlight-completion).
Integration applied the precise six-source increment to accepted Page2050 and
verified 23 Page cases (20 unrelated cases skipped), 45 Native cases, all three
strict types/public ESM+DTS builds, public NodeNext declarations and formal format.
The real LAN journey passed 11 checkpoints: idle Escape and both picker cancels
did not revive old paint, same/new IDs could be confirmed again, and pointerleave
preserved confirmation. The original editor remained the same, unique and enabled,
with its unsubmitted body and `[#1]`. Page/HTTP errors were empty. Actual new
Page/Client/producer consumption was verified while the Page1970 surface stayed
independent. The four outstanding mechanical format deltas are now persisted in
author source; no behavior or unrelated candidate was copied back. See the
[2120 evidence](../../products/.controller/inspection-integration/evidence/integration/field/highlight-clear-2120.md).
This closes the Page Task's required finite contribution. Deferred/multiple-owner
races are covered by the targeted cases, not additional LAN actors; the old List
cause, performance/S6, release and broader compatibility remain outside that result.

The [public continuation recipe](.docs/context-workspace.md#public-continuation-for-the-remaining-integration-paths)
provides exact controls for these remaining paths. In particular, inline export is
**更多：资料、复制与提交 → 下载上下文 JSON**; open the disclosure before clicking the
icon action, and wait for the actual download before disposal. The file contains
the complete frozen in-memory bundle; exporting neither recaptures nor saves it to
a service. Correcting the #960 consumer's disclosure action allowed its actual
download/HMR continuation to pass under the original guard. New destination/actor
and picker-withdrawal author cases also passed in integration. This owner has not
run those checks locally.

## 圆圈、工具栏与面板

最小状态是一个圆圈；展开后仅显示一条工具栏，不自动进入选择或打开面板。快速选择优先使用当前 React Runtime，未接入时使用 HTML；选中对象后可在完整想法面板填写意见。工具栏的想法、HTML、React / Runtime、CSS 和反馈后台入口直接执行相应操作，无需切换模式。收起面板和工具栏后返回圆圈，保留原草稿和引用；再次展开只显示工具栏。

“添加”保存到原想法集合并准备下一条本地意见；它不表示已提交服务或发送给 Agent。想法入口打开原想法集合。面板操作继续复用原 picker、controller、Feedback Session、正文、材料和未知提交状态；想法面板始终使用完整展开布局，不随工具栏的收纳状态切换精简布局；单个检查面板仍可独立收起。页面工具栏仅保留收起到圆圈，不再提供关闭或 Sidebar。subject 保持其宿主布局与隔离存储。

### 可选的本轮位置观察

完整 Runtime 面板的 **组件位置模式** 默认保持 **当前位置**。只有实际 Runtime 提供
`component-inventory-observation-v1` 时，用户才能明确选择 **本轮位置观察**；旧 Runtime
显示该选项不可用，无需调整本地或 React 接入代码。

观察模式显示本轮关联读取后采到的候选位置，**当前归属未知**。概览保留本页观察时刻、
各密封单元的关联/几何读取区间、实际根组数量、目标结果与覆盖缺口；没有矩形不代表组件已卸载。选中、定位、
当前高亮、Hook/属性详情与截图继续重新走原 current 路径，候选矩形不授予这些操作。
读取失败会留在所选模式，用户可以明确选择 **当前位置**；权限、解析或 unknown 错误
不会自动改投旧入口。关闭或换模式清理旧显示，迟到的观察不进入新树或新范围。

新模式的合同和作者案例已交接，运行接受仍由 integration 完成；不据此宣称性能收益。

## Console client

The installed development Client is available as `window.dancingai.runtime`.
When this page host receives `feedbackService`, `window.dancingai.feedback` borrows
that same connected Feedback client, including `listFeedback`, `readFeedback`,
`reply`, `listContexts`, `readContext` and `readAttachment`. Its `discovery.spaces`
lists the available spaces. No credentials or additional service connections are
published. For example:

```js
const feedback = window.dancingai.feedback;
const spaceId = feedback.discovery.spaces[0].id;
await feedback.listFeedback({spaceId});
```

Host disposal, original Document/URL withdrawal or Runtime replacement revokes held
client methods. Late reads are rejected; an already dispatched write retains its
original receipt or unknown result and is never retried. Closing the presentation
without disposing the mount preserves its existing connection. This does not expose
extension Worker credentials or install a Runtime on an HTML-only page.

## Direct Agent context

The v2 page offers **采集现场并复制给 Agent** and **仅复制文字与对象** in the feedback task. The first action explicitly requests the current validated `capture_review_preview`; it does not create an Issue or save a file. The second action works with the current draft and available object metadata even when the page is disconnected. Copied text starts with the description and identifies the original component and project-relative `file:line:column` source location, retaining the selection and component IDs. Text-only copy omits empty evidence sections. Requested capture failures and partial/truncated coverage stay beside the affected evidence; each fact lane remains bounded to 12,000 characters with explicit truncation.

`formatPageAgentContext` is also exported from `@dancingai/inspection-page/context` with the same input contract. Source locations come from matching selected-component metadata and may identify the JSX use site rather than the component definition; missing source is stated directly. Captured screenshots and user reference images retain their separate download actions and metadata, with an attachment hint only when images exist. Copied text contains no image pixels. Clipboard denial leaves a selectable readonly text area for manual copy.

Active Journey/recording controls and their Page mount contracts were removed. Use the page tools and direct context handoff for transient Agent sharing; retained historical Journey data remains owned by its original reader.

## Native file feedback

Supply `fileFeedback` to `mountInspectionPage` for the current file-native flow. The
host first calls `openLocalFeedbackClient` from `@dancingai/api/local-feedback`, selects
an offered root, and binds its explicit directory and actual Document. Pass that
immutable `client`, its `root`, `isCurrent()` and `subscribe(listener)` to the mount.
The subscription must notify on root/Document withdrawal. Host disposal revokes the
grant; page disposal only releases its own UI and Runtime connection. The selected
root must match the client and the bound URL must match the actual Document. File
feedback requires v2.

`prepareSubmission({signal})` optionally supplies `{materials?}` once on explicit
submit, after preview and before save. Material types reuse
`@dancingai/api/local-feedback`. The hook is optional and independent from direct
context copying. The former Journey Context/path/readContext contract is removed;
ordinary observation facts and optional material uploads retain their own contracts.

Preparation failure preserves text and reference images and sends no save. Page clones
prepared materials, combines them with preview/reference materials, and refuses totals
above the API's twelve-material limit without trimming. The host must reject when
required preparation is unresolved; optional material saves may report gaps.
Cancellation aborts waiting and fences late results. An unknown save never prepares
newer inputs or sends again, including after remount. Obsolete prepared Context values
are refused before dispatch instead of silently losing the caller's required basis.

```ts
const connection = await openLocalFeedbackClient({origin: configuredLocalOrigin});
const root = connection.session.roots[0]; // Host selects from admitted roots.
const client = await connection.bind({rootId: root.rootId, directory: '.',
  document: {documentId: originalDocumentId, url: document.location.href}});
const mount = mountInspectionPage(bridge, {...pageOptions,
  fileFeedback: {client, root, isCurrent, subscribe: subscribeWithdrawal}});
```

The current selection, text and reference editor stay in the original page controller.
Submit calls public `capture_review_preview` to acquire original facts and images,
then the bound file API saves one Annotation and its materials. It creates no
RuntimeIssue. The receipt displays directory, short key, canonical address and actual
material gaps. “复制给 Agent” uses the formal browser-safe
`@dancingai/cli/current-files#createFileFeedbackReadRecipe`; manual copy is
always available.

“回看” explicitly refreshes files and replies through the original directory client,
without requiring the old Runtime Session. Canonical Annotation.resources and
Response.outputs supply attachment descriptions; bytes load only after “读取附件”.
CLI-added images and general files appear after refresh, including attachment-only
replies. Supported images show previews; other formats remain downloadable.
Loaded object URLs are released on refresh, withdrawal, directory change or disposal. A renamed/deleted address stays missing. Cancellation before dispatch retains
the draft; cancellation after dispatch and lost responses retain an unknown attempt
in this tab and cannot automatically resubmit on reload. If tab storage cannot retain
that attempt, save refuses before dispatch. A known refusal preserves the draft and
any independently saved materials. Explicit acknowledgement permits a new draft.

Reference images may be submitted with an empty body. Automatic screenshots alone
do not enable an untouched draft; failed user-image imports cannot be rescued by
automatic evidence. Original filenames and actually empty content are preserved.

Run the real disposable fixture with `node apps/inspection-page/test/file-feedback-browser.mjs --resources`
after integration prepares public dependencies and this package is built.
`INSPECTION_PAGE_API_ROOT` selects a complete API package candidate for both Node and
browser imports; `INSPECTION_PAGE_CLI_ROOT` selects a complete CLI package,
`INSPECTION_PAGE_DIST` selects Page output, and `INSPECTION_PAGE_EVIDENCE_ROOT`
selects the run evidence directory. These selections do not rebuild or replace shared
output. The scenario
and evidence entry are [owned here](.docs/file-feedback.md); the resource increment
has [actual browser/API/CLI evidence](.docs/file-resources-evidence/README.md). The following Issue-only
options apply to hosts that have not selected file feedback and to separate Inspection
audit results.

V2 hosts may supply `formatIssueHandoff(issue): string` to `mountInspectionPage`. This pure callback receives the saved original Issue and returns the host's reading recipe. Save results and history show “复制给 Agent”; copy performs no reads, notification or mutation and retains a manual-copy fallback. Without it, the existing loaded-summary action remains. Repository CLI paths belong to the consumer; see `examples/harness/feedback-handoff.mjs`.

`@dancingai/inspection-page` is an explicit development-page application. It composes the public inspection controller, React presentation and dedicated browser connection without importing standalone DevTools. The default v2 experience keeps the current object visible across feedback, details, checks and saved history, using the original canonical Issue and recovery semantics.

See [Inspection Studio](../../../.docs/designs/inspection-studio.md) for the current Page renderer and its shared feedback panel.

Picking highlights only the component under the pointer. The separate **布局** toggle explicitly reads component layout boundaries while leaving business clicks active; it reports bounded coverage and closes before picking or when its original page scope ends. [Follow-up evidence](.controller/runtime-ui-v2/selection-layout-evidence/README.md) verifies this separation against the real Runtime.

For a fresh UI design, use the [Runtime UI product and API brief](.docs/runtime-ui-design-brief.md), which describes goals and capabilities without prescribing presentation. The separate [capability-gap investigation](.docs/runtime-ui-capability-gaps.md) traces incomplete contracts and integration boundaries to source.

```ts
import { debugToolsPlugin } from "@dancingai/vite-plugin";
// In the application's Vite configuration:
debugToolsPlugin({
  projectId: "my-project",
  serverUrl: "ws://localhost:5177/runtime",
  reviewPageHostEntry: "@dancingai/inspection-page",
});
// Use resolve.dedupe = ["react", "react-dom"] and optimizeDeps.include = ["@dancingai/inspection-page"].
```

Open the development page with `?dancingai=true`. Client retains this origin-local opt-in for subsequent reloads and queryless navigation. `?dancingai=false` disables it. If storage is unavailable, only an explicit activation query applies. Vite resolves the default mount after this activation check; production excludes the entire debug entry. This application does not install another Client, replace business DOM or start a Server. The [real example](../../.tools/inspection-development/examples/react-basic/vite.config.ts) selects it explicitly.

For manual composition, use `mountInspectionPage(clientBridge, {serverUrl, closeHost, onNavigate?})`. The bridge and `closeHost` come from the accepted Client page-host lifetime. Optional `document`, `parent`, `restoreFocus`, `className`, socket factory and timeout select local implementation details. The [public declarations](src/index.ts) own exact fields. The default mount is local/anonymous; authenticated hosting is separate.

The optional `onNavigate` receives the controller's semantic component/review/Issue intent. The destination must revalidate identity. With no callback, external-navigation controls are absent; saved-context reading remains available locally. `navigationLabels` can describe the chosen destination. No private DevTools route is assumed. The legacy DevTools adapter supplies its explicit URL mapping and labels over the same application.

```mermaid
flowchart LR
    V[Vite explicit entry] --> H[Inspection page application]
    C[Client host bridge / close] --> H
    H --> T[Public dedicated client transport]
    H --> F[Public headless page controller]
    H --> U[v2 page workspace / explicit v1 renderer]
    F --> T
    U --> F
    H -. semantic callback .-> N[Host navigation]
```

Mount owns one sibling element and dedicated transport. User removal asks Client to close its host first (releasing interaction/resetting Overlay), then disposes controller, renderer and transport and removes the sibling. Direct disposal/replacement invalidates old requests and releases only owned resources. Business Runtime, application roots and history remain separate. React/ReactDOM stay peers, with one deduplicated renderer selected by the host. The public renderer can also be composed independently when an application already owns a controller/connection.

An optional `onClose()` supplies the host's user-close presentation policy. A host with an existing reopen action may hide its owned container, cancel an active picker and focus that action while preserving the same mount, composer, drafts and unknown attempts. Reopening unhides the container and calls the original `mount.open()`; it never creates a replacement Feedback owner. Without `onClose`, user close keeps the normal Client closure/disposal behavior. Pagehide, connection admission withdrawal and explicit disposal retain their original cleanup regardless of this presentation callback.

Build from `.tools/inspection-development` with `corepack pnpm --filter @dancingai/inspection-page build` after its capability dependencies. Use the [existing browser fixture](../../capabilities/inspection/vite-plugin/test/page-host-browser.mjs) from workspace root. [Design-context composition evidence](../../.controller/inspection-design-context/evidence/README.md) records the scoped current design-reading consumer, build and cleanup checks. Independent release/distribution is outside this application migration.

## Registered multi-project development pages

Select `reviewPageHostEntry: '@dancingai/inspection-page'` alongside Vite `localProject`.
The Node registration is `projectRegistration({origin, descriptorPath, pageClientOrigin: websiteOrigin})`.
The original descriptor must explicitly include that exact website Origin in
`application.pageClientOrigins`; `runtimeOrigins` alone grants no Client access.
The API supplies the original project/instance `inspectionClientUrl`, which this host
uses unchanged. No anonymous `/client` fallback is used in this mode. Missing page
admission leaves Runtime and the business site connected with the tool button disabled.

The host **打开页面工具** entry opens one workspace without a reload. v2 **收起面板** retains a compact anchor bar, current object, draft and results. **退出工具** offers retaining text or explicitly discarding an unsubmitted draft before disposing its connection and DOM. The explicit v1 renderer retains its previous circular entry behavior.
`InspectionPageMount.open()` expands and focuses the original task without submitting,
selecting or replacing it. The Vite launcher stays hidden while this mount exists.
No page application code is evaluated before explicit or retained activation.

The registered host accepts only the UI event `harness:page-tools:open` on Document,
with `{requestId}` (nonempty, <=128 chars), and replies `harness:page-tools:opened`
with `{requestId,status:'opened'|'unavailable'}`. This carries no credentials, target,
or mutation authority; the original current admission must exist. Browser owns its
exact Document/proof validation before sending. Mount replacement and entry disposal
remove the old listener/mount; stale opens cannot bind a replacement page.

Connection/session/endpoint withdrawal closes the owned mount. In registered mode,
disconnecting a previously admitted page Client also removes its DOM and releases
interaction while the business Runtime remains independent. Initial connection
preparation is not treated as withdrawal. Reopening requires current admission.
An unknown submission is never automatically replayed.

In v2, **改选对象** borrows the original interaction lease; **框选区域**, **整个页面** and component search all feed the same draft controller. **对象详情** composes real state, visual, operation and structure capabilities; **检查** runs explicit audits and canonical finding promotion. **回看** reads original Issues, screenshots/reference images, and revision-bound resolution. The optional v1 `componentDetails` slot retains the previous operation workspace. A saved Inspection Issue is not Feedback acceptance.

React/ReactDOM remain host peers. Production excludes the debug entry and both presentation implementations. For v2 browser verification, build fresh output and set `INSPECTION_PAGE_ARTIFACT` to its absolute directory before running `node apps/inspection-page/test/v2-browser.mjs` from repository root. See [build outputs and test inputs](../../.tools/common-development/artifacts/README.md). The same selected output supplies the mount and screenshot provider; prepared public packages supply Client/Overlay dependencies. The previous `page-host-browser.mjs` contains v1 selectors and requires an explicitly v1 wrapper when exercising that older UI.

## Default feedback images

Select the public screenshot provider through an application-owned Vite entry:

```ts
// src/inspection-screenshot.ts
export {default} from '@dancingai/inspection-page/screenshot-provider';
// Vite debugToolsPlugin options:
// screenshotProviderEntry: '/src/inspection-screenshot.ts'
```

This provider is independent of the page panel mount and runs only for an explicitly requested
preview or Issue screenshot. Browser-initiated comments first use the extension's single-use,
Document-bound visible-tab capture. Development-page component captures use
`html2canvas-pro@2.5.1` to render the complete component bounds, including portions
above or below the viewport, at the original layout width without scrolling the live page.
The provider advertises `componentCapture: 'full'`; retained `component-full` sampling
records those complete CSS bounds independently of bitmap downscaling. Providers without
this capability and host-authoritative screen captures retain viewport-intersection sampling.
For regions without extension authorization the provider renders and crops the visible DOM;
page comments retain page identity and capture the current viewport. DOM rendering
cannot reproduce inaccessible iframe contents, protected video or a tainted canvas.
It excludes the page tools, caps DOM work at 12,000 elements and bitmap work at
4,194,304 pixels, and fits PNG/WebP into the existing 262,144-character base64 budget.
Navigation, scrolling, viewport changes, cancellation and timeouts withdraw results.
An image failure remains independent of saving the comment.

Explicit **添加页面截图** acquisition requires a page image: failure reports a recoverable
message and preserves the draft and existing materials without adding an empty reference.
Successful whole-page image references are labeled **页面截图** and disclose the retained
image preview. Ordinary development subjects marked `data-dai-dom-surface` are readable
by the DOM renderer; inaccessible closed-shadow subjects still require native capture.

The renderer puts its temporary clone iframe in a closed shadow sandbox. The reserved
`data-dancingai-screenshot-sandbox` root is fixed, zero-sized, hidden and strictly
contained; Client excludes only that root's insertion/removal from visual mutation
invalidation. Business DOM changes, mixed mutation batches, sandbox attribute changes
and layout/session/Document checks remain active. Every result, error and cancellation
removes the sandbox, and the renderer receives the original request's cancellation.
The renderer's first range measurement also inserts/removes a known `boundtest`
probe synchronously. Client ignores only a complete pair in one observer delivery
with the exact supported probe shape; persistent probes and mixed business mutations
still invalidate the result.

The extension bridge exchanges `capture`, `accepted`, and `result` on
`harness:privileged-screenshot/1`, correlated by a fresh request ID and same-window,
same-Origin messages. Its host remains responsible for exact Chrome Document and
permission checks. A missing extension or explicit `extension-capture-not-authorized`
uses DOM capture; other admitted bridge failures never trigger a second capture.

## Authenticated remote page tools

`mountInspectionPage(bridge, {inspectionClientUrl, authentication, closeHost})` accepts the existing independent `DevtoolsAuthenticationOptions` contract from client-transport. An authenticated mount requires an explicit admitted `/client` URL; it does not derive Client authority from the Runtime URL, Runtime ticket, or `dancingai` preference. The owning transport validates exact binding, current origin and ticket lifetime and acquires a fresh ticket for each connection attempt. Page disposal/pagehide cancels acquisition and releases the owned socket; connection withdrawal closes the mounted Page. The default remote helper reuses the explicitly entered project token across reloads; failed access offers replacement and outages offer retry without replaying mutations. The lower-level explicit-approval host remains optional.

The [Vite remote helper](../../capabilities/inspection/vite-plugin/docs/remote-development.md) supplies this contract for Vite and vinext development. Remote page capture and portable Agent copy require no Workbench and acquire no local directory or file-save authority. File feedback remains a separately supplied explicit capability.

For saved Issues the remote helper also supplies `formatIssueHandoff`: useful original text and a unified Server reader link with exact project/Review/original Runtime/Issue identity. The link requires separate Server access and contains no credential, local path or CLI installation recipe. Copy neither reads remote details nor notifies an Agent. An Issue from a different project is refused; retained Issues keep their original Runtime session. The configured Review must be the Review through which the Issue was admitted. Unsaved context copy remains portable full text without a saved-record link. See the helper's [saved handoff contract](../../capabilities/inspection/vite-plugin/docs/remote-development.md#saved-issue-handoff) for deployment requirements.

## Cooperating iframe targets

The default v2 workspace uses one complete Page per Document. Same-origin children
are automatically installed through the public browser mount; existing owners are
reused. The target navigation enters the child's original DOM/React/CSS/Notes tools,
which remain inside that iframe viewport. Returning preserves drafts. `frames: false`
disables automatic discovery and collaboration.

```tsx
// Parent
<DancingAI frames={{allowedChildOrigins: ['https://preview.example.test']}} />
// Child (cross-origin only)
<DancingAI frames={{allowedParentOrigins: ['https://workbench.example.test']}} />
```

Script mounts use the same `frames` object, or `data-allowed-parent-origins` and
`data-allowed-child-origins` JSON arrays. Cross-origin children must have their own
installation and both exact HTTP(S) origins must be allowed. The presentation-only
MessageChannel does not proxy Runtime requests, submissions or credentials. Each
Document keeps its original Runtime, Notes and service admission. Automatically
installed same-origin children inherit only a public service destination hint.
`mount.controller` and `mount.activeController` both remain local in v2; the old
read-only frame-controller adapter is retained only for legacy v1 consumers.

The original picker transfers into accessible same-origin frames; cross-origin tools
are entered through target navigation. Feedback includes the target Document and frame
ancestry, while coordinates and screenshots belong to the child viewport. Local-only
use retains browser storage, copying and JSON export including original image bytes.
Disallowed storage falls back to memory with a visible warning. Navigation/removal and
owner replacement revoke old peers and presentation requests without replaying writes.

Discovery covers up to 64 iframe children, 64 readable DOM roots and 10000 visited
elements per Document, including open shadow roots, and 32 explicit origins. Nested Documents discover their own direct children. Opaque origins do not
collaborate across windows; script-enabled opaque children may work independently.
If scripts are disabled but the parent can access the Document, the parent adapter
provides DOM feedback. If both scripts and access are prohibited, inspection is
unavailable. Clipboard, image capture, downloads and extension injection still obey
browser policy. Closed shadow interiors are inaccessible; newly attached open roots
are discovered on DOM changes or pointer entry.

The extension's explicit action uses admitted all-frame document IDs and optional site
permissions. No parent script bypasses the same-origin policy. Full examples,
scenarios and verification commands: [iframe integration](../../../examples/iframes/README.md).
Authenticated service hosting retains its existing independent contracts; cross-frame
collaboration does not grant an authenticated session to another document.

Authenticated Page session discovery uses the canonical `server.list_authenticated_sessions` result and its original Runtime wrapper. It admits only the bridge's exact current Runtime ID in the approved project and origin, and fences pending reads and usable scope by the Client authority generation and expiry. Local anonymous connections keep `server.list_sessions`; rejected or withdrawn authenticated authority never falls back. The same admission applies to v2 tasks and the legacy component-operations view.

## 想法工作区

当前 **想法** 面板通过公共 `@dancingai/feedback-ui/ideas` 组合写想法／查看想法页签、
可选标签和原 ContextComposer。正文即可记录；标题、引用、附件和标签均可选。
每条有独立草稿，列表支持搜索、标签及本站／全部筛选，并可逐条复制给 AI。
Page 借用共享标题栏作为拖动区域，保持一处页签、新建与关闭入口。

普通 Page 的集合保存在当前 origin 的 IndexedDB，通过同一事务内的原 revision CAS
保护并发写入；不依赖普通 LAN HTTP 上缺失的 Web Locks。subject 使用内存。本站按 hostname 精确匹配，忽略端口及协议，
全部仍受 origin 和原服务／空间／身份范围限制。首次空库通过一次库写入纳入旧单稿，
保留原 key；旧想法库也保留原 localStorage 字节，首次写入后若旧页面改动原库则拒绝覆盖并保留两份数据。旧稿没有来源时不使用当前网页冒充。保存冲突保留编辑和复制入口。
本地记录、复制与显式服务提交独立，未知结果沿用原请求恢复规则。

公共组件合同见 [想法组件](../../capabilities/feedback/ui/src/ideas/README.md)，
实际截图及限定验收见 [实施说明](../../products/.sketches/ideas-panel/implementation.md)。
原生 IndexedDB 事务、HTML Inspection 及真实 React ToolPanel 的临时浏览器
场景入口是 `npm run test:ideas:browser`，持久化边界为 `node test/ideas-storage-browser.mjs`；先按本包源码准备流程提供公共依赖。

## Independent context draft

**想法** opens the shared collection; each entry uses the original
`@dancingai/feedback-ui/context-composer` document.
**浏览结构** opens the public component explorer at one effective layer with technical
nodes hidden. Focus, expansion and closing the explorer leave the draft intact;
only **引用** reads and freezes a component. Successive references retain their
original component, source, session and observation time while the body stays editable.
The host validates existing summary/state RPC responses and checks the original
admitted scope before and after awaits. State is bounded to 48,000 JSON characters;
unavailable, invalid or oversized state is recorded as a gap.

Direct Page drafts use origin-local storage and Web Locks for revision CAS. A conflicting
write or malformed stored value is preserved for explicit recovery; storage denial or
missing Web Locks is reported instead of claiming persistence. The inspectable subject
uses isolated memory. The shared composer owns five-second save coalescing and
best-effort exit flushing; browser teardown cannot guarantee an asynchronous lock/write
completes. Copy and JSON export contain actual frozen references; numeric markers are
not remote retrieval IDs. This draft is independent of **提交到文件** / **保存记录**,
whose original controller, file admission and unknown-save recovery remain in place.

Scoped adapter and shared-composer adoption checks live in
`test/context-workspace.test.ts`; formal built-output Runtime/browser adoption remains
product-integration-owned.

Page's Runtime adapter implements `InspectionProvider` from
`@dancingai/inspection-context`. Explicit references now carry a bounded structure lane
as well as the component snapshot, with independent observation times and non-atomic
sampling disclosed. Optional `contextRetention` on ordinary and experience mounts is
the shared composer's `retain` callback: the host explicitly supplies the admitted
service adapter. It is independent of `fileFeedback` and absent by default, including
subject mode. Retention failure keeps the local capture; only a successful service
response supplies a durable address/reader URL. Without this port, JSON export remains
the portable full-reference handoff.

## Two-panel composition

The current launcher opens **想法** and **Inspection** independently. The ideas editor
contains one shared body/reference editor, attachments, copy/export, and optional file
submission. File storage is a submission destination, not a top-level task. Inspection
embeds the component tree and exposes focus, source, state and checks without selecting
or resetting Feedback. Its **保存上下文** / **复制引用** workflow works before a
Composer exists; **添加已保存引用到反馈** reuses the saved capture without importing it
again. Old drafts remain available through explicit recovery inside Feedback.

The host's `contextRetention` callback remains the sole retained-context service port.
File submission uses the bound client's `submitFeedback` with frozen references as a
JSON material, without requiring Runtime selection or inventing page observations.
Unknown results preserve the original journal and block replay across reload.
[Current composition, evidence and limits](.docs/context-workspace.md) supersede the
older object-task and layout-toggle descriptions above.

Injected floating Feedback and Inspection panels move from their header's free
space. Each retains its own position through close/reopen, picking and foreground
switches; viewport resize keeps the header reachable. Header buttons keep their
normal actions. Inspectable subject panels remain embedded. Position retention
lasts for the mounted tools, without storing positions across a page reload.

## Design context

Both `mountInspectionPage` and `mountInspectionPageExperience` accept `designContext: {reader, context, resourceBaseUrl?}`. `reader` is the native `createDesignReader(publication)` from `@dancingai/inspection-design-context`; `context` is its explicit project/revision/document/page admission. The host owns loading and replaces/remounts this input on publication or admission changes. Page borrows it and never creates a second Runtime or design store.

HTML Inspection reads only the selected element's explicit design markers; missing/ambiguous/stale/invalid associations remain visible. Its **设计目录** also browses authored subjects without requiring a page or element binding. Runtime Inspection maps the existing `useSiteId` to the canonical `use-site` namespace; authors/build adapters must publish an explicit matching binding. It does not treat that address as a persistent design ID or infer identity from names.

Resource URLs use the canonical publication-relative resolver. Supply the publication's final response URL in `resourceBaseUrl` for fetched data. When omitted, each public mount snapshots `document.baseURI`; later navigation or `<base>` mutation does not silently relocate existing links. The [engineering example](../../.tools/inspection-development/examples/design-context/README.md) shows the real Vite/Page composition. This functional disclosure uses current Page primitives; new visual direction remains separately reviewed.

### Connected submit and host boundaries

The shared editor exposes one primary action. Connected sends through the original
service journal; disconnected finishes the local idea. Failed or unknown remote
results retain the draft and original request for lookup and never become local
success. The SDK service module is a headless locator, admission and submission
adapter. Its obsolete connection card, settings panel, styles and DOM container
have been removed. Connection is attempted once by default, never submits by
itself, and is withdrawn on logout. Use `service.spaceId` for multiple destinations.

The shared toolbar exposes the configured management URL.
Runtime's connected composer and service recovery remain: they are part of the
shared feedback workflow. Browser still owns its injected launcher/explorer
composition; [that remaining migration](.inbox/injected-ui-unification.feedback.md)
is open. Source checks and the real SDK journey are organized in
[test/service-feedback](test/service-feedback/README.md) and
[test/experience](test/experience/README.md).
