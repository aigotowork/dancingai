---
scope: module-agent-entry
module: overlay-agent
status: active
owner: overlay-agent maintainers
related:
  - "README.md"
  - "docs/architecture.md"
  - ".controller/structure.md"
  - ".controller/README.md"
last_updated: 2026-08-09
---

# Overlay Agent Agent Guide

## Read First

1. Read the repository [AGENTS.md](../AGENTS.md) and the package routing guide
   [packages/AGENTS.md](../AGENTS.md).
2. Read [README.md](README.md) for the public boundary and
   [docs/architecture.md](docs/architecture.md) before altering behavior or contracts.
3. Read the [structure model](.controller/structure.md) for package ownership,
   layers, contracts, and lifecycle boundaries.
4. Read the [module Controller](.controller/README.md) only for active task context,
   status, Requests, and historical evidence.

The README and `docs/architecture.md` own stable module context. `.controller/**` owns
mutable delivery state and coordination records; do not copy either into the other.

## Ownership

This module owns page-local component inspection/review modes, supplied-evidence
presentation, browser input isolation, and overlay disposal. It must remain
development-only, component-first, zero-wrapper, and request-driven for heavy evidence.

It does not own React/Fiber association, component registry, visual evidence collection,
Protocol/transport, DevTools UI, Issue persistence, or application DOM mutation.

| Change | Route |
| --- | --- |
| Overlay mode, local interaction, surface rendering, or lifecycle | `overlay-agent` |
| React/Fiber association or hook inspection | `runtime-react` through Client composition |
| Component identity, registry, or debug-bus behavior | `runtime-core` |
| Layout, style, relations, anomaly data, or visual evidence collection | `runtime-visual` / `runtime-core` |
| RPC names, serialized schema, session, server, or DevTools behavior | respective Protocol, server, or DevTools owner |
| Browser composition and runtime-to-port adapters | `client` |

Do not reach through a port to another package's internals. Route a cross-module contract
need through the module Controller Request path and the root coordinator.

## Source Map

| Path | Primary responsibility |
| --- | --- |
| `src/contracts.ts` | Component-first facade, ports, selection/state, and lifecycle contracts. |
| `src/model/overlay-mode-controller.ts` | Pure mode and lifecycle state machine. |
| `src/model/overlay-agent.ts` | Orchestration, presentation precedence, refresh, and ordered disposal. |
| `src/browser/browser-overlay-interaction.ts` | Browser listener installation, gesture normalization, and mode-scoped blocking. |
| `src/browser/browser-overlay-surface.ts` | Fixed isolated root and bounded rendering of supplied evidence. |
| `src/browser/browser-overlay-agent.ts` | Browser facade composition and constructor rollback. |
| `src/index.ts` | Public package export boundary. |

## Change Rules

- Preserve the one-way direction from facade/orchestrator to injected ports and browser
  adapters. Do not import Server, DevTools, Protocol, Runtime React, or Runtime Visual
  into this package.
- Preserve DOM/Fiber confinement: browser values may exist in browser adapter options,
  but component-first public ports exchange IDs, points, rects, and Shared evidence.
- Treat mode replacement and disposal as lifecycle boundaries: listener removal,
  stale-work invalidation, and root disposal must stay deterministic and idempotent.
- Keep evidence bounded and explicit. The overlay renders supplied facts and reports
  unavailable states; it must not infer missing geometry or provenance.
- Update [docs/architecture.md](docs/architecture.md) when stable ownership, ports,
  lifecycle, or public-contract meaning changes. Update the Controller only for task,
  status, Request, or decision records.

## Checks

Run the smallest applicable check after a code or contract change:

```sh
pnpm --filter @dancingai/overlay-agent typecheck
pnpm exec vitest run ../../capabilities/inspection/overlay-agent/test
pnpm exec biome check ../../capabilities/inspection/overlay-agent
```

Run `pnpm --filter @dancingai/overlay-agent build` only when generated `dist/` writes are
within the active lease. Browser alignment and Client composition require their separate
integration gates.

## Current composition ownership

Read [Inspection](../AGENTS.md) and the [runtime migration Task](../../../.controller/tasks/v1-migration/inspection-runtime.md). This package's public contract and local design remain authoritative; historical Controller identities and leases describe earlier work. Run workspace commands above from `.tools/inspection-development`, or package scripts with `corepack pnpm --filter` there. The current root Task owns cross-package migration authority.
