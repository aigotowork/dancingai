---
scope: module-architecture
status: stable
owner: adapters maintainers
related:
  - ../README.md
  - ../AGENTS.md
  - "../../docs/architecture.md"
  - ../../../.controller/reports/governance/domain-coherence/adapters-design-context-review.md
  - ../.controller/status.md
last_updated: 2026-08-09
---

# Adapters Architecture

This document is the stable design authority for `@dancingai/adapters`. It describes
the current foundation, component-adapter boundary, registry, representative ecosystem
contracts, and copied style attribution path. It does not describe mutable delivery state or
task history; those remain in
[the module Controller](../.controller/README.md) and [status](../.controller/status.md).

## Purpose And Boundary

The package isolates third-party extensions behind component-first, public-API-only,
request-driven contracts. It owns adapter manifests, lazy loading, contract
validation, discovery/execution isolation, normalized failures, and the state,
component, and style authoring contracts.

It explicitly does not own React Fiber discovery, generic DOM traversal, arbitrary DOM
automation, operation policy or confirmation, visual evidence, transport, runtime
caches, or ecosystem private internals. The project-wide ownership and dependency
direction are defined in [project Architecture](../../docs/architecture.md)
and [the package guide](../../AGENTS.md).

```mermaid
flowchart LR
  Owner[Owning browser runtime] --> Registry[AdapterRegistry]
  Registry --> State[StateAdapter]
  Registry --> Component[ComponentAdapter]
  Registry --> Style[StyleAdapter]
  Registry --> ExecutionBoundary[Pure execution-result boundary]
  State --> Shared[@dancingai/shared]
  Component --> Shared
  Style --> Shared
  Component --> Core[Runtime Core provider seam]
```

## Responsibilities And Data Flow

`registry/` owns the mutable registry and its pure enforcement boundaries; `component/`, `state/`, and `style/` contain the corresponding public-API adapters. State snapshot helpers stay with their two state consumers. The root entry explicitly exports the supported API; `representative-adapters.ts` owns registration composition without loading adapter instances.

| Layer | Owns | Does not own |
| --- | --- | --- |
| Owning runtime | Component records, mounted lifecycle, public-handle injection, and revision allocation | Adapter implementation details or operation policy |
| `AdapterRegistry` | Manifest catalog, lazy loader, typed state/style/component execution, copied attribution batches, compatibility preflight, request isolation, bounded time budgets, health evidence, lifecycle epoch/disposal, discovery, and component re-checks | Resident component bindings, cross-source merge, retries, unregister/replace, or Core policy |
| Execution-result boundary | Bounded error messages, normalized failures, unsupported diagnostics, and run-error classification | Registry records, load outcomes, health, timers, clock, lifecycle epoch, or disposal decisions |
| Adapter contracts | State snapshots, component operations/public APIs, style sources/tokens, serialized results, and explicit diagnostics | Private store/Fiber/closure access |
| Runtime Core | Safety policy, confirmation, evidence, traces, and cache invalidation around approved operations | Ecosystem API discovery or adapter loading |
| `@dancingai/shared` | Environment-neutral IDs, operation types, serialized values, snapshots, and style sources | Browser-only or wire-routing behavior |

The designed component path for an owning runtime integration is:

1. The owning runtime registers an immutable manifest and lazy `load()` function.
2. `list()` clones manifests without loading adapter code.
3. The first discovery or execution loads the adapter; concurrent requests share one
   cached load outcome. A malformed or mismatched loaded contract becomes a load failure.
4. For a component request, the adapter selects exactly one injected
   `ComponentPublicApi` by accepted exposure kind, documented public surface, and any
   required version evidence. Its `id` remains an opaque runtime/application identity;
   it is returned only to bind the selected handle. Zero compatible candidates fail
   closed and multiple compatible candidates are explicitly ambiguous.
5. Runtime Core authorizes a discovered operation under its own safety policy, then
   asks the registry to invoke it with the component ID and expected revision.
6. The registry checks mounted state and revision, re-matches the public API, and
   re-discovers operation availability before calling the documented ecosystem API.
   Results are serialized values or explicit unsupported/failure outcomes.

Component invocation carries the full Core-authorized `ComponentOperation` descriptor.
After normalization, the registry returns `OPERATION_UNAVAILABLE` when the ID is absent and
`OPERATION_CHANGED` when any descriptor field differs, including ordered parameter schema or
source location. Adapter code is not called for either result. Generic callback-based
`AdapterRegistry.execute()` is intentionally absent; state, style, and token work enters
through the corresponding typed methods.

State and style discovery/execution follow the same lazy, isolated registry path and
are collected only on request. Copied style attribution first reconstructs a bounded
component/use-site context, then runs every registered style Adapter in registration
order and returns one isolated outcome per sibling. The registry retains no live public handle or component
operation cache, so unmount, remount, ref replacement, HMR, and disposal cannot leave a
resident callable capability here.

The package is consumed through the Client provider seam, while Runtime Core remains
the owner of policy, evidence, traces, and invalidation. Adapter results are therefore
request-scoped inputs to those owners, not end-to-end policy or trace evidence.

## Public Contracts

The sole public export boundary is [`src/index.ts`](../src/index.ts). General contract
shapes are defined in [`src/contracts.ts`](../src/contracts.ts), while the cohesive copied
style vocabulary is defined in [`src/style/style-attribution.ts`](../src/style/style-attribution.ts).
Consumers should depend on package-root exports rather than internal modules.

| Contract group | Key semantics |
| --- | --- |
| `AdapterManifest` / `AdapterRegistration` | Stable identity, kind, optional implementation version, compatibility metadata, and the only construction boundary (`load()`). A copied-attribution success requires the version. |
| `StateAdapter` | Detects an integration and returns bounded `StateAdapterSnapshot` values; optional component-related state is request-scoped. |
| `ComponentAdapter` | Matches exactly one injected public handle by semantic exposure kind and documented surface, discovers `ComponentOperation` descriptors, and invokes only that currently bound handle. Handle IDs are runtime/application identities, never Adapter-private selectors. Props, handlers, Fiber, closures, selectors, and arbitrary JavaScript are not inputs. |
| `StyleAdapter` | Keeps the compatible Element-based source/token methods and may add copied, identity-bound attribution. Generic DOM traversal and multi-source merge belong to Runtime Visual. |
| `CopiedStyleAttributionContext` / `StyleAttributionOutcome` | Bounded copied input plus one version/epoch/compatibility-stamped success, unsupported result, or isolated failure per style Adapter. |
| `AdapterResult<T>` / `AdapterFailure` | Adapter-controlled work returns success or a normalized failure with adapter, kind, stage, and code; adapter exceptions do not suppress other adapters. |
| Unsupported diagnostics | A supported boundary can explicitly report unavailable, stale, unmounted, incompatible, or operation-unavailable states without treating them as infrastructure failures. |

Manifests can also declare bounded `limitations` and `requiredContext` entries.
`discover()` returns compatibility evidence for declared packages. A required
compatibility entry with a detected incompatible version is reported as `not-matched`
without loading the adapter. Missing versions remain `unknown`, so discovery never
claims support that was not observed.

### Copied Style Attribution

`AdapterRegistry.resolveStyleAttributions()` is the production path for asynchronous
multi-source attribution. Its context contains a copied `ComponentIndexRecord`, exact
`useSiteId`, bounded computed values, copied runtime sources, source-authorized hints,
library versions, a freshness stamp, and the request limit. Runtime source and hint IDs
must be unique; each hint must carry the same use-site identity as the component.

The pure [`style/style-attribution-boundary.ts`](../src/style/style-attribution-boundary.ts) validates
and reconstructs the context before Adapter code runs. A successful claim must cite one
to eight exact input IDs, including at least one current source hint ID, and may publish
only a bounded `tailwind`, `css-module`, or
`library` source. It cannot cite computed-value coincidence as identity. Returned objects
are reconstructed again before publication, so Adapter-owned objects and unknown fields do
not cross the boundary.

Every outcome records adapter ID, implementation version when declared, the captured
registry epoch, compatibility evidence, and copied input evidence. Known incompatible
required versions and legacy Adapters without copied support are explicit `unsupported`
outcomes. Load/execute throws, timeout, abort, disposal, invalid context, and malformed
results are `failed` outcomes local to that Adapter. Healthy siblings still publish.
Unsupported limitations are capped at 16 with an explicit truncation fact; manifest
compatibility, limitation, and required-context lists are capped at 64 entries.

The registry epoch covers its append-only registrations and terminal disposal. Client
also owns its adapter-context generation and must include version-context changes in the
larger pre/post freshness barrier. Adapters does not merge that barrier or publish stale
partial evidence.

Runtime Visual's local copied seam separates `inputHintIds` and `inputSourceIds`. Client
maps each claim's unified `inputIds` by membership in the outcome's copied
`sourceHintIds`/`runtimeSourceIds`; unknown or hint-free claims have already failed closed
inside Adapters. Runtime Visual independently rechecks those identities before merge.

### Component Public-Handle Association

`ComponentPublicApi.id` and `ComponentPublicApi.kind` have separate authority:

- `id` is a unique opaque identity allocated by the owning runtime or application. An
  adapter returns the chosen ID so the registry can bind the request, but never requires
  a caller to use an Adapter-owned constant.
- `kind` describes how the public surface is exposed (`ref`, `class-instance`, or
  `official-api`). Component adapters accept only documented kinds and then validate the
  official structural surface. Labels are descriptive and never matching authority.
- `libraryVersions` is copied installation evidence supplied by the composition owner;
  it never creates or associates component handles. `version` is an optional
  handle-local fallback. An adapter that requires a supported library version fails
  closed when both sources are missing or when authoritative installation evidence is
  incompatible.

The shared selector returns `PUBLIC_API_UNAVAILABLE` when no handle exists,
`PUBLIC_API_INCOMPATIBLE` when exposed handles lack the accepted kind/surface/version,
and `PUBLIC_API_AMBIGUOUS` when more than one handle qualifies. The registry still
re-runs selection and operation discovery at invocation, preserving mounted revision
and public-handle replacement safety.

All state values, operation arguments/results, and token values crossing this boundary
use the `SerializedValue` contract owned by Shared. Runtime Core owns policy decisions,
confirmation, before/after evidence, terminal traces, and cache invalidation triggers.

## Lifecycle And Failure Semantics

Registration is `register -> list without load -> first detect/typed execution -> one shared
cached load outcome`. Duplicate IDs are rejected deterministically. Registry calls have
bounded load/detect/execute budgets configurable through `AdapterRegistryOptions`,
return normalized timeout/abort/disposal failures, and retain bounded health evidence
through `health()`. `dispose()` marks known adapters disposed and prevents new loads or
calls. JavaScript cannot stop a synchronously non-terminating adapter; the budget
isolates awaited work and official APIs still receive the request abort signal.

Every detection or copied-attribution batch returns one result per relevant registered
adapter in registration order.
A rejected loader or adapter call is normalized at its stage (`load`, `detect`, or
`execute`) and healthy adapters continue. Lookup, kind mismatch, invalid context, and
abort conditions are also explicit `AdapterFailure` outcomes. Known incompatible required
manifest versions return `ADAPTER_VERSION_UNSUPPORTED` before loading or executing adapter
code; missing or unparsable evidence remains `unknown`. Unsupported component
diagnostics are successful protocol results describing a capability boundary, not
exceptions.

The registry checks abort signals at adapter-stage boundaries and expects cooperative
official APIs to honor them. Failure evidence stores only bounded message, stage, code,
duration, and counters; it never stores live adapter instances or handles.

`registry/adapter-execution-boundary.ts` performs only deterministic mapping from immutable adapter
identity plus an error/result into public failure or unsupported values. `AdapterRegistry`
still creates timers, captures epochs, decides terminal disposal, commits health, and owns the
single cached load outcome; the boundary module cannot publish or retain lifecycle state.

## Extension Rules And Current Limits

An adapter author should:

- expose only documented public library or platform APIs through explicit handles;
- keep discovery and heavy collection request-driven and bounded;
- return Shared-serializable values and explicit unsupported diagnostics;
- preserve manifest identity and kind across `load()`;
- use the registry's isolation boundary rather than leaking adapter instances.

The reference [`mediaElementAdapter`](../src/component/reference-media-adapter.ts) demonstrates
this boundary with the documented `HTMLMediaElement` members `play`, `pause`,
`currentTime`, and `paused`. It accepts one runtime-owned `ref` or application-owned
`official-api` with any valid opaque ID; it does not inspect React or private browser
state.

## Representative Ecosystem Adapters

The package exports lazy registrations for representative public-API adapters:

| Adapter | Public context required | Supported versions | Deliberate limitations |
| --- | --- | --- | --- |
| `ecosystem.zustand` | `zustand-store` handle exposing `getState()` | Zustand `>=3 <6` | Snapshot only; no actions or private store internals |
| `ecosystem.react-query` | `react-query-client` handle exposing `getQueryCache().getAll()` | `@tanstack/react-query >=4 <6` | Bounded query summaries; no fetchers/cache mutation |
| `ecosystem.antd-form` | One Runtime React/application-owned `ref` or `official-api` with a documented `FormInstance` surface; copied `libraryVersions.antd` or handle `version` evidence | AntD `>=4 <6` | Public field/form methods only; no handlers or internals |
| `ecosystem.tailwind` | injected exact-ID `tailwind` source hint | Tailwind `>=3 <5` | Copied claims only from the hint; no DOM scan or generated CSS parsing |
| `ecosystem.css-modules` | injected exact-ID `css-module` source hint | `css-loader >=4 <8` | Copied claims only from the hint; no hashed-name reverse engineering |

State handles are supplied per request through `StateSnapshotOptions.publicApis`; legacy
style resolution receives an explicit element and bounded `StyleSourceHint` values. The
new attribution path instead receives only copied values and exact input IDs. No
adapter retains a component handle, traverses Fiber, reads closures, or owns Core
policy, traces, evidence, or caches.

Client composition keeps application `AdapterPublicContext` handles limited to state and
style discovery. For component adapters, Runtime React remains the association and
lifecycle authority; Client may only add its copied `libraryVersions` map to the
request-scoped `ComponentAdapterContext` before calling the registry.

The complete supported-version and limitation matrix is maintained in
[`docs/compatibility.md`](compatibility.md), with executable fixtures in
[`test/ecosystem-adapters.test.ts`](../test/ecosystem-adapters.test.ts).

A future contract change must first update this document and its owning source
contract, then route cross-module integration through the module
[Request outbox](../.controller/requests/README.md). Do not add Runtime Core policy,
evidence, trace, or cache ownership to Adapters.

## Source Of Truth And Navigation

- Global runtime topology and package dependency rules: [`packages/architecture.md`](../../docs/architecture.md)
- Cross-package ownership: [`packages/AGENTS.md`](../../AGENTS.md)
- Public entry and usage: [`../README.md`](../README.md)
- Agent read order and task routing: [`../AGENTS.md`](../AGENTS.md)
- Current mutable state and verification history: [`../.controller/status.md`](../.controller/status.md)
- Accepted copied-attribution owner contract: [`RESP-20260809-006-adapters-runtime-review`](../.controller/requests/RESP-20260809-006-adapters-runtime-review.md)
- Accepted audit evidence and target file map: [Adapters design context review](../../../.controller/reports/governance/domain-coherence/adapters-design-context-review.md)

### Command receipts versus query freshness

`invokeComponentOperation` retains a validated invocation receipt after dispatch even if the request is subsequently aborted or the registry is disposed. Command success records an execution fact; the post-await abort/epoch checks still apply to queries and discovery. A timeout, throw, invalid result, or disposal without a valid receipt after dispatch adds `AdapterFailure.execution: unknown`; this does not imply rollback or safe retry. Pre-dispatch validation, descriptor comparison, safety ownership and bounded execute budgets remain unchanged. Late resolution after a timeout does not rewrite the returned failure. The Client provider stops candidate scanning once it calls an invocation candidate.
