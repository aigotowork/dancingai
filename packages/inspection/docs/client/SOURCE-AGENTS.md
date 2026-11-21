---
scope: module-guidance
module: client
status: active
owner: client-maintainers
related: ["README.md", "docs/lifecycle.md", ".controller/README.md"]
last_updated: 2026-08-10
---

# Client Agent Guide

This file routes work inside `packages/client`. Global behavior remains authoritative
in the [root Agent entry](../AGENTS.md), and cross-package ownership remains
authoritative in [`packages/AGENTS.md`](../AGENTS.md). Do not copy those rules here.

## Required Read Order

1. On task start, resume, or context compression, read the assigned generated Task
   Guide, its bound generated Scene, and every required document named by that guide.
2. Read the [project architecture](../docs/architecture.md) and
   [package ownership rules](../AGENTS.md) before changing a dependency or boundary.
3. Read the [Client overview](README.md) for supported use and the
   [lifecycle authority](docs/lifecycle.md) for ownership, state, and failure rules.
4. For assigned work, read the [local Controller entry](.controller/README.md), then
   only the current status, task, Request, Proposal, or report it routes to.
5. Inspect the smallest relevant source and tests. Historical Controller designs are
   evidence, not mutable task status or a substitute for current source.

## Ownership Boundary

Client is the only browser composition root. It owns installation identity, option
normalization, concrete runtime creation order, identity scheduling and generations,
connection replacement, Phase 7 browser evidence/Issue composition, Phase 8
Adapter/anomaly/snapshot composition, Protocol Version 3 Runtime Review planning,
provider/freshness/interaction/page-host lifecycles, and terminal disposal.

It may depend on accepted public entries from `runtime-core`, `runtime-react`,
`runtime-ws-client`, `protocol`, `overlay-agent`, `adapters`, `runtime-visual`, and
`shared`. It must not reach into dependency internals or absorb Vite transforms, wire
schemas, server behavior, or React inspection internals.

## Source Map

| Path | Responsibility |
| --- | --- |
| [`src/index.ts`](src/index.ts) | Sole public export inventory; internal assembly APIs are not exported. |
| [`src/install-debug-tools.ts`](src/install-debug-tools.ts), [`client-install-options.ts`](src/client-install-options.ts), [`client-runtime-installation.ts`](src/client-runtime-installation.ts) | Singleton installation, public host contracts/options, concrete construction and ordered rollback/disposal. |
| [`src/connection/`](src/connection) | Trusted authentication attempts/readiness, optional [local project discovery/retry](docs/lifecycle.md#local-project-development-connection), persisted document recovery, and document proof. Read the [BFCache lifecycle](docs/bfcache-recovery.md) when changing suspension/restoration. |
| [`src/identity/`](src/identity) | Identity scheduling, definition snapshot validation, generations, readiness and provider lease. |
| [`src/identity/local-component-contract.ts`](src/identity/local-component-contract.ts) | Public same-Document observation lease; installation discovery and original identity own admission/revocation. Borrowers never install or release the shared producer, wait for transport ready, or acquire input control. |
| [`src/automation/`](src/automation/component-automation-contract.ts) | Explicit component automation borrow: semantic targets, capture-bound handles, original Core reads/discovery/policy and one-use invocations. Read [usage](docs/component-automation.md); the read-only observation lease never grants these operations. |
| [`src/providers/`](src/providers) | Runtime provider registration, capability RPC and Adapter-context sources. |
| [`src/evidence/`](src/evidence) | Browser observation/freshness, ecosystem/visual evidence, style-hint sources and evidence RPC. |
| [`src/review/`](src/review) | Shared Review session, planning, style attribution, retained sources and Review RPC. [`providers.ts`](src/review/providers.ts) owns supported audit/promotion host contracts independently of RPC implementation. |
| [`src/issues/`](src/issues) | Issue/timeline RPC and project-bound Protocol projection. |
| [`src/screenshot/`](src/screenshot) | Provider/host authority, copied contracts and capture correlation/projection/readiness. |
| [`src/page/`](src/page) | Overlay composition, current-session interaction lease and UI-neutral page-host bridge. |
| [`test/`](test) | Existing tests grouped by their source domain. Root installation/generated-entry tests and declaration consumers remain at the root; [`connection/runtime-ws-wire-harness.ts`](test/connection/runtime-ws-wire-harness.ts) provides the shared wire fixture. |
| [`docs/lifecycle.md`](docs/lifecycle.md) | Stable lifecycle, resource ownership and extension rules. |
| [`.controller/structure.md`](.controller/structure.md) | Package structure, object boundaries, migration seams and verification gates. |
| [`.controller/`](.controller/README.md) | Mutable tasks, status, decisions, Requests and historical evidence. |

## Change Routing

| Change | Owner and route |
| --- | --- |
| Public Client export, install option, returned instance, or lifecycle behavior | Keep in Client; update `src/index.ts`, relevant implementation/tests, `README.md`, and `docs/lifecycle.md` under an authorized lease. |
| Runtime Core registry, cache, state, operation, or visual service contract | Route to `runtime-core`; Client only consumes its public entry. |
| React Fiber/DOM association, Hook collection, operation discovery, or provider port | Route to `runtime-react`; use a Client Request when composition needs a new contract. |
| WebSocket connection, dispatch, or component-query readiness port | Route to `runtime-ws-client`; wire method or serialized message changes also route to `protocol`. |
| Definition generation, virtual modules, injection, or production exclusion | Route to `vite-plugin`. |
| Server session/routing behavior, Overlay, DevTools, browser evidence, or adapters | Route to the owning package through the [Client request outbox](.controller/requests/README.md). |

Cross-module work is never implemented by reaching through another package's internal
files. Record the needed contract and let the Controller route it.

Authenticated changes first read [bootstrap design and host contract](docs/authenticated-bootstrap.md). Its tests are [bootstrap composition](test/connection/authenticated-bootstrap.test.ts), [real transport contract](test/connection/authenticated-wire-composition.test.ts), [document proof](test/connection/document-association-lifecycle.test.ts) and [built root declarations](test/declaration-consumer.ts). Host, Server and installed-browser acceptance remain other owners.

## Lifecycle Invariants

- Repeated installs share one active instance; later options do not replace the first
  installation's configuration.
- Transport `ready` remains independent of component identity `identityReady`.
- Local component leases publish only committed, current original captures. Invalidation clears readable records before notification; Client disposal/replacement revokes every borrower, while borrower disposal releases no producer or shared provider. DOM association is exact-Document and synchronously borrowed. Keep the [public contract](src/identity/local-component-contract.ts) and [lifecycle](docs/lifecycle.md#local-component-observation) authoritative.
- Definition, installation, and index generations remain distinct authorities.
- Only complete, current-generation captures may replace the Core index.
- One active refresh plus one dirty follow-up bounds invalidation bursts.
- Local reconnect replaces transport only. Authenticated reconnect gets a fresh ticket after suspending old scope; bootstrap/readiness failure disposes the runtime. The public facade remains explicitly reconnectable until disposal.
- Disposal invalidates late work before dependency cleanup and releases the singleton
  even when cleanup reports an error.
- New provider composition must consume accepted public ports and join the same Client
  epoch and cleanup path. Pending capability is not current behavior.
- Browser collectors are installation-scoped; Issue/timeline handlers and Overlay
  Review selection are connection/session-scoped, and terminal/unbind reset Overlay
  through its public boundary before replacement or disposal.
- Inspect enable waits for initial component identity and rechecks request/connection freshness before mutating the installation-scoped Overlay; a request from a replaced connection cannot enable selection for the new session.
- Issue creation forwards the canonical caller mutation ID with Client-owned project and
  current-session scope to Core. Client never deduplicates locally. Its private scope source samples the current
  original Document only for a new Core mutation and fences navigation before commit;
  explicit host route/URL remain authoritative. Every Core-to-wire Issue result passes
  the package-root Protocol guard.
- Visual freshness is installation-scoped with the browser observation lifecycle. It
  invalidates Core visual cache on document scroll, viewport resize, bounded DOM
  mutations, and document-root resize; it never polls, collects visual data, or
  retains selected component DOM/Fiber handles. Reconnect keeps the same binding;
  startup rollback and disposal remove it exactly once.
- Runtime Review preview and create call one planner instance. Screenshot opt-in is explicit,
  heavy evidence remains request driven, and every public result passes its Protocol root guard.
- Screenshot provider, host, Runtime Review session, style freshness, and connection generations are distinct authorities. Host-aware capability requires one atomic callable/manifest/source generation plus a matching ready binding and current session. Runtime Visual alone derives `ScreenshotTargetScopeV1`; Client supplies the exact frozen `ScreenshotCaptureCorrelationV1` and rechecks it before commit. Replacement, navigation/document/viewport transition, prune, reconnect or session loss withdraws capability, aborts old work, and prevents a stale draft or multi-generation attribution from committing; provider-only legacy registration remains compatible but carries no host correlation.
- Interaction control has one opaque lease per current session. Page-host bridges are host-lease scoped and activate through the public persisted `dancingai` preference contract; close releases control, resets Overlay, then disposes the mount without clearing the preference, while terminal Overlay cleanup retains its independent one-shot reset.
- The Phase 8 Adapter registry, visual collector/diff services, and style-hint
  subscription are installation-scoped; handlers, abort signals, result scope, and
  stored snapshot contents are current-connection/session scoped.
- The ecosystem context authority is development-only and installation-scoped. Static
  `adapterContext` and dynamic `adapterContextSource` are mutually exclusive; source
  generations atomically replace public state APIs and library versions, reconcile state
  slots, invalidate state/operation caches, and never merge global handles into Runtime
  React's request-scoped component context.
- Phase 8 must delegate detection, comparison, and Adapter behavior through package-root
  contracts. Reconnect never duplicates registrations or subscriptions, and old-epoch
  work cannot store or return evidence after replacement.

## Checks

After all edits, run only the focused checks affected by the change:

```bash
pnpm exec vitest run ../../capabilities/inspection/client/test
pnpm --filter @dancingai/client typecheck
pnpm --filter @dancingai/client build
pnpm exec biome check ../../capabilities/inspection/client
```

For documentation-only work, check relative links, trailing whitespace, and the exact
write lease. Do not create a separate validation task unless the controlling Task Guide
explicitly requires one.

## Current composition ownership

Read [Inspection](../AGENTS.md) and the [runtime migration Task](../../../.controller/tasks/v1-migration/inspection-runtime.md). This package's public contract and local design remain authoritative; historical Controller identities and leases describe earlier work. Run workspace commands above from `.tools/inspection-development`, or package scripts with `corepack pnpm --filter` there. The current root Task owns cross-package migration authority.
