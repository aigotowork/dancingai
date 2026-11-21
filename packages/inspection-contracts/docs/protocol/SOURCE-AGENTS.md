# Protocol Agent Guide

This entry applies to work in `packages/protocol/**`. Project-wide constraints and
cross-package ownership remain authoritative in [`../../AGENTS.md`](../AGENTS.md)
and [`../AGENTS.md`](../AGENTS.md); do not duplicate them here.

## Read Order

1. Read [`README.md`](README.md) for the package boundary and delivered surface.
2. Read the stable document matched by the change:
   [architecture](docs/architecture.md),
   [wire contracts](docs/wire-contracts.md), or
   [operation lifecycle](docs/operation-wire-lifecycle.md).
3. For responsibility or module-boundary changes, read the package
   [structure model](.controller/structure.md).
4. Read the owner source file and focused tests. Open other `.controller/**` records only when a
   bound Task Guide requires delivery history, Requests, or an accepted decision.

## Mandatory Rules

- Keep the contract transport-neutral, JSON-serializable, and environment-neutral.
- Add method names to `RPC_METHODS`; do not scatter wire string literals across packages.
- Treat catalog membership, typed delivery, and runtime advertisement as distinct.
- Validate every untrusted inbound message before dispatch. Generic parsing is
  envelope-only; use the family validator and correlated result guard as well.
- Preserve request IDs end to end from the caller's perspective.
- Represent expected failures as `RpcError`, not thrown wire values.
- Validate Server-origin session publication before capturing review scope; `RuntimeSession.projectId` and `id` are required, while registration/review params cannot supply project authority. Use the [scope and readiness contract](docs/review-contracts.md#trusted-session-publication) for consumer integration.
- Version incompatible envelope, handshake, field, bound, or strict-guard changes
  explicitly before release.
- Keep `src/index.ts` export-only and keep consumers on `@dancingai/protocol`; do not add
  deep-import dependencies or package subpaths without an explicit public-API decision.
- Keep domain validators independent of `src/contracts.ts`. The aggregate map may
  type-import domains; domains must not depend back on it.

## Source Routing

| Change | Owner file |
| --- | --- |
| Persisted original screenshot assets and signed events | `src/service/asset-model.ts`, `src/service/assets.ts`, `src/service/external-activity.ts`; [P04 contract](docs/asset-event-contracts.md) |
| Canonical role-specific web and Chrome extension origins | `src/service/origin.ts`; [origin contract](docs/saas-contracts.md#client-extension-origins) |
| Authenticated Server auth/control/history | `src/service/model.ts`, `src/service/auth.ts`, `src/service/management.ts`, `src/service/history.ts`, `src/service/request.ts`; [profile, bootstrap and route contract](docs/saas-contracts.md) |
| Version, roles, RPC registries | `src/transport/catalog.ts` |
| Bounded JSON and message envelopes | `src/transport/json.ts`, `src/transport/envelope.ts` |
| RPC and readiness errors | `src/transport/errors.ts` |
| Foundation registration, session, runtime info, and request guards | `src/transport/foundation.ts` |
| Server event association DTOs and request guards | `src/transport/event-association.ts` |
| Fixed document challenge bridge and runtime proof | `src/transport/document-association.ts`; [trust, deadline and owner lifecycle contract](docs/document-association.md) |
| Component use-site ID predicate | `src/component/use-site.ts` |
| Component queries and summaries | `src/component/query.ts` |
| Inspect/highlight/review/selection | `src/component/overlay.ts` |
| Opaque interaction-control acquire/release | `src/component/interaction-control.ts` |
| Evidence scope/availability/limitations | `src/evidence.ts` |
| Issue records, evidence, and timeline events | `src/issue/model.ts`, `src/issue/evidence.ts`, `src/issue/timeline.ts` |
| Online Issue identity and result correlation | `src/issue/correlation.ts` |
| Producer Issue receipts and exact lifecycle/evidence correlation | `src/issue/capture.ts`; [receipt contract](docs/review-contracts.md#issue-producer-receipts) |
| Issue commands, queries, and request routing | `src/issue/commands.ts`, `src/issue/queries.ts`, `src/issue/request.ts` |
| Review Issue capture-plan truth | `src/review/capture-plan.ts` |
| Canonical review-context projection | `src/review/context.ts`; contract and Version 4 decision in `docs/review-contracts.md` |
| Explicit component audit trigger, retained run lookup and correlated findings | `src/review/audit.ts`; [trigger, ownership and retry contract](docs/review-contracts.md#explicit-audit-trigger) |
| Component review anomalies | `src/review/anomaly.ts` |
| Explicit Issue promotion | `src/review/promotion.ts` |
| Review availability and method routing | `src/review/availability.ts`, `src/review/request.ts`; private shared guards in `src/review/validation.ts` |
| Issue Screenshot on-demand retrieval | `src/issue/screenshot.ts` |
| Persistent Issue scope discovery and read-only recovery | `src/issue/recovery.ts` |
| Geometry, CSS, provenance | `src/visual/component.ts` |
| Grouped multi-source style attribution | `src/visual/style-attribution.ts`; shared private CSS syntax lives in `src/visual/css.ts` |
| Visual evidence identity, target, scope, and limitation correlation | `src/visual/correlation.ts` |
| Anomaly, snapshot, and diff contracts | `src/visual/anomaly.ts`, `src/visual/snapshot.ts`, `src/visual/diff.ts` |
| Visual-evidence request routing | `src/visual/request.ts` |
| Adapter version/failure/health evidence | `src/component/adapter-health.ts` |
| Operation values and policy/terminal/trace correlation | `src/operation/values.ts`, `src/operation/trace.ts` |
| Operation discovery, invocation, and history | `src/operation/discovery.ts`, `src/operation/invocation.ts`, `src/operation/history.ts` |
| Operation request routing | `src/operation/request.ts` |
| Cross-domain method type mapping | `src/contracts.ts` |
| Shared validation primitives | `src/internal/validation.ts` |
| Public facade only | `src/index.ts` |

## Change Routing

- A wire DTO, name, error, guard, or compatibility change belongs to Protocol.
- Reusable environment-neutral domain meaning belongs to Shared and requires a routed
  cross-module Request before Protocol consumes it.
- Session existence, isolation, forwarding, and timeout behavior belong to Server.
- Runtime behavior, policy, collectors, and Core-to-wire mapping belong to their runtime
  owner. Browser/Overlay/UI behavior does not move into Protocol for local convenience.
- Phase 7/8 downstream integration is not implied by Protocol delivery. Use the current
  phase Task Guide and forward contract before changing a consumer.

Integration coverage for session routing belongs in `apps/inspection-server/test`, because
Server is the first owner that exercises both ends of that boundary. Cross-module
changes go through the relevant Controller Request; do not edit a consumer under a
Protocol lease.

## Checks

Run these commands from `.tools/inspection-development`, the current pnpm workspace owner.

Use the focused test matched to the owner before the full package gates:

| Contract family | Focused check |
| --- | --- |
| Persisted assets, signed events and Extension origins | `corepack pnpm exec vitest run ../../capabilities/inspection/protocol/test/service/asset-event-contract.test.ts packages/protocol/test/service/saas-origin.test.ts` |
| SaaS authentication, durable management/history | `corepack pnpm exec vitest run ../../capabilities/inspection/protocol/test/service/saas-contract.test.ts` |
| Foundation envelopes, runtime DTOs, errors, or Overlay | `corepack pnpm exec vitest run ../../capabilities/inspection/protocol/test/transport/protocol.test.ts` |
| Component query | `corepack pnpm exec vitest run ../../capabilities/inspection/protocol/test/component/component-query.test.ts` |
| Visual | `corepack pnpm exec vitest run ../../capabilities/inspection/protocol/test/visual/visual-contract.test.ts` |
| Operation | `corepack pnpm exec vitest run ../../capabilities/inspection/protocol/test/operation/operation-contract.test.ts` |
| Review/Issue/timeline | `corepack pnpm exec vitest run ../../capabilities/inspection/protocol/test/issue/issue-contract.test.ts packages/protocol/test/review/review-contract.test.ts` |
| Canonical review/audit/anomaly/promotion | `corepack pnpm exec vitest run ../../capabilities/inspection/protocol/test/review/review-methods.test.ts` |
| Document challenge, bridge and scoped proof | `corepack pnpm exec vitest run ../../capabilities/inspection/protocol/test/transport/document-association.test.ts` |
| Visual evidence/adapter health | `corepack pnpm exec vitest run ../../capabilities/inspection/protocol/test/visual/phase8-contract.test.ts` |
| Runtime Review capture/Screenshot/style/control | `corepack pnpm exec vitest run ../../capabilities/inspection/protocol/test/review/runtime-review-contract.test.ts` |

Run the package gates once after the final edit:

```bash
corepack pnpm exec biome check ../../capabilities/inspection/protocol
corepack pnpm --filter @dancingai/protocol typecheck
corepack pnpm exec vitest run ../../capabilities/inspection/protocol/test
corepack pnpm --filter @dancingai/protocol build
```

Public type/export changes also require strict NodeNext declaration-consumer coverage
and a public-surface comparison under the authorizing task. Package typecheck includes
`test/declaration-consumer.ts`; stricter built-package consumers run with `node ../../capabilities/inspection/protocol/scripts/check-declarations.mjs`; an optional baseline export JSON path also checks removals.
Documentation-only work checks local links and write scope; it must not rebuild
`dist/**`.
