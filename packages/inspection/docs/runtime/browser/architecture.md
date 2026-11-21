---
scope: "runtime-browser-architecture"
status: "phase-7-current"
owner: "runtime-browser-maintainers"
related:
  - "../README.md"
  - "../../docs/architecture.md"
  - "../../../../v1/dancingai/.archive/controller-phases/phase-07-review-issues.md"
last_updated: "2026-08-09"
---

# Runtime Browser Architecture

Runtime Browser owns browser-specific observation, safe normalization, and reversible
hook lifecycle. It is a producer: evidence leaves through typed injected sinks, while
retention, ordering, query, Issue assembly, and persistence remain external.

## Responsibility Direction

```mermaid
flowchart LR
  G["Injected browser realm\nwindow / console / fetch / XHR / history / DOM events"]
  N["Bounded normalization\ncopy + redact + freeze"]
  A["Injected current component\nattribution adapter"]
  E["Typed browser evidence sinks"]
  T["External timeline sink\nevidence ID preserved"]
  R["Runtime Core retention,\nfiltering and Issue evidence"]
  S["Shared evidence vocabulary"]

  G --> N
  A --> N
  S --> N
  N --> E
  N --> T
  E --> R
  T --> R
```

- Shared owns environment-neutral error/network/interaction record shapes.
- Runtime Browser owns browser observation and its local navigation record.
- Runtime React association arrives through a Client-owned adapter; Runtime Browser does
  not import React or inspect Fiber.
- Runtime Core owns bounded retention and correlation policy. Runtime Browser preserves
  each evidence ID as its timeline ID but does not select related records for an Issue.
- Protocol, Server, DevTools, visual analysis, adapters, and persistence remain outside
  this package.

## Module Structure

| Path | Responsibility |
| --- | --- |
| `src/BrowserCollectors.ts` | Atomic composition lifecycle for all browser collectors |
| `src/lifecycle.ts` | Terminal lifecycle and rollback engine |
| `src/realm.ts` | Injected browser realm and explicit attribution outcomes |
| `src/internal.ts` | Bounds, redaction, safe serialization, snapshots, IDs, diagnostics, and sink isolation |
| `src/error/ErrorCollector.ts` | Error/unhandled-rejection/console observation and normalization |
| `src/network/NetworkRecorder.ts` | Fetch/XHR metadata capture and ownership-aware patching |
| `src/interaction/InteractionRecorder.ts` | Safe interaction summaries and synchronous current attribution |
| `src/navigation/NavigationCollector.ts` | History/pop/hash summaries without history-state retention |
| `src/timeline/TimelineSink.ts` | Injected external append boundary |

Only `src/index.ts` is public.

## Lifecycle

```mermaid
stateDiagram-v2
  [*] --> Idle
  Idle --> Installing: install()
  Installing --> Installed: all hooks acquired
  Installing --> Idle: failure / reverse rollback
  Installed --> Installed: repeated install()
  Installed --> Disposed: dispose()
  Idle --> Disposed: dispose()
  Disposed --> Disposed: install() or dispose()
```

Disposal is terminal. Each installation registers cleanup immediately after acquiring a
hook, so later failure rolls back all prior work. Method cleanup is ownership-aware: an
original is restored only if the property still references this collector's wrapper.
Listeners are removed by exact listener identity. In-flight XHR listeners are tracked and
removed on disposal; fetch/XHR completions stop emitting after disposal.

`BrowserCollectors` installs errors, network, interactions, and navigation as one unit.
If any subcollector fails, already installed subcollectors are disposed in reverse order
and the aggregate becomes terminal. The aggregate privately owns those four instances and
exposes only `installed`, `install()`, and `dispose()`; focused factories remain the direct
single-producer seam.

## Host Transparency

Observation occurs beside the host path, never in place of it:

- `console.error`, fetch, XHR open/send/abort, and history methods return the exact host
  result. Synchronous throws are rethrown unchanged.
- Fetch returns the original Promise/thenable. Observation attaches fulfillment and
  rejection callbacks but never replaces the returned object.
- Event listeners never call `preventDefault`, `stopPropagation`, or mutate events.
- Sink and diagnostic failures are caught. Diagnostics are guarded against recursion.
- Metadata/clock/ID/association failures suppress only that evidence record; the host API
  still executes.

## Evidence Flow

### Errors

Window `error`, `unhandledrejection`, and `console.error` signals become `ErrorRecord`.
`normalizeError()` defaults an unspecified source to `console-error`; installed listeners
always pass their exact source. Messages, names, stacks, filenames, details, IDs, and
timestamps are copied before emission. Unsupported, circular, inaccessible, deep, or
oversized detail is represented with bounded `unavailable` markers.

### Network

Fetch and XHR emit metadata by default:

```text
transport + method + redacted URL + started/finished time + duration
+ succeeded/failed/aborted + optional status/statusText/errorMessage
```

Explicit `networkCapture` enables bounded local text/JSON request/response sampling; [usage and limits](usage.md#显式采集请求与响应正文) define the effective policy and unavailable cases. Only response content-type is inspected, without storing headers. Fetch HTTP status `>= 400` and
XHR status `>= 400` are recorded as failed; rejected fetch and synchronous transport
throws are failed unless the error is `AbortError`. XHR abort emits once even if the host
later dispatches `loadend`.

### Interactions and Attribution

The recorder listens only to the configured bounded set: click, double-click, input,
change, submit, key-down, and pointer-down. It synchronously copies tag name, role, input
type, element ID, safe key class, and pointer button. Printable key content is replaced by
`[printable]`; input values are never read.

The optional resolver receives only the current `Element` during that synchronous step
and returns one explicit outcome:

```text
ok | not-found | unavailable | stale | ambiguous | error
```

Only `ok` with a valid current component ID enriches the record. Every other result, and
every resolver failure, produces honest page-level evidence with no `componentId`.

### Navigation

Push/replace state wrappers and pop/hash listeners emit a local `NavigationRecord` with a
redacted current/previous URL and no history state. For the generic Shared timeline seam,
navigation is appended as an `interaction` timeline payload with `kind: navigation`; the
typed `NavigationSink` remains the authoritative browser-local output.

## Privacy and Bounds

Default maxima are 512 characters for messages, 4,096 for stacks, 2,048 for URLs, 32 for
methods/keys, 256 for general text/status, detail depth 3, 24 object entries, and 16 array
items. Callers may lower or raise positive limits through `CollectorLimits`.

Redaction covers sensitive object keys and common inline/query forms for authorization,
cookies, passwords, secrets, tokens, API keys, bodies, and values. Bearer credentials are
also redacted. Serializer behavior is bounded and cycle-aware. Emitted records and nested
snapshots are frozen; raw host values are never retained.

## Retention and Correlation

Runtime Browser has no local ring buffer, recent-record query, persistence, or Issue
assembler. Each browser record has a timestamp and unique injected/default ID. When a
timeline sink is supplied, the timeline record preserves that same ID and component ID,
providing an exact identity link without deciding temporal or causal Issue correlation.
Runtime Core remains the only owner of retention limits, ordering, time windows,
truncation provenance, and evidence selection.

## Verification Model

Fake-realm Vitest coverage proves atomic rollback, idempotence, patch coexistence, return
and Promise identity, error pass-through, privacy, sink isolation, page-level fallback,
in-flight cleanup, and no browser-object output. A Playwright Chromium smoke test proves
real window/console/fetch/XHR/history/DOM hooks install, emit, redact, and restore.

## Extension Rules

- Add a browser event kind only when its owner, privacy boundary, output type, and
  retention consumer are explicit.
- Do not add recorder-local storage/query, wire contracts, persistence, or Issue policy.
- Do not import Runtime React; adapt its current association result at Client composition.
- Do not read network bodies/headers or user-entered values by default.
- Keep layout, CSS, screenshot, relation, and anomaly evidence in Runtime Visual.
- Update this document and the package README whenever lifecycle, output, ownership, or
  delivery maturity changes.

## Sources of Truth

| Fact | Authority |
| --- | --- |
| Product purpose and non-goals | [`packages/architecture.md`](../../docs/architecture.md#package-ownership) |
| Global topology and dependency direction | [Project architecture](../../docs/architecture.md) |
| Public exports | [`src/index.ts`](../src/index.ts) |
| Shared record shapes | [`packages/shared/src/contracts/browser-evidence.ts`](../../shared/src/contracts/browser-evidence.ts); root exports [`packages/shared/src/index.ts`](../../shared/src/index.ts) |
| Stable Runtime Browser model | This document |
| Package structural model | [Structure model](../.controller/structure.md) |
| Mutable delivery status and evidence | [Local Controller status](../.controller/status.md) |
| Phase ownership and gates | [Phase documents](../../../../v1/dancingai/.archive/controller-phases/README.md) |


Configured bodies use `network/BodySampler.ts` for the recorder lifetime's total bytes,
concurrent clone readers, deadline and cancellation. Each observer starts pending and ends
empty/complete/truncated/unavailable/failed; synchronous request strings are copied before
send. `network/inline-record.ts` measures full encoded JSON, truncating only body text to the
existing 65,536-byte payload ceiling. The known data-only network record bypasses generic
preview redaction/depth/string truncation, retaining business body/value fields. Other
collectors retain their original preview rules. Summary and completion are immutable distinct
emissions with one `bodyCapture.requestId`; event counts are not HTTP attempt counts.
Body completion is never awaited by fetch/XHR; disposal cancels observers, clears deadlines
and suppresses later emissions. No original request is replayed and no persistence is added.
