---
scope: module-guidance
module: runtime-core
status: active
owner: runtime-core-maintainers
related: ["README.md", "docs/architecture.md", ".controller/structure.md", ".controller/README.md"]
last_updated: 2026-09-19
---

# Runtime Core Agent Guide

This file routes work inside `packages/runtime-core`. Global behavior remains
authoritative in the [root Agent entry](../AGENTS.md), and cross-package ownership
remains authoritative in [`packages/AGENTS.md`](../AGENTS.md). Do not copy those rules
into module documents.

## Required Read Order

1. On task start, resume, or context compression, read the assigned generated Task
   Guide, its bound generated Scene, and every required document named by that guide.
2. Read the [project architecture](../docs/architecture.md),
   [package ownership rules](../AGENTS.md), and [module overview](README.md).
3. Read [Core architecture](docs/architecture.md) and the
   [package structure model](.controller/structure.md), then only the subsystem
   document matching the change.
4. For assigned work, read the [local Controller entry](.controller/README.md), then
   only the current task, status, Request, Proposal, or report it routes to.
5. Inspect the smallest relevant source and tests. Controller phase documents are
   historical or decision evidence; the stable docs below own the current module model.

## Ownership Boundary

Runtime Core owns the environment-neutral component index, component-first query facade,
lazy provider orchestration, subsystem cache/invalidation rules, validation of neutral
provider values, bounded retained operation/visual evidence, timeline retention, and
immutable Issue assembly/resolution.

It may depend only on `@dancingai/shared`. React/Fiber, DOM/CSSOM, adapter loading,
Protocol/RPC, WebSocket/session, browser composition, UI, production injection, and
persistent Issue/timeline storage stay with their owning packages.

## Source Map

| Path | Responsibility |
| --- | --- |
| [`src/index.ts`](src/index.ts) | Sole public export inventory. |
| [`src/component-debug-bus.ts`](src/component-debug-bus.ts) | Runtime facade, default subsystem composition, and common index/render lifecycle fan-out. |
| [`src/component/mounted-component-id.ts`](src/component/mounted-component-id.ts) | One exact, non-normalizing mounted-component ID predicate shared by index and request boundaries. |
| [`src/component/component-index-snapshot.ts`](src/component/component-index-snapshot.ts) | Snapshot contract, isolated candidate validation/canonicalization, and defensive record copies. |
| [`src/component/component-registry.ts`](src/component/component-registry.ts) | One committed Registry state, atomic swap, and deterministic bounded component queries. |
| [`src/state/state-contracts.ts`](src/state/state-contracts.ts) | Canonical State collector/adapter authoring contracts, query outcomes, scalar options and public defaults. |
| [`src/state/component-state-service.ts`](src/state/component-state-service.ts) | Primary collector, neutral adapter slots, state cache, invalidation token, and failure isolation. |
| [`src/state/state-snapshot.ts`](src/state/state-snapshot.ts) | Bounded state/adapter/serialized-value validation and cloning. |
| [`src/operation/operation-contracts.ts`](src/operation/operation-contracts.ts), [`src/operation/operation-discovery.ts`](src/operation/operation-discovery.ts), [`src/operation/operation-evidence.ts`](src/operation/operation-evidence.ts) | Public Operation contracts plus stateless discovery and evidence boundaries. |
| [`src/operation/component-operation-service.ts`](src/operation/component-operation-service.ts) | Provider generations, discovery cache/revisions, invocation/settlement coordination, and terminal trace append/query. |
| [`src/operation/operation-policy.ts`](src/operation/operation-policy.ts) | Pure fail-closed operation safety policy. |
| [`src/operation/operation-snapshot.ts`](src/operation/operation-snapshot.ts) | Bounded operation, argument, provider-result, evidence, and trace copies. |
| [`src/operation/operation-trace-store.ts`](src/operation/operation-trace-store.ts) | Bounded immutable terminal-trace retention. |
| [`src/visual/visual-contracts.ts`](src/visual/visual-contracts.ts), [`src/visual/visual-request.ts`](src/visual/visual-request.ts), [`src/visual/visual-collection.ts`](src/visual/visual-collection.ts) | Public Visual contracts, canonical request/cache keys, and stateless provider-call projection. |
| [`src/visual/component-visual-service.ts`](src/visual/component-visual-service.ts) | Single visual provider lifecycle, cache/in-flight tokens, snapshot commit, and waiter delivery. |
| [`src/visual/component-visual-value.ts`](src/visual/component-visual-value.ts) | Environment-neutral visual value validation and cloning. |
| [`src/visual/visual-snapshot-store.ts`](src/visual/visual-snapshot-store.ts) | Bounded immutable FIFO complete-context retention. |
| [`src/timeline-store.ts`](src/timeline-store.ts) | Bounded immutable Shared timeline retention, filtering, partial history, and disposal. |
| [`src/issue/issue-contracts.ts`](src/issue/issue-contracts.ts), [`src/issue/issue-request.ts`](src/issue/issue-request.ts), [`src/issue/issue-evidence.ts`](src/issue/issue-evidence.ts), [`src/issue/issue-clone.ts`](src/issue/issue-clone.ts), [`src/issue/issue-history.ts`](src/issue/issue-history.ts) | Public Issue contracts plus stateless request, causal-history, evidence, and immutable boundary handling. |
| [`src/issue/review-context.ts`](src/issue/review-context.ts) | Pure bounded projection of retained Issue evidence into review context. |
| [`src/issue/issue-screenshot.ts`](src/issue/issue-screenshot.ts) | Environment-neutral optional Screenshot port, strict draft validation, staged artifact commit and bounded session-local byte retention. |
| [`src/issue/issue-mutation-store.ts`](src/issue/issue-mutation-store.ts) | Bounded claim/commit/replay tombstone, Issue retention, and resolution replacement authority. |
| [`src/issue/issue-service.ts`](src/issue/issue-service.ts) | Session epoch, in-flight evidence orchestration, commit-token checks, timeline emission, and terminal lifecycle. |
| [`src/issue/retained-source/retained-source-contracts.ts`](src/issue/retained-source/retained-source-contracts.ts), [`src/issue/retained-source/retained-source-value.ts`](src/issue/retained-source/retained-source-value.ts) | Neutral producer drafts, capture stamps, outcomes, Shared validation and pure source-to-Issue request projection. |
| [`src/issue/retained-source/retained-source-store.ts`](src/issue/retained-source/retained-source-store.ts) | IssueService-owned bounded audit/anomaly payloads, source IDs, TTL/FIFO/byte retention and recent expiry facts. |
| [`src/tagged-snapshot-cache.ts`](src/tagged-snapshot-cache.ts) | Narrow TTL/tag cache mechanism shared by State and Operation; domain invalidation remains with each service. |
| [`test/`](test) | Focused Bus, mounted identity, index, State, Operation, Visual, Timeline, and Issue suites. |
| [`.controller/structure.md`](.controller/structure.md) | Stable package responsibility hierarchy, dependency direction, public tiers, and lifecycle owners. |
| [`docs/`](docs/architecture.md) | Stable architecture and subsystem lifecycle authorities. |
| [`.controller/`](.controller/README.md) | Mutable tasks, status, decisions, Requests, and historical evidence. |

Source directories group component identity, State, Operation, Visual and Issue ownership. Contracts are imported directly from their owning modules; services do not re-export contract collections. The single-file Timeline and shared tagged-cache mechanisms remain at `src/`. See the [structure model](.controller/structure.md) for dependency direction.

## Change Routing

| Change | Read first | Owner and route |
| --- | --- | --- |
| Bus facade, public exports, subsystem composition, or common lifecycle event | [Core architecture](docs/architecture.md) | Keep Core-local under an authorized lease; coordinate consumer impact through Requests. |
| Component identity, graph validation, generation, or query semantics | [Component index](docs/component-index.md) | Core owns the neutral index; producer capture/scheduling changes route to `runtime-react` or `client`. |
| State collector, adapter slot, value boundary, cache, or invalidation | [State collection](docs/state-collection.md) | Core owns orchestration; React Hook inspection routes to `runtime-react`, ecosystem loading to `adapters`. |
| Operation provider, policy, evidence, invocation, or trace | [Operation lifecycle](docs/operation-lifecycle.md) | Core owns guarded orchestration; operation discovery/execution implementations stay with producer packages. |
| Visual provider, request values, cache/in-flight behavior, or snapshots | [Visual evidence](docs/visual-evidence.md) | Core owns the neutral seam; DOM/CSSOM/browser collection routes to `runtime-visual`. |
| Timeline append/query, Issue evidence, resolution, session change, or disposal | [Timeline and Issues](docs/issue-timeline.md) | Core owns volatile domain lifecycle; browser production, Protocol, persistence, and UI route to their packages. |
| Retained audit/anomaly sources or explicit promotion | [Retained sources](docs/retained-sources.md) | Core owns bounded source identity/lifetime and promotion through its existing Issue authority; Client owns producer composition. |
| RPC method, DTO, validation, or serialized error | [`protocol/AGENTS.md`](../protocol/AGENTS.md) | Route to `protocol`; dispatch mapping routes to `runtime-ws-client`. |
| Browser composition, generation scheduling, provider binding, or disposal | [`client/AGENTS.md`](../client/AGENTS.md) | Route to `client`; do not add composition policy to Core. |

Use the [Runtime Core Request outbox](.controller/requests/README.md) when the needed
contract or implementation belongs to another module. Do not reach through another
package's internal files.

## Maintenance Invariants

- Treat `ComponentDebugBus` as the canonical runtime facade and keep its Registry and
  subsystem graph private. Do not reintroduce mutable service fields or ready-made
  service injection.
- A successful index commit and a render notification must reach every affected
  subsystem through the Bus. Direct Registry mutation bypasses that fan-out.
- Keep State, Operation, and Visual lifecycle authorities separate; similar cache code is
  not sufficient reason to merge their semantics.
- Validate and defensively copy provider values at the Core boundary. Never retain
  framework, browser, transport, callback, or unbounded raw values.
- Preserve request-only collection, explicit absence/failure outcomes, and bounded
  evidence retention.
- Reject an Issue commit when its runtime session changes while requested evidence
  is in flight. Component/region captures and retained promotions also require the
  original registry generation; an explicit page Review without a component retains
  session/lifetime and provider freshness checks without that unrelated generation.
  Once committed, copy upstream evidence so later provider mutation or retention
  eviction cannot rewrite the Issue.
- Pass exact mounted IDs from the Registry and reuse `isMountedComponentId`; never trim,
  normalize, or redefine mounted identity at a service boundary.
- Keep Screenshot opt-in, reference-only and session-local. Browser capture, Protocol DTOs,
  Client projection, durable storage and UI remain outside Core; port replacement must abort
  in-flight capture without creating a second artifact authority.

## Checks

After implementation changes, run the focused suite plus package checks once:

```bash
pnpm exec vitest run ../../capabilities/inspection/runtime-core/test
pnpm --filter @dancingai/runtime-core typecheck
pnpm --filter @dancingai/runtime-core build
pnpm exec biome check ../../capabilities/inspection/runtime-core
```

For documentation-only work, check relative links, trailing whitespace, and the exact
write lease. Do not create a separate validation task unless the controlling Task Guide
explicitly requires one.

## Current composition ownership

Read [Inspection](../AGENTS.md) and the [runtime migration Task](../../../.controller/tasks/v1-migration/inspection-runtime.md). This package's public contract and local design remain authoritative; historical Controller identities and leases describe earlier work. Run workspace commands above from `.tools/inspection-development`, or package scripts with `corepack pnpm --filter` there. The current root Task owns cross-package migration authority.
