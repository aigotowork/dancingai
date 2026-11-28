---
scope: "runtime-react-architecture"
status: "current-local-implementation"
owner: "runtime-react-maintainers"
related:
  - "../README.md"
  - "../../docs/architecture.md"
  - "react-19-1-1-compatibility.md"
  - "provider-ports.md"
  - "../../../.controller/reports/governance/domain-coherence/runtime-react-design-context-review.md"
last_updated: "2026-08-09"
---

# Runtime React Architecture

This document owns the stable Runtime React domain model: responsibility, dependency
direction, identity transaction, request-time inspection, lifecycle, failure semantics,
non-leakage, and extension rules. [`src/index.ts`](../src/index.ts) remains authoritative
for exact exports. [Controller status](../.controller/status.md) remains authoritative
for mutable delivery and verification claims.

## Boundary and Maturity

Runtime React converts verified React-private observations into copied,
component-centered values. It owns one producer and one React-resource lifecycle; it
does not own downstream scheduling, storage, policy, transport, or presentation.

| Capability | Maturity | Boundary |
| --- | --- | --- |
| Supported React DOM evidence and layout probes | Implemented locally | Refresh, Hook, discovery, and component-index capability require matching renderer/reconciler evidence plus bounded private-layout checks; disposal disables the capability. |
| Definition-backed component capture and mounted identity | Implemented locally | Complete staged snapshot; Client allocates generation and Core owns stable registry commit. |
| Element/component and component/DOM-root association | Implemented locally | One producer lease; roots are synchronously borrowed, never returned. |
| Hook state provider | Implemented locally | Existing producer accepts an optional exact-identity lookup; `hookState.collect` returns a bounded Core-compatible snapshot or an explicit redaction/lifecycle/mismatch outcome. |
| Public-operation provider | Implemented locally | One lease provides copied discovery, revision-scoped invocation, and request-scoped Adapter public context; Core/Client registration remains downstream. |
| Real-browser and production-zero evidence | Downstream gate | Does not follow from synthetic package tests. |

The accepted
[domain review](../../../.controller/reports/governance/domain-coherence/runtime-react-design-context-review.md)
records the source corrections for capability reporting, root exports, and coordinator
structure. The current implementation and focused evidence now align those boundaries;
the refresh result remains authoritative for capture completeness.

## Responsibility and Dependency Direction

```mermaid
flowchart LR
  VP["Vite definition and Hook-map providers"] --> P["one ReactIdentityProducer"]
  C["Client lifecycle and refresh scheduler"] --> P
  P --> B["Shared React bridge and probes"]
  P --> I["definition and mounted identity"]
  P --> X["staged component capture"]
  P --> A["association lease"]
  P --> H["Hook driver, resolver, and provider"]
  P --> O["operation discovery/invocation provider"]
  X -->|"complete copied snapshot"| RC["Runtime Core registry"]
  A -->|"local synchronous adapter"| OV["Client / Overlay"]
  H -->|"local provider port"| RC
  O -->|"local provider port"| RC
  P --> S["Shared records and safe values"]
```

Allowed dependencies point inward:

- Shared owns environment-neutral records, IDs, operation descriptors, and safe values.
- Runtime React owns React-private evidence, identity, association, and inspection.
- Vite supplies definition and Hook-map facts without becoming a Runtime React import.
- Client owns construction, scheduling, Core commit, reconnect composition, and cleanup
  ordering.
- Runtime Core owns stable indexes, cache/revisions, provider registration, policy,
  confirmation, evidence, and traces.
- Overlay and Runtime Visual consume local association through Client composition;
  Runtime React adapts point hits across admitted DOM roots; Overlay owns selection
  policy and Runtime Visual owns geometry, CSS, and screenshots.

Runtime React must not depend on Server, Protocol, transport, DevTools, Overlay, or
Runtime Visual. The [project architecture](../../docs/architecture.md) owns
global topology; this document expands only the Runtime React boundary.

## Internal Responsibility Model

| Area | Primary responsibility |
| --- | --- |
| `compatibility/react-19-1-1` | Cooperative commit/evidence bridge, private root/Fiber shapes, credibility checks, bounds, and committed-current membership. |
| `identity` | Validate one generation of build-time definitions and maintain mounted Fiber/alternate-pair instance IDs. |
| `component` | Define producer/index contracts; discover roots, stage/commit snapshots, delegate private index queries, own association state, invalidation, and disposal. |
| `state` | Read bounded current Hook nodes, resolve exact-identity static maps, merge and Core-bound copied safe values, and expose the lifecycle-safe collector-compatible port. |
| `operation` | Infer classified public controlled/ref/class/native-form capabilities, bind copied discovery, freshly re-prove execution targets, and lend local Adapter public context. |
| `contracts.ts` | Express capability support and operation outcomes while isolating thrown driver failures. |
| `index.ts` | Publish the current package-root compatibility surface. |

`React19ComponentIndexDriver` is the one lifecycle coordinator. Focused root-discovery,
capture, query, association, capability, Hook-collection, and provider-owner collaborators
read its state through narrow values/accessors; none owns a second producer, bridge,
registry, epoch, committed view, or cleanup path.

## Current Public Boundary

The normal consumer seam is:

```ts
function installReact19ComponentIdentity(
  options: React19ComponentIndexDriverOptions,
): ReactIdentityProducer;
```

`options.hookSourceMapLookup` is optional. Supplying it does not read a map during
construction; the exact component-object lookup runs only inside `hookState.collect`.

The producer owns:

```ts
interface ReactIdentityProducer {
  acquireProviderPorts(): ReactProviderPortLease;
  replaceDefinitions(input: ReactDefinitionSnapshot): void;
  refresh(input: ReactGenerationRefreshInput): ReactInspectionResult<React19ComponentIndexSnapshot>;
  subscribeInvalidation(listener: (reason: ReactInvalidationReason) => void): () => void;
  dispose(): void;
}
```

This sketch reflects the supported root contract. The root allowlist excludes raw
drivers, Fiber handles, analyzers, mergers, and construction/testing seams. Package tests
use relative imports for those internals; cross-package consumers must not import them.

## Business Root Membership

`dom/InspectionRoots.ts` owns one registry per Document shared by root-marker discovery,
commit scope checks, composed DOM association, Client point adaptation and visual
freshness. It admits open roots and explicitly registered closed roots. Nested closed
ancestors must also be registered; knowledge of a descendant does not grant access to
its enclosing closed tree. Tool-marked and screenshot sandbox trees remain excluded.

The deliberate public local APIs are `registerInspectionShadowRoot`,
`observeInspectionRoots` and `inspectionElementFromPoint`; their exact declarations live
at the public entry. Root notifications and point results contain local DOM handles for
browser composition only. They do not change the copied, component-centered provider or
wire contracts. The registry retains enrolled closed roots until their final disposer,
and connected discovered roots while observers are active. Final observer release drops
discovered roots and disconnects its observer.

Membership observation shares one mutation watcher and cooperatively wraps the owning
realm's `Element.attachShadow` while needed. This observes an open root attached to an
already-connected host even when no light-DOM mutation occurs. The original method and
receiver remain intact; final release restores only a wrapper still owned by this
registry. If that platform method is locked, commits, later DOM changes and explicit
request-time discovery still find open roots. No timer or polling loop is installed.

The React bridge observes child-list changes across admitted roots and filters commits
by composed scope. Root admission/withdrawal emits the existing invalidation signal;
Client still owns coalescing, generation allocation and capture. Visual freshness observes
attributes, text and child lists in those same roots, and captures non-composed shadow
scroll and slot redistribution locally; withdrawal removes those observation targets and listeners. Pending
visual mutation records are accounted for before targets are replaced.

Marker discovery includes the ShadowRoot itself, which can be a React container. Fiber
capture retains the original React ancestry and mounted IDs across admitted portals;
portals into unregistered closed or tool roots are excluded. Association crosses only
admitted shadow boundaries and retains the nearest captured component identity. Direct
DOM borrowing excludes withdrawn roots. Screenshot-specific portal limitations remain
unchanged.

The registry scans at most 50,000 elements and 256 shadow roots; exceeding those bounds
fails discovery rather than returning a partial snapshot. Root ancestry and point descent
are capped at 128 levels. A browser without shadow hit-testing stops at the available
host. Slot hit results follow the browser hit-testing API; association keeps original React
identity and DOM/host ancestry rather than inventing slot-owner component parentage. These DOM bounds do not broaden the independent renderer/Fiber compatibility policy.

## Identity and Refresh Transaction

Runtime React keeps build-time use-site identity and mounted runtime identity distinct:

| Identity | Meaning | Lifetime |
| --- | --- | --- |
| `useSiteId` | Deterministic Vite-produced JSX use-site definition with display/source/meta facts. | Stable for that transformed definition. |
| component instance ID | Opaque ID for one mounted Fiber/alternate pair. | Stable across ordinary alternate flips; new after a true remount. |
| optional component locator | Bounded definition/key ancestry from the same committed producer. | Stable across refresh or remount only while those semantic clues remain identical and unique. |
| Client generation | Core-facing complete snapshot transaction ID. | Allocated by Client per scheduled refresh. |
| definition generation | Version of the complete definition snapshot used for capture. | Must match at refresh start and commit. |
| association revision/epoch | Private evidence that the captured DOM/Fiber view is still current. | Advances on commits, DOM evidence, definition replacement, and replacement outcomes. |

A refresh is a complete transaction:

```mermaid
flowchart LR
  E["verify renderer evidence"] --> R["discover and probe roots"]
  R --> T["traverse committed trees"]
  T --> D["validate definitions and relations"]
  D --> G["recheck dirty, definition, and root generations"]
  G --> C["commit private weak indexes and copied records"]
  C --> S["return one complete snapshot"]
  S --> K["Client commits Runtime Core"]
```

The producer stages observations and mounted IDs before replacing its local view. A
fatal root/layout failure, unknown or drifting definition, concurrent invalidation, or
driver failure returns a non-`ok` result and publishes no partial snapshot. A successful
empty refresh after a previously known root is a valid replacement and clears the local
view. Client alone schedules and coalesces refreshes, allocates Core-facing generations,
and decides whether to commit the returned snapshot.

`subscribeInvalidation` is a dirty signal only. Bridge commits, unmount signals, DOM
mutation evidence, and definition replacement never write Core or start an implicit
Client transaction themselves.

An ordinary commit refresh can reuse verified roots after the same scope has had a successful
discovery. Commit signals enroll new roots and each refresh rechecks scope and root layout.
DOM changes, renderer evidence, initial or explicit refreshes, and mixed renderer registries
keep the discovery fallback. A root learned by scanning does not become renderer-attributed.

## Component Selection and Association

Component records are selected from verified composite Fibers carrying a valid
`__dancingaiUseSiteId` in committed props. Definition facts, not display-name heuristics,
own public name/source/meta. Host and React infrastructure are skipped while logical
nearest selected ancestry is preserved. Repeated and recursive uses may share one
`useSiteId` but receive separate mounted instance IDs.

Transparent duplicate collapse is deliberately narrow: a candidate may be skipped only
when its nearest selected ancestor carries the same use-site marker and the Fiber
`type`/`elementType` divergence proves a wrapper lineage (for example a memo outer/inner
pair). A different use-site marker is always a meaningful nested component, even when
its Fiber type differs from the ancestor; recursive and repeated instances remain
distinct records.

The producer also copies optional location clues through that same committed traversal.
Instrumented use-sites identify source positions; bounded own-data Fiber keys identify
keyed repeated branches. No sibling ordinal or display-name occurrence count is used.
Duplicate paths, duplicate selected ancestors, invalid keys and oversized ancestry omit
the locator. Two roots with indistinguishable paths therefore remain unlocatable.
Consumers must reject truncated or ambiguous current queries and require the current
page/project admission independently. Definition-changing HMR may deliberately stop
matching; unchanged definitions and keys may match a new mounted ID. This is a location
clue for reading original comments, not evidence that an old runtime instance survived.

Capture carries the nearest selected ancestor down the committed `root.current` child/sibling
traversal. React may reuse a bailed-out subtree whose `return` still points to the parent's
other alternate; following that pointer loses current DOM ownership and logical parentage.
Read-only Props can reuse weak membership evidence from that traversal when the capture
revision, `root.current` and alternate pair still match. Serialization rechecks the freshness
fence. DOM traversal, operations and explicit Fiber queries retain independent validation.
Only visited current-tree nodes establish association. No detached return chain or alternate
lookup supplies a missing parent. The existing staged Fiber-pair IDs and root/epoch commit
checks remain separate from this traversal ancestry.

The association lease uses the last successful local capture:

- `resolveComponentFromElement` walks bounded DOM ancestry and returns a fresh component
  record copy.
- `withComponentDomRoots` resolves the committed current Fiber and synchronously visits
  at most 16 deduplicated physical roots, including portal roots and excluding child
  component ownership.
- Revision and root-current checks run before collection, around every callback, and
  before success. A replacement, commit, definition change, release, or disposal cannot
  publish partial success.
- The callback is the only DOM-bearing association value. The method returns only
  `{ visited, truncated }` or an explicit lifecycle outcome.

Committed membership resolution shares work only inside one synchronous call:
held/alternate targets use one child/sibling search and repeated neighbour shape
probes use a call-local weak table. Each following association, Hook or operation
resolution starts afresh, including unchanged root-current/revision cases; no
resident membership cache or second capture authority is introduced. See the
[compatibility rule](react-19-1-1-compatibility.md#root-discovery-and-current-membership).

See [Provider Ports](provider-ports.md) for the complete association result and
delivered-versus-pending composition boundary.

## Request-Time Hook Flow

The producer's `hookDriver` resolves a component ID to its held Fiber, confirms the
committed current branch, and reads a bounded supported React Hook linked list only when
called. It accepts supported function/memo/forward-ref tags, rejects malformed/cyclic or
over-limit layouts, safe-serializes values, redacts function names, and replaces
React-private values with a bounded marker.

`HookSourceMapResolver` is a separate, Vite-independent primitive. It looks up a static
map by exact live component object identity, with explicit direct, memo, and forward-ref
candidate rules. Only a complete, diagnostic-free, contiguous bounded map is merged.
`HookStateMerger` aligns runtime and static indexes, repeats safe serialization, and
reports incomplete mappings instead of inventing names.

The same producer composes these primitives as `lease.hookState.collect(componentId,
context)`. Collection validates Core's copied component context and abort signal, samples
producer/mounted revisions around the complete read/map/merge, and returns no partial
snapshot after invalidation. Successful state is re-bounded to Core's aggregate 500-node
serialized-value budget. Sensitive/private/function/truncated markers produce
`status: redacted` with bounded per-Hook codes; an absent/incomplete map remains explicit
and names are never guessed. The final array/object containers also stay within Core's
per-container limits after a truncation marker is accounted for. Producer disposal
releases the injected lookup reference.

## Request-Time Operation Discovery

The producer's `operationDriver` resolves the committed current Fiber and combines only
proven public sources:

1. allowlisted object-ref and exact class-instance methods;
2. explicit controlled-prop protocols whose public value/callback shape matches;
3. owned, enabled native form submit/reset semantics.

Descriptors are copied, deterministically ordered, deduplicated, and capped at 64.
Rejected or ambiguous evidence becomes a bounded diagnostic. Callback refs, DOM refs,
accessors, lifecycle/private methods, unbounded parameter schemas, raw event handlers,
selectors, arbitrary functions, and malformed form ownership fail closed.

`lease.operationDiscovery` exposes those descriptors against Core's provider context and
stores only copied values plus scalar revisions/capability tokens. `lease.invocation`
requires that binding, validates Core's opaque discovery revision and arguments, freshly
rediscovers the operation, re-proves the exact callback/method/UI target, and repeats
authorization immediately before execution. `lease.publicContext` separately lends only
current non-DOM ref/class handles to local Adapter composition. Core still owns policy,
confirmation, evidence, invalidation, and terminal trace. See
[Provider Ports](provider-ports.md) for exact contracts and non-retry semantics.

## Outcome and Failure Semantics

| Surface | Success | Current absence | Compatibility/layout | Lifecycle or failure |
| --- | --- | --- | --- | --- |
| Index, Hook, operation inspection | `ok` | `unavailable` | `unsupported` | `error`; disposed operations return capability-disabled. |
| Association lease | `ok` | `not-found` / `unavailable` | `unsupported` | `stale`, `released`, `disposed`, or `error`. |
| Hook source-map resolution | `ok` | `missing` | `unsupported` / `mismatch` | provider failure is `error`. |
| Hook provider | `ok` / `redacted` | `not-found` / `unmounted` | renderer/layout/source-map `unsupported` | `stale`, `aborted`, `released`, `disposed`, or `error`. |
| Operation provider | `ok` | `not-found` / `unmounted` | `unsupported` | `stale`, `denied`, `aborted`, `released`, `disposed`, or `error`. |

Guarded driver execution converts thrown values into stable failure codes and does not
copy private error messages. Unsupported renderer/layout evidence never becomes an empty
success. Association retains its richer algebra because a synchronous borrowed-resource
lease has meaningful stale/released/disposed states; do not generalize it into a wire DTO
without the owning Core/Protocol decision.

## Residency and Non-Leakage

Allowed resident private state is deliberately narrow:

- weak Fiber/alternate to instance-ID maps;
- instance ID to `WeakRef<Fiber>` reverse entries swept on successful replacement;
- weak DOM-element to instance-ID association;
- weak root references and copied environment-neutral component records;
- bounded definition facts, invalidation listeners, and scalar revisions;
- explicitly enrolled local ShadowRoots and active Document-root membership, governed
  by the separate root registration/observer lifetimes above.

Fiber, root, DOM, callback, and provider-object identities must not appear in snapshots,
IDs, diagnostics, logs, protocol values, Hook results, or operation descriptors. DOM
roots in provider results may only be borrowed synchronously through the association callback.
The explicit local root-adaptation APIs above do not serialize their DOM handles. A proven
non-DOM ref/class handle may appear only in the local request-scoped Adapter public
context; discovery bindings retain only weak-identity-derived scalar tokens. Runtime
React owns no Core snapshot cache, state cache, operation revision, selector store,
geometry cache, or wire serialization.

## Producer Lifecycle and Disposal

```mermaid
stateDiagram-v2
  [*] --> Installed: construct producer / install bridge
  Installed --> Ready: successful complete refresh
  Ready --> Dirty: commit, DOM evidence, or definitions change
  Dirty --> Ready: successful replacement refresh
  Installed --> Unsupported: incompatible renderer or layout observed
  Ready --> Unsupported: replacement proves incompatible layout
  Unsupported --> Ready: later complete supported refresh
  Installed --> Disposed: dispose()
  Ready --> Disposed: dispose()
  Dirty --> Disposed: dispose()
  Unsupported --> Disposed: dispose()
  Disposed --> Disposed: repeated dispose()
```

Construction installs the cooperative bridge and creates one producer-scoped lease with
association, Hook-state, discovery, invocation, and public-context slices. Acquisition
performs no collection and returns that same lease. Lease `release()` is idempotent and
terminal for the current lease; it clears operation bindings and prevents new work.
Producer `dispose()` is idempotent and terminal: it restores only bridge wrappers
still owned by this producer, disconnects mutation observation, clears listeners and
copied records, releases strong reverse-index keys and the Hook lookup, clears
definitions, and makes future
inspection/association calls explicit non-successes.

Client owns outer cleanup order and reconnect behavior. A reconnect must reuse the same
producer; it must not reinstall React observation or duplicate listeners. Client owns
external provider registration, reconnect rebinding, and cleanup ordering.

## Extension Rules

- Extend release-line admission through [the compatibility policy](react-19-1-1-compatibility.md) and shared browser matrix. Reuse existing probes; introduce a branch only for a demonstrated layout difference.
- Keep one producer, bridge, refresh transaction, invalidation authority, and terminal
  disposal path. Extract private collaborators only to improve locality, not ownership.
- Add component fields or identity semantics in Shared/Vite first and route the contract
  through Requests; never derive stable identity from DOM paths, keys, names, or Fiber.
- Add Hook or discovery behavior only at request time, with current-Fiber validation,
  explicit bounds, redaction, copied outputs, and failure isolation.
- Add provider adapters only through the accepted Client/Core ownership boundary. Do
  not import Core caches, Protocol DTOs, Overlay, or Visual into React-private drivers.
- Keep discovery binding distinct from execution. Any new invocation source requires an
  explicit public protocol plus Core policy/revision/evidence ownership and must repeat
  abort, mounted, target, and producer-epoch revalidation immediately before execution.
- Update this document and the package README whenever the public contract, identity
  transaction, dependency direction, lifecycle, outcomes, or non-leakage boundary
  changes.

## Sources of Truth

| Fact | Authority |
| --- | --- |
| Current package ownership | [`packages/architecture.md`](../../docs/architecture.md#package-ownership) |
| Global topology and dependency direction | [Project architecture](../../docs/architecture.md) |
| Exact current exports and implementation | [`src/index.ts`](../src/index.ts) and its source modules |
| Stable Runtime React domain model | This document |
| Renderer evidence and release-line extension rules | [Compatibility document](react-19-1-1-compatibility.md) |
| Association and provider ownership | [Provider Ports](provider-ports.md) |
| Environment-neutral records and safe values | [`packages/shared`](../../shared/README.md) |
| Mutable delivery and dated checks | [Controller status](../.controller/status.md) |
| Tasks, Requests, reports, and historical decisions | [Module Controller](../.controller/README.md) |
| Current structural findings | [Accepted domain review](../../../.controller/reports/governance/domain-coherence/runtime-react-design-context-review.md) |

## Inventory observation materials

The optional association candidate port has the historical semantics documented in
[provider ports](provider-ports.md#historical-inventory-candidate-observation).
`compatibility/react-19-1-1/FiberObservation.ts` owns call-local own-data copying and
shared per-root membership traversal with per-target prefix projections.
`component/ReactDomCandidateObservation.ts` owns sealing direct closures before any
DOM classification, bounded synchronous candidate lending, and copied unit timing.
`ReactAssociationState` owns busy/revision transitions; `ReactAssociationPort` and
the original producer forward under the same terminal lease. These are collaborators
of the existing view, not another producer, identity map or refresh authority.

Only this new observation may share copied topology across targets inside one
synchronous unit. It does not cache currentness or weaken the independent fresh
resolver. DOM admission still excludes tools and unregistered closed roots; optional
per-member guards in `InspectionRoots` stop later reads/calls on detected withdrawal.
A callback cannot establish atomicity, and already executed effects are not rolled
back. On unit completion all copied topology, root and DOM references become
unreachable before Client can yield to another task. Returned values contain only
IDs, bounded outcomes/counts and numeric intervals.
