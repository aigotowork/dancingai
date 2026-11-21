---
scope: "package-overview"
status: "implemented-local-boundary"
owner: "runtime-react-maintainers"
related:
  - "../docs/architecture.md#package-ownership"
  - "../docs/architecture.md"
  - "docs/architecture.md"
  - "docs/react-19-1-1-compatibility.md"
  - "docs/react-compatibility-roadmap.md"
  - "docs/provider-ports.md"
last_updated: "2026-08-09"
---

# @dancingai/runtime-react

`@dancingai/runtime-react` is DancingAI's development-only React observation boundary.
It verifies a supported React DOM renderer, turns committed private Fiber state into
copied component records, and provides request-time Hook and public-operation
inspection without exposing React-private identities.

The package does not own the stable component registry, refresh scheduling, Core
snapshot/cache revisions, operation policy/confirmation/evidence/trace, layout and
screenshots, RPC contracts, transport, or UI. Those responsibilities remain with their owners in the
[project architecture](../docs/architecture.md).

## Current Capability

The optional `lease.association.observeComponentDomCandidates(ids, sample, current)`
is a separate historical candidate observation for bounded inventories. It seals at
most 32 targets before synchronous DOM sampling, shares only call-local copied
materials, and preserves per-target layout/current-membership refusals. It grants no
fresh highlight, Hook or operation authority. See the
[provider contract](docs/provider-ports.md#historical-inventory-candidate-observation)
and [observation-only real-renderer gate](docs/react-19-1-1-compatibility.md#observation-only-real-renderer-gate).

`lease.association.readComponentProps(componentId)` reads the same committed current
component as DOM borrowing, serializes props once with Shared's bounded serializer,
and returns the existing association lifecycle outcomes. React element ownership,
refs, debug internals and sensitive keys are redacted. It needs no Hook source map.
The preview has a 32,768-character JSON limit; over-budget values retain an explicit
`truncated` marker instead of escaping the public bound.

Public ref/class methods may explicitly implement `getSnapshot()` (zero arguments) to
return their ordinary public state projection. The default operation protocol classifies
this method as `read`; discovery and invocation use the same protocol table. It is an
author-owned observation contract, not automatic Props/Hook inference, validation or
restoration. Results pass the existing bounded serialization and Core trace path.

The local React drivers and the Phase 3 association slice are implemented. Downstream
composition and browser evidence are separate delivery gates.

| Area | Current state |
| --- | --- |
| Component identity and index | Implemented: validates definition generations, captures complete committed trees, preserves mounted Fiber-pair identity, keeps nested/repeated use-sites distinct, and returns copied `ComponentIndexRecord` snapshots. |
| React compatibility | Stable 18.2/18.3 and 19.0/19.1/19.2/19.3 lines, plus the exact Next 15.5.26 renderer `19.2.0-canary-0bdb9206-20250818`, share one renderer policy and Fiber implementation; see the [compatibility contract](docs/react-19-1-1-compatibility.md). |
| Component association | Implemented: one producer-scoped lease resolves `Element` to component and synchronously lends bounded DOM roots without returning them. |
| Hook inspection | Implemented on `lease.hookState`: lazy current-Fiber read, exact-identity complete-map gating, bounded display/name/diagnostic/source metadata, named/source-linked merge, Core-compatible snapshot bounds, explicit redaction, and abort/stale/lifecycle outcomes. |
| Operation discovery | Implemented on `lease.operationDiscovery`: copied controlled-prop, public ref/class, and native-form descriptors bound to Core/provider and React lifecycle revisions. |
| Operation invocation | Implemented on `lease.invocation`: freshly re-proves and executes only a discovered public controlled callback, allowlisted ref/class method, or owned native form control; Core retains policy, confirmation, evidence, and trace ownership. |
| Adapter public context | Implemented on `lease.publicContext`: request-scoped mounted context lends only proven non-DOM public ref/class handles; outer `mountedRevision` stays producer-sampled while handle replacement advances only the public lifecycle revision. |
| Browser and product integration | The Chrome matrix now includes exact 19.3.0, with a renderer-layout probe before the shared producer lifecycle fixture. The [original matrix](.controller/reports/REACT-COMPATIBILITY-20260914.md) and [19.3 extension Task](../../../tools/ui-preview/.controller/design-review/react-compatibility.md) retain actual evidence and integration limits. Full product/UI journeys remain separate acceptance. |

Current-tree capture now preserves DOM ownership and logical parents across React subtree
bailouts by carrying traversal ancestry rather than following stale `return` pointers. See the
[compatibility rule](docs/react-19-1-1-compatibility.md#root-discovery-and-current-membership)
and its bounded dynamic browser evidence.

Request-time committed membership searches held/alternate together and shares
repeated structural probes only within that synchronous resolution. Every new
query still proves current membership; no cached root/revision result bypasses
removal, malformed-tree, alternate or lifecycle checks. The same compatibility
rule defines the scope and existing refusal semantics.

Screenshot consumers may opt into `association.withRenderedComponentDomRoots` to borrow
first physical hosts across registered descendants of a wrapperless component. Direct
DOM association remains unchanged. The [provider contract](docs/provider-ports.md#association-and-lifecycle)
defines bounds, portals, revision checks and synchronous lifetime.

Copied component records may now include an optional unique definition/key locator.
It is independent of mounted IDs and permits admitted consumers to relocate saved
comments across refresh without choosing by component name or occurrence number. See
the [identity transaction](docs/architecture.md#identity-and-refresh-transaction) for
duplicate, bound and lifecycle limitations.

Mutable delivery state and dated verification evidence live in
[Controller status](.controller/status.md). The accepted
[domain review](../../../v1/dancingai/.controller/reports/governance/domain-coherence/runtime-react-design-context-review.md)
identified source-structure and public-contract corrections; their delivered closure is
recorded in the
[structure optimization report](../../../v1/dancingai/.controller/reports/governance/structure-governance-program/optimizations/runtime-react.md).

## Normal Entry

The package has one exported entry, [`src/index.ts`](src/index.ts). The normal
composition seam is `installReact19ComponentIdentity`, which returns the single
`ReactIdentityProducer` that owns the bridge, private indexes, subdrivers, association
lease, invalidation, and terminal disposal.

Install the producer before React/application evaluation so it can observe renderer
injection and the first commit. Client owns generation allocation, refresh scheduling,
Core commit, and cleanup ordering:

```ts
import { installReact19ComponentIdentity } from "@dancingai/runtime-react";

const producer = installReact19ComponentIdentity({
  scope: document,
  definitions: {
    generation: definitionGeneration,
    definitions,
  },
});

const unsubscribe = producer.subscribeInvalidation(() => scheduleRefresh());
const result = producer.refresh({
  generation: nextGeneration,
  definitionGeneration,
  reason: "initial",
});

if (result.status === "ok") {
  commitComponentSnapshot(result.value);
}

unsubscribe();
producer.dispose();
```

This is a lifecycle sketch, not a replacement for the Client composition root. Do not
create a second producer or import an internal query/version driver as a competing
mutation authority. See [Runtime React Architecture](docs/architecture.md) for the
public-versus-internal boundary and transaction rules.

## Public Contract Groups

### Business ShadowRoots

The existing Document producer automatically discovers nested open business roots,
including roots attached to an existing host after installation. Closed roots require
an explicit development-only registration:

```ts
const root = host.attachShadow({ mode: "closed" });
let unregister = () => {};
if (import.meta.env.DEV) {
  const { registerInspectionShadowRoot } = await import("@dancingai/runtime-react");
  unregister = registerInspectionShadowRoot(root);
}
// Render the application's ordinary React root or portal into root.
// During owner teardown:
unregister();
```

Registrations are reference-counted; every call returns an idempotent disposer. Removing
the final closed-root registration withdraws discovery, picking and association and
invalidates the producer's existing capture. Open roots remain automatically discoverable.
Removing a host removes its subtree from active membership; explicit registrations remain
owned by their caller until disposal, allowing the host to be reinserted.

`inspectionElementFromPoint(document, x, y)` returns the deepest admitted Element at
Document viewport coordinates, or `null`. Client uses it for the existing point and
Overlay queries. `observeInspectionRoots(document, listener)` immediately supplies the
local `readonly (Document | ShadowRoot)[]`, then reports membership changes; its disposer
releases observation. These are local DOM adaptation APIs, never wire payloads or a
second identity producer. Tool and screenshot sandbox roots are excluded.

Discovery is bounded to 256 shadow roots and 50,000 scanned elements per Document;
overflow throws instead of publishing a partial discovery. Point/root ancestry traversal
stops after 128 levels. Point descent requires the browser's `ShadowRoot.elementFromPoint`;
without it the host remains the deepest available hit. Closed roots are never inferred
from React internals. See the [root lifecycle](docs/architecture.md#business-root-membership)
for mutation, portal and cleanup rules.

[`src/index.ts`](src/index.ts) is authoritative for the exact exported names. Its
current exports fall into these groups:

| Group | Responsibility |
| --- | --- |
| Installation and identity | Shared installer (historical React19 name retained), producer options/snapshot, and the refresh/invalidation/lease/disposal producer lifecycle. |
| Capability and inspection outcomes | Explicit supported, unsupported, unavailable, and failure result algebra. |
| Provider lease and association | Producer lease plus the structural element/component and synchronous DOM-root borrowing port. |
| Hook source maps | Exact-object `HookSourceMapLookup` installation input; runtime readers and merger types remain internal. |
| Public operations | Successful invocation value and provider outcome algebra; analyzer and driver types remain internal. |
| Business DOM roots | Explicit ShadowRoot registration/disposal, root membership observation and deep point adaptation for local Document consumers. |

The root entry intentionally excludes version-driver, Fiber-handle, analyzer, and testing
seams. Internal tests import those seams by relative path. Consumers import only the
installer/producer and component-centered result contracts from the package root.

## Result Model

Ordinary inspection returns one of four explicit outcomes:

- `ok`: a copied, bounded value is available;
- `unsupported`: the driver, renderer version, layout, or capability is not authorized;
- `unavailable`: the component/Fiber is absent or unmounted now;
- `error`: validation or guarded driver execution failed without leaking thrown details.

Provider ports retain richer local outcomes. Hook collection distinguishes `redacted`,
`not-found`, `unmounted`, source-map/layout `unsupported`, `stale`, `aborted`, `released`,
`disposed`, and isolated `error`. Operation ports additionally distinguish `denied`.
DOM roots exist only as synchronous association callback arguments; public ref/class
handles exist only in the local request-scoped Adapter context.

## Relationships

```mermaid
flowchart LR
  V["Vite definitions and Hook maps"] --> RR["runtime-react\nverified React producer"]
  C["client\nscheduler and lifecycle"] --> RR
  RR -->|"complete copied snapshot"| RC["runtime-core\nregistry, cache, policy"]
  RR -->|"local association lease"| O["Overlay/Client"]
  RR -->|"Hook and operation provider ports"| RC
  O --> RV["runtime-visual\ngeometry and screenshots"]
  RR --> S["shared\nrecords and safe values"]
```

Runtime React depends only on environment-neutral contracts and browser/React-private
inputs. It must not depend on Server, Protocol, DevTools, Overlay, or Runtime Visual.
DOM/Fiber adaptation remains inside this package; downstream values stay
component-centered.

## Verification

```bash
pnpm exec vitest run ../../capabilities/inspection/runtime-react/test
pnpm --filter @dancingai/runtime-react typecheck
pnpm exec biome check ../../capabilities/inspection/runtime-react
pnpm --filter @dancingai/runtime-react build
pnpm --filter @dancingai/client typecheck
```

Unit tests cover local guards. `test/browser/run.mjs` (also the existing
`test:compatibility` script entry) runs the original real layout/producer scenarios
for an explicitly prepared React DOM 19.1.1 pair. It accepts named package/tool
paths, installs nothing, uses fresh Documents and owned loopback Chrome/HTTP,
and retains `results.json` with bounded failure cleanup. See the
[exact invocation and gate contract](docs/react-19-1-1-compatibility.md#verification-and-extension).
It does not rerun the historical version matrix: the [dated report](.controller/reports/REACT-COMPATIBILITY-20260914.md)
and [19.3 extension Task](../../../tools/ui-preview/.controller/design-review/react-compatibility.md)
retain that evidence and its original limits.

Agents should start with the local [`AGENTS.md`](AGENTS.md). Stable design is in
[`docs/`](docs/architecture.md); tasks, Requests, reports, and mutable status remain
in the [module Controller](.controller/README.md).

集成者用法与恢复场景见[使用指南](docs/usage.md)；准确 API 以本页所链接的公开声明为准。
