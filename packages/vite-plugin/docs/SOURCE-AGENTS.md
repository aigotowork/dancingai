---
scope: module-agent-guide
module: vite-plugin
status: active
owner: maintainers
related:
  - "README.md"
  - "docs/architecture.md"
  - ".controller/structure.md"
  - ".controller/README.md"
last_updated: 2026-08-10
---

# Vite Plugin Agent Guide

## Read Order

1. Read the cross-package rules in [Inspection](../AGENTS.md).
2. Read [README.md](README.md) for supported use and public option semantics.
3. Read [docs/architecture.md](docs/architecture.md) before changing transforms,
   virtual modules, identity, HMR, or production behavior.
4. Read [the structure model](.controller/structure.md) before a structural migration,
   then read the source owner that matches the proposed change. The public entry is
   [`src/index.ts`](src/index.ts); executable lifecycle behavior is in
   [`src/lifecycle/vite-plugin.ts`](src/lifecycle/vite-plugin.ts).
5. Read [the local Controller entry](.controller/README.md) for current task status,
   accepted Requests, and module-specific task routing.

For Controller-governed work, also follow the root Router and the currently bound Task
Guide. They own process rules and write leases; this file only routes this module.

## Ownership Boundary

This package owns Vite lifecycle integration, development client-entry injection, compile-time JSX use-site identities and definitions, component-value Hook maps, and production removal of reserved debug artifacts. It also owns the optional root-relative development handoff for a host-authored Screenshot provider plus optional named host registration, and the optional application-selected Review page-host composition entry. It must remain inert as a debugging runtime in production and must not add wrappers or alter application DOM structure.

It does not own browser client composition, React/Fiber instance identity, runtime
inspection, server lifecycle, RPC contracts, or shared value definitions. Package-wide
dependency direction is authoritative in [the project architecture](../docs/architecture.md).

Authenticated development hosting: read [the trust/lifecycle model](docs/trusted-development-host.md) and the public `src/trusted-host/contracts.ts` before changing broker or renderer ordering.

Concrete session/Document approval and real Server issuance: read [the operational host design](docs/operational-development-host.md) and [reference example](../../../.tools/inspection-development/examples/saas-host/README.md).

## Source Routing

| Change concerns | Read first | Owner boundary |
| --- | --- | --- |
| Factory and package exports | [`src/index.ts`](src/index.ts) and [README.md](README.md) | This package; preserve documented supported and advanced root exports. |
| Public option contract and validation | [`src/plugin-options.ts`](src/plugin-options.ts) | This package; do not make internal modules depend on the root facade. |
| Local project Node registration and status entry | [`src/local-project/contracts.ts`](src/local-project/contracts.ts), [usage](README.md#本地项目自动接入) | The embedding supplies the generic registration port; the current unified product uses explicit trusted admission. Vite owns one serial Node adapter, safe same-origin projection and optional status DOM. Client owns socket retry and keeps React observation installed before business renderer startup. |
| Serve/build mode and hook coordination | [`src/lifecycle/vite-plugin.ts`](src/lifecycle/vite-plugin.ts) and [architecture flow](docs/architecture.md#mode-and-data-flow) | This package; it remains the sole Vite coordinator. |
| Generated Client entry or installed Client resolution | [`src/client-entry/`](src/client-entry) | This package; preserve one installation, Client-classifier-gated optional host evaluation, one retained host lease, generated-entry cleanup, and ESM package-root import-condition resolution. |
| Optional Review page host | [`src/page-host/`](src/page-host) | Public mount contract, application entry resolution, classifier-gated evaluation, replacement and prune; Client owns lease/disposal. |
| Root-relative application entry path | [`src/application-entry/root-relative-entry.ts`](src/application-entry/root-relative-entry.ts) | This package owns Vite-root validation and resolution only; provider values and semantics stay with their domain owner. |
| Runtime Review query/control/provider handoff | [`src/runtime-review/generated-source.ts`](src/runtime-review/generated-source.ts), [`src/client-entry/generated-source.ts`](src/client-entry/generated-source.ts), and [Runtime Review architecture](docs/architecture.md#runtime-review-development-entry) | Vite owns generated composition, public Client-classifier consumption before optional host evaluation, optional named host transport, lease closure, HMR/prune notification, and production exclusion; Client owns the classifier, host validation/readiness and query/page-host/interaction lifecycle; the selected page application owns mounting/connection, page-control owns task state, and page-ui owns presentation/style/focus cleanup. |
| Production source-map policy | [`src/production/source-map-sanitizer.ts`](src/production/source-map-sanitizer.ts) | This package; keep it stateless and build-only. |
| Module/component include-exclude rules | [`src/policy/module-policy.ts`](src/policy/module-policy.ts) | This package; production scans must remain broader than development filters. |
| Use-site identity or metadata | [`src/identity/use-site-id.ts`](src/identity/use-site-id.ts) and [`src/transform/analyze-jsx.ts`](src/transform/analyze-jsx.ts) | Plugin generates source identity; `shared` owns public ID and definition value types. |
| Emitted JSX/createElement edits or definition registration | [`src/transform/emit-transform.ts`](src/transform/emit-transform.ts) and [createElement emission](docs/architecture.md#createelement-emission) | This package; preserve zero wrappers and Fast Refresh ownership; verify emitted code parses and executes. |
| Definition virtual registry | [`src/definitions/virtual-source.ts`](src/definitions/virtual-source.ts) | Plugin emits it; `client` owns snapshot consumption and readiness. |
| Hook map analysis and registry | [`src/hooks/`](src/hooks) and [Hook-map boundary](docs/architecture.md#hook-component-value-maps) | Plugin produces private development evidence; `runtime-react` owns Fiber matching and result semantics. |
| Ecosystem context entry | [`src/adapter-context/`](src/adapter-context) and [`src/lifecycle/vite-plugin.ts`](src/lifecycle/vite-plugin.ts) | Plugin owns root resolution and HMR/prune delivery; Client owns context validation, source authority, registration semantics, and consumers. |

## Change Routing

- Route a new serialized message or tool contract to `protocol`.
- Route changes to public `ComponentUseSiteId` or `DebugUseSiteDefinition` values to
  `shared` through a Controller Request.
- Route browser installation, definition snapshot readiness, reconnect, or disposal to
  `client`.
- Route Runtime Review page-host, query parsing, Screenshot host validation/readiness/source/lease, capture, or interaction semantics to `client` through a Controller Request. Route task state to `page-control`, transport to `client-transport`, presentation/focus to `page-ui`, and composed page mount disposal to `packages/page`. Vite may change only its configured entries, generated package-root composition and unchanged host value transport, retained close closure, HMR/prune delivery, and production-zero behavior.
- Route Fiber lookup, mounted-instance identity, and Hook-map consumption outcomes to
  `runtime-react`.
- Route any new cross-module dependency, public virtual-module promise, or unresolved
  seam through [the Controller Requests index](.controller/requests/README.md); do not
  reach into a peer package's internal source.

## Checks

```sh
corepack pnpm --filter @dancingai/vite-plugin typecheck
corepack pnpm --filter @dancingai/vite-plugin build
corepack pnpm exec vitest run ../../packages/vite-plugin/test
```

Stable module explanation belongs in `README.md` and `docs/**`. Task history, reports,
Requests, and write leases remain under `.controller/`.
