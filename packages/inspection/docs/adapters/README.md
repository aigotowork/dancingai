---
scope: module-context
status: stable
owner: adapters maintainers
related:
  - "docs/architecture.md"
  - "AGENTS.md"
  - "package.json"
  - ".controller/status.md"
last_updated: 2026-08-09
---

# `@dancingai/adapters`

`@dancingai/adapters` is the development-time extension boundary for third-party
state managers, component public APIs, and style/token systems. It lets an owning
browser runtime discover and use an explicitly supported integration while keeping
library internals, side effects, and failures isolated. The package is component-first,
request-driven, and has no production integration of its own.

This page is a concise module entry point. The stable domain model, lifecycle, failure
semantics, and extension rules live in [the architecture guide](docs/architecture.md).
Agent read order and change routing live in [the module Agent guide](AGENTS.md).

## Current Surface

The package exports its public surface only from [`src/index.ts`](src/index.ts):

| Export | Use |
| --- | --- |
| `AdapterRegistry` | Register immutable manifests, list without loading, discover versions, execute through typed methods and isolated time budgets, inspect bounded health, and dispose deterministically. |
| Adapter contract types | Author `StateAdapter`, `ComponentAdapter`, and `StyleAdapter` implementations and their registration, lifecycle, result, and diagnostic types. |
| Copied style attribution types | Pass identity-bound copied style evidence to `resolveStyleAttributions()` and receive one bounded, versioned, epoch-stamped outcome per style Adapter. |
| `mediaElementAdapter` and `mediaElementAdapterRegistration` | Reference component adapter for the documented `HTMLMediaElement` API. |
| Representative registrations | Zustand, TanStack Query, AntD Form, Tailwind, and CSS Modules public-API fixtures. |

Consumers import from `@dancingai/adapters`, never from internal source modules. A
minimal setup registers a lazy registration with an owning runtime and then asks the
registry to list or discover on demand. Typed state, style, token, and component methods
are used for execution:

```ts
import {
  AdapterRegistry,
  mediaElementAdapterRegistration,
} from "@dancingai/adapters";

const registry = new AdapterRegistry();
registry.register(mediaElementAdapterRegistration());
const available = registry.list("component");
```

Discovery and invocation require a request-scoped context supplied by the owning
runtime. Component invocation carries the complete Core-authorized `ComponentOperation`
descriptor, not only an ID; the registry re-discovers and compares that descriptor before
calling adapter code. Read [the architecture guide](docs/architecture.md) before
implementing an adapter so public-handle, revision, serialization, and failure boundaries
remain compatible with Runtime Core.

The additive copied attribution path accepts component/use-site identity, computed values,
runtime source IDs, exact hint IDs, and a freshness stamp. It never accepts an `Element`.
The legacy Element-based `resolveStyleSources()` surface remains available for compatibility;
new multi-source consumers use only `resolveStyleAttributions()`.

The supported-version and limitation matrix is [documented here](docs/compatibility.md).

## Removed Fixed Handle IDs

`ANTD_FORM_PUBLIC_API_ID` and `MEDIA_ELEMENT_PUBLIC_API_ID` have been removed. They were deprecated constants with no role in matching. Keep the opaque ID supplied by the Runtime or application on each `ComponentPublicApi`; do not substitute a shared library-wide ID. Matching uses the exposure kind, documented public methods and, for AntD, version evidence. See the [cleanup decision](../../../v1/dancingai/.docs/designs/deprecated-api-cleanup.md).

## Boundaries

Adapters owns manifests, lazy loading, contract validation, discovery/execution
isolation, adapter diagnostics, and the three extension contracts. It does not own
React Fiber inspection, generic DOM traversal, arbitrary DOM automation, operation
policy or confirmation, visual evidence, transport, runtime caches, or private
third-party internals. Those boundaries are explained with their owners in
[the architecture guide](docs/architecture.md).

The package is development-only under DancingAI's [production-zero constraint](../docs/overview.md).
Current mutable delivery state and dated checks remain in
[the module Controller status](.controller/status.md); they are not duplicated here.

## Verification

Use the commands declared by [`package.json`](package.json):

```bash
pnpm --filter @dancingai/adapters typecheck
pnpm --filter @dancingai/adapters build
pnpm exec vitest run ../../capabilities/inspection/adapters/test
```

The focused Vitest command covers the registry regression suite. Run it alongside the
typecheck when changing adapter contracts or registry behavior. Cross-package contract
changes require a routed Request; see [the Agent guide](AGENTS.md).

集成者用法与恢复场景见[使用指南](docs/usage.md)；准确 API 以本页所链接的公开声明为准。
