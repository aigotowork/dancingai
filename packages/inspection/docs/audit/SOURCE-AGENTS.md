---
scope: module-agent-guide
status: active
module: audit-core
owner: audit-core maintainers
related: ["../AGENTS.md", "../AGENTS.md", "README.md", ".controller/README.md"]
last_updated: 2026-08-22
---

# Audit Core Agent Guide

`@dancingai/audit-core` owns one-shot, pure DOM audit rules and bounded serializable
reports. Read the project [Agent entry](../AGENTS.md), package ownership rules
([`../AGENTS.md`](../AGENTS.md)), and the local Controller entry before changing this
package.

## Ownership

The public boundary is `runAudit(document, options?)`. The input is a caller-owned
`Document`; the output contains only bounded JSON data. The runner owns rule execution,
score aggregation, outcome classification, limitation reporting, and serialized-size
truncation. Locators are evidence strings, never retained DOM handles.

This package deliberately has no Chrome, React, server, storage, axe runtime, network,
Issue lifecycle, or UI dependency. Findings remain evidence and are never promoted to
Issues here. Collection is request-time: callers decide when to invoke the function.

## Source Map

| Path | Responsibility |
| --- | --- |
| `src/types.ts` | Public bounded report, finding, locator, limit, and outcome types. |
| `src/evidence/audit-evidence.ts` | Canonical copied audit evidence, strict raw-result validation, bounds, and explicit-only confidence. |
| `src/evidence/locator.ts` | Deterministic selector and page-anchor construction with evidence caps. |
| `src/audit/rules.ts` | SEO, structure, and best-practice rule definitions. |
| `src/audit/runner.ts` | Sole audit pipeline owner: classification, aggregation, truncation, and serialization bounds. |
| `src/limits.ts` | Shared pure limits, text bounds, and byte counting for audit and evidence. |
| `src/index.ts` | Sole public export boundary; exports implementations directly without a second barrel. |
| `test/` | Focused deterministic outcome, rule, locator, and bound evidence. |

## Focused Checks

```bash
pnpm --filter @dancingai/audit-core typecheck
pnpm --filter @dancingai/audit-core build
pnpm --filter @dancingai/audit-core test
```

## Current composition ownership

Read [Inspection](../AGENTS.md) and the [runtime migration Task](../../../.controller/tasks/v1-migration/inspection-runtime.md). This package's public contract and local design remain authoritative; historical Controller identities and leases describe earlier work. Run workspace commands above from `.tools/inspection-development`, or package scripts with `corepack pnpm --filter` there. The current root Task owns cross-package migration authority.
