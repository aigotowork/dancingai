---
scope: "module-readme"
module: "runtime-visual"
status: "active"
audience: "users-and-maintainers"
owner: "maintainers"
related:
  - "../docs/architecture.md#package-ownership"
  - "docs/architecture.md"
  - ".controller/status.md"
last_updated: "2026-08-10"
---

# Runtime Visual

`@dancingai/runtime-visual` collects bounded visual evidence for an explicitly
selected component or region in a live browser. It borrows component roots through
an injected capability, measures geometry and viewport state, and can collect curated
computed CSS and evidence-backed style-source hints. Browser DOM and CSSOM objects stay
inside the package; callers receive neutral DancingAI values. It also validates
caller-injected Screenshot outcomes over copied anchors, proves host-authoritative
single-region scope, validates copied host correlation, and purely assembles copied Runtime,
generated-hint, and Adapter style attribution.

The package performs visual work only when a caller requests it. Construction does not
scan the document, install observers, retain snapshots, or start background work.

General DOM audit collection and validation belong to [Audit Core](../audit-core/README.md#audit-evidence-boundary). Runtime Visual has no Audit Core dependency. Visual anomaly confidence continues to describe detector evidence under its existing contract.

## Removed audit exports

The deprecated audit facade has been removed. Import these replacements directly from `@dancingai/audit-core`:

| Removed Runtime Visual export | Replacement |
| --- | --- |
| `RuntimeAuditAdapter`, `createRuntimeAuditAdapter` | Call `runAudit(document, options)` for one synchronous audit, then `normalizeAuditResult(raw, maxFindings)` when copied evidence is needed. The caller owns cancellation, availability and disposal checks. |
| `RuntimeAuditFinding` | `AuditEvidenceFinding` |
| `RuntimeAuditResult` | `AuditEvidenceResult` |
| `RuntimeAuditStatus` | `AuditOutcome` |
| `RuntimeAuditRequest` | `AuditRequest` |
| `RuntimeAuditRunner` | `AuditRunner` |
| `normalizeAuditResult` | Import the same name from Audit Core. |

```ts
import { normalizeAuditResult, runAudit } from "@dancingai/audit-core";

const maxFindings = 24;
const evidence = normalizeAuditResult(runAudit(document, { maxFindings }), maxFindings);
```

Audit confidence preserves only explicit producer evidence and may be absent. `auditLocator` and `help` preserve structured evidence; `locator` remains a selector hint. Client owns retained audit identity and lifecycle. The public `RuntimeAnomalyAdapter`, `createRuntimeAnomalyAdapter`, `normalizeVisualAnomalyResult` and `RuntimeVisualAnomalyResult` continue to operate on copied visual evidence.

## Ownership Boundary

Runtime Visual owns:

- component-root union boxes, direct-child summaries, bounded key-DOM boxes, and region
  boxes;
- live viewport metadata and visibility evidence;
- bounded computed-style collection;
- inline and matching-rule source evidence, including explicit unresolved provenance;
- copied Screenshot anchors, synchronous single-region scope proof, bounded optional host
  correlation, complete PNG/WebP provider-result validation, and structured
  timeout/abort/stale/failure outcomes;
- copied multi-source style identity, deterministic merge, conflict, corroboration,
  grouped unresolved evidence, and explicit bounds;
- local extension ports for visual relations, anomalies, snapshots, and diffs.

It does not own component identity, React Fiber inspection, Core cache or invalidation,
snapshot retention policy, Protocol wire DTOs, Client composition, Screenshot
rasterization/storage/provider lifecycle, Adapter execution, HMR freshness, or UI
rendering. See [the stable architecture](docs/architecture.md) for dependency and data-flow
boundaries. The current package responsibility is defined by the
[package architecture](../docs/architecture.md#package-ownership).

## Minimal Use

The factory is the preferred construction entry point. The caller supplies the only
component-to-DOM capability the package is allowed to use.

```ts
import { createVisualContextCollector } from "@dancingai/runtime-visual";

const visual = createVisualContextCollector({
  rootBorrower: {
    withComponentDomRoots: (componentId, visit) =>
      association.withComponentDomRoots(componentId, visit),
  },
});

const context = await visual.captureComponent(componentId, {
  includeComputedStyle: true,
  includeStyleSources: true,
});
```

`ComponentRootBorrower` accepts either Runtime Visual's `withComponentRoots` spelling or
the structurally compatible `withComponentDomRoots` association spelling. Both are
synchronous: the collector copies viewport, boxes, computed CSS, and style-source
evidence during that call. Only copied values and the component target may cross into
optional asynchronous screenshot work.

`DomVisualContextCollector` is the concrete browser implementation.
`BrowserVisualContextCollector` and `RequestVisualContextCollector` are compatibility
aliases for that same class. Import only from the package facade; internal files are
not public entry points.

## Public Capability Map

| Status | Public surface | Meaning |
| --- | --- | --- |
| Implemented | `ComponentRootBorrower`, `VisualRootBorrower`, `VisualDomRootBorrower`, `VisualRootBorrowResult` | Synchronous component-root borrowing with explicit not-found, unavailable, unsupported, stale, released, disposed, and error outcomes. |
| Implemented | `createVisualContextCollector`, `DomVisualContextCollector`, `VisualContextCollectorPort` | Request-time component and region capture, geometry, viewport, and optional visual evidence. |
| Implemented | `getComponentBox`, `getComponentComputedStyle`, `getComponentStyleSources` | Focused request methods for the four Runtime Core provider kinds when combined with `captureComponent`. |
| Implemented | `createComputedStyleCollector`, `CuratedComputedStyleCollector`, `ComputedStyleCollectorPort` | Bounded, caller-selected computed CSS. |
| Implemented | `DEFAULT_COMPUTED_STYLE_PROPERTIES` | The bounded default diagnosis profile; explicit property queries remain separately selectable. |
| Implemented | `createStyleSourceResolver`, `EvidencedStyleSourceResolver`, `StyleSourceResolverPort` | Inline and matching-rule hints plus explicit unresolved evidence. |
| Implemented boundary | `captureScreenshot`, `ScreenshotProvider`, `ScreenshotCaptureAnchor`, `ScreenshotCaptureOutcome`, `SCREENSHOT_LIMITS` | One request-scoped copied-anchor call with deadline, abort, freshness, MIME, dimensions, pixels, complete PNG/WebP payload validation, and reject-not-truncate semantics. The host still owns rasterization. |
| Implemented boundary | `ScreenshotCaptureCorrelationV1`, `ScreenshotHostViewportV1`, `ScreenshotTargetScopeV1` | Optional host-authoritative mode with exact bounded correlation, explicit-region, single-root or opt-in rendered-descendant scope, pre-Provider validation and late freshness rejection. Omission preserves the legacy Provider path. |
| Implemented boundary | `assembleStyleAttribution`, copied Runtime/hint/Adapter source identities, `StyleAttributionResult`, `STYLE_ATTRIBUTION_LIMITS` | Pure copied-evidence merge with exact identity checks, stable tier order, explicit corroboration, conflict preservation, grouped unresolved reasons, and fail-closed freshness. Existing `getComponentStyleSources` remains unchanged. |
| Implemented | `EvidenceLayoutRelationAnalyzer`, `EvidenceVisualAnomalyDetector` | Deterministic relation and bounded overflow/clipping/overlap/click-blocked/invisible/zero-size analysis over copied evidence. Ambiguous measurements report limitations. |
| Implemented | `InMemoryVisualSnapshotStore`, `DeterministicVisualDiffService`, `createVisualSnapshot` | Cloned caller-created snapshots and fixed-viewport comparison with explicit incompatibility, truncation, and missing-evidence limitations. |

`VISUAL_LIMITS` publishes the package-owned hard ceilings. Per-request `max*` options
select work within those ceilings; they never authorize unbounded collection. Returned
strings, source declarations, roots, boxes, relations, and anomalies are intended to
remain bounded at this package boundary.

Component captures expose `truncated: boolean` when the borrowed-root ceiling or the
association summary indicates bounded incompleteness. This metadata belongs to the
Runtime Visual boundary; Core-facing values must continue to be assembled from the
canonical copied fields and must not be passed through as unknown DTO properties.

## Failure And Absence

Capture failures use `VisualCaptureError` with a stable code:

- `"target-not-found"`: the resolver produced no live roots for a component;
- `"invalid-target"`: a region contains non-finite or negative dimensions;
- `"viewport-unavailable"`: no positive live viewport dimensions are available;
- `"document-unavailable"`: reserved by the public error contract for a missing
  document boundary; the current concrete collector does not emit it.
- `"aborted"`: the supplied signal was aborted before, during, or after root borrowing.
- `"association-*"`: the borrowed association reported not-found, unavailable,
  unsupported, stale, released, disposed, or error without fabricating evidence.
- `"style-source-unavailable"`: an injected style-source collaborator has no synchronous
  entry point and therefore cannot safely receive a borrowed root.

`EvidencedStyleSourceResolver.resolveSync()` owns DOM/CSSOM reads; its asynchronous
`resolve()` method is a compatibility wrapper around that synchronous collection.
Unavailable computed style is omitted rather than synthesized. An inaccessible or
non-matching stylesheet becomes an unresolved style-source hint with a reason; it is
not guessed. Requested Screenshot work records a structured `screenshotOutcome`;
only a complete validated artifact populates `screenshot`. Provider absence, failure,
timeout, abort, stale anchors, unsupported MIME, malformed base64, mismatched dimensions,
and incomplete or oversized payloads never become truncated success. Attribution rejects
freshness drift and same-ID/different-payload evidence, while isolated Adapter failure
remains a bounded limitation so independent Runtime/hint evidence survives.

Host-authoritative Screenshot work additionally returns `target-unavailable` before
Provider invocation for unproven multi-root, truncated, hidden, portal/summary-mismatched,
legacy resolver, or otherwise unproven component scope. Malformed, oversized, URL-like, or
viewport/revision-mismatched correlation returns a bounded error and no Provider call.
Component screenshots use the intersection of the copied component rectangle and the
current viewport. `anchor.rect` is the actual sampled rectangle; optional
[`ScreenshotSampling`](../shared/src/contracts/screenshot.ts) retains the original
`componentRect`, the intersection `rect`, and the viewport dimensions/DPR in CSS pixels.
The original component target remains unchanged. Fully offscreen or zero-area components
are unavailable without a Provider call. Explicit regions are unchanged. Providers must
use `anchor.rect`; bitmap dimensions can differ because of DPR or budget scaling.
Client carries sampling into the Core artifact/reference and Protocol screenshot read;
historical images without this metadata retain their original unspecified range.

For screenshot-only geometry, `captureComponent(id, { componentScope: "rendered-descendants" })`
uses the optional `withRenderedComponentDomRoots` borrow. During that one synchronous
borrow it measures connected first hosts in the selected Document, keeps only visible
positive rectangles intersecting the viewport, and rejects truncated/failed summaries.
The bounding rectangle can contain gaps between roots; it does not claim a single DOM
root, masked silhouettes, offscreen content or pixel-level occlusion. A composite scope
and retained `sampling.basis={kind:"rendered-descendant-dom",rootCount}` identify the
contributing visible roots (1–16); `componentRect` is their bounding rectangle before
viewport intersection. Direct single-root capture keeps its existing representation.
No overview DTO/cache or alternate component identity grants this scope. The opt-in
collects geometry only; ordinary component style, operations and relation reads keep
their direct-root semantics.
The exact Client adoption contract is the accepted
[`RESP-20260810-001`](.controller/requests/RESP-20260810-001-runtime-visual-screenshot-host-correlation.md).

## Verification

Run the smallest check that covers the changed surface:

```bash
pnpm exec vitest run ../../capabilities/inspection/runtime-visual/test/screenshot-host-correlation.test.ts packages/runtime-visual/test/runtime-review-visual.test.ts packages/runtime-visual/test/visual-context.test.ts packages/runtime-visual/test/phase8-visual.test.ts
pnpm --filter @dancingai/runtime-visual typecheck
pnpm --filter @dancingai/runtime-visual build
pnpm exec biome check ../../capabilities/inspection/runtime-visual
```

The mutable delivery record and accepted verification evidence live in
[the module status](.controller/status.md); this README does not duplicate them.

集成者用法与恢复场景见[使用指南](docs/usage.md)；准确 API 以本页所链接的公开声明为准。
