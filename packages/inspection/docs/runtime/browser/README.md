---
scope: "package-overview"
status: "phase-7-implemented"
owner: "runtime-browser-maintainers"
related:
  - "../docs/architecture.md#package-ownership"
  - "../docs/architecture.md"
  - "docs/architecture.md"
last_updated: "2026-08-09"
---

# @dancingai/runtime-browser

`@dancingai/runtime-browser` is the development-only producer for reversible browser
evidence. It observes runtime errors, unhandled rejections, `console.error`, fetch/XHR
metadata and explicitly configured text/JSON bodies, bounded user interactions, and navigation without retaining browser objects or
changing the host application's result and error semantics.

It does not own React/Fiber inspection, component indexing, timeline or Issue retention,
wire contracts, persistence, network replay/headers, or visual anomaly policy. Those
responsibilities remain with their owners in the
[project architecture](../docs/architecture.md).

## Current Capability

| Area | Delivered behavior |
| --- | --- |
| Unified lifecycle | `BrowserCollectors` installs all collectors atomically, installs once, rolls back partial installation, and disposes terminally/idempotently. Its child collectors remain private; only aggregate lifecycle methods are exposed. |
| Errors | `BrowserErrorCollector` captures window errors, unhandled rejections, and `console.error`, and exposes bounded `normalizeError()`. |
| Network | `BrowserNetworkRecorder` records fetch/XHR method, redacted URL, timing, outcome, status, and bounded errors with optional finite local request/response text capture. |
| Interactions | `BrowserInteractionRecorder` snapshots safe target/key/pointer metadata and accepts only explicit current component attribution. |
| Navigation | `BrowserNavigationCollector` observes push/replace/pop/hash transitions without retaining history state. |
| Output | Typed sinks receive immutable records; an optional external timeline sink receives records with the browser evidence ID preserved as the timeline ID. |
| Verification | Fake-realm tests cover lifecycle, transparency, privacy, attribution, and failure isolation; a Chromium test proves real hook installation and restoration. |

## Usage

```ts
import { createBrowserCollectors } from "@dancingai/runtime-browser";

const browserEvidence = createBrowserCollectors({
  errorSink: { emit: (record) => timeline.append(record) },
  networkSink: { emit: (record) => timeline.append(record) },
  interactionSink: { emit: (record) => timeline.append(record) },
  resolveComponent: (element) => componentAssociation.resolve(element),
});

browserEvidence.install();

// Disposal is terminal and safe to repeat.
browserEvidence.dispose();
```

The Client composition root supplies the sinks and adapts its current Runtime React
association lease to `ComponentAttributionResolver`. Only an `ok` result with a current
component adds `componentId`; stale, ambiguous, unavailable, missing, and failed results
remain page-level evidence.

## Public Contract

| Category | Exports |
| --- | --- |
| Composition | `BrowserCollectors`, `createBrowserCollectors`, and `createBrowserEvidenceCollectors` |
| Concrete collectors | `BrowserErrorCollector`, `BrowserNetworkRecorder`, `BrowserInteractionRecorder`, `BrowserNavigationCollector`, and focused factories |
| Realm and attribution | `BrowserRealm`, `createBrowserRealm`, `ComponentAttribution`, and `ComponentAttributionResolver` |
| Lifecycle and sinks | `ReversibleCollector`, typed evidence sinks, `TimelineSink`, diagnostic/clock/ID ports, and bounded limits |
| Evidence vocabulary | Shared `ErrorRecord`, `NetworkRecord`, `InteractionRecord`, and their browser-owned unions; `NavigationRecord` is browser-local |

Runtime Browser deliberately has no recent-record query or local ring buffer. Runtime
Core owns bounded retention, filtering, evidence selection, and Issue correlation.

`BrowserCollectors` exposes `installed`, `install()`, and `dispose()` only. Applications
that deliberately need one focused producer use its exported focused factory rather than
reaching through an aggregate instance.

## Safety Guarantees

- Fetch/XHR return values, Promise identity, rejections, synchronous throws, event
  propagation, and history return values are preserved.
- Sink, normalization, attribution, diagnostic, and observer failures are contained from
  host callbacks. Diagnostics use one optional non-recursive seam.
- Owned method wrappers are restored only when still current; disposal never overwrites a
  newer patch installed by another tool.
- Network bodies are sampled only with explicit `networkCapture`; see the [configuration and limits](docs/usage.md#显式采集请求与响应正文). Local bodies preserve business values; ordinary metadata and generic previews retain their redaction rules. Only response content-type is read, without capturing headers.
- Raw `Event`, DOM, XHR, `Request`, `Response`, and error object references never cross a
  sink. Records are copied, bounded, and frozen before emission.
- Collectors stop emitting after disposal, including when previously observed network
  work settles later.

Exact bounds, lifecycle states, evidence flow, and limitations live in
[Runtime Browser Architecture](docs/architecture.md).

## Verification

```bash
pnpm --filter @dancingai/runtime-browser test
pnpm --filter @dancingai/runtime-browser typecheck
pnpm --filter @dancingai/runtime-browser typecheck:consumer
pnpm exec biome check ../../capabilities/inspection/runtime-browser
pnpm --filter @dancingai/runtime-browser build
pnpm --filter @dancingai/runtime-browser test:browser
```

Agents should begin with the module [`AGENTS.md`](AGENTS.md). Delivery history,
Requests, and mutable status remain in the [local Controller](.controller/README.md).

集成者用法与恢复场景见[使用指南](docs/usage.md)；准确 API 以本页所链接的公开声明为准。
