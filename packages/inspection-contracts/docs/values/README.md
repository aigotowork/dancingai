---
scope: module
status: stable-context
owner: shared
related:
  - "../docs/architecture.md"
  - "../AGENTS.md"
  - ".controller/README.md"
last_updated: 2026-08-09
---

# Shared

`@dancingai/shared` is DancingAI's dependency-free, host-neutral value layer. It
defines the names and serializable shapes exchanged by the development runtime,
and provides two bounded utilities for on-demand evidence: opaque ID generation
and safe value previews.

This page is the stable module orientation for maintainers and consumers. Mutable
delivery state, task history, requests, and review evidence remain authoritative in
the [module Controller](.controller/README.md); this page links to that context but
does not copy it.

## Boundary

Shared owns:

- transparent component identity aliases and definition/snapshot values;
- host-neutral component, state, operation, browser-evidence, visual, timeline,
  and active Issue-category value shapes;
- `createId`, which creates opaque, prefixed development IDs; and
- `safeSerialize`, which turns an arbitrary value into a bounded JSON-safe preview.

Shared does not own React Fiber or Hook discovery, DOM inspection, browser
instrumentation, RPC envelopes or wire validation, storage/caching, request
lifecycle, or feature-package collection. Those owners are listed in the
[package dependency guide](../AGENTS.md) and the [project architecture](../docs/architecture.md).

## Public Entry

Consumers import the package root. The explicit facade in [`src/index.ts`](src/index.ts)
exports only owned, active names:

| Group | Public names | Contract owner |
| --- | --- | --- |
| Identity and definitions | `ComponentUseSiteId`, `ComponentInstanceId`, `DebugUseSiteDefinition`, `DebugDefinitionSnapshot` | Shared owns value meaning; Vite and runtime-react own creation and lifecycle |
| Component and state values | `ComponentIndexRecord`, `ComponentStateSnapshot`, `NamedHookState`, `StateAdapterSnapshot`, `ComponentFlags` | Shared owns neutral shapes; runtime-core and runtime adapters own collection/retention |
| Operations | `ComponentOperation`, `OperationParameterSchema`, `OperationSource`, `OperationSafety` | Shared owns the neutral vocabulary; protocol owns wire projection and validation |
| Browser evidence | `ErrorRecord`, `NetworkRecord`, `NetworkCapturePolicy`, `NetworkBodyCapture`, `NetworkBodyResult`, `InteractionRecord` and their unions | Shared owns serializable records; runtime-browser owns capture |
| Visual evidence | `Rect`, `VisualBox`, `VisualTarget`, `StyleSource`, `LayoutRelation`, `VisualAnomaly`, `VisualContext` | Shared supplies shapes; runtime-visual and overlay own collection and presentation |
| Screenshot sampling | `ScreenshotSampling`, `isScreenshotSampling` | Exact component/viewport intersection in viewport CSS pixels, with DPR separate from bitmap scale; runtime-visual produces it and Core/Protocol retain it |
| Timeline and Issue vocabulary | `TimelineRecord`, `TimelineRecordType`, `IssueType` | Shared owns neutral categories; runtime-core and protocol own delivered Issue lifecycle and DTOs |
| Safe values and utilities | `SerializedValue`, `SerializedMarker`, `SerializedRecord`, `SafeSerializeOptions`, `safeSerialize`, `createId` | Shared |

The package has no wildcard type barrel or public subpath exports. Contract modules under
[`src/contracts/`](src/contracts) make family ownership recoverable while `src/index.ts`
remains the only supported import surface. The dormant Shared `Issue` and
`ComponentDetailSnapshot` aggregates are not public contracts; Runtime Core and Protocol own
their delivered Issue models. Do not add feature contracts here without an ownership decision
and a public-export review.

Typical use is deliberately small:

```ts
import { createId, safeSerialize } from "@dancingai/shared";

const requestId = createId("request");
const preview = safeSerialize(value, { maxTotalNodes: 200 });
```

`createId` is a uniqueness-oriented local-development identifier, not an
authentication token. `safeSerialize` is request-scoped and should be applied once
to a raw value before the resulting preview crosses another layer. See the stable
[component identity contract](docs/component-identity.md) and
[safe serialization contract](docs/safe-serialization.md).

## Architecture and Data Flow

Shared is a leaf dependency. It has no package dependencies and retains no browser,
React, socket, adapter, cache, or request state.

```mermaid
flowchart LR
  V[Vite definitions] --> C[Client snapshot port]
  C --> R[Runtime React identity and state]
  R --> K[Runtime Core registry and services]
  B[Runtime Browser evidence] --> K
  X[Runtime Visual and overlay evidence] --> K
  S[Shared values, IDs, and safe previews] -.contracts and utilities.-> V
  S -.-> C
  S -.-> R
  S -.-> K
  S -.-> B
  S -.-> X
  K --> P[Protocol projection]
```

The identity path is definition-backed: Vite produces a complete generation,
Client applies it, runtime-react associates mounted records, and Core validates and
stores records. The [identity document](docs/component-identity.md) owns the
stable value rules; each boundary owns its lifecycle and validation.

The evidence path is on demand: a producer collects a raw value or record, Shared
provides the neutral shape or bounded preview, and the owning runtime service decides
retention and transport. The [safe serialization document](docs/safe-serialization.md)
owns the preview limits, marker grammar, redaction behavior, and failure isolation.

## Non-goals and Boundaries

- No production runtime or connection is introduced by this package; DancingAI's
  development-only boundary is defined at the project level.
- No React-, DOM-, browser-, Node-host-, socket-, or adapter-specific objects belong
  in Shared values.
- No Shared type is a wire schema merely because it is JSON-shaped. Protocol owns
  envelopes, exact-key DTOs, and wire validation.
- No Shared utility retains a snapshot, cache, subscription, request, or lifecycle
  resource after a call returns.
- No source-derived fallback may invent a component use-site identity. Creation and
  association stay with Vite, Client, runtime-react, and Core as described in the
  identity contract.

## Change Routing

Start with the [module Agent guide](AGENTS.md) for read order and source ownership.
Use these routes for changes:

| Change | Route first | Why |
| --- | --- | --- |
| Identity, definition, or snapshot meaning | `docs/component-identity.md`, then Shared Controller | Shared owns the value contract; producer lifecycles remain separate |
| Preview limits, markers, redaction, or hostile-value behavior | `docs/safe-serialization.md`, then Shared Controller | Shared owns the bounded value policy |
| RPC method, envelope, exact wire DTO, or wire validation | `packages/protocol` and the root coordinator | Wire ownership is not a Shared utility concern |
| React/Fiber association or Hook collection | `packages/runtime-react` | Framework lifecycle must remain outside Shared |
| Browser, visual, overlay, or adapter collection | The owning feature package | Shared provides neutral records, not collection |
| Cross-package contract or export ownership | `packages/AGENTS.md` and a routed Request | Avoid direct reach-through and implicit public contracts |

The root [architecture](../docs/architecture.md) and [package guide](../AGENTS.md)
are the authoritative project-level sources. Current tasks and findings are
Controller-only; see [status](.controller/status.md) and the
[governance review](.controller/README.md)
when that delivery context is needed.

## Verification

Run these commands from `.tools/inspection-development`, the current pnpm workspace owner.

The focused checks for this package are:

```text
corepack pnpm exec biome check ../../capabilities/inspection/shared
corepack pnpm --filter @dancingai/shared typecheck
corepack pnpm exec vitest run ../../capabilities/inspection/shared/test
corepack pnpm --filter @dancingai/shared build
```

These commands verify formatting, declarations, focused behavior, and the package
build. The stable design obligations that need targeted regression coverage are
listed in the identity and safe-serialization documents. Shared owns explicit export
coverage and marker collision behavior; the raw-value-to-preview single-pass handoff is
routed to Runtime React through the module Controller Request outbox.

集成者用法与恢复场景见[使用指南](docs/usage.md)；准确 API 以本页所链接的公开声明为准。
