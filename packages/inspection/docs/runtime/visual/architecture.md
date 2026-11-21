---
scope: "module-architecture"
module: "runtime-visual"
status: "accepted"
owner: "maintainers"
related:
  - "../../docs/architecture.md"
  - "../../../../v1/dancingai/.archive/controller-phases/phase-06-visual-context.md"
  - "../../../../v1/dancingai/.archive/controller-phases/phase-08-anomalies-adapters.md"
  - "../../docs/architecture.md#package-ownership"
last_updated: "2026-08-10"
---

# Runtime Visual Architecture

This document is the stable source of truth for Runtime Visual's internal capability
model, request lifecycle, and extension boundaries. Project-wide package ownership and
dependency direction remain authoritative in
[the project architecture](../../docs/architecture.md). Current delivery
state, task findings, and review history remain Controller-only records.

## Capability Boundary

Runtime Visual turns an explicitly selected component or region into bounded,
browser-derived visual evidence. Component identity is an input capability, never a
responsibility reconstructed from DOM or React internals.

General DOM audit facts belong to [Audit Core](../../audit-core/README.md#audit-evidence-boundary). Client's retained audit path consumes Audit Core directly; Runtime Visual has no audit facade or Audit Core dependency. Visual anomaly detection continues to operate on copied visual measurements and owns its evidence-based confidence. Its public adapter lives in [`RuntimeAnomalyAdapter.ts`](../src/anomaly/RuntimeAnomalyAdapter.ts).

```mermaid
flowchart LR
  Association[React-owned component to DOM association] --> Borrower[ComponentRootBorrower]
  Borrower --> Collector[DomVisualContextCollector]
  Collector --> Reader[DomVisualEvidenceReader]
  Reader --> Geometry[Geometry and viewport reads]
  Reader --> Computed[ComputedStyleCollector]
  Reader --> Sources[StyleSourceResolver]
  Reader --> Assembly[VisualContextAssembler]
  Assembly --> Extensions[VisualContextExtensions]
  Screenshot[Optional injected screenshot provider] --> Boundary[ScreenshotBoundary]
  Boundary --> Extensions
  Copied[Runtime + generated hint + Adapter copies] --> Attribution[StyleAttributionAssembler]
  Extensions --> Result[CapturedVisualContext]
  Result -. adapter owned elsewhere .-> Core[Runtime Core evidence lifecycle]
  Core -. wire mapping owned elsewhere .-> Protocol[Protocol DTOs]
```

The build-time dependency points only to `@dancingai/shared`. Browser composition
injects the resolver and optional collaborators. Runtime Visual does not import Core,
Protocol, React, Client, server, or UI implementations.

## Responsibility Model

| Layer | Responsibility | Boundary |
| --- | --- | --- |
| Package facade | Export public values, implementations, aliases, and reserved ports from `src/index.ts`. | Consumers never import package internals. |
| Contracts | Own hard limits, capture selections, target resolution, visual failures, provenance metadata, and local future-facing contracts. | Shared owns neutral geometry/target/context values; Protocol owns wire DTOs. |
| Root borrow | Describe the synchronous visitor and association outcome algebra without importing Runtime React. | No `Element`, Fiber, selector, or private React handle may escape the call. |
| Capture coordinator | Own public requests, one root-borrow decision, abort/failure mapping, and composition of internal capture seams. | It has no public live-Element traversal and owns no browser lifecycle. |
| DOM evidence reader | Synchronously copy viewport, geometry, key-DOM, computed-style, and CSSOM evidence while roots are borrowed. | It is called only inside the borrow visitor and returns no live browser object. |
| Context assembler | Purely union, namespace, canonicalize, and bound copied root evidence into `CapturedVisualContext`. | It accepts copied values only; no DOM, borrowing, or async work. |
| Context extensions | Analyze copied context and invoke the optional screenshot provider after the borrow. | It cannot read DOM/CSSOM or own request/cache lifecycle. |
| Screenshot correlation | Own the versioned copied host stamp, exact field validation, canonical deep copy/freeze, and target-scope validation. | It retains no DOM/Fiber/CDP handle, accepts no URL/selector fields, and never enters Core or Protocol artifacts. |
| Screenshot boundary | Build/accept a copied visual anchor, reject unproven host-authoritative input before Provider invocation, run one injected Provider under a bounded deadline, validate one complete PNG/WebP draft, and return a structured outcome. | It owns no rasterizer, artifact store, Provider registration, session, retry, or capability lifecycle. |
| Computed style | Read a normalized, bounded property selection from one live element. | Browser failures produce absent evidence rather than invented values. |
| Style source | Report observable inline declarations and matching CSS rules; describe missing origin evidence explicitly. | A matching rule is a source hint, not proof that it wins the complete CSS cascade. |
| Style attribution | Validate copied Runtime/hint/Adapter identities and purely assemble stable sources, property states, conflicts, limitations, and grouped unresolved evidence. | It performs no CSSOM read, Adapter execution, HMR subscription, freshness sampling, or cascade-winner inference. |
| Evidence extensions | Analyze copied boxes/styles for bounded relations and anomalies, store caller-created snapshots, and compare deterministic before/after evidence. | No extension resolves a target, reads DOM/CSSOM, retains a DOM handle, or owns Core cache/TTL policy. |

## Request Data Flow

1. Construction stores the injected borrower/resolver, reader dependencies, analyzers,
   optional screenshot provider, clock, and hard ceilings. It performs no DOM or CSSOM reads.
2. A component request calls `ComponentRootBorrower` once. Its synchronous visitor reads
   at most `VISUAL_LIMITS.maxRoots`; a region request validates its rectangle directly.
3. The visitor passes each live root to `DomVisualEvidenceReader`, which copies viewport,
   root/child/key-DOM boxes, primary-root computed style, and synchronous style-source evidence.
4. `VisualContextAssembler` receives only copied records and creates the bounded context.
   During the same borrow, the coordinator records a Screenshot scope only for exactly one
   visible, non-truncated root; regions receive an explicit-region scope without DOM reads.
   The explicit screenshot-only `componentScope: rendered-descendants` path uses the
   rendered-root borrow instead: first-host visible geometry is measured synchronously
   in one Document and an untruncated summary proves its bounded composite rectangle.
   It carries `rendered-descendant-dom` basis/root count through viewport sampling;
   regular visual/style requests do not acquire this wider scope.
5. After the borrow, `VisualContextExtensions` may await analyzers or delegate copied-anchor
   screenshot work to `ScreenshotBoundary` and never receives a DOM root. Correlation mode
   validates and freezes the scope, host tuple, viewport, rectangle and revision before the
   Provider is invoked, then reruns correlation and caller freshness after complete artifact
   validation.
6. The coordinator returns the copied result. Runtime Visual keeps no cache, observers,
   background timers, in-flight registry, invalidation revision, or retained snapshot.
   The Screenshot boundary creates only one request-local deadline timer and clears it
   when the call settles.

Multi-source attribution is a separate pure call. Client supplies before/after freshness
stamps plus copied Runtime declarations, exact use-site hints, bounded Adapter results,
and isolated failures. Runtime Visual rejects stamp drift, validates each source identity,
and returns a deterministic copied result; it does not collect those sources or own their
lifecycle.

Core owns cache, stale-result suppression, invalidation, and retained snapshot identity.
Protocol owns serialization and wire validation. Client composition owns the adapter
between this package and those contracts.

Style-source reads use the selected element's actual Document or ShadowRoot, including
that root's adopted stylesheets. Document selectors are not treated as matching sources
inside a shadow tree. Inaccessible CSSOM remains unresolved; inherited values, `:host`,
`::slotted` and full cascade winners are not inferred from ordinary selector matching.

## Box Model And Identity

| Evidence | Meaning |
| --- | --- |
| `componentBox` | The union of all resolved component root rectangles, visible when any root is visibly rendered. |
| `childBoxes` | Bounded direct-child summaries across component roots. |
| `domBoxes` | Bounded, shallow summaries of roots and diagnostically useful descendants. |
| Region box | The validated caller-supplied rectangle, represented as a single visual box. |

Box identifiers are evidence-local identifiers, not persistent component identity or
public DOM selectors. The contract requires them to be deterministic within one capture,
unique within each returned collection, and bounded before they cross the module
boundary. Human-readable DOM attributes may inform descriptive evidence but must not
become persistent identity authority. Multi-root evidence remains distinguishable by
root-local namespacing.

Geometry comes from live `getBoundingClientRect`-shaped reads. Visibility combines
positive geometry with the bounded structural properties `display`, `visibility`, and
`opacity`; it is diagnostic evidence, not a browser hit-testing or occlusion guarantee.

## Style Evidence And Provenance

Computed style is a bounded map of normalized CSS property names to truncated values.
The default property profile supports a first visual diagnosis; explicit queries may
select a narrower property list, including custom properties only when requested.

Style-source results follow this invariant:

- `"evidenced"` means the browser exposed the inline declaration or a matching
  `CSSStyleRule` read by the resolver;
- `"unresolved"` means an effective property may be observed but its source cannot be
  established, so the result is `type: "unknown"` and carries a reason;
- class names and selector-shaped strings alone are never treated as source evidence;
- a matching rule does not prove cascade precedence, inheritance, specificity victory,
  or source-file/line attribution.

Stylesheet access may fail for normal browser reasons such as cross-origin CSSOM
restrictions. That condition produces explicit unresolved evidence instead of a guessed
source. The collector does not attempt source-map attribution.

The additive style-attribution surface does not change `VisualStyleSource` or
`getComponentStyleSources`. `runtime-inline`, `runtime-stylesheet`,
`adapter-attribution`, and `generated-hint` sources retain independent identities and
stable display tiers. Multiple claims become `corroborated` only through explicit input
or source links; incompatible or unlinked competing claims remain `conflict` with no
primary source. Missing evidence is grouped by canonical reason. Limitations coalesce to
one deterministic entry per code before public projection, so repeated copied failures
remain bounded without violating the downstream unique-code guard.

## Bounds And Failure Semantics

`VISUAL_LIMITS`, `SCREENSHOT_LIMITS`, and `STYLE_ATTRIBUTION_LIMITS` own hard traversal
and payload ceilings. Constructor options may select
lower package-instance ceilings, and request options may select narrower work. Limits
normalize to finite, non-negative integers and never expand beyond their enclosing hard
ceiling.

| Condition | Outcome |
| --- | --- |
| Component resolver returns no roots | `VisualCaptureError("target-not-found")`. |
| Borrow is unavailable, unsupported, stale, released, disposed, or fails | A distinct `VisualCaptureError("association-*")` preserves the producer reason. |
| Request signal aborts before, during, or after borrow | `VisualCaptureError("aborted")`; no partial evidence is returned. |
| Region has non-finite values or negative dimensions | `VisualCaptureError("invalid-target")`. |
| A positive viewport cannot be read | `VisualCaptureError("viewport-unavailable")`. |
| Computed-style APIs are unavailable or throw | The affected computed evidence is absent. |
| Stylesheets cannot be inspected or no matching origin is visible | An unresolved style-source hint records the reason. |
| Screenshot provider is not installed | `screenshotOutcome=unavailable/provider-not-registered`; no bytes are invented. |
| Correlation is present but component scope is multi-root, truncated, hidden, mismatched, portal/unproven, or legacy-resolved | `screenshotOutcome=unavailable/target-unavailable` before Provider invocation. |
| Scope or correlation is malformed, oversized, URL-like, or inconsistent with the copied viewport/revision/region | A bounded `invalid-target-scope`, `malformed-correlation`, `correlation-limit-exceeded`, or `correlation-mismatch` error is returned before Provider invocation. |
| An injected style-source collaborator has no synchronous port | `VisualCaptureError("style-source-unavailable")`; the root is never passed to its async method. |
| Screenshot provider throws, times out, returns malformed/oversize data, or the copied anchor becomes stale | A structured non-captured outcome is returned; payloads are rejected, never truncated. |
| Style freshness tuple drifts | The complete attribution result is unavailable as `evidence-stale`; generations are never mixed. |
| Two copied sources reuse one ID with different payloads | Attribution returns `source-id-conflict`; no partial merge is committed. |

`"document-unavailable"` is part of the public error-code vocabulary but is not emitted
by the current concrete collector. New failure codes or changed outcome semantics are
public contract changes and must be routed through the owning module and consumers.

## Extension Rules

- New collection remains request-driven. Do not add import-time scans, background
  observers, full-page dumps, or module-owned cache/invalidation state.
- Browser APIs stay behind Runtime Visual ports. Returned values must not expose DOM,
  CSSOM, React Fiber, or browser-global objects.
- `ComponentRootBorrower` is the preferred component-to-DOM input capability. Its two
  accepted structural spellings share the same synchronous visitor and outcome algebra.
  `VisualTargetResolver` is legacy compatibility only. Changes to component identity
  belong to Runtime Core or Runtime React.
- Screenshot rasterization stays an injected optional Provider. Runtime Visual owns the
  copied request/anchor contract, single-region scope proof, exact host-correlation
  validation and complete-result validation; Provider lease, authority lifecycle,
  capability, artifact retention, session cleanup and browser fidelity remain outside the
  module. Correlation is capture-time only and must not enter Core or Protocol artifacts.
- Multi-source attribution accepts copied inputs only. Generated hints and Adapter results
  must prove exact generation/use-site/input identities; no async collaborator receives an
  `Element`, CSSOM rule, Fiber, or mutable visual object.
- Relation and anomaly implementations must be evidence-producing, bounded, and selected
  per request. Unsupported measurements return explicit limitations rather than warning
  verdicts; warning records carry measured element IDs, confidence, and limitations.
- Snapshot stores and diff services operate on caller-created values. Retention identity,
  TTL, invalidation, and stale-result handling remain outside this module. The in-memory
  store clones values on read/write; the diff service rejects incompatible targets or
  viewports as non-comparable and reports missing/truncated evidence explicitly.
- RPC shapes, UI models, and adapter lifecycle changes are cross-module work and require a
  routed Request.

## Sources And Further Reading

| Source | Authority and reading condition |
| --- | --- |
| [Project architecture](../../docs/architecture.md) | Authoritative project topology, package ownership, and dependency direction. Read before changing a cross-package boundary. |
| [Product package model](../../docs/architecture.md#package-ownership) | Current package responsibility and scope. Read when evaluating whether a capability belongs here. |
| [Phase 6 visual context](../../../../v1/dancingai/.archive/controller-phases/phase-06-visual-context.md) | Accepted current-phase visual evidence requirements. Read for implementation or integration work. |
| [Phase 8 anomalies and adapters](../../../../v1/dancingai/.archive/controller-phases/phase-08-anomalies-adapters.md) | Downstream requirements for currently reserved relation, anomaly, and diff ports. Read before implementing those ports. |
| [Module README](../README.md) | Public facade, capability status, minimal use, failures, and verification entry points. |
| [Module status](../.controller/status.md) | Mutable delivery state and accepted verification evidence; not a stable architecture source. |
