---
scope: "module-agent-entry"
module: "runtime-visual"
status: "active"
owner: "maintainers"
related:
  - "../AGENTS.md"
  - "../AGENTS.md"
  - "README.md"
  - "docs/architecture.md"
last_updated: "2026-08-10"
---

# Runtime Visual Agent Guide

Use this file as the entry point for work under `packages/runtime-visual/**`. A
task-specific generated guide and its write lease take precedence over general module
routing.

## Required Read Order

1. Read the [project Agent router](../AGENTS.md) and load the generated Scene selected
   for the current position, workflow, and domain.
2. Read the [package ownership rules](../AGENTS.md).
3. Read the [module overview](README.md), the [target structure model](.controller/structure.md),
   and [stable architecture](docs/architecture.md).
4. For assigned implementation or review work, read the local
   [tasks](.controller/tasks.md), [status](.controller/status.md), and the exact Task
   Guide or report named by the Controller.

Do not load unrelated Controller history speculatively.

## Ownership And Dependencies

This module owns request-time geometry, computed-style evidence, evidenced style-source
hints, copied Screenshot scope/correlation validation, pure copied multi-source attribution, and visual
relation/anomaly/diff extension contracts. It receives component-to-DOM
resolution through the synchronous `ComponentRootBorrower`; it must not discover or
retain React identity or DOM roots. `VisualTargetResolver` remains a compatibility input
for older callers, but concrete collection must finish all DOM reads before async work.

The package depends only on `@dancingai/shared`. Audit facts and validation belong to Audit Core; Client consumes that boundary directly. Do not reach into another
package's internals or add Core, Protocol, Client, server, React, or UI ownership here.
Any new cross-package contract or dependency requires a routed Request before editing
the other module.

## Source Map

| Area | Owner |
| --- | --- |
| `src/index.ts` | Public package facade; implemented, compatibility, injected, and reserved exports. |
| `src/contracts.ts` | Visual limits, capture options, legacy target resolution, errors, provenance, and reserved relation/snapshot contracts. |
| `src/capture/VisualRootBorrower.ts` | Runtime-neutral synchronous root-borrow contract and structural React adapter spelling. |
| `src/capture/VisualContextCollector.ts` | Request coordination, borrowed-root geometry/style reads, copied evidence, and optional async screenshot assembly. |
| `src/capture/DomVisualEvidenceReader.ts` | Internal synchronous viewport, geometry, child/key-DOM, computed-style, and CSSOM reads during one borrowed-root callback. |
| `src/capture/VisualContextAssembler.ts` | Pure copied-evidence union, canonical IDs, namespacing, hard-limit slicing, and context construction. |
| `src/capture/VisualContextExtensions.ts` | Copied-context relation/anomaly coordination and caller-owned screenshot invocation. |
| `src/screenshot/ScreenshotCorrelation.ts` | Versioned copied host correlation and scope contracts, exact validation, privacy bounds, and canonical deep copy/freeze. |
| `src/screenshot/ScreenshotBoundary.ts` | Copied target anchor, request deadline/abort/freshness handling, structured provider outcomes, and complete PNG/WebP validation. |
| `src/style/ComputedStyleCollector.ts` | Bounded computed-style reads and property/value normalization. |
| `src/style/StyleSourceResolver.ts` | Inline and matching-rule CSSOM evidence plus explicit unresolved provenance. |
| `src/style/StyleAttributionContracts.ts` | Cycle-free copied Runtime/hint/Adapter identity, stamp, result, limitation, and hard-limit contracts. |
| `src/style/StyleAttributionAssembler.ts` | Pure copied Runtime/hint/Adapter identity validation, deterministic property attribution, conflict, bounds, limitations, and grouped unresolved evidence. |
| `src/anomaly/` | Copied-evidence anomaly detector policy and bounded limitation reporting. |
| `src/diff/` | Caller-owned snapshot cloning/storage and deterministic fixed-viewport diff. |
| `test/` | Browser-shaped contract fixtures for current collection behavior. |

## Change Routing

| Change | Route |
| --- | --- |
| Component identity, registry generations, cache, invalidation, or retained snapshot lifecycle | `packages/runtime-core` through a cross-module Request. |
| DOM/Fiber association or Hook inspection | `packages/runtime-react` through a cross-module Request. |
| RPC methods, DTOs, or validation | `packages/protocol` through a cross-module Request. |
| Browser composition or provider mapping | `packages/client` through a cross-module Request. |
| Overlay or DevTools rendering | The owning UI module through a cross-module Request. |
| Stable Runtime Visual design | Update `README.md` or `docs/**`; keep task state and findings in `.controller/**`. |
| Target structure, seam ownership, or alignment | [`.controller/structure.md`](.controller/structure.md) under the package optimization lease. |

Create cross-module requests under
[the local request outbox](.controller/requests/README.md) and let the project
Controller route them.

## Focused Checks

After code changes, run the focused visual test once, then package typecheck. Add package
build or lint only when the changed surface warrants it:

```bash
pnpm exec vitest run ../../capabilities/inspection/runtime-visual/test/visual-context.test.ts
pnpm --filter @dancingai/runtime-visual typecheck
pnpm --filter @dancingai/runtime-visual build
pnpm exec biome check ../../capabilities/inspection/runtime-visual
```

For documentation-only work, check links and the authorized path scope; do not create a
code or review workflow merely to validate prose.

## Current composition ownership

Read [Inspection](../AGENTS.md) and the [runtime migration Task](../../../.controller/tasks/v1-migration/inspection-runtime.md). This package's public contract and local design remain authoritative; historical Controller identities and leases describe earlier work. Run workspace commands above from `.tools/inspection-development`, or package scripts with `corepack pnpm --filter` there. The current root Task owns cross-package migration authority.
