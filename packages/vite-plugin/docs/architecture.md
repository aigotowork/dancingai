---
scope: module-architecture
module: vite-plugin
status: accepted-documentation
owner: vite-plugin
related:
  - ../README.md
  - ../AGENTS.md
  - ../.controller/structure.md
  - ../.controller/design.md
  - ../.controller/phase-02-design.md
  - ../.controller/phase-04-design.md
  - "../../docs/architecture.md"
last_updated: 2026-08-10
---

# Vite Plugin Architecture

## Scope

The Vite Plugin is DancingAI's build-system boundary. It observes Vite's command and
module lifecycle to produce development-only source evidence and to guarantee that
production output contains no DancingAI debug runtime or reserved source annotations.

It owns Vite development-host and build concerns: an optional trusted ticket broker and authenticated application-entry gate, one browser client entry, JSX use-site definitions, component-value Hook maps, source-authorized Tailwind/CSS Module style hints, one optional application ecosystem-context entry lifecycle, one optional host-authored Screenshot provider entry, the optional application-selected Review page-host handoff, and production sanitization. It does not own the browser client lifecycle, page-control state, React/Fiber inspection, mounted instance IDs, server/RPC transport, or business application behavior. The [project architecture](../../docs/architecture.md) is authoritative for package dependency direction.

## Local project development host

`local-project/contracts.ts` owns the required Node port, while the embedding owns any explicit identity/registration supplier. The current unified product uses trusted admission, and the retired API registry helper is not a current provider. `configResolved` reads local identity before serving; `local-project/registration.ts` starts nonblocking registration with Vite, serializes attempts, enforces a five-second attempt deadline and capped backoff, and releases requests/timers on close. The same-origin GET bridge returns only project ID, app name and acknowledged Runtime URL. It accepts no filesystem input, cross-origin requests, or query parameters.

The generated entry supplies immutable identity to Client synchronously, preserving React renderer observation even when the Server is absent. Client owns fresh URL discovery, registration acknowledgment, connection replacement and status; Vite owns the optional small indicator DOM and cleanup. Server restart replaces endpoint/session without replacing the React observer or business application. Build mode invokes neither metadata reading nor registration. See [Client lifetime](../../client/docs/lifecycle.md#local-project-development-connection).

Failure projection uses the Client's finite `LocalProjectDiagnostic` contract. The Node adapter translates the API's explicit `conflict`/`reason: removed` into `removed`; no message parsing or filesystem text crosses the bridge. Backoff reuses the last diagnostic and never requests restore. Generated code reconstructs `LocalProjectConnectionError` from the error code, and the status output shows the safe cause and recovery step throughout retries. Explicit restoration remains with the Node/API caller.

## Trusted development-host extension

The optional authenticated host layer is specified in [the threat/lifecycle and port model](trusted-development-host.md). Vite owns the bounded Node ticket broker and explicit application-entry gate; the embedding owns principal/Document authorization and credential-backed issuance. Authenticated generation awaits Client readiness before dynamic provider or application imports. Authenticated entries omit the Page unless independently configured `authentication.pageClient` supplies Client authority. With that contract, the generated Page uses its own selector and same-origin supplier; the [remote helper](remote-development.md) owns private config and explicit local operator approval without changing Runtime/Client domain authority. Omitted authentication preserves the established local flow below. Production uses the configured ordinary application entry without emitting host authority/configuration or debug runtime.

`application-entry/dependency-optimization.ts` prepares the ordinary authenticated Vite graph in the config hook: it adds the root-validated application to the native scan while retaining existing entries, and prepares shared React peers only for an explicitly admitted official Page host. Vite merges these additions with consumer policy; scanning does not evaluate the application or call the trusted ports. This covers the dependency edge hidden from script-free HTML by gated dynamic startup. Framework-owned vinext entry resolution and custom host/provider dependency choices remain with their existing owners; see [dependency scanning and shared React](trusted-development-host.md#dependency-scanning-and-shared-react).

## Mode And Data Flow

```mermaid
flowchart LR
  C[Vite config and project TSX] --> L[Vite lifecycle coordinator]
  L -->|serve| P[development policy]
  P --> J[JSX identity and metadata analysis]
  P --> H[Hook source analysis]
  J --> T[Style source analysis]
  J --> E[MagicString emitter]
  H --> E
  T --> E
  E --> D[definition virtual registry]
  E --> W[Hook WeakMap virtual registry]
  E --> Y[style-hint virtual registry]
  L --> I[one virtual client entry]
  D --> I
  W --> I
  Y --> I
  A[application adapter context provider] -->|accepted HMR| I
  Q[raw browser query] --> I
  SP[host Screenshot provider + optional host registration] -->|accepted atomic HMR| I
  I --> B[@dancingai/client]
  I -->|explicit selection| DT[Application-selected Review page host]
  L -->|build| S[annotation and source-map sanitizer]
```

`src/lifecycle/vite-plugin.ts` is the one lifecycle coordinator. `configResolved`
captures the Vite command and root, validates options, and activates development work
only for an enabled `serve` command. The coordinator composes the option, Client-entry,
and source-map support modules without taking their stateless policies back. The transform
hook runs before other pre-transforms so it sees raw JSX before React Refresh regardless of
user plugin ordering.

| Mode | Emits | Never emits |
| --- | --- | --- |
| Enabled `serve` | A marked HTML client entry, eligible JSX use-site props, per-module definitions, optional component-value Hook registrations, bounded use-site keyed style hints, an optional root-resolved Adapter context provider, the raw Runtime Review query handoff, one optional application-selected page-host mount, and an optional root-resolved Screenshot provider plus named host registration. | Vite-owned page-control or host readiness state, wrappers, changed child order, full DevTools, built-in bitmap capture, runtime instance IDs, server protocol code, runtime DOM/CSS scans, ecosystem inference, or private API inspection. |
| `serve` with `enabled: false` | No debugging entry, transform, definition registry, or Hook registry activity. | Any debugging side effect. |
| `build` | Sanitized project JSX/TSX and source maps with no embedded sources or absolute source paths. | Virtual modules, client entry, debug props, definitions, Hook maps, registrations, or server URL. |

The [README option matrix](../README.md#options) describes the supported configuration.
The source lifecycle and validation functions are authoritative when implementation and
documentation differ.

## Internal Responsibilities

| Area | Source boundary | Responsibility |
| --- | --- | --- |
| Public API | [`src/index.ts`](../src/index.ts) | Factory and supported/advanced package-root exports only. |
| Option contract | [`src/plugin-options.ts`](../src/plugin-options.ts) | Public option type and cross-field validation. |
| Vite lifecycle | [`src/lifecycle/vite-plugin.ts`](../src/lifecycle/vite-plugin.ts) | Mode activation, HTML injection, virtual module loading, and transform coordination. |
| Client entry | [`src/client-entry/`](../src/client-entry) | Internal IDs, generated one-installation source, installed ESM Client package-root resolution, and the opt-in E2E oracle source. |
| Application entries | [`src/application-entry/`](../src/application-entry) | Shared Vite-root-relative path validation and resolution without provider semantics. |
| Runtime Review delivery | [`src/runtime-review/`](../src/runtime-review) | Screenshot-provider entry path ownership, private prune notification source, and generated public Client handoff fragments. |
| Production source maps | [`src/production/source-map-sanitizer.ts`](../src/production/source-map-sanitizer.ts) | Stateless build output policy and chunk/asset map sanitation. |
| Selection policy | [`src/policy/module-policy.ts`](../src/policy/module-policy.ts) | Root-relative module and component filtering. |
| Identity | [`src/identity/use-site-id.ts`](../src/identity/use-site-id.ts) | Root-relative file normalization, deterministic use-site hashes, module revision hashes. |
| JSX transform | [`src/transform/analyze-jsx.ts`](../src/transform/analyze-jsx.ts), [`src/transform/emit-transform.ts`](../src/transform/emit-transform.ts) | Binding-aware static annotations and collision-safe range edits. |
| Definitions | [`src/definitions/`](../src/definitions) | Plugin-private module payloads and generated definition registry. |
| Hook maps | [`src/hooks/`](../src/hooks) | Static component analysis and a private component-value virtual WeakMap. |
| Style hints | [`src/styles/`](../src/styles) | Bounded static Tailwind utilities and CSS Module authored locals keyed by existing use-site IDs; dynamic forms are omitted with diagnostics. |
| Adapter context delivery | [`src/adapter-context/`](../src/adapter-context) | Root resolution, private prune notification source, and generated-entry HMR ownership for one application provider. |

The modules depend inward on policy, identity, analysis, and registry helpers; only the
lifecycle module binds them to Vite. Application code never imports these implementation
files directly.

## createElement Emission

The existing analyzer recognizes direct React named imports (including aliases), default imports and namespace imports for `createElement`, with an uppercase component identifier or a non-computed component member. Props must be omitted, `null`, or an object literal; arbitrary props expressions and dynamic factories are not resolved. This syntax path uses the call's original source coordinate and component name in the same use-site hash and definition registry as JSX. It does not add a component or DOM wrapper.

[`emit-transform.ts`](../src/transform/emit-transform.ts) dispatches JSX attribute edits and createElement object edits exclusively. Its `emitCreateElementProps` helper quotes the hyphenated marker key, creates a props object for omitted/null props, and otherwise inserts after the analyzer's last object property (or immediately after the opening brace for an empty object). Existing commas, comments, spreads, callbacks, refs, keys and children retain their source order. Build mode skips both identity emission branches.

[`create-element.vite.integration.test.ts`](../test/create-element.vite.integration.test.ts) executes source and rebuilt-package output with real React through Vite's ModuleRunner, verifies component identity and argument evaluation, and exercises definition replacement, prune and production exclusion. The parser assertion in [`plugin.test.ts`](../test/plugin.test.ts) must remain: checking marker text alone cannot prove emitted JavaScript is valid. These checks do not establish installed-browser acceptance or broader createElement analyzer parity.

## Network Capture Configuration Handoff

The public `networkCapture` field borrows `InstallDebugToolsOptions["networkCapture"]` from the existing Client dependency. `client-entry/network-capture-source.ts` snapshots finite plain data at plugin creation without interpreting fields, normalizing budgets or supplying defaults. It rejects non-data values and accessors, preserves omission, and emits an escaped JSON parse expression so strings and own data keys cannot become executable source or object-literal prototype setters. The snapshot is independent of later caller mutation.

The lifecycle passes that expression only to the existing development Client entry, which adds it to its one installation call. Direct, local-project and authenticated modes share this path without changing identity, acquisition or renderer ordering. Disabled serve, explicit runtime-entry exclusion and builds resolve no Client entry; production outputs contain no capture configuration. Runtime Browser remains the sole policy/sampling owner and Client remains the sole installation owner; see [public usage and the canonical body contract](../README.md#网络正文采集). No network interception, second installation or mutable HMR policy is added here.

## Identity And Definition Lifecycle

The plugin emits one DOM-safe `data-dancingai-use-site-id` prop for JSX and createElement. Runtime React accepts it as component identity evidence. Forwarding props through a UI primitive or SVG icon must not introduce mixed-case unknown attributes or hydration mismatches; no filtering wrappers or consumer-specific icon exclusions are needed. Both the former internal marker and the data marker remain reserved in authored source and stripped in production.

The plugin produces a **use-site identity**, not a live React component identity. It is
derived from a normalized Vite-root-relative file, the opening JSX source coordinate,
and canonical JSX name. It is deterministic (`dus_` plus 128 bits of SHA-256) and does
not include absolute paths, source text, or metadata.

| Identity | Owner | Meaning |
| --- | --- | --- |
| `ComponentUseSiteId` | `shared` value type; this plugin generates it | One source JSX call site, shared by repeated mounted instances. |
| `ComponentInstanceId` | `runtime-react` | One live mounted Fiber/alternate-pair instance. |

In development, each transformed module registers a complete replacement definition
payload in `virtual:dancingai-definitions` before its executable body. The registry
sorts immutable definitions, rejects conflicts, advances a snapshot generation only on
material change, and removes a module only when Vite prunes it. The client owns snapshot
consumption, readiness, refresh coalescing, reconnect behavior, and disposal. The
plugin must not self-accept business modules because React Fast Refresh owns that
lifecycle.

`VIRTUAL_DEFINITIONS_ID` is the supported advanced specifier for an explicit definition
source consumer when the automatic runtime entry is disabled. The NUL-resolved IDs,
encoded `/@id/` URL, and Hook virtual specifier are plugin implementation details, even
though the supported advanced specifier is exported. They are not an application integration API.

## Hook Component-Value Maps

Hook maps answer a different question from JSX use-site definitions: they describe the
static Hook sequence for a particular component implementation value. The plugin
registers recognized named module-scope function components and PascalCase function or
arrow bindings after their declaration in `virtual:dancingai-hook-source-maps`.

The registry is a development-only `WeakMap<object, ComponentHookSourceMap>`, so stale
values may be collected after HMR. `useState`, `useReducer`, `useMemo`, and `useRef`
have known kinds; other statically resolved React Hooks retain an ordered `unknown`
kind. Custom, conditional, nested, dynamic, and unsupported binding patterns produce a
bounded incomplete map with diagnostics instead of failing valid application builds.

The map is plugin-private. `runtime-react` owns how a live Fiber provides a component
value, mismatch semantics, and any user-visible Hook-state result. The accepted seam is
recorded in [REQ-20260808-006](../.controller/requests/REQ-20260808-006-runtime-react-hook-source-map.md).

The generated development entry is the Vite-to-Client delivery boundary. It imports the
same virtual module instance used by transformed application modules and passes the
exported `getHookSourceMap` function as the optional `hookSourceMapLookup` field in the
single existing Client installation. Client owns option normalization and lifetime;
Runtime React owns lookup candidates, map validation, and request-time state semantics.
When Hook injection is disabled, the generated entry emits neither the import nor the
field. Application HMR updates weak registrations in place for the exact component
object and never triggers another Client installation.

## Style Source Hints

When `inject.styleHints` is enabled (the default), eligible JSX opening elements are
matched to the existing deterministic use-site IDs and their static `className` source is
analyzed. Direct utility strings, bounded arrays/templates/binary strings, and known class
composers (`cn`, `clsx`, `classnames`, `classNames`, `twMerge`, `twJoin`) produce one
Tailwind hint per authored token. Default or namespace imports ending in `.module.css`
produce CSS Module hints for static member keys. Every module emits a complete replacement
payload, including an empty use-site entry, and `import.meta.hot?.prune` removes stale
payloads. The registry bounds each use-site to 64 hints and each hint to 64 declaration
entries, freezes snapshots, and exposes bounded omission diagnostics.

The producer is a private Vite virtual module, `virtual:dancingai-style-hints`, exporting
`styleHintSource`, `getStyleSourceHints`, and registration/prune functions. It carries
authored module names and source coordinates only; it does not inspect generated CSS, DOM
class names, or hashed CSS Module output.

The generated development entry imports that exact `styleHintSource` object when style
hints are enabled and passes it with `definitionSource` on the single initial
`installDebugTools` call. Client subscribes once and owns copied validation and disposal;
module HMR only replaces registry payloads behind the stable source. One module prune
callback removes both definition and style payloads so neither registry retains a pruned
use site. Disabling style hints removes the virtual import and install field together.

## Ecosystem Adapter Context Entry

`adapterContextEntry` is an additive application-owned development port. During an enabled
serve with the generated runtime entry, Vite resolves the configured path inside the Vite root
and imports its default synchronous provider only from `virtual:dancingai-client`. The business
application graph does not gain an import.

The generated entry creates one Client `createClientAdapterContextAuthority()` object, passes
that same object as `adapterContextSource` on its existing single `installDebugTools` call, and
owns one registration variable. The initial valid provider value calls `register`; every later
accepted HMR value calls `update` as a full replacement. Client validation and transactional
lease behavior are authoritative, so a throwing, asynchronous, or invalid replacement remains
observable while the last valid handles and versions remain current. The generated module
accepts the integration dependency itself, so valid updates do not recreate the authority,
installation, subscription, or Server session.

The private `virtual:dancingai-adapter-context-entry-lifecycle` module carries only a synchronous
prune notification back to the generated owner. The integration module registers that
notification in the same Vite prune callback already used by definition/style payloads. Prune
disposes the current registration and clears its handles/versions; terminal generated-entry
prune additionally releases the bridge, Client installation, and authority exactly once.
Neither the bridge nor Vite understands Adapter kinds, handle surfaces, version ranges, or
sibling-failure policy.

## Runtime Review Development Entry

`reviewPageHostEntry` is an optional development composition port. Its public mount/options types live in `src/page-host/contracts.ts`; source generation, validation and prune delivery live beside them. The application supplies a root-relative module or installed package entry. Vite resolves it relative to the application, never selects a UI and never imports V1 private source. Omission emits no host code. Authenticated, disabled, runtime-entry-disabled and production modes emit no host import. See the [usage and explicit page host](../README.md#runtime-review-development-entry).

After its one Client installation, the generated module passes raw `location.search` unchanged to Client's classifier. Only acceptance evaluates the selected host, preserving React renderer observation before any host React DOM graph. Client owns query/storage activation, bridge, lease, interaction/reset and disposal semantics. Vite retains the lease, forwards `serverUrl`/`closeHost`, and never disposes a mount directly. Valid HMR closes the old lease and mounts the replacement on the same Client; an invalid default export leaves the old lease intact. A generation counter fences a pending initial import after replacement or prune. A private prune notification closes the lease; terminal cleanup disposes Client first, then releases Vite handlers. Import and mount failures remain visible.

`screenshotProviderEntry` is an optional application-authored development port. The lifecycle
coordinator resolves it inside the Vite root only during enabled serve with the generated runtime
entry. The configured module must default-export a callable and may named-export one
`screenshotHost` value using Client's package-root host registration contract. Default-only modules
remain the legacy injected-provider mode. Vite reads no manifest fields or host snapshots and does
not subscribe to the host authority.

The generated module creates one package-root `createClientScreenshotProviderAuthority()`, passes
that source on the first installation, and then registers the complete module result through one
registration. Initial and HMR application calls the one-argument Client form when `screenshotHost`
is absent and the two-argument form when it is defined. Later omission therefore atomically removes
the previous host instead of retaining it. Only the default callable is prechecked by Vite; Client
validates any defined host aggregate before generation/state publication. A rejected host-aware
update throws and preserves the last accepted provider, manifest, authority, and generation.

The private `virtual:dancingai-runtime-review-entry-lifecycle` module carries only a synchronous
provider-prune notification. The provider module emits that notification in the emitter's one
prune callback; Vite then disposes the registration without reinstalling Client. Terminal generated
entry prune calls `DebugToolsInstance.dispose()` first, allowing Client to close the page host and
release Client-owned runtime state in its frozen order, and then releases the Vite-owned
registration, notification handler, and authority. All cleanup leases are idempotent and the first
error is rethrown after remaining cleanup attempts.

Vite does not inspect Client or DevTools internals, implement capture, validate host readiness, select a rasterizer, infer a provider, or copy page-control policy. The public Client bridge is frozen by [`RESP-20260809-024-vite-runtime-review-public-bridge`](../../client/.controller/requests/RESP-20260809-024-vite-runtime-review-public-bridge.md), the page-host classifier by [`REQ-20260810-027-vite-page-host-activation-classifier`](../../client/.controller/requests/REQ-20260810-027-vite-page-host-activation-classifier.md), the host handoff by [`RESP-20260810-025-vite-screenshot-host-authority`](../../client/.controller/requests/RESP-20260810-025-vite-screenshot-host-authority.md), and the compact-control mount by [`RESP-20260809-011-vite-runtime-review-page-control`](../../../../apps/inspection-console/.controller/requests/RESP-20260809-011-vite-runtime-review-page-control.md). Real browser-pixel fidelity and installed-browser page-control acceptance remain separate downstream evidence gates.

## Production-Zero Invariants

Production safety is a build-time invariant, not an option preference:

- Every project-owned JSX/TSX source is considered for reserved-annotation removal even
  when it did not match development `include`/`exclude` filters.
- `debugName`, `debugMeta`, and injected use-site props cannot remain in emitted source.
- The virtual client, Client/DevTools imports, page-control mount name, definition/Hook/style registries, registration code, source definitions, style payloads, Adapter integration import/authority/registration, application handles/versions, Runtime Review page/provider lifecycle, Screenshot provider entry/library/value, optional host manifest/authority/export, server URL, and source text cannot be emitted.
- Emitted source maps exclude `sourcesContent` and sanitize absolute paths.
- Network capture configuration and its scope values are absent from production output and source maps.
- Dynamic annotations and authored reserved props fail rather than allowing an ambiguous
  or partial removal.

This preserves the project [production-zero constraint](../../docs/architecture.md#invariants)
without changing application component or DOM structure.

## Cross-Module Contracts

| Direction | Contract | Ownership |
| --- | --- | --- |
| Upstream: Vite | Plugin hooks, virtual module resolution, transformed source and source-map protocol. | Vite peer API; this module adapts it. |
| Upstream: `shared` | `ComponentUseSiteId`, `DebugUseSiteDefinition`, and environment-neutral values. | `shared`; this module must not extend the public value shape locally. |
| Downstream: `client` | Generated development entry calls its public installation API once with the definition source and, when enabled, the exact-identity `hookSourceMapLookup`, exact `styleHintSource`, one package-root Adapter context source, and one package-root Screenshot provider source. It passes the raw search unchanged to Client's public activation predicate, dynamically imports an explicitly selected host only after acceptance, and opens the Runtime Review page host on the returned instance with the same raw value. | `client` owns host aggregate validation, readiness, option/context normalization, authorities, subscriptions, query/storage activation semantics, page-host/interaction lifecycle, capture behavior, and ordered disposal. |
| Downstream: selected page host | The activated Client host callback passes its public bridge unchanged to the selected public mount with configured `serverUrl` and a close closure over the retained Client lease. | `packages/page` composes public page-control, page-ui and client-transport; DevTools retains only its navigation adapter. Vite owns composition and production exclusion. |
| E2E harness | An explicit `DANCINGAI_E2E_INSTALLATION_ORACLE=1` serve-only switch resolves a private virtual module with identity status/readiness, reconnect, and an opaque continuity token. | Vite owns the generated test seam; it exposes neither the Client singleton key nor a Bus and never resolves during ordinary serve or build. |
| Downstream: `runtime-react` | Injected use-site prop and private component-value Hook-map lookup seam. | `runtime-react` owns live Fiber/instance behavior. |
| Out of scope | RPC envelopes, server sessions, DevTools UI internals, and browser inspection. | Their owning packages. |

Cross-module changes require a Controller Request. Do not replace the private Hook map
with a public shared contract or use a use-site ID as a component implementation key.

## Failure And Verification Boundaries

Invalid configuration and invalid static annotations fail early with diagnostics.
Unsupported Hook analysis remains observable as incomplete data because it is not a
compilation failure. Registry conflicts and bounds fail closed. A failed HMR evaluation
keeps the previous definition payload. Adapter provider throws and invalid replacement values
likewise keep the last valid registration; a successful replacement is atomic.
Screenshot provider replacement requires a callable default export and optionally transports the
named host registration unchanged. Client-rejected host aggregates follow the same last-valid rule.

Use these checks for implementation changes:

```sh
corepack pnpm --filter @dancingai/vite-plugin typecheck
corepack pnpm --filter @dancingai/vite-plugin build
corepack pnpm exec vitest run ../../packages/vite-plugin/test
```

The test suite covers Vite serve/build behavior, JSX identities and metadata, HMR registry behavior, Hook-map fixtures, generated-entry E2E projection, inert classifier-gated loading and business React ordering with a real React consumer, activated dynamic-import/prune races, visible import/mount failures, source-map policy, page-control bridge/lease/teardown composition, production-output scans, and a packed flattened consumer with Client at the application level and no DevTools installed.

## Decision Sources And Change Entry

This document promotes stable module architecture from the Controller design
records: [Phase 1 lifecycle](../.controller/design.md), [Phase 2 identity and definition
design](../.controller/phase-02-design.md), and [Phase 4 Hook-map design](../.controller/phase-04-design.md).
Those records retain delivery history and Requests; current status, tasks, and reports
remain under [the local Controller](../.controller/README.md). For a change route and
the required read order, use [AGENTS.md](../AGENTS.md).

## Framework browser bootstrap and shared sources

`framework: "vinext"` selects a bounded adapter in the existing lifecycle coordinator. In the browser environment only, it prepends the same generated Client import to `virtual:vinext-app-browser-entry` and `virtual:vinext-client-entry`. The outer RSC entry retains its React Refresh preamble; Client installs at the nested framework entry before React DOM evaluates. Bootstrapping before the preamble would make an activated Page host evaluate its React components too early. ESM module identity retains a single installation. For authenticated vinext, the coordinator retains the original browser source in an internal virtual module and dynamically imports it only after authenticated Client readiness; a static sibling import would allow React DOM evaluation during the authentication await. HTML injection is suppressed in this mode; production, disabled and manual runtime-entry modes do not emit bootstrap imports.

Authenticated vinext Page mounting is deferred until after the original framework entry. For the pinned vinext 1.4.0 App Router adapter, module evaluation alone is insufficient because bootstrap is asynchronous: Page waits at most 15 seconds for `__VINEXT_RSC_BOOTSTRAP_STATE__ === "hydrated"`, with disposal checked every 25 ms. That version-specific marker is set after `hydrateRoot(document)` installs document event listeners. Mounting the Page ShadowRoot first would make React mark the owner document for selectionchange and skip subsequent document-root business listeners. Runtime authentication/instrumentation still precedes renderer evaluation; only Page mounting moves. Failed or unsupported bootstrap disposes the owned entry; React internals are never mutated. Pages Router does not use the App Router marker. Production and anonymous ordering remain unchanged.

The RSC environment is not instrumented: server component values are not browser identities. Browser and SSR copies of eligible client source receive identical use-site markers and definitions, preserving hydration. Only the browser imports the Client and optional Page host. The adapter's actual supported environment/version matrix lives in the README and maintained framework fixtures, not an inferred universal SSR promise.

The Vite root continues to own application entries, providers and host resolution. Optional `sourceRoot` is an explicit ancestor used only for source normalization and module policy. Definitions, Hook maps and style evidence share its stable relative identity. Existing production sanitization scans that same admitted root regardless of development filters; output/dependency/cache exclusions remain. The root does not grant filesystem serving or source authority to a remote server.

## Independent authored-design publication

`src/design-context/index.ts` implements the deliberate `/design-context` export. It consumes canonical model validation and the optional v3 Source Map reference helper, and uses Vite's existing asset/middleware lifecycle to publish inert JSON. It has no Client import, virtual Runtime entry, instrumentation transform, server persistence or browser lifetime. The debug coordinator remains unchanged and retains production removal. Final generated map assets can carry `x_inspection_design` after source sanitization; explicit DOM markers remain the independent no-map path. See [public usage](../README.md#design-only-publication).
