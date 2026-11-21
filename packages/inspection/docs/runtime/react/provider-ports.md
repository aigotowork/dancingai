---
scope: "runtime-react-provider-ports"
status: "provider-delivered-composition-pending"
owner: "runtime-react-maintainers"
related:
  - "architecture.md"
  - "../src/component/ReactProviderPortLease.ts"
  - "../src/state/ReactHookStateProviderPort.ts"
  - "../src/operation/ReactOperationProviderPort.ts"
  - "../.controller/requests/RESP-20260808-004-client-provider-ports.md"
last_updated: "2026-08-09"
---

# Runtime React Provider Ports

This document owns the stable producer-scoped provider boundary. Runtime React proves
React-specific identity and public capability; Client owns registration and cleanup
composition; Runtime Core owns state caches, operation policy, confirmation, evidence,
discovery revisions, invalidation, and terminal traces.

## Delivered Surface

`ReactIdentityProducer.acquireProviderPorts()` lazily returns the same
`ReactProviderPortLease` for that producer:

```ts
interface ReactProviderPortLease {
  readonly association: ReactAssociationPort;
  readonly hookState: ReactHookStatePort;
  readonly operationDiscovery: ReactOperationDiscoveryPort;
  readonly invocation: ReactOperationInvocationPort;
  readonly publicContext: ReactComponentPublicContextPort;
  release(): void;
}
```

Acquisition performs no association, Hook, source-map, operation, or DOM work. The lease
shares one terminal, idempotent release state across all slices and does not install a
second React bridge, index, renderer listener, or lifecycle.

| Slice | Delivered behavior | Downstream owner |
| --- | --- | --- |
| Association | Resolve a local `Element` to a copied component or synchronously borrow at most 16 owned DOM roots. | Client/Overlay compose hit testing and highlight; Runtime Visual owns measurement. |
| Hook state | Read current supported React Hook nodes, require an exact-identity complete source map, merge names/source, bound/redact values, and return a Core-compatible snapshot. | Client registers the collector; Core owns cache and render revisions. |
| Operation discovery | Return copied controlled/ref/class/native UI descriptors plus bounded diagnostics and bind them to producer/mounted revisions. | Client registers the provider; Core owns authoritative discovery revision and policy. |
| Invocation | Re-prove and execute only a previously discovered public controlled callback, allowlisted ref/class method, or proven native submit/reset control. | Core owns confirmation, evidence, trace, and terminal semantics. |
| Public context | Lend an Adapter-compatible mounted component context containing only proven non-DOM public ref/class handles. | Client composes Adapter calls within the request; handles never enter Core or wire state. |

External registration and real-browser composition remain separate delivery gates. The
presence of these local ports does not itself advertise a Protocol capability.

## Hook State Contract

```ts
interface ReactHookStatePort {
  collect(
    componentId: string,
    context: ComponentStateCollectionContext,
  ): ReactHookStateProviderResult;
}
```

The Core collection context supplies a copied component record and `AbortSignal`.
Runtime React verifies that record against its current captured identity, samples the
producer epoch and mounted revision, resolves the current Fiber privately, reads at most
100 Hooks, and performs exact-object source-map lookup only during this call. A map must
be complete, diagnostic-free, contiguous, zero-based, and wrapper-correct. Missing or
invalid maps never fall back to positional or guessed names.

Before a map is accepted, every display/name/diagnostic string is bounded to the Core
state-snapshot text limit (2,000 characters), every source file is bounded to the Core
source-path limit (1,024 characters), and normalized objects are cloned only after those
checks. Over-limit metadata returns `source-map-invalid` and never reaches the provider
snapshot.

Successful results contain a `ComponentStateSnapshot` accepted by Core's collector
shape. The whole set of serialized Hook values is re-bounded to Core's 500-node snapshot
budget. `status: "redacted"` still carries the valid snapshot plus bounded per-Hook
redaction codes; `status: "ok"` means no suppression marker was found.

Hook outcomes keep these conditions distinct:

| Status | Meaning |
| --- | --- |
| `ok` / `redacted` | A complete current snapshot is available; `redacted` reports sensitive, private, function, unreadable, or bounded values. |
| `not-found` / `unmounted` | The indexed component or current Fiber is absent. |
| `unsupported` | Renderer/layout is unsupported, lookup is absent, or the exact source map/runtime indexes are incomplete or mismatched. |
| `stale` | Core component context, producer epoch, or mounted revision changed during collection; no partial snapshot is returned. |
| `aborted` / `released` / `disposed` | The request or owning lifecycle ended before publication. |
| `error` | Runtime reading, provider lookup, or result validation failed without exposing the thrown value. |

Producer disposal drops the retained lookup reference. Release/disposal checks happen
before lookup and again before success.

## Operation Contracts

```ts
interface ReactOperationDiscoveryPort {
  discover(
    context: ComponentOperationProviderContext,
  ): ReactOperationProviderResult<ReactOperationDiscoveryPortSnapshot>;
}

interface ReactOperationInvocationPort {
  invoke(
    invocation: ComponentOperationProviderInvocation,
    context: ComponentOperationProviderContext,
  ): Promise<ReactOperationProviderResult<ReactOperationInvocationValue>>;
}

interface ReactComponentPublicContextPort {
  resolve(
    context: ComponentOperationProviderContext,
  ): ReactOperationProviderResult<ReactComponentPublicContext>;
}
```

Discovery validates Core's current component revision/registry generation and records
only copied descriptors plus scalar producer, mounted, and weak-identity-derived
capability tokens. It stores no callback, method, ref/class handle, Fiber, DOM node, or
selector.

Invocation requires a current discovery binding. It validates the cloned operation,
source, bounded serialized arguments, Core context, and opaque discovery revision; then
freshly rediscovers the operation and compares the current public target token. The
execution driver resolves that target once more immediately before the call and repeats
abort, lease, producer epoch, mounted revision, root-current, and component-membership
authorization.

The default ref/class protocol includes `getSnapshot(): read` with zero arguments.
Authors implement a side-effect-free projection of their actual current public state;
the producer neither infers missing state nor treats a snapshot as restoration authority.
Both discovery and invocation use `defaultRefMethodProtocols`, and the ordinary bounded
serialization and Core operation trace apply. `validate()` retains validation semantics.

Only these execution paths exist:

- controlled semantics call the exact current public change callback with a
  protocol-owned value;
- ref/class semantics call an exact current allowlisted method with schema-validated
  arguments;
- native UI semantics call `click()` on the exact current enabled owned submit/reset
  control already proven by discovery;
- Adapter operations are never executed by React and instead use `publicContext`.

Once a public operation has executed, its serialized result or isolated execution error
is returned. A post-call abort is not rewritten to stale/aborted because that could make
the caller retry a mutation that already happened.

Public context is intentionally local and request-scoped. It may contain one current
non-DOM public ref/class handle for Adapter use, but never the ref object, callback ref,
DOM/Fiber value, props, raw handler, or private closure. Its lifecycle revision advances
after producer capture or public-handle identity replacement. The outer provider
result's `mountedRevision` remains the producer's sampled mounted revision; public-handle
replacement advances only `lifecycle.revision` until a later capture advances the
producer revision.

## Association And Lifecycle

The association slice also offers `readComponentProps(componentId)`. It uses the
same captured view, renderer admission, committed-current Fiber membership, epoch,
lease and disposal guards, with no Hook-map lookup or Hook-state cache. Shared
`safeSerialize` runs once on committed props; callbacks and element types are never
called. React ownership/ref/debug keys and ordinary sensitive keys are redacted.
The output is limited to 600 JSON nodes, depth 8, 51 entries per container, 2,020
characters per string, 2,000 per key and 32,768 JSON characters. A preview exceeding
the final output budget becomes an explicit serializer `truncated` marker.

`association.resolveComponentFromElement` returns a fresh nearest component record.
Its bounded ancestry crosses admitted business ShadowRoots. Admission uses the shared
[Document root registry](architecture.md#business-root-membership): open roots are
automatic, closed roots require explicit registration, and tool/screenshot trees stay
excluded. Registration withdrawal invalidates the captured view and removes the closed
tree from subsequent direct association and DOM borrowing. Same-Document portals retain
their original component identity and React parentage.
`association.withComponentDomRoots` lends direct owned roots, stopping at registered
descendants. The optional `withRenderedComponentDomRoots` is a screenshot-only opt-in:
it crosses registered descendants in the same committed component subtree and stops
at each first physical host. It deduplicates roots and reports at most 16 with
`{ visited, truncated, basis: "component-dom" | "descendant-dom" }`. A portal before
a physical host is unavailable; portals below a first host do not widen that host's
physical rectangle. Geometry consumers reject truncated captures and independently
verify Document, connectedness, visible geometry and viewport. Roots are synchronously
borrowed, never returned or retained; style, operation and point consumers retain the
direct method. Both methods use the original component ID and the same association
revision, committed-root, lease and callback guards.
Replacement, malformed links, portal ownership, callback failure, release, and disposal
have explicit outcomes.

Client owns one lease acquisition per installed producer, external registrations,
reconnect rebinding, and cleanup order. Reconnect retains the producer and lease; it must
not reinstall React. Terminal cleanup releases registrations/lease before producer
disposal. Repeated `release()` and `dispose()` are no-ops after the first transition.

## Non-Leakage And Extension Rules

- Keep all collection and discovery request-time; page load and lease acquisition remain
  cheap.
- Never return or retain Fiber, root, DOM selector, raw handler, private closure, ref
  object, or discovery-time public handle.
- Keep Core state cache/revisions and operation policy/evidence/trace outside Runtime
  React. Local outcomes are not Protocol DTOs.
- Keep geometry, computed style, provenance, relations, anomalies, and screenshots in
  Runtime Visual; keep point selection and review behavior in Overlay.
- Extend React support through the shared [compatibility policy](react-19-1-1-compatibility.md) and real-renderer matrix. Do not
  add a second producer or a caller-controlled compatibility escape hatch.

The exact types and outcomes remain authoritative in
[`ReactHookStateProviderPort.ts`](../src/state/ReactHookStateProviderPort.ts),
[`ReactOperationProviderPort.ts`](../src/operation/ReactOperationProviderPort.ts), and
[`ReactAssociationPort.ts`](../src/component/ReactAssociationPort.ts).

## Historical inventory candidate observation

The association lease optionally exposes `observeComponentDomCandidates(ids, sample,
current)`. This is a separate synchronous, call-local observation port. Its maximum
unit is 32 distinct original component IDs; each direct-root sample remains bounded
by the original 16-root limit. It neither changes the existing fresh borrowing
methods nor supplies evidence for Hook, operation, screenshot or selected-root use.

The same producer's captured view, renderer admission, revision and terminal lease
own this call. `FiberObservationCopy` reads own-data topology into temporary copied
materials. Targets sharing an actual root share one bounded child-first traversal;
each target retains its original necessary-prefix, symmetric-alternate, malformed
link, cycle and 20,000-node refusal. An early no-alternate success is not poisoned by
another target's later suffix failure. Direct closure copying stops at the next
indexed component, preserving portal ancestry and original direct-root rules.
**All target closures in the unit are sealed before DOM classification or a sampler
runs.** This is an observation interval, not a globally atomic or current snapshot.

The sampler receives `(componentId, candidateElement, checkCurrent)` and must finish
synchronously, return undefined, and retain no handles. It checks its original
Document/request scope together with `checkCurrent` around potentially reentrant
platform member retrieval and invocation. A callback error fails the request; a
Promise return is refused. This cannot undo effects from a platform method or
callback that already ran. Recursive new observations on this producer return
`error / observation-busy`; independent old fresh queries keep their own guards.

The local copied result contains association and nullable geometry intervals from
`performance.now()`, the actual root-group count, and one outcome per supplied ID.
Geometry is null only if its phase never began. Ordinary commit/capture/root-current
replacement withdraws the whole unit's candidates as stale while retaining actual
intervals and known root truncation; the consumer keeps sampled/measured counts.
Release or producer disposal terminates the lease result, and caller cancellation,
Document/session replacement or authorization withdrawal fails the unpublished
request. No observer, topology cache, root, Fiber or DOM value survives this call.
Root-current equality is only an additional withdrawal check: unreported ABA or
arbitrary same-realm descriptor traps do not establish continuous currentness.

Client owns finite inventory units, task scheduling, copied numeric geometry,
final ID/use-site intersection and the canonical Protocol envelope. Advertising and
explicit consumer integration remain outside Runtime React. The public structural
`ReactAssociationPort` type exposes this method; private copy/interval implementation
types are not new named root exports.
