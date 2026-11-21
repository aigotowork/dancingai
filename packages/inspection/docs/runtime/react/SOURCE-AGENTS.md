---
scope: "module-agent-entry"
module: "runtime-react"
status: "active"
owner: "runtime-react-maintainers"
related:
  - "README.md"
  - "docs/architecture.md"
  - "docs/react-19-1-1-compatibility.md"
  - "docs/provider-ports.md"
  - ".controller/README.md"
last_updated: "2026-08-09"
---

# Runtime React Agent Entry

Use this file to enter Runtime React work without replaying Controller history. An
assigned generated Task Guide remains authoritative for required reads, scope, and the
exact write lease.

## Read Order

1. Read the assigned generated Task Guide, its source task, and its bound Scene
   completely.
2. Read the root [`AGENTS.md`](../AGENTS.md) for universal constraints and project
   routing.
3. Read [`packages/AGENTS.md`](../AGENTS.md) for cross-package ownership and dependency
   rules.
4. Read the package [`README.md`](README.md) for purpose, current capability, public
   entry, pending integration, and checks.
5. Read [`docs/architecture.md`](docs/architecture.md) before changing the producer,
   refresh transaction, identity, inspection outcomes, lifecycle, or public facade.
6. Read [`./.controller/structure.md`](.controller/structure.md) before changing package
   responsibility boundaries, coordinator collaborators, or the public export allowlist.
7. Read [`docs/react-19-1-1-compatibility.md`](docs/react-19-1-1-compatibility.md)
   before changing renderer evidence, DevTools-hook cooperation, Fiber layout, root
   discovery, mountedness, or version support.
8. Read [`docs/provider-ports.md`](docs/provider-ports.md) before changing association,
   Hook/discovery composition, DOM-root borrowing, or operation invocation boundaries.
8. Enter the [local Controller](.controller/README.md) for the task, current status,
   Requests, reports, and historical evidence required by the Task Guide.

## Ownership Boundary

Runtime React owns the shared React compatibility bridge, private
DOM/Fiber-to-component association, definition-backed component identity, mounted
instance IDs, request-time Hook reading/source-map resolution, revision-scoped public
operation discovery/invocation, and request-scoped Adapter public-handle context.

It does not own Vite transforms or definition production, stable registry/cache
revisions, refresh scheduling, provider registration, operation policy/confirmation/
evidence/trace, layout/style/screenshots, browser event capture, RPC/wire contracts,
transport, Server behavior, Overlay selection policy, or DevTools UI.

Keep Fiber, roots, DOM handles, refs, callbacks, weak references, and renderer details
inside this package. Cross-package results must be copied, bounded, and
component-centered. Do not infer source-edit authority from this guide.

## Source Map

| Path | Primary responsibility |
| --- | --- |
| [`src/index.ts`](src/index.ts) | Sole package export entry and current public compatibility surface. |
| [`src/contracts.ts`](src/contracts.ts) | Capability and inspection outcome algebra plus guarded driver execution. |
| [`src/compatibility/renderer-policy.ts`](src/compatibility/renderer-policy.ts) | Stable release-line admission; one shared implementation, with browser matrix evidence linked from the compatibility contract. |
| [`src/compatibility/react-19-1-1/`](src/compatibility/react-19-1-1/FiberLayout.ts) | Verified renderer bridge, private Fiber/root model, probes, bounds, and committed-current resolution. |
| [`src/identity/`](src/identity/ComponentDefinitionIndex.ts) | Validated use-site definitions and mounted Fiber-pair IDs. |
| [`src/component/ReactComponentIndexer.ts`](src/component/ReactComponentIndexer.ts) | Public index/producer contracts and delegated component queries. |
| [`src/component/React19ComponentIndexDriver.ts`](src/component/React19ComponentIndexDriver.ts) | Single producer coordinator for refresh/capture commit, invalidation, subdrivers, and disposal. |
| [`src/component/ReactRootDiscovery.ts`](src/component/ReactRootDiscovery.ts) | Root marker/commit discovery and committed-root membership storage. |
| [`src/component/ReactComponentCapture.ts`](src/component/ReactComponentCapture.ts) | Staged definition-backed component view capture and copied record materialization. |
| [`src/component/ReactComponentQueries.ts`](src/component/ReactComponentQueries.ts) | Version-private DOM/Fiber and parent/child queries over the committed view. |
| [`src/component/ReactAssociationState.ts`](src/component/ReactAssociationState.ts) | Association epoch/revision validity and synchronous DOM-root borrowing. |
| [`src/component/ReactComponentCapability.ts`](src/component/ReactComponentCapability.ts) | Dynamic renderer-evidence and disposal capability projection. |
| [`src/component/ReactProviderOwner.ts`](src/component/ReactProviderOwner.ts) | Producer-owned provider callbacks composed into the shared lease. |
| [`src/component/ReactAssociationPort.ts`](src/component/ReactAssociationPort.ts) | Producer-scoped association lease and synchronous DOM-root borrowing lifecycle. |
| [`src/state/`](src/state/HookRuntimeReader.ts) | Request-time Hook reading, exact-identity source-map resolution, safe merge/bounding, and the Core collector-compatible provider port. |
| [`src/operation/`](src/operation/ReactOperationDiscovery.ts) | Controlled/ref/class/native-form discovery, revision-scoped invocation, and Adapter public context. |
| [`test/`](test/runtime-react-contract.test.ts) | Synthetic contract tests and `browser/` real React matrix, Vite/Client/Server integration and production-zero checks. |

## Change Routing

| Change | Route |
| --- | --- |
| React version, renderer evidence, private field/tag, root, alternate, or mountedness behavior | Runtime React compatibility task; require exact-version evidence, focused fixtures, and a browser gate. |
| Definition or component record shape | [`shared`](../shared/AGENTS.md) and the Vite producer through cross-module Requests. |
| Definition production, JSX marker, Hook map generation, or production exclusion | [`vite-plugin`](../vite-plugin/AGENTS.md). |
| Refresh scheduling, producer construction, reconnect, cleanup ordering, or provider wiring | [`client`](../client/AGENTS.md). |
| Registry, cache/revision, state provider, operation policy, confirmation, evidence, or trace | [`runtime-core`](../runtime-core/AGENTS.md). |
| Element hit testing or review selection | [`overlay-agent`](../overlay-agent/AGENTS.md); use the local association port. |
| Geometry, CSS, relations, anomalies, screenshots, or diffs | [`runtime-visual`](../runtime-visual/AGENTS.md). |
| RPC method, event, envelope, or serialized validation | [`protocol`](../protocol/AGENTS.md). |
| Error, network, or interaction observation | [`runtime-browser`](../runtime-browser/AGENTS.md). |
| Cross-module ambiguity or missing contract | Record a Request in the [local outbox](.controller/requests/README.md) and route it through the [root coordinator](../../../.controller/controller.md). |

Do not add a second React producer, bridge, component registry, refresh authority, or
private identity path to satisfy a downstream need locally.

## Checks

Run the smallest checks affected by the assigned task:

```bash
pnpm exec vitest run ../../capabilities/inspection/runtime-react/test
pnpm --filter @dancingai/runtime-react typecheck
pnpm exec biome check ../../capabilities/inspection/runtime-react
pnpm --filter @dancingai/runtime-react build
pnpm --filter @dancingai/client typecheck
```

Use focused test files for bounded local changes. Client typecheck is required when the
producer or public facade changes. Real React browser and production-zero claims require
the separately owned integration gate.

When the public boundary, compatibility evidence, identity transaction, lifecycle,
failure semantics, non-leakage rules, or provider ownership changes, update the package
README and the relevant stable document. Keep task progress, assignments, Requests,
corrections, reviews, and dated verification under `.controller/`.

## Current composition ownership

Read [Inspection](../AGENTS.md) and the [runtime migration Task](../../../.controller/tasks/v1-migration/inspection-runtime.md). This package's public contract and local design remain authoritative; historical Controller identities and leases describe earlier work. Run workspace commands above from `.tools/inspection-development`, or package scripts with `corepack pnpm --filter` there. The current root Task owns cross-package migration authority.
