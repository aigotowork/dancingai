---
scope: stable-client-lifecycle
module: client
status: current-phase-8-ecosystem-context
owner: client-maintainers
audience: maintainers
related: [../README.md, ../src/install-debug-tools.ts, ../src/identity/identity-lifecycle.ts]
last_updated: 2026-08-09
---

# Client Lifecycle

## Development Console namespace

The synchronous installed facade is published at `window.dancingai.runtime` only in a
realm with a Window. Publication uses the same `InstalledDebugToolsInstance` stored in
the singleton slot; it creates no second Client, Core bus, component index or connection.
`getDancingaiNamespace(view?)` only reads an existing object and accepts an explicit
Window for same-frame host composition. The namespace is extensible: hosts may attach
their own guarded properties, including Feedback, without changing Runtime ownership.

An existing object is reused without replacing its fields. An occupied `runtime` slot
or a non-object global refuses publication and rolls back the new installation.
Disposal removes `runtime` only if its descriptor still contains this instance. It
deletes the global namespace only if Client created that object, it is still the
Window's object, and it has no remaining string or symbol keys. Disposal cleanup runs
even after a dependency reports failure. An external replacement root is never
deleted. Repeated installs return the same facade; disposal and reinstall publish a
new one. The existing Vite production exclusion remains the only injection policy.

`runtime.components` has no retained state. `list` borrows a copied current snapshot;
`read`, `readState`, `discoverOperations` and `invokeOperation` acquire the original
same-Document automation lease for the duration of each call. Exact `{componentId}`
targets match only current committed records. Semantic targets continue to require
authored metadata. Discovery exposes copied descriptors; invocation re-resolves,
re-discovers and selects exactly one fresh grant, then awaits its terminal result
before releasing the lease. Core remains the sole safety, confirmation, argument and
effect authority; no automatic retry follows an unknown outcome. Original borrower
APIs and their freshness/revocation rules are unchanged.

## Component exploration during ordinary commits

The bounded structural inventory is a temporal overview. Ordinary React commits may advance the Core index generation while the same mounted component IDs survive. Client measures at most 200 original IDs, then takes one synchronous bounded graph refresh if the generation advanced. Only original IDs with the same use-site retain measured geometry; removed/replaced IDs lose it, and new IDs wait for the next inventory. Descendant unions use the final committed graph. Every awaited read still checks the original Document/session/provider admission and rejects mismatched highlight IDs. This does not relax atomic component-detail, state or retained-evidence capture fencing.

Inventory geometry yields to a real browser task before the next target once its
current slice has consumed approximately 50 milliseconds of elapsed time. One
zero-delay timeout owns that continuation; only one is pending at a time and at
most 199 are scheduled for 200 targets. There is no repeating scheduler,
subscription or timer after the final target. A resolved Promise alone is not a
task boundary. The original admission guard runs before scheduling, inside the
queued continuation and again after resumption, so cancellation or scope withdrawal
in the gap rejects the inventory before another target is borrowed or a result is
published. The existing guard supplies cancellation; this method does not subscribe
to a new signal or claim it can pre-empt a synchronous borrow. The queued timeout
runs once even when its guard refuses the continuation, leaving no pending timer.

Each target still invokes the original association independently and proves current
membership afresh. Target order, the 200-target/1,000-record bounds, graph refresh and
identity/use-site retention rules remain unchanged across task gaps. This scheduling
target limits uninterrupted repeated work where possible; an individual borrow,
graph read, projection or validation can still exceed it. It neither reduces total
membership work nor guarantees inventory latency, a physical frame period or a
particular device's responsiveness. No membership or DOM evidence is shared across
calls or tasks.

## Independent component details

The existing `get_component_exploration` method accepts `{kind: "detail", componentId}`.
Protocol's `ComponentDetailResult` keeps props and DOM as independent found/unavailable
lanes, with the exact requested mounted ID and one millisecond observation timestamp.
Source and Hook state retain their separate APIs. Client waits for the current capture
and fences connection, abort, original Document and index generation before publishing.

Props come from the native association's committed-current read. DOM roots are borrowed
synchronously from that same association; Client reuses the public Capture
`readElementContext` API for bounded sanitized DOM semantics. Owned text traverses at
most 1,000 nodes and 4,000 characters across at most 16 roots, excluding indexed child
owners, controls/editors and executable content. Semantics failures retain independently
readable owned text with a gap. Shadow/frame interiors, generated content and browser AX
identity are not claimed. No selection, operation, subscription, state read or retention
is triggered by this observation.

This document is the stable design authority for the delivered Client installation,
identity, reconnect, failure, and disposal behavior. The
[public overview](../README.md) summarizes supported use; the local Controller keeps
mutable delivery state and historical evidence.

Current scope is Phase 1 transport, Phase 2 component identity, Phase 3 overlay
composition, local Phase 4-6 provider/RPC composition, Phase 7 browser evidence and
Review-to-Issue composition, and Phase 8 anomaly, visual snapshot/diff, representative
Adapter, dynamic ecosystem context, and style-hint composition. Vite generated-entry
delivery of the ecosystem integration and real-browser acceptance remain owned by
downstream tasks.

## Local project development connection

Optional `localProject` owns immutable project identity, safe endpoint acquisition and status callbacks. Its contract is [LocalProjectConnectionOptions](../src/connection/local-project-contract.ts). Node supplies identity before business renderer evaluation; `local-project-lifecycle.ts` synchronously creates the existing provider/React installation with deferred connection. No socket or session is invented while registration is pending.

One attempt has a ten-second acquisition/registration deadline. Failure publishes offline state and retries from 500 ms up to a 5-second interval. Only validated Server registration publishes `connected`; component readiness is a separate observed field. Connection loss reacquires the scoped URL and replaces the old connection through existing Client cleanup, preserving project and installation identity. A changed project is refused until a new installation; no business RPC is replayed. The current `ready` represents one attempt rather than silently waiting forever.

`LocalProjectConnectionError` carries a finite failure code. Status publishes its safe diagnostic and next step rather than arbitrary Node/transport exception text; unknown failures are classified by acquisition, projection validation, socket establishment or deadline. The last diagnostic remains present during retry acquisition and clears on acknowledgment. Removal, configuration conflict and missing original stores remain distinct; observing `removed` never grants restoration authority. Suspension and disposal retain their own presentation and cancel all attempts as before.

BFCache suspension aborts acquisition, clears retry/status timers and suspends the original connection. Restoration starts a new attempt. Disposal additionally releases the installation and suppresses late ignored-abort results. Optional presentation exceptions never control lifetime. Lightweight presence reports current route/URL/title, advertised capabilities and component readiness after acknowledgment; reading these fields collects no component tree or screenshot. The plain local and authenticated modes do not automatically opt into this policy.

## Local project binding

Optional `projectId` fixes the installation evidence/Issue/Document-proof scope independently of the display `appName`. It is supplied as Runtime WS `expectedProjectId`; the Server still assigns session scope, and mismatch rejects readiness before publishing a ready session. Omission retains the legacy appName fallback. Binding is immutable until disposal; this option is rejected alongside authentication, whose trusted binding remains authoritative. No browser label or option grants remote authorization.

## Authenticated composition boundary

The [authenticated bootstrap model](authenticated-bootstrap.md) owns the additive host and failure contract. The public singleton facade is in `install-debug-tools.ts`; public option normalization is in `client-install-options.ts`; concrete scope/provider construction is in `client-runtime-installation.ts`; `authenticated-client-lifecycle.ts` owns abortable ticket attempts. The synchronous sequence below describes omitted-authentication local behavior. Authenticated installation reserves the singleton immediately, validates trusted bootstrap before constructing producers, and binds session handlers/document proof/collectors only after matching authenticated readiness. React identity may start before transport readiness; neither `ready` nor application renderer startup waits for component identity.

Authenticated replacement immediately suspends the old connection and collectors and clears document/session evidence before asking the host for another ticket. Successful same-binding replacement preserves the Core instance and React identity; rejected bootstrap/readiness disposes that runtime. A terminal notification after readiness suspends the current connection until an explicit replacement. Visual freshness remains installation scoped and does not collect evidence while disconnected. Cancellation rejects promptly even if a host supplier ignores its signal; late results never construct a runtime. Binding changes require disposal and reinstall. No ticket or pending mutation is replayed.

## Responsibility Model

One Client installation coordinates capabilities without taking ownership away from
their packages.

| Authority | Owner | Client relationship |
| --- | --- | --- |
| Browser installation epoch | Client | Suppresses queued or late work after terminal transition and identifies the active singleton. |
| Definition generation | Vite definition source | Client subscribes before reading, validates and clones complete snapshots, and never rolls the active generation backward. |
| React identity/Fiber association | Runtime React producer | Client installs one producer, supplies definitions, requests full captures, and disposes it. |
| Index generation | Client identity lifecycle | Allocated immediately before each full capture and echoed through Runtime React into Runtime Core. |
| Component index and dependent cache invalidation | Runtime Core | Client submits one complete snapshot through the public atomic replacement contract. |
| Component-query readiness | Client to Runtime WS port | Reads live identity state without delaying transport registration or unrelated runtime methods. |
| Overlay association | Client over Runtime React lease | Resolves points to copied component IDs and synchronously borrows bounded DOM roots only long enough to copy viewport boxes. |
| Overlay command/event binding | Client over Runtime WS ports | Registers exactly one typed handler set per active connection and emits only ready, component selections with the current session attached by Runtime WS. |
| Overlay surface and click policy | Overlay Agent | Client supplies query/selection ports; Overlay owns observe/pass-through inspect behavior and isolated rendering. |
| WebSocket session and pending RPC work | Runtime WS | Client creates or replaces one connection and invokes its public disposal contract. |
| Hook/state, operation, evidence, and visual provider registration | Client over accepted public ports | Client registers Core providers and connection handlers; Runtime React, Adapters, and Runtime Visual retain domain behavior. |
| Browser interaction/network/error collection | Runtime Browser | Client installs the public collectors once and injects Core's timeline sink plus component attribution; Runtime Browser owns browser hooks and bounded records. |
| Local console-error resource reads | Client over Runtime Browser/Core | `readConsoleErrors` projects copied retained error payloads for the exact original Document; `createConsoleContextReader` supplies one bounded ordinary-HTML fallback and releases it on Runtime ownership, navigation or disposal. No second collector, wire store or debugger history is introduced. |
| Browser visual freshness invalidation | Client composition | One installation-scoped observer binding reports neutral scroll, resize, DOM mutation, and root-resize changes to Core's public visual invalidation facade; it performs no collection or polling. Insertion/removal of the page provider's reserved `data-dancingai-screenshot-sandbox` root is excluded when fixed, zero-sized, hidden and strictly contained. Its closed shadow isolates renderer internals. Exact html2canvas-pro 2.5.1 range probes are excluded only as complete transient body insert/remove pairs within one delivery. Business nodes in mixed batches, persistent lookalikes and root attribute changes still invalidate. |
| Review Issue and timeline RPC binding | Client over Runtime Core and Protocol | Client binds five handlers to the active connection epoch, forwards canonical mutation identity to Core, projects Core-captured route/URL and evidence through guarded Protocol DTOs, and clears Core's session-scoped Issue/timeline state once on loss. |
| Runtime Review session and plan | Client | One monotonic session epoch feeds the shared preview/create planner, Screenshot/style freshness, interaction ownership, and stale-result checks. |
| Screenshot provider composition | Client over Runtime Visual and Core | One optional generation source supplies an atomic provider/host aggregate. Legacy capture keeps the copied anchor path; host-authoritative capture supplies an exact correlation to Runtime Visual, which derives scope and freezes the anchor. Client maps outcomes to Core and owns readiness, abort, capability and registration cleanup. |
| Grouped style attribution | Client over Runtime Visual, Vite hints, and Adapters | Each request samples one pre/post freshness tuple, collects only copied evidence, isolates Adapter outcomes, delegates merge policy, and passes the exact Protocol guard. |
| Interaction and compact page host | Client over Overlay and Protocol | One opaque current-session lease arbitrates optional page control. The UI-neutral host bridge is exact-query activated, rejects stale bridges, and closes in release/reset/mount order. |
| Document association proof | Client over Protocol and Runtime WS | One document-local observer accepts only the fixed challenge bridge from the installed Window and exact origin, records bounded five-second observations, posts the sequencing acknowledgement after recording, and atomically consumes a matching proof once. Pagehide/pageshow, session replacement, reconnect, and disposal invalidate observations and generations. |
| Adapter registry and health | Client over Adapters and Protocol | One installation registers the representative state, component, and style adapters plus the existing media reference; requests remain isolated and health is projected for the current session. |
| Ecosystem context generations | Client source lifecycle over Adapters package-root values | One optional dynamic source supplies bounded explicit state public APIs and package versions; Client reconciles slots/caches and copies current versions into fresh component requests without taking component-handle ownership from Runtime React. |
| Phase 8 visual evidence | Client over Runtime Visual and Protocol | The Phase 8 installation scope composes one ecosystem evidence authority for Adapter registry/state slots and one visual evidence authority for borrowed-root capture, bounded snapshot storage, and deterministic diff; one connection epoch owns four abortable handlers. |
| Vite style hints | Vite source through a Client install port | Client subscribes before reading, validates and copies monotonic full snapshots, preserves replacement/removal, and never imports the private Vite virtual module. |

This dependency direction follows the
[project architecture](../../docs/architecture.md). Client selects concrete
implementations; dependencies retain their internal state, validation, and side effects.

## Installation And Data Flow

[`installDebugTools`](../src/install-debug-tools.ts) is the only public composition
command.

```mermaid
sequenceDiagram
  participant V as Vite definition source
  participant C as Client
  participant R as Runtime React
  participant B as Runtime Core bus
  participant W as Runtime WS
  participant O as Browser Overlay
  participant E as Runtime Browser collectors
  participant A as Adapter registry
  participant G as Ecosystem context source
  participant X as Phase 8 visual authority
  participant T as Runtime Review composition
  participant H as Screenshot provider source
  participant Q as Review page host
  participant D as Document proof observer

  C->>C: normalize options and claim singleton
  C->>B: create ComponentDebugBus
  opt adapter context source present
    C->>G: subscribe before getSnapshot
    G-->>C: copied current context generation
  end
  C->>E: install collectors and visual freshness binding
  C->>B: advertise review-issues and timeline capabilities
  C->>T: create shared planner, session, interaction and RPC lifecycles
  opt Screenshot source present
    C->>H: subscribe before getSnapshot
    H-->>C: copied provider generation
  end
  opt definition source present
    C->>V: subscribe before getSnapshot
    V-->>C: complete definition snapshot
    C->>R: install producer with validated definitions
    R-->>C: commit/DOM/definition invalidations
    C->>R: refresh(index generation, definition generation)
    R-->>C: complete generation-bound component snapshot
    C->>B: replaceComponentIndex(snapshot)
    C->>R: acquire one producer provider lease
    C->>B: register request-time state/operation/visual providers
    C->>W: advertise typed Phase 4-6 handlers after provider registration
    C->>A: register representative adapters and current satisfiable state slots
    C->>X: create one request-time anomaly/snapshot authority
    C->>W: advertise typed Phase 8 handlers after authority activation
    C->>T: activate Screenshot/style owners after identity commit
  end
  C->>R: lazily acquire producer-scoped association lease
  C->>O: lazily create one browser overlay with query/selection ports
  C->>W: connect with bus and optional readiness port
  W-->>C: register typed overlay handlers
  W-->>C: register Issue and recent-timeline handlers
  W-->>C: register plan, Screenshot getter, style and interaction handlers
  W-->>C: ready session promise
  D->>D: observe fixed challenge from current Window/origin
  D-->>W: prove_runtime_document on exact current connection
  opt persisted page-tool activation
    C->>Q: mount copied session/interaction bridge
  end
  O-->>W: component_selected or review_selection after a ready selection
```

Imports are side-effect free. Construction happens only after an explicit install call.
The first active call stores its instance on `globalThis`; repeated calls return it and
ignore later options. Synchronous connection-construction failure rolls back identity
ownership before the error is rethrown.

When no definition source is provided, identity is `disabled` and Client preserves the
Phase 1 transport path without a component-query readiness gate.

## Remote point reading

The connection also registers `get_component_at_point` using the same public React association query port. `activate()` advertises `component-at-point` only after the provider lease exists. This read creates no Overlay or interaction state; it validates point params/result and checks the original connection/abort fence before and after resolving the point. Disposal removes its capability with the existing provider lifecycle. Browser uses it for its own finite, exact-Document picking surface.

## Overlay Composition

Overlay composition is lazy. Creating an installation registers the accepted inspect, highlight, and Review methods on the current Runtime WS connection, but it does not acquire the React provider lease or create a browser overlay. The first inspect-enable or highlight command acquires the existing producer-scoped lease and creates one `createBrowserOverlayAgent` instance.

An inspect-enable request that arrives while component identity is starting waits for the same installation's initial identity outcome before acquiring the association lease. After the wait, Client rechecks both the connection epoch and the Runtime WS abort signal before creating or mutating the Overlay. Only a committed identity may return an enabled result; unsupported, failed, aborted, replaced-session, unavailable-association, and Overlay failures retain Runtime WS's fixed handler-failure boundary. Repeated enable requests reuse the one Overlay and one association lease.

The Client query adapter keeps browser details local:

- `componentAtPoint` calls `document.elementFromPoint`, then returns only the copied
  component ID from the association port.
- `componentHighlight` synchronously borrows the association's bounded DOM roots,
  copies finite viewport rectangles, and releases every DOM reference before the call
  returns. Unsupported, stale, released, disposed, unmounted, or empty results clear
  or omit highlight evidence.
- Inspect component selections emit `component_selected`; Review component and region
  selections emit `review_selection` with a Protocol-validated target.
- Selection callbacks ignore pre-ready/disposed connections. Runtime WS attaches the
  current session ID to each event envelope.

Inspect mode delegates to Overlay's `observe` pointer policy, so business clicks pass
through. A Protocol-valid highlight request whose normalized component ID is absent from
Core is an expected Client-owned failure and crosses Runtime WS through the authenticated
handler-failure contract. Invalid params, inactive lifecycle state, association/browser
failures, and unexpected Overlay errors remain ordinary failures and receive Runtime WS's
fixed safe fallback rather than arbitrary thrown text.

## Phase 4-6 Provider Composition

After the first identity commit, Client acquires the producer's one shared provider
lease. The lease is passed directly to Core registrations without retaining Fiber, DOM,
public handles, or Vite objects:

- `hook-state` registers one request-time Core state collector. Runtime React performs
  exact Hook/source-map lookup and returns a bounded Core-compatible snapshot;
  unsupported, stale, aborted, and disposed outcomes become explicit collector failures.
- `component-operations` registers the Runtime React discovery/invocation provider and
  a separate AdapterRegistry provider. Adapter requests receive only the React-owned
  request-scoped public context and never retain a handle in Client.
- `visual-context` registers Runtime Visual through the synchronous borrowed-root
  collector. Client copies the four Core visual value shapes and maps target/environment
  failures to Core unavailable results. The same provider supplies before/after visual
  evidence references for operation traces. Every visual RPC first asks the
  installation-scoped freshness binding to reconcile scroll/viewport/root metrics and
  pending mutation records, so an event queued by the browser cannot leave a stale Core
  cache hit; unchanged requests still use Core's bounded cache.

Each provider is registered before its RPC handlers and capability lease are activated.
Reconnect rebinds the active handlers while retaining Core providers and the React
producer. Disposal unregisters handlers/capabilities and Core providers before the
shared React lease is released.

Operation invocation projection keeps Core's immutable trace intact and constructs the
Protocol branch summary explicitly: success carries only `value`, rejection carries
only `category`, `code`, and `message`, and execution error carries only `code` and
`message`. The Protocol result guard then verifies that the top-level branch matches the
single terminal trace; malformed dependency results fail closed instead of crossing the
connection boundary.

Operation discovery projection maps Core's `found`, `not-found`, `unavailable`, and `error` discriminants directly into the additive Protocol union. `found` retains the normalized component identity, bounded operations, revision, cache status, provider failures, and truncation state; typed non-success branches retain only their correlated identity and bounded reason/code, message, and provider failures. Client validates the complete mapped result against the normalized request with `isGetComponentOperationsResult`, so unknown or malformed output stops at the handler boundary and Runtime WS emits its fixed safe failure while expected typed outcomes remain `ok: true`; Client never turns an unavailable or failed discovery into an empty catalog.

During a post-commit React invalidation, the identity lifecycle immediately fences the provider view and invalidates Core operation discovery before scheduling the next capture. Every React and Adapter request still performs the pre-entry generation check, so a request fenced before provider entry never reaches Runtime React. A successful replacement lifts the fence only after `replaceComponentIndex` commits that same index generation. For React invocation, Runtime React performs its final authorization immediately before executing the owned public effect; once that authorized effect returns, Client maps the returned typed result even if the effect itself synchronously caused the expected publication fence. Discovery and Adapter asynchronous work retain their fail-closed post-await generation checks because this task has no evidence that Adapter execution has the same final authorization boundary. Core's existing operation epoch/generation check still returns typed `collection-invalidated` for a request that crosses publication. No handles, retries, or synthetic catalogs are retained.

## Phase 7 Browser Evidence And Issues

Runtime Browser's public collectors are installed once per Client installation. Their
interaction, network, and error records are copied into Core's bounded timeline; the
optional React association port supplies honest component attribution without retaining
DOM or Fiber references. The same installation-scoped lifecycle owns one visual
freshness binding: window capture-phase scroll, viewport resize, bounded DOM
attribute/structure/style mutations, and document-root resize call
`bus.invalidateAllComponentVisuals()` before a subsequent request. The binding is
event-driven, never polls or captures, and retains no selected component DOM/Fiber
handle. A collector or observer installation failure rolls back the whole install.

The Issue lifecycle registers `review-issues` and `timeline` capabilities only after
the Core services are available, then binds `create_review_issue`, `get_issues`,
`get_issue_trace`, `resolve_issue`, and `get_recent_timeline` per Runtime WS connection.
Issue creation forwards the canonical `clientMutationId` with Client-owned project and
current connection session scope to Core. Core alone owns replay coalescing, retained
identity, conflict policy, evidence capture, and bounded mutation retention. Client maps
Core `created` and `existing` distinctly, keeps representable lifecycle failures exact,
and maps only Core's bounded Issue conflict union through the authenticated Runtime WS
handler-failure contract. Unrepresentable Core errors, malformed results, invalid params,
and unexpected exceptions remain on the fixed safe fallback.

Every result is checked by its package-root Protocol guard before emission. Portable
New Review Issue creation supplies a private `IssueScopeSource` to Core. Core invokes it
only after its original mutation replay check; Client does not keep a second mutation
cache. Each omitted host `route`/`url` option reads the current original Document's
pathname/href at that first creation. Explicit host fields remain fixed independently;
non-DOM installations keep the existing optional metadata behavior. The Core source
snapshot fences commit by original Document/window, URL and the existing Runtime Browser
navigation collector revision. A route change during collection, including an A→B→A
trip, rejects the entire creation as `collection-invalidated`; source loss does not
fall back to installation-time browser metadata. No new history hooks are installed.
Original pending/committed mutations and expired tombstones remain Core-owned, so
recovery does not sample a new page, collect evidence again or rewrite saved history.
Existing session/registry and screenshot viewport/provider guards remain in force.

Issue records copy optional route and URL only from the returned Core Issue; missing facts
remain absent and malformed facts fail closed. Session-ready observations set the Core
session. One terminal/unbind transition clears session-scoped Issue/timeline and mutation
authority before replacement binding, while connection-epoch checks suppress late results.

Browser capture-plan readiness comes from the installed collector lifecycle and becomes unavailable on suspension, failure or disposal. Readiness does not promise matching records. Core's component history filter excludes page-level network/error records without component attribution; Client preserves a successful empty browser capture as `captured` with zero references and an explicit scope limitation. It never upgrades temporal proximity into component causality or interprets an empty capture as proof that no network failure occurred.

Review selection remains distinct from inspect selection. Overlay owns pointer policy
and cancellation; Client only maps the public selection payload and forwards it to the
active connection. Terminal/unbind calls the public Overlay `reset()` boundary once per
connection epoch, restoring idle/pass-through behavior and invalidating pending Review
work.

## Phase 8 Anomalies, Snapshots, And Adapters

Phase 8 adds one installation-scoped composition boundary without moving domain policy into Client.
The ecosystem evidence authority owns the shared Adapter registry and registers the representative Zustand, React Query, AntD Form,
Tailwind, and CSS Module adapters plus the existing media reference exactly once. A deliberate
manual install may retain the static `adapterContext`; the dynamic `adapterContextSource` is a
mutually exclusive full-snapshot source. Client subscribes before reading, copies only bounded
explicit public API descriptors and library versions, and accepts monotonic generations. A
malformed later source value cannot replace the last valid generation.

Runtime React's request-scoped component public context continues to own component association,
mounted revision, and public handles. Client never merges installation-global public APIs into
that context. It copies the current normalized version table into a new request context before
each component Adapter discovery/invocation and rejects a result that settles after the context
generation changes. Context updates invalidate Core state and operation discovery caches, add or
remove only currently satisfiable state slots, and leave the registry, Runtime React producer,
visual authority, transport, and Client installation intact. A failing state/component Adapter
updates its own health and is skipped so healthy sibling adapters and Core providers remain
usable.

The visual evidence authority handles anomaly and snapshot requests with one Runtime Visual
collector over the existing shared association lease. Client never implements detector or diff policy. It adds current
project/session scope, immutable snapshot references, numeric measurements, bounds, and
Protocol limitations. Snapshot storage is capped at 64 copied values. It belongs to the
visual evidence authority, while its contents belong to the current connection session and
are cleared on terminal loss or replacement. The stateless visual evidence projection module
copies and bounds anomaly, diff, limitation, measurement, target, and Adapter health values;
it owns no lifecycle or mutable state.

The four Phase 8 handlers are connection-epoch owned:

- `detect_visual_anomalies` captures and detects only for the request;
- `create_visual_snapshot` stores one bounded copied context;
- `compare_visual_snapshot` delegates deterministic comparison and applies the wire
  change limit with explicit compared, missing, or incompatible results;
- `get_adapter_health` reads the installation registry and performs only request-time
  state/style detection when installed public context or hints exist.

Each asynchronous handler captures the current session and one epoch abort signal. An
unbind, unexpected terminal observation, reconnect, or disposal aborts pending work,
unregisters old handlers, clears old-session snapshots, and rejects a result that settles
late. Capabilities are advertised only after the visual/Adapter authority activates.

The public `createClientAdapterContextAuthority()` gives an application development integration
at most 64 registrations, public APIs, and versions. Each registration lease updates or removes
one owned contribution transactionally; duplicate handle IDs and conflicting package versions
cannot commit. Vite delivery of one stable authority and HMR/prune lease is routed through
[`REQ-20260809-020`](../.controller/requests/REQ-20260809-020-vite-ecosystem-adapter-context-entry.md).

The optional `styleHintSource` structurally accepts Vite's `getSnapshot`,
`getStyleSourceHints`, `getDiagnostics`, and `subscribe` source. Client subscribes before
the first read, validates total and per-entry limits, copies the highest monotonic
generation, and treats a full-snapshot omission as HMR removal. A malformed later update
cannot replace the last valid view. The subscription survives transport reconnect and is
released once during startup rollback or terminal disposal.

## Runtime Review Composition

Runtime Review extends the same installation authority; it does not create a second Client,
transport, evidence policy, or UI root.

One `ReviewIssueCapturePlanner` evaluates both `get_review_issue_capture_plan` and
`create_review_issue`. Preview evaluates current policy/readiness without collecting heavy
evidence. Creation reevaluates that same planner with the caller's explicit Screenshot opt-in
and converts the result into Core's evidence request. State, visual, operation, browser, and
timeline remain requested owner lanes; Screenshot omission is `not-requested`; anomaly and diff
remain honestly unavailable until an Issue contributor exists. Every plan/result crosses the
package-root Protocol Version 3 guards.

An associated region keeps its rectangle and mounted `componentId`: preview reports
`selected-component`, creation passes that ID to Core, and saved state/operation and causal
timeline/browser evidence use that component. An unassociated region reports `current-page`
and keeps Core's explicit page-scope limitations. Association does not mean that a geometric
crop establishes component ownership. Both preview and creation accept the same explicit
`includeScreenshot` boolean; preview never invokes the capture provider.

The Version 4 canonical Review methods share the installation session and transport epoch in
`review-rpc-lifecycle.ts`: `get_review_context`, `run_component_audit`, `get_audit_run`,
`detect_review_anomalies`, and `promote_issue`. The context handler projects Core's retained Issue
context directly. The retained-source coordinator invokes one bounded package-root audit runner or
Runtime Visual anomaly producer only for an explicit request, captures a Core freshness stamp,
maps only proven mounted component identities, and calls Core retention exactly once. Selector/page
targets remain unresolved evidence. Audit lookup and explicit promotion read Core's retained
authority and never start collection; injected provider options remain compatibility seams rather
than the default installation path. Provider absence returns the Protocol unavailable union from
the callable handler, and session loss or disposal withdraws all Review capabilities together with
the handlers.

Audit collection calls Audit Core's [`normalizeAuditResult`](../../audit-core/src/evidence/audit-evidence.ts) directly; [`audit-retained-projection.ts`](../src/review/audit-retained-projection.ts) is the single mapping into retained findings. It preserves help, complete structured locator, measurements, limitations and any explicit producer confidence in the existing bounded metadata. Page anchors remain page targets; element selectors remain source hints until Runtime React proves a mounted component association. Missing confidence remains absent regardless of severity. Internal fixtures may inject a synchronous raw `auditRunner`; the default is Audit Core's runner and both use the same validation boundary. Core assigns the run/scope identity and copies the result before Review RPC exposes it.

The current Audit Core runner accepts a whole `Document`, not a component subtree. A valid zero-finding result can produce a retained empty run. If the page has findings but none can be proven to belong to the requested component, Client returns `projection-unavailable` without retaining a falsely successful empty run. This differs from a missing or disabled audit provider; the UI explains the scope limitation and directs page-level review to the extension's Page Audit.

Retained-source `runComponentAudit` is the only Client audit collection path; the unused generic `runAudit` method and runtime provider/visual evidence audit branches have been removed. Runtime provider and visual evidence lifecycles retain their visual/state/operation responsibilities. The former `auditAdapterFactory` and public assembly exports have been removed as documented in the [migration inventory](../README.md#removed-deprecated-exports). The internal document, visual, retained-source and Review RPC lifecycle implementations keep their existing installation/session ownership and cleanup.

Component Audit admission is bounded by `MAX_COMPONENT_AUDIT_REQUESTS` (256 distinct IDs per
Client installation), including pending, failed and unknown operations. Reserve the ID before
calling the collector; matching in-flight calls coalesce, changed intent conflicts. Each admitted
operation collects at most once. A stale generation, cancellation or collection failure is terminal
for that ID; fresh evidence needs a new explicit operation. Unexpected retention exceptions keep
an unknown marker and continue to reject recovery instead of re-executing the scan.

The completed ledger stores only the original Core `runId`, not run summaries or findings.
Every successful retry re-reads Core: `existing` requires the original run to remain retained;
TTL/eviction return `expired`, and a forgotten Core expiry fact returns `not-found`. None permit
recollection. Core's own source budgets/clock remain authoritative. New IDs receive `capacity`
once the installation ledger is full, even after source expiry. Reconnect does not free slots or
forget IDs; old-scope requests fail session admission. Only terminal installation disposal clears
the ledger, fences pending work and removes all references. This deliberately finite policy avoids
unbounded tombstones and unsafe eviction of replay authority; it is not durable Audit history.

The document-association lifecycle in `document-association-lifecycle.ts` accepts only the fixed
Protocol challenge from the installed Window and exact origin. It validates the original
five-second deadline, records the challenge before posting the sequencing acknowledgement, and
atomically consumes one matching `prove_runtime_document` request. Page lifecycle transitions,
session replacement, reconnect, clock regression and disposal invalidate observations; the RPC
params never create proof.
The promotion provider must return the already committed Core Issue for the trusted scope and
request identity, allowing Server's existing Issue queue, list, trace, and `issue_created`
timeline to remain the sole retention authority. Client adds no finding store or local replay
layer.

The optional `screenshotProviderSource` is installation scoped and valid only with component identity. Client subscribes before the initial read, accepts monotonic full snapshots including an initial generation zero, and preserves the last valid generation after malformed updates. The existing provider-only snapshot remains the legacy injected-provider path. An additive host-aware snapshot atomically pairs the callable with one immutable support manifest and one explicit host authority source; no hidden global or dependency-private reach-through supplies browser authority.

```mermaid
stateDiagram-v2
  [*] --> absent
  absent --> bootstrapping: host-aware provider generation
  bootstrapping --> ready: host binding + support + session + identity current
  bootstrapping --> unavailable: bounded host/support failure
  ready --> replacing: atomic provider/host replacement
  replacing --> ready: validated replacement current
  replacing --> unavailable: replacement not ready
  ready --> bootstrapping: navigation/reconnect/viewport unsettled
  ready --> unavailable: host/permission/browser loss
  ready --> absent: prune
  unavailable --> absent: prune
  absent --> disposed: installation dispose
  bootstrapping --> disposed: installation dispose
  ready --> disposed: installation dispose
  replacing --> disposed: installation dispose
  unavailable --> disposed: installation dispose
```

| Transition | Client action before accepting new work |
| --- | --- |
| Provider register/update/prune or accepted HMR | Advance the atomic provider generation, abort older work, detach the previous host source and withdraw the capability/Core port while host-aware replacement is unresolved. |
| Host bootstrapping/unavailable/disposed, navigation/document replacement, tab/page replacement, scroll/resize/DPR/zoom change or authority generation advance | Abort the sampled host generation and withdraw host-authoritative capability/port; only a complete matching ready snapshot may restore them. |
| Session loss/reconnect/replacement | Advance the Client session epoch, abort host-authoritative work, withdraw readiness, then require the new session ID/epoch before restoring capability. |
| Terminal Client disposal | Publish terminal composite disposal, abort pending work, release capability then Core port, unsubscribe provider and host sources, and continue ordered cleanup after the first error. |

One capture samples the provider generation, ready host snapshot and current session snapshot without an async gap. Runtime Visual copies and validates the target scope, visible rectangle, viewport and exact host correlation before invoking the provider. Client rechecks installation/provider/host/session/visual facts before accepting the outcome; the host-authored provider must independently compare browser/page/tab/document/viewport/scroll/zoom facts before and after rasterization. Any transition maps pending or late work to the existing `stale-capture` optional lane, and no URL, DOM/Fiber object, selector, CDP handle, browser endpoint or bitmap byte enters capability metadata, logs or durable transport state.

Runtime Visual owns scope/correlation validation and complete artifact bounds; Core owns atomic Issue/reference commit, session-local bytes, idempotent replay and retrieval authorization. The getter projects only public bitmap fields and never leaks Core's internal reference shape. The provider-only legacy path omits correlation and remains behaviorally compatible, but it cannot represent the promoted reference path.

The exact copied declarations and validation behavior come from the [Runtime Visual host-correlation Response](../../runtime-visual/.controller/requests/RESP-20260810-001-runtime-visual-screenshot-host-correlation.md). Client's [Vite authority Response](../.controller/requests/RESP-20260810-025-vite-screenshot-host-authority.md) freezes the atomic named `screenshotHost` handoff, default-only omission semantics and last-valid HMR behavior.

Grouped style attribution is request scoped and uncached. Before collection, Client samples
session epoch, component/index/mounted identity, visual revision, hint generation, and Adapter
epoch. It copies current computed style and only identity-proven runtime declarations, exact
use-site hints, and failure-isolated Adapter outcomes. After async collection it samples the
same tuple again and also checks the adapter-context generation. Any drift rejects the whole
result as `evidence-stale`; evidence from different generations is never merged. Runtime Visual
owns stable ordering, conflict/unresolved grouping and bounds, while Client performs the final
Protocol projection without fabricating source locations, computed values, or hint kinds.

`isClientReviewPageHostActivation` is the package-root activation authority. Its [native contract](../src/page/page-host-lifecycle.ts) owns query parsing and guarded origin-local preference persistence; the [usage contract](../README.md#review-page-host-activation) specifies the stable key, duplicate precedence, storage failure and SSR behavior. An explicit true/false transitions the stored preference; absent/invalid input reads the existing preference. `openReviewPageHost` calls this same function before invoking `mount`; a disabled activation creates no host lease or bridge. One active mount receives a lease-scoped bridge with copied `waiting | ready | disposed` session state. Close/dispose releases only that mount, leaving preference persistence independent. No storage listener owns the current mount, and activation never grants transport/authenticated authority.
The bridge can acquire only the installation's current-session interaction lease; a competing
mutation receives `controlled-elsewhere`. Closed or superseded bridges cannot reacquire control
or remove the replacement host's subscriptions. If it still owns an interaction lease, host
close releases it and withdraws the Overlay input interaction before disposing the mount.
Already released input control does not authorize another shared presentation reset.
Connection terminal/unbind retains its independent one-shot Overlay reset, so a mid-connection
lease release cannot suppress terminal cleanup.

For supporting Overlay adapters, input-lease release/expiry calls `releaseInteraction()`:
exit blocking mode, invalidate temporary hover/region work and withdraw a still gesture-owned
pin, while preserving a committed or in-flight programmatic presentation from another owner.
This input-only release uses layer/gesture invalidation, not a shared target-epoch reset;
ordinary target/mode replacement and terminal/reset boundaries still reject earlier queries.
Older adapters retain
their original reset behavior and do not establish the new ownership guarantee. Connection
terminal/unbind still calls full `reset()` independently; installation disposal remains terminal.

The optional same-Document bridge method `acquireComponentPresentation()` borrows one
`ClientPageComponentPresentation` from the installation's original Overlay. Acquisition needs
this active mount and a ready current session; replacement during acquisition refuses the
borrow. Its `highlightComponent(componentId)` keeps the original ID validation, current Core
summary, producer geometry query and connection/session checks. It grants no input lease,
Hook state, operation or cross-Document authority, and its void result is not a paint receipt.
Every Page presentation intent gets its own resource. The Page disposes its old resource
before a new Pick and on Escape/cancel, suspend or close, while keeping readable details and
drafts as appropriate. Restoring those details cannot implicitly restore a revoked pin.

`dispose()` permanently withdraws only that resource's current pin and pending commits.
Replacement by another owner, even with the same component ID, prevents an old resource from
clearing the replacement. There is no hidden owner stack or automatic revival. Host close
and session change dispose all that mount's resources before mount removal/session publication;
cleanup continues after a release error. A closed bridge cannot reacquire for its replacement.
Page-local scope/foreground ownership still fences use and explicitly releases resources when
temporarily hiding a retained Page mount. Normal pointer leave keeps a confirmed intent.

Legacy component-ID-only RPC highlights retain their original shared behavior; closing a Page
that only used that RPC does not gain a new withdrawal right. An old bridge or Overlay adapter
may lack owned presentation support, which must be reported as unavailable rather than
silently falling back to a global reset or claiming cancellable ownership. Installation
disposal still owns the shared producer and Overlay; borrowers never dispose that Runtime.

A browser mount may return its tool-only `element` with its disposable handle. Client recognizes only that current connected root and its descendants as tool UI, including the host target produced by closed-shadow event retargeting. It injects this identity check through Overlay's browser-only `isToolUiTarget` option, so tool controls receive input without becoming inspected or Review-selected components. Closing or replacing the mount removes this exemption; attributes or selectors alone never establish ownership. Mounts without an element remain compatible and receive no exemption.

## Local component observation

The separate [automation lease](component-automation.md) borrows these original records
and Core services under explicit operation authority. It revokes on session changes and
connection suspension as well as installation disposal. Capture revisions fence its
handles; disposing automation releases only its own local borrow. The observation lease
below retains its original read-only contract and transport-independent lifetime.

The public `getActiveDebugTools()` discovers the current realm's original explicit installation;
it does not install, reconnect or reinterpret another bundle's private shape. The returned
`acquireLocalComponents(document)` delegates through the original local/authenticated owner
to the identity lifecycle. Exact Document identity is mandatory; no lease exists without an
original producer, during authenticated pre-ticket bootstrap or after terminal disposal.
Local-project discovery may remain offline while this observation is ready.

The [public lease](../src/identity/local-component-contract.ts) borrows only copied component
records and the existing public React association. Identity retains the single shared provider
lease. Consumer `dispose()` removes its subscriptions and permanently revokes only that
borrower. Runtime disposal revokes all borrowers before other dependency cleanup, including
error paths; replacement cannot revive an old lease. Terminal callbacks are isolated from
consumer exceptions and cleared after delivery.

| Transition | Local readable state |
| --- | --- |
| Producer starting / a capture pending | `pending`, no records or callable association |
| Current complete capture committed to Core | `ready`, copied records with definition/index generations and capture time |
| Commit/definition invalidation or dirty follow-up | Immediately `pending`, old records withdrawn before notification |
| Consumer disposal / original identity terminal cleanup | `revoked`, no records; terminal notification once |

Snapshot `revision` belongs to one lease's observations, not a Server session. All reads are
synchronous and never schedule collection. Failed/stale Core commits cannot lend producer
records as current. `resolveComponentFromElement` rejects foreign ownerDocument; the DOM
callback never receives a root from another Document. Roots cannot be retained. Reentrant
invalidation/release stops later callbacks and reports stale/released/disposed; an already
performed scroll or other callback effect is not rolled back.

The lease grants no Overlay, Pick or input-control ownership and changes none of the original
transport/authentication readiness semantics. Consumers own any separately authorized input
arbitration and development-only loading. Original source locations remain JSX use-sites.

Verification: [focused lifetime tests](../test/identity/local-components.test.ts),
[public declaration consumer](../test/declaration-consumer.ts), and
`node capabilities/inspection/client/test/identity/local-components.browser.mjs` exercise the
real built Client/React consumer, offline discovery and socket paths, native events, original
source/instance association, cleanup, and production exclusion in temporary resources.

## Identity State

```mermaid
stateDiagram-v2
  [*] --> Starting: valid definition source
  Starting --> Ready: complete snapshot committed
  Starting --> Unsupported: React capability unsupported
  Starting --> Failed: source, producer, scheduling, or Core failure
  Ready --> Ready: valid coalesced refresh
  Ready --> Ready: later refresh failure preserves prior index
  Starting --> Disposed: dispose
  Ready --> Disposed: dispose
  Unsupported --> Disposed: dispose
  Failed --> Disposed: dispose
  Disposed --> [*]
```

`identityReady` resolves exactly once. A successful first commit resolves with
definition/index generations, component count, and capture time. Unsupported and
failed startup resolve with a bounded diagnostic rather than rejecting the promise.
Disposal before initial settlement resolves a failed `scheduling/disposed` outcome.

`identityStatus` remains live. After the first commit, a refresh failure leaves the
status `ready`, preserves the previous complete Core generation, and records
`lastRefreshDiagnostic`.

## Three Generations

The lifecycle keeps three identities separate:

| Generation | Owner | Purpose |
| --- | --- | --- |
| Installation epoch | Client | Invalidates scheduled and in-flight work after failure or disposal. |
| Definition generation | Vite definition source | Identifies one complete immutable use-site definition snapshot. |
| Index generation | Client | Identifies one full Runtime React capture and one candidate atomic Core replacement. |

A capture may commit only when its installation epoch is current, its definition
generation still matches the active snapshot, and Runtime React echoes the allocated
index generation. Runtime Core independently rejects stale generations. These checks
prevent late, mixed-definition, or superseded captures from overwriting newer data.

## Handshake And Refresh

Client subscribes to the definition source before calling `getSnapshot()`. This closes
the update gap: a change before the read is observed by the listener, and a change after
the read is also observed. Equal generations are accepted only when content is equal;
regression, conflict, malformed input, or more than 10,000 definitions fail closed.

After installing Runtime React, Client waits for a commit invalidation or a DOM-ready
fallback before the first capture. The 10-second initial scheduling deadline starts
when the DOM-ready fallback can run, excluding the document's initial loading time.
An earlier commit or disposal prevents that fallback from arming a new deadline.
Missing scheduling remains explicit without changing transport readiness.
An optional host-owned `applicationReady` promise also gates that deadline until the
application import completes. The React producer is still installed immediately and
may commit earlier. Rejection fails initial identity with `application-startup-failed`;
late settlement after disposal or an initial commit has no effect. The host owns a
finite startup deadline and disposal for an import that never settles.

All commit, definition/HMR, DOM, and future manual reasons enter one scheduler. It
allows one active refresh and remembers one dirty follow-up. The follow-up reads the
latest definition snapshot, so invalidation bursts stay bounded without losing the
newest generation.

Refresh outcomes follow these rules:

| Outcome | Before first commit | After first commit |
| --- | --- | --- |
| Complete current snapshot | Commit atomically and become `ready` | Replace atomically and remain `ready` |
| Temporarily unavailable | Keep waiting for another signal or timeout | Preserve current index and schedule a dirty follow-up when needed |
| Unsupported | Resolve `unsupported`; stop identity work | Preserve current index and record a refresh diagnostic |
| Producer/Core error or invalid snapshot | Resolve `failed`; stop identity work | Preserve current index and record a refresh diagnostic |
| Stale Core replacement | Use the already committed newer generation as ready | No destructive rollback |

## Readiness And Failure Boundaries

Transport and identity expose different facts:

| Surface | Meaning |
| --- | --- |
| `ready` | The current WebSocket connected and registered a runtime session. It may reject independently of identity. |
| `identityReady` | The initial identity attempt reached `committed`, `unsupported`, `failed`, or `disabled`. |
| `identityStatus` | The current identity state and optional later refresh diagnostic. |
| Runtime WS readiness port | Component queries see `starting`, `ready`, `unsupported`, or `failed`; unrelated runtime/session diagnostics remain available. |

An unsupported or failed identity startup does not close transport. A WebSocket
registration error does not clear a committed identity index. Diagnostics expose only a
small stage/code/detail shape; definitions, private Fiber data, and internal objects do
not cross the wire through this status projection.

## Reconnect

The installation now owns a [persisted document coordinator](bfcache-recovery.md): persisted pagehide suspends the current connection immediately, and its paired persisted pageshow requests one replacement through the normal legacy or authenticated path. It retains Core/identity and installation producers; fresh proof must match the new session. Explicit `reconnect()` while suspended rejects without starting a socket or ticket acquisition; disposal remains terminal. Non-persisted navigation and focus/visibility alone do not trigger connection replacement. The linked model specifies event ordering, failures and the external authenticated Vite pagehide-disposal limitation.

`reconnect()` unregisters the old overlay, Issue, timeline, Phase 4-6, Phase 8, and Runtime Review handlers,
resets the current overlay interaction, clears Core's session-scoped Issue/timeline
and mutation state once, advances the Client session epoch, suppresses old Issue/style/Screenshot
results, clears Client's Phase 8 session snapshots, aborts old Phase 8 requests, disposes the
current Runtime WS connection, creates a replacement with the
same bus and live readiness port, and registers exactly one replacement handler set.
The identity lifecycle, React producer, browser collectors, visual freshness binding,
Issue service, Adapter registry, Runtime Visual services, style-hint subscription, and
adapter-context subscription/state slots, and association lease remain installation scoped;
the overlay is reused and remains lazy
after reconnect. Reconnect therefore does not add browser listeners, duplicate Adapter
registrations, provider sources, page-host mounts, or clear the Core visual cache except for
normal provider/session teardown. The retained page host observes `waiting` and the replacement
session, but its old interaction lease is invalid and must be reacquired.

It does not recreate the definition subscription or React producer, reset identity,
allocate an index generation, clear Core, force a refresh, or settle `identityReady`.
Reconnect after disposal throws because disposal is terminal.

## Disposal

Disposal is idempotent and ordered to make late work harmless:

The public facade first disposes its persisted document coordinator, removing both lifecycle listeners before the following runtime cleanup. Thus terminal disposal during suspension or restoration cannot reopen a connection.

1. Close the active Review page host, release its interaction lease, reset Overlay modes, and
   dispose its mount while continuing after the first error.
2. Abort and unregister connection-bound Phase 4-8 and Runtime Review handlers and release their
   capability leases.
3. Abort Screenshot/style work, release Screenshot capability and Core port, and unsubscribe the
   provider source.
4. Unregister Core evidence, visual, operation, and state providers.
5. Remove Phase 8 state slots and context/operation subscriptions, clear snapshots, dispose the
   Adapter registry, drop copied public handles/versions, and remove the style-hint subscription.
6. Unregister overlay handlers, perform the connection-epoch reset, and dispose the Overlay
   surface/listeners and interaction authority.
7. Invalidate and dispose the Runtime Review session authority.
8. Release the shared association/provider lease through the identity lifecycle.
9. Mark the identity lifecycle disposed and advance the installation epoch.
10. Remove definition, invalidation, DOM-ready, timer, and scheduled-frame work.
11. Dispose the visual freshness binding and browser collectors, then the current
   transport, while retaining the first cleanup error.
12. Dispose Runtime React and continue cleanup even when a dependency throws.
13. Commit one newer empty Core generation so older in-flight candidates are stale.
14. Release the global singleton in a `finally` path and rethrow the first cleanup error after
    ownership has been released.

The disposed instance remains terminal; a later `installDebugTools()` call creates a
new installation with a new identity epoch.

## Extension Rules

Future Client composition must preserve this ownership model:

- add concrete runtime wiring only in Client after the owning package publishes an
  accepted public contract;
- route missing cross-module contracts through a Request instead of importing internal
  files or inventing a local adapter;
- acquire Runtime React provider ports through its public producer contract rather than
  coupling Client to raw indexer, Hook, or operation drivers;
- keep association leases and overlay handlers installation/connection scoped, with
  copied records and synchronous DOM-root borrowing only;
- bind new subscriptions, provider leases, and caches to the active Client installation
  and deterministic cleanup path;
- register a Core provider before advertising its capability and keep provider results
  request-time and copied;
- keep transport readiness independent unless a protocol method explicitly consumes a
  capability-specific readiness port;
- keep new connection-bound requests epoch-abortable and keep copied session evidence
  inaccessible after session replacement;
- keep preview and creation on one planner; UI resource state, transport catalogs, and
  provider-local defaults must never create a second capture policy;
- keep provider/hint/context sources full-snapshot and generation-bound, abort old async work on
  replacement/prune, and recheck every installation/session/source freshness fact before commit;
- keep page-host query parsing and guarded preference persistence behind one package-root contract, pass actual search unchanged, and keep bridges lease scoped and UI neutral; stale bridges cannot acquire interaction control or mutate subscriptions owned by a replacement host;
- keep ecosystem context sources full-snapshot, bounded, generation-checked, and independent
  from connection replacement; application-global state handles must never become guessed
  component handles;
- update this document only when behavior is delivered, not when a later phase is merely
  proposed or assigned.

## Sources And Verification

| Source | Authority |
| --- | --- |
| [`src/index.ts`](../src/index.ts) | Current package exports. |
| [`src/install-debug-tools.ts`](../src/install-debug-tools.ts) | Current installation, reconnect, and top-level disposal behavior. |
| [`src/identity/identity-lifecycle.ts`](../src/identity/identity-lifecycle.ts) | Current handshake, scheduling, generations, readiness, and cleanup behavior. |
| [`src/page/overlay-lifecycle.ts`](../src/page/overlay-lifecycle.ts) | Lazy overlay creation, association adaptation, typed handler binding, selection events, and overlay/lease cleanup. |
| [`src/providers/runtime-provider-lifecycle.ts`](../src/providers/runtime-provider-lifecycle.ts) | Hook, React/Adapter operation, visual, evidence, capability, and provider cleanup composition. |
| [`src/providers/runtime-rpc-lifecycle.ts`](../src/providers/runtime-rpc-lifecycle.ts) | Capability-gated typed Phase 4-6 handlers and reconnect rebinding. |
| [`src/evidence/browser-evidence-lifecycle.ts`](../src/evidence/browser-evidence-lifecycle.ts) | Runtime Browser collector installation, Core timeline sink, attribution adaptation, and visual freshness binding. |
| [`src/evidence/visual-freshness-lifecycle.ts`](../src/evidence/visual-freshness-lifecycle.ts) | Event-driven browser invalidation and idempotent observer cleanup. |
| [`src/issues/issue-rpc-lifecycle.ts`](../src/issues/issue-rpc-lifecycle.ts) | Phase 7 Issue/timeline capability and handler projection. |
| [`src/providers/adapter-context-lifecycle.ts`](../src/providers/adapter-context-lifecycle.ts) | Dynamic source authority, registration leases, copied generations, validation, subscriptions, and handle cleanup. |
| [`src/evidence/style-hint-lifecycle.ts`](../src/evidence/style-hint-lifecycle.ts) | Bounded optional Vite source handshake, copied snapshots, HMR replacement/removal, and cleanup. |
| [`src/evidence/runtime-evidence-lifecycle.ts`](../src/evidence/runtime-evidence-lifecycle.ts) | Installation-scope activation, composition, and ordered Phase 8 cleanup. |
| [`src/evidence/ecosystem-evidence-lifecycle.ts`](../src/evidence/ecosystem-evidence-lifecycle.ts) | Adapter registry, state slots, Adapter health discovery, dynamic context subscription, and source cleanup. |
| [`src/evidence/visual-evidence-lifecycle.ts`](../src/evidence/visual-evidence-lifecycle.ts) | Visual capture, bounded snapshots, deterministic diff, anomaly/snapshot/compare behavior, and session cleanup. |
| [`src/evidence/visual-evidence-projection.ts`](../src/evidence/visual-evidence-projection.ts) | Stateless visual and Adapter evidence mapping into Protocol values. |
| [`src/evidence/evidence-rpc-lifecycle.ts`](../src/evidence/evidence-rpc-lifecycle.ts) | Phase 8 handlers, dynamic capabilities, connection epochs, abort, and stale-result suppression. |
| [`src/review/retained-source-lifecycle.ts`](../src/review/retained-source-lifecycle.ts) | Default request-time audit/anomaly producer composition, Core retention, trigger replay/conflict fencing, and source-backed lookup/promotion providers. |
| [`test/install-debug-tools.test.ts`](../test/install-debug-tools.test.ts) | Focused facade and lifecycle evidence. |
| [`test/identity/identity-lifecycle.test.ts`](../test/identity/identity-lifecycle.test.ts) | Focused concurrency, failure, and late-work evidence. |
| [`test/page/overlay-lifecycle.test.ts`](../test/page/overlay-lifecycle.test.ts) | Focused point/root adaptation, fail-closed outcomes, selection filtering, and reconnect binding evidence. |
| [`test/providers/runtime-provider-lifecycle.test.ts`](../test/providers/runtime-provider-lifecycle.test.ts) | Focused provider ordering, request-time mapping, evidence, Adapter context, and cleanup evidence. |
| [`test/providers/runtime-rpc-lifecycle.test.ts`](../test/providers/runtime-rpc-lifecycle.test.ts) | Focused typed result projection, capability gating, and reconnect evidence. |
| [`test/evidence/browser-evidence-lifecycle.test.ts`](../test/evidence/browser-evidence-lifecycle.test.ts) | Focused collector install, attribution, sink, rollback, and disposal evidence. |
| [`test/evidence/visual-freshness-lifecycle.test.ts`](../test/evidence/visual-freshness-lifecycle.test.ts) | Focused cache hit/miss invalidation, listener/observer rollback, and terminal idempotence evidence. |
| [`test/issues/issue-rpc-lifecycle.test.ts`](../test/issues/issue-rpc-lifecycle.test.ts) | Focused Review Issue, timeline, Protocol guards, session reset, and resolution evidence. |
| [`test/providers/adapter-context-lifecycle.test.ts`](../test/providers/adapter-context-lifecycle.test.ts) | Focused registration transactions, source handshake, update/removal, bounds, and cleanup evidence. |
| [`test/evidence/style-hint-lifecycle.test.ts`](../test/evidence/style-hint-lifecycle.test.ts) | Focused handshake, HMR replacement/removal, malformed update, rollback, and disposal evidence. |
| [`test/evidence/evidence-rpc-lifecycle.test.ts`](../test/evidence/evidence-rpc-lifecycle.test.ts) | Focused registration, Protocol projection, bounds, snapshots, reconnect, abort, rollback, and session cleanup evidence. |
| [Phase 1 design](../.controller/design.md) and [Phase 2 design](../.controller/phase-02-design.md) | Historical accepted design evidence; this document owns the promoted stable model. |
| [Current status](../.controller/status.md) | Mutable delivery and verification ledger; do not copy it into stable docs. |

Focused verification commands are listed in the [module overview](../README.md#verification).


## Issue capture receipts

`issue-rpc-lifecycle.ts` registers `create_review_issue_capture` alongside the existing consumer method and projects Core's retained lifecycle and immutable timeline evidence through the [Protocol receipt guard](../../protocol/src/issue/capture.ts). `review-rpc-lifecycle.ts` registers `promote_issue_capture` only when its promotion provider implements `promoteWithReceipt`; the built-in retained-source provider does so. A legacy custom provider is rejected by dispatch before any mutation. Capture handlers use the same scope/epoch fencing and teardown as their consumer handlers. A receipt contains references/events, never screenshot bytes, and Client introduces no retry cache or second mutation authority.

### Page operation admission and current capture

The public page tool renders in its owned closed shadow root. Operation discovery and the
first invocation admission wait for an already scheduled current identity capture through
Client's bounded `waitForCurrentCapture(signal)` port. The wait never schedules a replay:
Core still checks the caller's original discovery revision and runs at most one invocation.
Abort, epoch change and timeout refuse the pending admission. Actual business commits
retain stale-discovery behavior; tool React commits outside the producer's DOM scope do
not invalidate business operation revisions.

### Point reads and finite external interaction ownership

`get_component_at_point` waits for an already scheduled identity capture through `waitForCurrentCapture(signal)`. Capture completion, original epoch and abort fencing precede the DOM association lookup; missing/unsupported association retains an explicit bounded diagnostic instead of claiming an empty point. The wait does not schedule collection or retry a request. The Browser's original captured failure and actual consumer checks live in the [feedback-loop evidence](../../../../products/.docs/dancingai-feedback-loop/browser/README.md).

`interaction-control-lifecycle` owns optional Runtime-local `ttlMs` expiry for external pickers, advertised as `bounded-interaction-control`. Timer and lazy reads withdraw only the original active lease and reset its overlay surface. A repeated finite mutation cannot renew its duration or reacquire after expiry; session change/disposal clears timers and the bounded 256-identity recovery set. Legacy page-host acquisitions without a duration retain their existing explicit bridge lifetime. Content interception and Runtime interaction ownership each have their own finite cleanup when an external Worker disappears.

### Bounded component exploration

The overlay lifecycle registers `get_component_exploration` below its original connection epoch. Inventory traverses the existing committed component graph breadth-first (1000 facts, 200 geometry reads); summary reads one component state and three retained timeline entries, with connection and index generation checks before and after. Nothing subscribes or invokes operations. A host explicitly requests this inventory and owns its optional overview surface; Client no longer enables exploration when Inspect starts. Inspect/Review use immediate local point association and only the hit component's roots, with no 300ms delay, inventory traversal or filtered-ancestor remapping. They do not add a React producer, wrapper or component registry.

Exploration coverage is distinct from precise capture association. When a registered
component has no direct DOM roots (for example a fragment composing Header and Main),
its overview box combines measured original descendants and carries `basis:
"descendant-dom"`. Direct roots carry `"component-dom"`. This projection does not
change point association, selected IDs, screenshot targets or any capture authority.
Only the original bounded graph and at most 200 association measurements participate;
missing measurements remain missing and a cutoff is reported as truncated.

## 有限网络资料导出

Client在原Issue connection生命周期注册`read_network_evidence`与`network-evidence`能力。
私有network reader复用原Bus append-order读取，只投影原NetworkRecord字段。每个连接仅有一个当前来源lease；原Document captureScope、导航revision与session变化撤回旧cursor。
非浏览器安装没有Document时返回`document-unavailable`，不会绕过原Document准入。读本身不启动collector、不请求网络、不采样组件State，连接解绑释放原reader。

Protocol 6的[网络与preview合同](../../protocol/docs/wire-contracts.md#有界网络资料读取与-protocol-6)说明预算、分页、覆盖及历史未知值。安装、采集realm覆盖与Browser/MV3录制装配是不同事实；导出能力不证明持续录制已接入。


## Configured network bodies

`InstallDebugToolsOptions.networkCapture` is copied at installation and passed to the owned
Browser collectors on activation. Defaults retain metadata only. Recorder disposal cancels
body observers without cancelling original business requests; epoch-fenced sinks suppress
late completions. A rebuilt collector starts a fresh total byte budget. The public network
reader returns original v1 metadata or v2 configured body records and their effective policy.
It never samples, fills missing bodies, retries HTTP, or reconstructs a missing completion.
A host retains original pages before closing this in-memory Runtime if it needs cold reads;
body text is local diagnostic content and public sharing requires explicit consumer selection.

### Explicit inventory geometry observation

`component-inventory-observation.ts` composes only the optional candidate port on
the existing producer lease. `overlay-lifecycle.ts` advertises
`component-inventory-observation-v1` only with a callable provider and registers the
canonical `get_component_inventory_observation` handler under the original connection,
request abort, capture readiness and Document lifetime. Rollback and disposal release
the advertisement. Protocol owns its `association-before-geometry/v1` envelope/guard;
old exploration and selected highlight do not consume this result.

One request reads the original bounded graph (1000 components / 200 selected targets)
and sends original ordered IDs in units of at most32. Each Runtime call seals its
whole unit before this dedicated synchronous numeric sampler runs. Geometry checks
original Document, connectedness, tool exclusion and the Runtime guard around each
potentially reentrant platform member read/call. No DOM/Fiber/root/callback is kept
across await. Once about50ms has elapsed, a remaining unit starts after a real timeout
task and rechecks request authority; the final unit schedules no extra continuation.
A single unit, graph projection or validation can still exceed that scheduling goal.

Ordinary association invalidation discards that unit's rectangles but retains actual
association/geometry intervals, known truncation and sampled/measured effects. Missing,
unsupported or unmeasurable targets remain explicit outcomes. Release, disposal,
abort, scope withdrawal or Document/session replacement fails the whole unpublished
result; executed reads cannot be undone. After sampling, at most one generation-based
graph reread intersects original IDs/use-sites. Removed/replaced targets become
`discarded`; newly observed graph entries are unobserved, never retroactively sampled.
Only retained candidate rectangles form copied ancestor unions. The full canonical
result is guarded and the original request fence checked before publication.

Unix `startedAt`, monotonic offsets, per-unit actual root-group counts, all target
outcomes and coverage remain attached. Measurement-time component ownership is
unknown even for mounted candidates: this is no atomic current snapshot, fresh
batch, operation authority or selected-root source. Explicit Page/Overlay consumers
must preserve and show these semantics, while current interactions reread their
original ports. CPU/request elapsed, longest Main task and complete user-action window
remain different measurements. No new performance acceptance follows from this path.
