---
scope: module-overview
module: client
status: current-runtime-review
owner: client-maintainers
audience: users-and-maintainers
related: ["../docs/architecture.md", "docs/lifecycle.md", "AGENTS.md"]
last_updated: 2026-08-22
---

# `@dancingai/client`

`@dancingai/client` is DancingAI's development-only browser composition root. It creates one Runtime Core bus, optionally starts React component identity, composes the request-time state, operation, visual, browser-evidence, and Review Issue providers, connects the browser runtime to the local debug server, and owns Runtime Review planning, optional Screenshot/style attribution composition, compact page-host control, reconnect, and terminal cleanup.

Client owns runtime composition and the page-host bridge. The
[Workbench](../../../apps/workbench/README.md) owns the management workspace,
[Inspection Page](../../../apps/inspection-page/README.md) owns in-page controls, and
[Browser](../../../apps/browser/README.md) owns the Chrome sidepanel and content overlay.

A custom page-host mount should return its tool-only `element` alongside `dispose()` so its controls remain usable during Overlay selection. Client uses the current mounted element's identity, including closed-shadow event retargeting, and withdraws the exemption on close. See the [page-host lifecycle](docs/lifecycle.md) for ownership and compatibility.

The supported integration is Vite-first: `@dancingai/vite-plugin` injects the client only during development and supplies the generated definition source. A deliberate manual integration may call the public API directly, but it must provide the same development-only and production-zero boundary described by the [project architecture](../docs/architecture.md).

## 本地共享 Server 连接

Vite 的 `localProject` 模式向 Client 提供来自 Node 项目描述的稳定 ID／名称，以及读取已登记 Runtime URL 的同源回调。手动接入可使用公共 [LocalProjectConnectionOptions](src/connection/local-project-contract.ts)，但必须在业务 React renderer 执行前调用 `installDebugTools`，并自行保证仅开发环境加载。

该模式同步安装组件观察器，延后实际 socket，直到项目登记成功。`onStatus` 只有在 Runtime 注册确认后报告 `connected`，并单独提供组件 `identityStatus`。连接关闭后自动重新取得 URL，以同一个项目身份建立新会话；不会重放业务写入。`ready` 表示当前单次尝试，失败会拒绝，后续自动重试有自己的 `ready`。连接重试、BFCache 暂停／恢复及 `dispose()` 统一释放旧会话。其他本地显式 `reconnect()` 和 authenticated 模式保持各自原有策略。

`offline` 与失败后的 `connecting` 状态保留安全的 `diagnostic: {code, message, nextStep}`，直到新会话确认。宿主可以抛出公共 `LocalProjectConnectionError(code)`，由 `localProjectDiagnostic` 统一提供可显示的原因和恢复建议；未知异常按当前登记／响应验证／Runtime 连接阶段分类，不投影原始错误文案。`removed` 的下一步是 Node 端显式恢复，重试本身没有恢复权限。身份变化须核对配置后刷新页面；不会自动接入另一个项目。

## Same-Document component observation

Runtime consumers can read independent bounded props and rendered DOM facts through
`get_component_exploration({kind: "detail", componentId})`; the public
`@dancingai/protocol` types are `ComponentDetailResult`, `ComponentDetailLane`,
`ComponentDomDetail` and `ComponentRenderedRoot`. Source/Hook failures do not suppress
these lanes. See the [detail lifecycle](docs/lifecycle.md#independent-component-details).

Development hosts may borrow the original installed producer through the package root:

```ts
import { getActiveDebugTools } from "@dancingai/client";

const lease = getActiveDebugTools()?.acquireLocalComponents(document);
if (lease) {
  const render = () => {
    const snapshot = lease.getSnapshot();
    if (snapshot.status === "ready") console.log(snapshot.records);
  };
  const unsubscribe = lease.subscribe(render);
  render();
  // On consumer unmount: unsubscribe(); lease.dispose();
}
```

[`ClientLocalComponentsLease`](src/identity/local-component-contract.ts) supplies copied
committed records, invalidation/revocation notifications, Element resolution and synchronous
`withComponentDomRoots` for bounds, nearest host association or explicit reveal. It exposes
no Core Bus, producer, refresh, Hook state or component operations. `source` identifies the
original JSX use-site, not the component function definition. It uses exactly the original
Document; pass its own `document`, or receive the lease through an explicit trusted host
handoff. Cross-Document requests and foreign Elements cannot borrow another frame's roots.

Discovery never installs or connects. An absent Client, disabled identity, pending authenticated
bootstrap or disposed identity returns no lease; hosts may explicitly retry discovery. Local
transport `ready` may reject while the component snapshot is ready. Authenticated installation
keeps its original ticket prerequisite and failure cleanup. Consumer disposal revokes only that
borrower; original Client disposal/replacement permanently revokes old leases.

This observation lease grants no Overlay/input-control ownership. A consumer must not infer
permission to intercept Pick events from successful acquisition. UI Preview's external-client
mode uses list/select/reveal and explicitly declines Pick. Its owned-producer mode is separate.
Manual entry points must remain development-only; the existing Vite production exclusion
contract is unchanged. See [lifetime rules](docs/lifecycle.md#local-component-observation).

## Bounded console error reading

The active installation exposes a read-only `readConsoleErrors(document, limit?)` method for
the exact original Document. It returns copied bounded `ErrorRecord` values from the Client's
existing Runtime Browser collector and Core timeline, preserving producer redaction, stack
absence, FIFO eviction and truncation facts. It installs no hooks, opens no connection and
does not retain a second copy. The default limit is 20 records and the maximum is 50.

An ordinary HTML host may use `createConsoleContextReader(document, isCurrent)`. If no Client
installation is active, this public helper installs one focused Runtime Browser collector and
stores only its bounded timeline in one Runtime Core bus. It observes from helper creation
until disposal, cannot recover earlier browser-console history, and stops permanently when a
Client installation takes ownership. The host must dispose it with the original Document.
Both paths require the host's currentness fence; a changed URL, Document, session or disposed
reader returns `unavailable`.

## In-page development Console

After a development Client is installed, `window.dancingai.runtime` is the **same object**
returned by `installDebugTools()` and `getActiveDebugTools()`. The package-root
`getDancingaiNamespace(view?)` reads that namespace without installing or creating one;
pass `document.defaultView` when reading a particular frame. There is no namespace in
production unless an application independently creates one.

```ts
const runtime = window.dancingai?.runtime;
const snapshot = runtime?.components.list();
const record = snapshot?.status === "ready" ? snapshot.records[0] : undefined;
if (runtime && record) {
  const target = { componentId: record.id };
  console.log(runtime.components.read(target));
  console.log(await runtime.components.readState(target));
  console.log(await runtime.components.discoverOperations(target));
  // A named operation is selected uniquely from fresh canonical discovery.
  console.log(await runtime.components.invokeOperation(target, "getSnapshot", { initiator: "human" }));
}
```

`{componentId}` reads the exact ID from a current committed list; an old/remounted ID
returns `not-found`. Authored `{name, key?, scope?}` targets remain available and never
fall back to `displayName`. Each convenience call borrows the original same-Document
lease, then releases it. Operation invocation still uses Core's discovery revision,
safety, argument checks, explicit `confirmed` option, one-use grant and terminal trace;
it does not retry or infer permission after an unknown outcome. Discovery returns
descriptors, not transferable invocation grants. The original
`acquireLocalComponents`/`acquireComponentAutomation` API remains available for
long-lived consumers and advanced flows.

`DancingaiNamespace` is extensible through TypeScript module augmentation so a host can
add an optional typed `feedback` property without Client importing Feedback or API.
Client refuses an occupied foreign `runtime` slot. On disposal it removes only its own
runtime property; a preexisting namespace or host-owned properties remain.

## Current Scope

Explicit development hosts may also borrow [component automation](docs/component-automation.md)
through `acquireComponentAutomation(document, { initiator })`: exact semantic targets,
current handles, original Core state/discovery/policy and one-use operations. This is a
separate authority from `acquireLocalComponents`; real browser input remains host-owned.

The current package composes the delivered Phase 1 transport, Phase 2 component identity lifecycle, Phase 3 browser overlay boundary, local Phase 4-6 runtime provider/RPC composition, Phase 7 browser evidence plus Review-to-Issue workflow, and Phase 8 request-driven anomaly, snapshot comparison, Adapter health, and a dynamic development ecosystem-context lifecycle. It also composes the Protocol Version 3 Runtime Review planner, Screenshot artifact getter/provider lifecycle, grouped style attribution, and interaction-owned page-host bridge. Real host rasterization fidelity remains a separate browser gate.

The runtime evidence installation scope delegates Adapter registry/state-slot ownership to the ecosystem evidence lifecycle and visual capture/snapshot/diff ownership to the visual evidence lifecycle. Connection handlers live in `evidence-rpc-lifecycle.ts`; pure Protocol mapping is stateless and does not retain installation or session resources. The old `phase8-*` names were historical delivery labels and are no longer used for Client source modules.

```mermaid
flowchart LR
  V[Vite development entry] -->|definition source and options| C[Client installation]
  C --> B[Runtime Core bus]
  C --> I[React identity lifecycle]
  I -->|complete generation-bound snapshot| B
  C --> W[Runtime WebSocket connection]
  I -->|live component-query readiness| W
  C --> O[Lazy browser overlay]
  I -->|association lease| O
  I -->|single provider lease| P[State / Operations / Visual providers]
  P --> B
  C --> E[Browser collectors]
  E -->|timeline sink| B
  C --> J[Issue / timeline RPC lifecycle]
  J -->|Core Issue service| B
  C --> R[Runtime Review planner / RPC]
  H[Host Screenshot provider] -->|generation source| R
  R -->|optional artifact port| B
  C --> T[Style attribution freshness transaction]
  Q[Compact Review page host] -->|interaction lease| C
  C --> A[Phase 8 Adapter registry]
  G[Application dev ecosystem context] -->|source generations| C
  C --> X[Anomaly / snapshot authority]
  X -->|copied evidence only| B
  W -->|typed overlay handlers| O
  W -->|typed Phase 4-8 and Runtime Review handlers| B
  O -->|component or Review selection| W
  W <-->|RPC and events| S[Local debug server]
```

Client owns composition and ordering; the dependency packages continue to own their runtime internals. See [the stable lifecycle model](docs/lifecycle.md) for the exact ownership and failure boundaries.

## Supported Use

Most applications should install `@dancingai/vite-plugin` and let its generated entry call the client. The public entry remains side-effect free: importing the package does not install or connect anything.

```ts
import { installDebugTools } from "@dancingai/client";

const debugTools = installDebugTools({
  serverUrl: "ws://localhost:5177/runtime",
  definitionSource,
});

await debugTools.ready;
```

The first active installation wins. Repeated calls return the same instance and do not apply later options or open another connection. After `dispose()`, a later call creates a new installation.

## Public API support levels

| Surface | Support and ownership |
| --- | --- |
| `installDebugTools`, its options and returned instance | Supported installation and lifecycle facade. |
| Definition/style sources, adapter-context authority, Screenshot provider/authority/host contracts, audit/promotion providers, page-host bridge | Supported host/provider seams consumed by the installation; retain their existing ownership and validation. |

`RetainedAuditCollection` remains a public result type. Page-host bridge availability alone does not authorize a client connection; consult [authenticated Page composition](../../../apps/inspection-page/README.md#authenticated-remote-page-tools) and the [management Workbench](../../../apps/workbench/README.md).

### Removed deprecated exports

The following 14 internal assembly exports have been removed from the package root. Their lifecycle implementations remain private to Client composition. Integrations use `installDebugTools` and its supported provider/host options; dependency internals are not public import paths.

| Removed exports | Integration path |
| --- | --- |
| `ClientDocumentAssociationLifecycle`, `ClientDocumentAssociationLifecycleOptions`, `createClientDocumentAssociationLifecycle` | Installation owns document proof observation, connection binding and teardown. |
| `VisualEvidenceCollector`, `VisualEvidenceFreshnessPort`, `VisualEvidenceIdentityPort`, `VisualEvidenceLifecycle`, `VisualEvidenceLifecycleOptions`, `createVisualEvidenceLifecycle` | Installation owns visual providers; request anomaly and snapshot evidence through the current session RPC. |
| `ClientRetainedSourceLifecycle`, `ClientRetainedSourceLifecycleOptions`, `createClientRetainedSourceLifecycle` | Installation owns audit collection and retention; `auditRunProvider` and `issuePromotionProvider` remain supported host seams. |
| `ClientCanonicalReviewRpcLifecycle`, `ClientCanonicalReviewRpcLifecycleOptions` | Installation owns Review RPC handlers and capability lifetimes. |

The deprecated audit re-exports `RuntimeAuditAdapter`, `createRuntimeAuditAdapter`, `RuntimeAuditFinding`, `RuntimeAuditResult`, `RuntimeAuditStatus`, `RuntimeAuditRequest` and `RuntimeAuditRunner` have also been removed. Use the [Audit Core replacements](../runtime-visual/README.md#removed-audit-exports) for standalone audit execution and copied evidence. `RuntimeAnomalyAdapter`, `createRuntimeAnomalyAdapter` and `RuntimeVisualAnomalyResult` remain supported.

Internal fixtures inject the synchronous Audit Core `AuditRunner` through `auditRunner`; `auditAdapterFactory` has been removed. The unused provider/visual audit branches and retained-source's test-only `runAudit` method have been removed. Retained-source `runComponentAudit` remains the Client collection path; `RetainedAuditCollection` remains available as a public copied-result type.

## Authenticated development host

The public installation call also accepts `authentication: { binding, acquireTicket }`. It returns the same synchronous lifecycle facade while asynchronously obtaining a fresh short-lived ticket from a trusted development host. `ready` includes bootstrap and authenticated registration; producers use the verified project even when `appName` differs. Reconnect cancels old acquisition, withdraws old handlers/captures and requests a new ticket. Disposal cancels pending work; a changed project/review/profile/origin requires a new installation.

```ts
const debugTools = installDebugTools({
  appName: "checkout-ui",
  serverUrl: "wss://debug.example/runtime",
  authentication: {
    binding: {
      role: "runtime",
      profile: "durable-v1",
      projectId: "authorized-project",
      reviewSessionId: "authorized-review",
      origin: location.origin,
    },
    acquireTicket: ({ binding, signal }) => trustedDevelopmentHost.issueRuntimeTicket(binding, signal),
  },
});
await debugTools.ready;
```

`trustedDevelopmentHost` represents a separately implemented authenticated broker; Client provides no credential storage or broker endpoint. Keep long-lived credentials at that host and deliver only the bounded ticket in memory. The [bootstrap contract](docs/authenticated-bootstrap.md) defines startup ordering, cancellation and failure semantics; the [host Request](.controller/requests/REQ-20260914-003-trusted-development-host.md) tracks generated-entry and real-browser acceptance. This explicit path does not fall back to local registration.

## Public Contract

The authoritative export inventory is [`src/index.ts`](src/index.ts). The [source map](AGENTS.md#source-map) routes installation, connection, identity, provider, evidence, Review, Issue, Screenshot and page-control changes. Supported audit/promotion provider contracts live in [`review/providers.ts`](src/review/providers.ts); internal domain directories do not add public import paths.

### Review page-host activation

`isClientReviewPageHostActivation(search?, storage?)` is the single public activation contract. It applies explicit `dancingai=true` or `dancingai=false` query values to the origin-local `localStorage` key **`dancingai.pageTools.enabled`**, storing the string `"true"` or `"false"`. Normal query combinations and URL-encoded values work; when both values appear, `false` wins. Missing, invalid and unrelated values leave the preference unchanged. Only a stored `"true"` enables tools without an explicit query; `?dai-p=review` no longer enables them.

Omitted arguments resolve `window.location.search` and `window.localStorage` lazily, with no browser access at module evaluation or during SSR. Hosts may supply a storage port with `getItem`/`setItem`, or `null` for no persistence. Storage getter/read/write errors never escape: an explicit query controls this activation attempt, otherwise activation is false. A denied write cannot guarantee the preference survives navigation; an explicit `false` still overrides an old stored `true` for the current attempt.

Generated entries pass the actual search unchanged and call this package-root function before importing the optional page host. `openReviewPageHost()` uses the same function. Explicit user opens may pass `?dancingai=true`; passive mounts must preserve the actual query so they cannot override explicit disable. This preference is not connection, project, session or authenticated authority. Development hosts still exclude Client and page tools from production, and authenticated hosts still require their explicit trusted connection contract.

Close/collapse only changes the current UI mount; it does not erase the preference. To disable future automatic mounting, navigate or reload the current URL with `dancingai=false` (preserving other parameters), then remove that parameter on subsequent navigation. There is no cross-tab storage subscription or automatic unmount on a storage edit; the classifier runs when the host explicitly evaluates activation.

### Installation options

| Option | Meaning |
| --- | --- |
| `authentication` | Optional trusted runtime binding and cancellable fresh-ticket supplier; omitted for legacy local installation. |
| `serverUrl` | Absolute `ws:` or `wss:` runtime endpoint. Defaults to `ws://localhost:5177/runtime`. |
| `projectId` | Optional explicit local evidence project, independent of appName. Must match the local Server assigned project; mismatch rejects readiness. Omission retains appName fallback. Cannot be combined with authentication, whose binding owns scope. |
| `applicationReady` | Optional host application-import promise, requiring `definitionSource`. Defers the initial identity scheduling deadline until DOM and application startup are ready; producer installation and real commits remain immediate. The host must bound startup and dispose on failure. |
| `appName` | Runtime registration name. Defaults through `document.title`, `location.hostname`, then `browser-app`. |
| `networkCapture` | Optional [finite local request/response text/JSON capture](../runtime-browser/docs/usage.md#显式采集请求与响应正文). Omission preserves summary-only behavior; supply both `request: true` and `response: true` to collect both. |
| `route` | Explicit host route metadata. When omitted, each new Review Issue samples the current original Document `location.pathname`. |
| `url` | Explicit host URL metadata. When omitted, each new Review Issue samples the current original Document `location.href`. |
| `definitionSource` | Optional complete-snapshot source used to enable React component identity. The Vite plugin supplies this in the supported path. |
| `hookSourceMapLookup` | Optional Runtime React-owned exact-identity Hook source lookup. It is valid only with `definitionSource`; the Vite plugin supplies it in development. |
| `adapterContext` | Optional static bounded public API handles and library-version evidence for deliberate/manual compatibility. It requires `definitionSource`, is mutually exclusive with `adapterContextSource`, and handles stay browser-local. |
| `adapterContextSource` | Optional dynamic full-snapshot source for real public APIs and versions. It requires `definitionSource`, subscribes once, and updates/removals do not reinstall Client. |
| `styleHintSource` | Optional Vite-compatible full-snapshot source with `getSnapshot`, request lookup, diagnostics, and subscription. It requires `definitionSource`; replacement/removal follows the source generation. |
| `screenshotProviderSource` | Optional generation-bound Screenshot provider source. It requires `definitionSource`; HMR replacement and prune abort stale capture without reinstalling Client. |

Browser `navigator.userAgent` is collected as registration metadata; it is not a public
option.

### Returned instance

| Member | Contract |
| --- | --- |
| `ready` | Promise for WebSocket connection and runtime registration. It is independent of component identity and may reject on transport failure. In authenticated mode it also includes initial ticket acquisition and binding checks. |
| `identityReady` | Resolves once with `disabled`, `committed`, `unsupported`, or `failed`; it does not reject for identity startup outcomes. |
| `identityStatus` | Live identity status: `disabled`, `starting`, `ready`, `unsupported`, `failed`, or `disposed`. A ready status may include a later refresh diagnostic. |
| `reconnect()` | Disposes the current connection, opens a replacement, and returns its `ready` promise. Identity and the committed index survive successful same-binding replacement; authentication always requires a fresh ticket. During persisted suspension it rejects without opening a connection; [persisted return](docs/bfcache-recovery.md) automatically requests one replacement. |
| `openReviewPageHost(options)` | Mounts one UI-neutral host when the persisted page-tool preference or explicit query enables it. The bridge exposes copied session state and current-epoch interaction control; close releases control, resets Overlay, then disposes the mount. |
| `dispose()` | Idempotent terminal cleanup. It invalidates identity work, closes transport, empties Core with a newer generation, and releases the singleton. |

The concrete Runtime Core Bus is private to Client composition. Use the Client lifecycle and
server RPC surface for normal integration; no public instance member exposes mutable Core
services.

### Dynamic ecosystem context

`createClientAdapterContextAuthority()` is the explicit development integration boundary.
Each registration owns a bounded full context and returns an update/dispose lease:

```ts
import { createClientAdapterContextAuthority, installDebugTools } from "@dancingai/client";

const adapterContextSource = createClientAdapterContextAuthority();
const storeRegistration = adapterContextSource.register({
  publicApis: [
    { id: "main-store", kind: "zustand-store", handle: store },
  ],
  libraryVersions: { zustand: "5.0.0", antd: "5.24.0" },
});

installDebugTools({ definitionSource, adapterContextSource });

storeRegistration.update(nextContext);
storeRegistration.dispose();
```

The authority caps registrations, public APIs, and versions at 64. Duplicate public API IDs
and conflicting versions fail transactionally. Every material add/update/removal advances a
full-snapshot generation; Client drops replaced handles, reconciles satisfiable state slots,
and invalidates cached state/operation discovery. Component association and handles still come
only from Runtime React. Client copies the current version table into each fresh component
Adapter request and never merges installation-global public APIs into it.

The normal Vite-generated delivery of this authority is requested in
[`REQ-20260809-020`](.controller/requests/REQ-20260809-020-vite-ecosystem-adapter-context-entry.md).
Until that downstream Request is implemented, this public source supports deliberate
development integration without claiming the normal plugin-first browser gate.

### Runtime Review bridges

`createClientScreenshotProviderAuthority()` is the public development-only handoff for one application-authored capture provider. One registration is active at a time; update and prune advance a monotonic full-snapshot generation. Client advertises `issue-screenshot` only while the current provider is registered behind Runtime Visual validation and Core artifact storage.

The authority accepts an additive optional host registration through `register(provider, screenshotHost)` and `registration.update(provider, screenshotHost)`. The provider, immutable support manifest and host authority source advance in one provider generation, so replacement never pairs an old callable with a new host or vice versa. The host source publishes copied `bootstrapping | ready | unavailable | disposed` facts; Client composes them with provider and session authority into `absent | bootstrapping | ready | replacing | unavailable | disposed` readiness.

Host-authoritative readiness requires one current callable, a complete bounded manifest without `unknown` support, a matching ready browser/page/tab/document/viewport binding, the current Client session and active component identity. Host, provider or session transitions withdraw `issue-screenshot`, abort pending work and fence late results before Core commit. The existing one-argument provider registration remains compatible and usable as the legacy injected-provider path, but it carries no host correlation and is not eligible for reference-provider promotion.

The supported Vite handoff is one atomic optional `screenshotHost` named export beside the existing default provider. Client transports no URL, DOM/Fiber value, selector, browser endpoint or CDP handle, and it does not bootstrap a browser or start the downstream promotion matrix.

Client re-exports Runtime Visual's exact `ScreenshotCaptureCorrelationV1`, `ScreenshotHostViewportV1` and `ScreenshotTargetScopeV1` declarations. In host-authoritative mode it supplies the deeply copied correlation through `ScreenshotCaptureSelection.correlation`; Runtime Visual derives scope, validates the correlation and viewport, freezes the provider anchor and runs the Client freshness callback. The [Runtime Visual Response](../runtime-visual/.controller/requests/RESP-20260810-001-runtime-visual-screenshot-host-correlation.md) is authoritative for that boundary, and the [Vite authority Response](.controller/requests/RESP-20260810-025-vite-screenshot-host-authority.md) freezes the named export and omission/HMR semantics.

The dedicated Issue screenshot collector opts into Runtime Visual's rendered-descendant
geometry in both host-authoritative and DOM provider paths. A wrapperless business
component keeps its original target/ID; its retained sampling records the measured
composite basis and contributing root count. This does not widen the ordinary visual,
style or operation association. Session/Document/provider/visual freshness and Core's
original component-index generation fence still reject late evidence.

`openReviewPageHost()` accepts an optional actual search and a mount callback. A disabled preference or explicit `dancingai=false` returns `undefined` without invoking the callback. It supplies no UI implementation and exposes no Core, DOM, Fiber, or dependency-private value. Its bridge reports `waiting | ready | disposed`, acquires at most one opaque current-session interaction lease, and rejects commands from a closed or superseded host. Protocol capabilities remain truthful: `review-issue-capture-plan`, `issue-screenshot`, `style-attribution`, and `interaction-control` appear only with their usable owner paths.

## Boundaries

Client owns:

- one browser-page installation and its first-install-wins configuration;
- browser metadata defaults and concrete runtime composition order;
- definition handshake, refresh scheduling, index-generation allocation, and identity readiness projection;
- explicit transport replacement and deterministic terminal cleanup;
- one lazy browser overlay, one producer-scoped association lease, and typed overlay command/event composition on the current Runtime WS connection; an early inspect enable waits for initial identity and rechecks the request/connection epoch before mutation, while Review selections remain distinct from inspect selections;
- one producer-scoped provider lease shared by Core state, operation, evidence, and visual registration; corresponding RPC capabilities are advertised only after their providers are registered;
- installation-scoped Runtime Browser collectors that emit bounded interaction, network, and error records into Core's timeline;
- installation-scoped visual freshness observation that invalidates Core's bounded visual cache on browser scroll, viewport resize, DOM/style/layout mutation, and document-root resize before the next request;
- connection-scoped Review Issue and recent-timeline handlers, with runtime-captured route/URL projected into the portable Issue scope and duplicate-safe creation delegated to Runtime Core's project/session mutation authority;
- one installation-scoped Review capture planner shared by preview and creation, with explicit Core evidence inputs and guarded Protocol Version 3 projection;
- one generation-bound optional Screenshot provider subscription, copied visual anchor, Core capture port, capability lease, stale-work abort, and on-demand artifact getter;
- one request-scoped multi-source style attribution transaction over copied Runtime Visual, Vite hint, and Adapter evidence with pre/post freshness barriers and sibling isolation;
- one current-session interaction authority and UI-neutral page-host bridge whose close, reconnect, stale-host, and terminal paths cannot retain an old lease;
- one fixed-origin document-proof observer that records bounded five-second challenges and atomically consumes `prove_runtime_document` observations across document, session, connection, page-lifecycle, and disposal epochs;
- one installation-scoped representative Adapter registry, satisfiable state slots, dynamic real ecosystem context, request-time Adapter health/version projection, and isolated state/component-adapter failures;
- one Runtime Visual anomaly/snapshot/diff authority with bounded current-session storage and connection-epoch request cancellation;
- one copied optional style-hint source view whose subscription survives reconnect and is released during rollback or terminal disposal;
- one copied optional adapter-context source whose registration updates/removals preserve the installation, reconcile caches/slots, and release its subscription exactly once.

Client does not own:

- Vite transforms, definition generation, or production exclusion;
- React Fiber/DOM traversal or component association internals;
- Runtime Core registry validation, caches, state, operation, or visual services;
- wire schemas, server routing, DevTools UI, or AI-client behavior;
- overlay rendering and browser interaction internals (owned by `overlay-agent`);
- DevTools inspect/state/operation/visual UI, Server routing, and real-browser evidence.

Package ownership and dependency direction are authoritative in
[`packages/AGENTS.md`](../AGENTS.md) and the
[project architecture](../docs/architecture.md).

## Verification

Run the smallest checks relevant to a Client change:

```bash
pnpm exec vitest run ../../capabilities/inspection/client/test
node ../../capabilities/inspection/client/test/page/page-host-activation.browser.mjs
pnpm --filter @dancingai/client typecheck
pnpm --filter @dancingai/client build
pnpm exec biome check ../../capabilities/inspection/client
```

Agents changing this module should start with [`AGENTS.md`](AGENTS.md). Mutable task
state and historical delivery evidence remain in [the local Controller](.controller/README.md).

集成者用法与恢复场景见[使用指南](docs/usage.md)；准确 API 以本页所链接的公开声明为准。

For remote Browser-owned picking, the active Runtime advertises `component-at-point` and serves the Protocol `get_component_at_point` read through its public React association lease. This does not enable a page Overlay; the requesting host owns input interception and cancellation. See [lifecycle](docs/lifecycle.md#remote-point-reading).

The installed Issue lifecycle also advertises `review-capture-preview` and handles
`capture_review_preview` through the public Protocol guards. The existing shared planner,
trusted session/Document scope source and screenshot provider supply selection-time facts;
the Client projects bounded inline images and state/visual/timeline display facts. Saving
`create_review_issue` with `previewId` bypasses the planner's live evaluation and all capture
providers. It preserves canonical selected-component scope and includes the same bounded
`previewFacts` in the retained Issue. Original mutation receipt recovery and no-preview
callers retain their existing behavior. See the
[Protocol contract](../protocol/docs/review-contracts.md#selection-time-capture-preview) and
[Core lifecycle](../runtime-core/docs/issue-timeline.md#frozen-selection-previews).

The optional Page application now supports cooperating iframe targets through its
[`frames` mount option](../../../apps/inspection-page/README.md#cooperating-iframe-targets).
Each Document retains its own installed Client, original page-host bridge and independent
connection admission. This adds no Client installation option and does not broaden
same-Document component leases or the browser extension's top-frame support.

### Mounted native Client endpoint

Authenticated installation accepts the complete Runtime endpoint supplied by its host. The Client validates the canonical `/runtime` role path, so a service mount such as `/team/tools/inspect/` must provide `/team/tools/inspect/runtime`; its separate admitted Client/page endpoint uses the matching `/client` path. The mount does not change project, space, Document, generation, revision, or ticket authority.
## Development source

`@dancingai/client/development-source` exposes the same installation entry as
TypeScript source for the maintained development host. It is not a second Client
or a production injection entry. A host using current Page/Overlay source must
use a matching Client so its scoped presentation resources are available; a
legacy ID-only highlight request has no caller-owned withdrawal lifetime.

