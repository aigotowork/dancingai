---
scope: module-context
status: active
owner: audit-core maintainers
related: ["AGENTS.md", ".controller/README.md", ../../../v1/dancingai/.controller/delivery/devreviewer-migration/decision-summary.md]
last_updated: 2026-08-22
---

# `@dancingai/audit-core`

`@dancingai/audit-core` is the development-time, request-triggered DOM audit engine
for DancingAI. It checks SEO, document structure, and browser best practices from a
caller-supplied `Document`, then returns a deterministic report made only from bounded
JSON values.

```ts
import { runAudit } from "@dancingai/audit-core";

const report = runAudit(document, { maxFindings: 24 });
```

Reports use `unavailable`, `empty`, `found`, or `truncated` outcomes. Locators contain
bounded CSS selector evidence and short text snippets; they do not contain DOM nodes,
HTML, screenshots, or arbitrary page state. Findings are evidence only. An extension,
runtime adapter, or explicit user workflow may later choose whether to promote them to
an Issue.

The package has no browser API, React, server, storage, network, or UI dependency. See
[`AGENTS.md`](AGENTS.md) for ownership and source routing.

## Audit evidence boundary

[`normalizeAuditResult`](src/evidence/audit-evidence.ts) validates and copies raw or previously normalized audit output. It rejects malformed, non-JSON, accessor-backed, duplicate-ID or oversized input before returning retained-ready facts. Valid findings above the requested limit are explicitly truncated. Its ceilings are 64 returned findings, 256 input findings, 16 limitations/measurements, three selectors per element, 512-character messages/selectors/page anchors, 1,024-character help, and 262,144 serialized input bytes; the source declaration owns the complete limits.

Confidence is optional producer evidence. Neither severity nor score creates confidence, and finding confidence does not imply report confidence. `help` and `auditLocator` preserve the original remediation text and structured page/element evidence; `locator` remains a legacy primary-selector hint. Client maps these facts into the existing retained finding model and proves component association separately. Import audit types and functions directly from this package; the old Runtime Visual and Client audit exports have been removed. The [migration inventory](../runtime-visual/README.md#removed-audit-exports) maps each removed name to its canonical replacement.

集成者用法与恢复场景见[使用指南](docs/usage.md)；准确 API 以本页所链接的公开声明为准。
