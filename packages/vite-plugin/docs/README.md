---
scope: package
status: active
owner: vite-plugin
related:
  - "docs/architecture.md"
  - "AGENTS.md"
  - "../docs/architecture.md"
last_updated: 2026-08-10
---

# @dancingai/vite-plugin

`@dancingai/vite-plugin` is the development-only Vite adapter for Inspection. It injects the browser client, optionally composes an application-selected Review page host, gives eligible JSX component use sites stable source identities, produces development definition, Hook-map, and bounded style provenance evidence, optionally delivers an application-authored ecosystem Adapter context, and removes all reserved debug annotations during production builds.

It does not compose the browser runtime, inspect React Fiber, start the server, define
wire messages, or rewrite application component structure. The project-wide ownership
and production-zero boundary are authoritative in [the project architecture](../docs/architecture.md).

## 当前服务接入

### 同端口嵌入管理页

普通 React/Vite 应用使用 `dancingAI({service: {publicOrigin, dataDirectory, projectId}})`，在 React 树放置 `<DancingAI />`。插件在当前 HTTP listener 挂载原生 API、Runtime 和随包管理页；默认根为 `/dancingai/`，管理页为 `/dancingai/ui/`。`service.basePath` 可修改统一根路径，不需要另开 Workbench 端口或配置反向代理。

开发 Workbench 自身时，可增加 `service.workbenchDevelopment: {html, entry}`，两个路径均相对 Vite root。开发服务器在同一个标准 `ui/` 地址读取 HTML，并将其 module script 替换为指定源码入口交给当前 Vite 转换；由宿主配置 `server.fs.allow`、源码插桩范围及框架插件。无需预先打包工作台；关闭 HMR 时修改后刷新，配置修改后重启。此选项仅影响 Vite serve，preview 与正式分发仍使用随包管理页，不要求最终用户提供工作台源码。

先按[统一产品本地说明](../../../products/inspection-central/docs/local.md)启动同一服务，再按[可信开发宿主](docs/trusted-development-host.md)或[远程开发配置](docs/remote-development.md)为本应用提供独立 Runtime/Page 准入。Workbench 使用该服务，无另一个本机监听器或 Console。

### 通用嵌入选项示例

以下只演示显式配置插件选项；连接目标和独立认证由上述可信宿主提供，不是默认本地启动配方。

Add the plugin after the application framework plugin. It is a Vite peer dependency; the generated development entry imports its declared `@dancingai/client` dependency. No terminal UI is selected by default.

```ts
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { debugToolsPlugin } from "@dancingai/vite-plugin";

export default defineConfig({
  plugins: [
    react(),
    debugToolsPlugin({
      serverUrl: "wss://inspection.example/runtime",
      wrapper: false,
    }),
  ],
});
```

The `wrapper` option only permits `false`. The plugin never adds a React wrapper or a
DOM node, so it does not alter component-tree, layout, ref, or reconciliation shape.

## 网络正文采集

普通 Vite 配置可显式选择原 Client 的请求/响应正文能力：

```ts
debugToolsPlugin({
  networkCapture: {
    request: true,
    response: true,
    urlIncludes: ["/api/"],
    methods: ["POST", "PATCH"],
    maxBodyBytes: 8192,
    maxTotalBytes: 32768,
    maxConcurrentReads: 2,
    timeoutMs: 500,
  },
});
```

配置类型直接引用 `InstallDebugToolsOptions["networkCapture"]`（`@dancingai/client`）。方向、范围、预算、默认值、正文状态及公共读取方法以 [Runtime Browser 正文合同](../runtime-browser/docs/usage.md#显式采集请求与响应正文) 为准；Vite 只把数据传给现有的一次 `installDebugTools`，不安装第二个 collector。省略 `networkCapture` 保持原摘要；空对象和显式关闭仍原样交给 Client，不在 Vite 补默认值。

选项须为普通有限 JSON 数据；插件创建时复制为固定快照，之后修改对象或数组不会改变生成入口。显式 `undefined` 对象属性按省略处理；函数、getter、`toJSON`、循环、非有限数字和非普通对象不接受。配置变更通过正常 Vite 配置重载生效，不随业务模块 HMR 重装 Runtime。

`localProject`、直接连接和 `authentication` 都使用同一传递路径，各自身份规则保持不变。`enabled: false`、`inject.runtimeEntry: false` 或生产构建不输出此配置，也不新增正文采集入口；手动安装使用 Client 自己的选项。正文继续用于本地诊断，公开分享的显式投影由消费者负责。

## 统一服务接入

本地与服务器使用同一[统一产品](../../../products/inspection-central/docs/local.md)，由该宿主绑定项目、Feedback 范围、Runtime/Client Origin 与独立凭据。项目选择来自该服务的当前合同；Vite 不初始化目录描述、登记 registry 或启动另一个本机服务。

应用配置采用下方的 authenticated development 与[可信开发宿主合同](docs/trusted-development-host.md)：Node 侧显式批准本 Document、持有 Runtime credential 并换取短期 ticket；Page 使用独立的 Client admission。浏览器只得到获准的连接信息。统一 Workbench 消费同一服务。

通用可注入的 LocalProjectDevelopmentOptions 仍由[原生 port 声明](src/local-project/contracts.ts)定义；它不是当前产品的默认连接配方。已退休 API projects/node helper 没有当前导出，旧目录/registry 使用说明与专用 browser harness 已退出。

## Authenticated development

For an explicitly authenticated hosted runtime, configure `authentication` with the durable project/review/origin, a root-relative `applicationEntry`, and two mandatory trusted Node ports: independent selected-Document authorization and fresh ticket issuance. The [trusted-host guide](docs/trusted-development-host.md#supported-setup) defines the complete setup and trust requirements. Use a script-free HTML shell: the plugin waits for Client readiness before importing the application, while production emits only the normal application entry. An embedding may explicitly supply another permitted transport through its public contract. A failed authentication does not fall back to local mode.

## Public Contract

The [unified service](../../../products/inspection-central/docs/local.md) supplies the project and independent admissions. The [trusted host fixtures](../../../.tools/inspection-development/examples/saas-host/README.md) retain only explicit authority/supplier examples and are not another executable service. Node-only root exports `createServerTicketIssuer`, `createTrustedClientBroker` and `createTrustedExtensionBroker` implement the [supplier boundaries](docs/operational-development-host.md). The Extension broker has separate operator-approved instance authority and consumes Protocol's canonical client-origin guard.

| Surface | Support level | Purpose |
| --- | --- | --- |
| `debugToolsPlugin(options)` | Supported | Configure development instrumentation and production sanitization. |
| `ReviewPageHostMount`, `ReviewPageHostOptions` | Supported types | Application-selected mount over the Client bridge and its owned lifecycle. |
| `DebugToolsPluginOptions` | Supported | Type for the factory configuration below. |
| `VIRTUAL_DEFINITIONS_ID` | Advanced | Stable `virtual:dancingai-definitions` specifier for explicit definition-source consumption when `inject.runtimeEntry` is `false`. |
| `VIRTUAL_STYLE_HINTS_ID` | Advanced | Stable `virtual:dancingai-style-hints` specifier for explicit development style-hint consumption. It is never resolved in disabled serve or build mode. |
| Resolved virtual IDs and Client-entry IDs/URL | Internal implementation details | They are intentionally not root exports; package tests import their owning source module. |

The executable option validation in [`src/plugin-options.ts`](src/plugin-options.ts) is authoritative.
This table is a usage guide, not a second validation implementation.

## Options

| Option | Development serve behavior | Production build behavior |
| --- | --- | --- |
| `enabled` | Defaults to enabled. `false` makes all development injection and instrumentation inert. | The sanitizer still runs so disabled development tooling cannot leave debug annotations in output. |
| `framework` | Defaults to `"vite"`. `"vinext"` installs through the framework browser entry, after the framework Refresh preamble and before renderer evaluation; see [framework support](#vinext-and-shared-workspace-source). | No bootstrap import. |
| `sourceRoot` | Optional explicit ancestor of the Vite application root. Source identity and include/exclude patterns are relative to it. Defaults to the Vite root. | Sanitizes JSX/TSX throughout this source root, independently of development filters. |
| `authentication` | Optional trusted-host configuration; see the [host contract](docs/trusted-development-host.md). | Only its application entry is built; no binding, broker, credential or debug runtime is emitted. |
| `projectId` | Optional explicit local project passed to Client; configure the same project on the local API/Server. App title/name stays a label. Cannot be combined with authentication. | Not emitted. |
| `serverUrl` | Passed unchanged to the generated `@dancingai/client` installation and the explicitly selected page host. | Not emitted. |
| `networkCapture` | Optional public Client capture data, snapshotted at plugin creation and passed to the single generated installation; see [网络正文采集](#网络正文采集). Omitted retains summaries. | Neither configuration nor a capture entry is emitted. |
| `reviewPageHostEntry` | Optional root-relative application module or installed package entry, resolved from the Vite root. Default export implements `ReviewPageHostMount`. Omitted means no page host; authenticated entries require independent `authentication.pageClient`. | Not resolved, evaluated or emitted. |
| `adapterContextEntry` | Optional Vite-root-relative application module whose default synchronous provider supplies `ClientAdapterContext`. The generated entry owns one stable Client authority and registration across HMR; prune removes the registration. | The module, authority, registration, handles, versions, and Client runtime are not imported or emitted. |
| `screenshotProviderEntry` | Optional Vite-root-relative application module whose default export is a host-authored `ClientScreenshotProvider` and whose optional named `screenshotHost` export is a `ClientScreenshotHostRegistration`. The generated entry owns one stable Client authority and registration across atomic provider/host HMR; prune removes the registration. | The module, authority, registration, provider/host code, support manifest, Runtime Review lifecycle, and Client runtime are not imported or emitted. |
| `inject.debugId` | Defaults to enabled. `false` suppresses use-site ID and definition registration. | Reserved annotations are still removed. |
| `inject.debugMeta` | Defaults to enabled and extracts static `debugName`/`debugMeta` into definitions. It requires `debugId`. | Reserved annotations are still removed. |
| `inject.hookSourceMap` | Defaults to enabled and registers static component-value Hook maps. | No Hook map virtual module or registrations are emitted. |
| `inject.styleHints` | Defaults to enabled and registers bounded Tailwind/CSS Module source hints keyed by existing use-site IDs. Dynamic or unsupported class expressions are omitted with diagnostics. | No style-hint virtual module or registrations are emitted. |
| `inject.runtimeEntry` | Defaults to enabled and injects one tagged virtual client module into HTML, or the vinext browser graph with `framework: "vinext"`. `false` leaves definition consumption to an explicit integration. | No client entry exists. |
| `include`, `exclude` | Filter development JSX/TSX modules. The default includes `src/**/*.{jsx,tsx}` and excludes generated, test, fixture, declaration, dependency, cache, and output files. | The sanitizer checks all project-owned JSX/TSX modules, regardless of development filters. |
| `components.include`, `components.exclude` | Filter eligible component JSX names after module selection. | No identity or Hook transform runs. |
| `components.injectThirdPartyComponents` | `true` is rejected; dependency source is not transformed. | Rejected by the same configuration validation. |
| `production.removeDebugProps`, `production.removeDebugMeta` | No effect. | `false` is rejected. Production removal is mandatory. |

Static annotations are the supported source form:

```tsx
<FormPanel
  debugName="Refund form"
  debugMeta={{ role: "form", domain: "refund", tags: ["critical"] }}
/>
```

Dynamic annotations, unknown metadata fields, conflicting metadata names, or an authored
`__dancingaiUseSiteId` prop cause a source-linked transform failure rather than a
partial or unsafe rewrite.

During development each transformed component use site receives only the bounded
`data-dancingai-use-site-id` identity prop. Runtime React reads this exact marker on the
component Fiber; it also remains valid when a component forwards props to HTML or SVG.
The former mixed-case `__dancingaiUseSiteId` emission caused React unknown-prop warnings
and SVG hydration mismatches, so it is no longer emitted. The marker is never emitted in builds and is
rejected when authored by application source; it is not a mounted instance ID.

Recognized React `createElement` component calls in eligible JSX/TSX modules also receive definition-backed identity props. The syntax path supports omitted props, `null`, and object literals, including empty objects, spreads, comments and trailing commas. See [createElement emission](docs/architecture.md#createelement-emission) for the supported input boundary and executable regression coverage.

## Serve And Build Boundary

In `serve`, the plugin runs before other pre-transforms, injects at most one marked
client entry, analyzes eligible JSX/TSX, and emits development-only definition and Hook
registrations without wrappers. In `build`, it never resolves virtual debug modules,
injects no HTML entry, adds no props or registrations, removes reserved annotations, and
sanitizes source maps by removing embedded source content and absolute paths.

This deliberate asymmetry prevents an `exclude` rule or disabled development session
from becoming a production information leak. See [the architecture](docs/architecture.md#mode-and-data-flow) for the flow and [production-zero invariants](docs/architecture.md#production-zero-invariants) for the complete boundary.

## Generated Client Handoff

When `inject.runtimeEntry` is enabled during development, the one generated entry passes
`definitionSource` in its single `installDebugTools` call. With Hook maps enabled it also
imports `getHookSourceMap` from `virtual:dancingai-hook-source-maps` and passes the exact
function as `hookSourceMapLookup`. With style hints enabled it imports the existing
`styleHintSource` object from `virtual:dancingai-style-hints` and passes that object on the
same initial call. Application registrations and Client therefore observe the same Vite
virtual-module instances.

The `virtual:dancingai-definitions` module also exposes `definitionManifest`, a read-only
projection with `version`, the current monotonic `generation`, and `components` containing
the same definition values as `definitionSource`. It is an ergonomic manifest view, not a
second registry or an instance-identity source; HMR replacement and prune update both views
atomically.

The entry independently omits the Hook import/field when `inject.hookSourceMap: false` and
the style import/field when `inject.styleHints: false`. `enabled: false`,
`inject.runtimeEntry: false`, and production builds emit no automatic handoff.
Component-module HMR updates the existing WeakMap or style snapshot behind those stable
objects and does not reinstall Client, add a global bridge, or fall back to names or
hashes. Client normalization and request-time Runtime React/Adapter consumption remain
downstream ownership boundaries.

`inject.styleHints` uses the separate private `virtual:dancingai-style-hints` module. It
exports a frozen snapshot lookup by use-site ID and receives atomic module replacements
from transformed application modules, so HMR never accumulates stale class/module facts.
Vite prune removes definition and style payloads together through one module cleanup
callback while the Client-owned subscription stays attached to the same source object.
The accepted source port is recorded in
[the Client Response](../client/.controller/requests/RESP-20260809-002-vite-style-hints.md).

## Ecosystem Adapter Context Entry

Applications that intentionally expose real development public APIs and package versions may
configure one root-relative integration module:

```ts
debugToolsPlugin({
  adapterContextEntry: "/src/dancingai-adapter-context.ts",
});
```

The module default-exports one synchronous provider. Its values use the package-root Client
contract; Vite does not infer ecosystems, inspect private store/component internals, or read
versions from package metadata.

```ts
import type { ClientAdapterContext } from "@dancingai/client";

export default function getDancingAiAdapterContext(): ClientAdapterContext {
  return {
    publicApis: [{ id: "app-store", kind: "zustand-store", handle: applicationStore }],
    libraryVersions: { zustand: applicationZustandVersion },
  };
}
```

The existing generated module creates one `createClientAdapterContextAuthority()` instance,
passes that exact source to its single `installDebugTools` call, and owns one registration
lease. An accepted integration-module HMR value fully replaces the registration without
reinstalling Client. A throwing, asynchronous, or invalid later value stays visible as a
development error and cannot replace the last valid context. Vite prune disposes the
registration, clearing its public handles and versions while leaving the Client installation
and authority stable for a later valid module update.

The option is ignored when the plugin is disabled, `inject.runtimeEntry` is `false`, or Vite is
building. The integration module must remain an application-authored development boundary; it
must not also be imported by the business production graph.

## Runtime Review Development Entry

Authenticated entries mount the selected Page only when `authentication.pageClient` supplies an independent Client binding, authorizer, issuer and exact endpoint. Otherwise no Page import or anonymous `/client` connection is generated. The [remote helper](docs/remote-development.md) composes these independent ports with one explicitly entered persistent project token by default; Document approvals remain an optional operator mode. Runtime tickets are never reused as Client authority.

In ordinary authenticated Vite serve, the plugin adds the configured `applicationEntry` to native dependency scanning before its gated dynamic import. Selecting the public Page host with independent Client authority also prebundles its public React peers together and deduplicates React/ReactDOM at the application root. Existing consumer scan/dependency configuration is retained. This avoids late discovery of the business renderer after React has already loaded; application execution still waits for authentication. Custom hosts, local mode and vinext use the [shared React recipe and boundaries](docs/trusted-development-host.md#dependency-scanning-and-shared-react).

Set `reviewPageHostEntry` explicitly to enable a page host. Applications can declare `@dancingai/inspection-page` as a development dependency and select the [independent page host](../../../packages/page/README.md):

```ts
export default defineConfig({
  plugins: [react(), debugToolsPlugin({
    reviewPageHostEntry: "@dancingai/inspection-page/host",
    serverUrl: "wss://inspection.example/runtime",
  })],
  // Linked workspace UI dependencies need one prebuilt React graph.
  optimizeDeps: { include: [
    "react", "react-dom", "react-dom/client", "react/jsx-runtime", "react/jsx-dev-runtime",
    "@dancingai/inspection-page/host",
  ] },
  resolve: { dedupe: ["react", "react-dom"] },
});
```

Alternatively select `/src/review-host.ts` and default-export a `ReviewPageHostMount` from it:

```ts
import type { ReviewPageHostMount } from "@dancingai/vite-plugin";
const mount: ReviewPageHostMount = (bridge, { closeHost }) => {
  const element = document.createElement("button");
  element.textContent = "Close review";
  element.onclick = closeHost;
  document.body.append(element);
  return { element, dispose: () => element.remove() };
};
export default mount;
```

The mount receives the public Client bridge and `ReviewPageHostOptions` (`serverUrl?`, `closeHost`). It returns a Client-owned mount or `undefined` synchronously. Keep the host entry separate from business rendering; it is a development composition module. The plugin resolves installed entries relative to the application's `index.html`, so the application must declare the selected dependency. Relative `./` paths, URLs, queries, fragments and parent traversal are rejected.

After the one Client installation, the generated entry passes raw `location.search` to Client's canonical classifier. `?dancingai=true` persists origin-local activation, `?dancingai=false` disables it, and queryless reloads use the stored preference. Client safely handles unavailable storage. Only classifier acceptance evaluates the selected module; omitted host emits neither import nor classifier code. The same Client opens the host and owns interaction release/reset and mount disposal. Vite forwards the bridge and configured `serverUrl` unchanged. Host HMR validates the replacement callable before closing the prior lease, then opens its replacement on the same Client. Prune closes the current lease. Generation fencing prevents a late initial import from mounting after replacement, prune or terminal cleanup. Import/mount failures remain visible. The page application owns dedicated transport and DOM lifetime; public page UI owns styles/focus. Applications select `@dancingai/inspection-page/host` for the local shell; its explicit “完整检查” action dynamically imports the full Page and consumes the supplied Client bridge and exact endpoint. The plugin preserves the selected public entry without silently substituting another one. The package root remains compatible but statically includes the full named API.

`screenshotProviderEntry` or non-function default export fails visibly in
  development. A later non-callable HMR value or Client-rejected defined `screenshotHost` preserves
  the last accepted provider/host registration and generation.
- The generated entry fails explicitly when `@dancingai/client` cannot be resolved from the installed plugin layout, or an explicitly selected page host cannot be resolved from the application. Current publication readiness and its tracked install topology evidence belong to [module status](.controller/status.md), not this stable usage document.

## Verification

Run the package checks after code or contract changes:

```sh
corepack pnpm --filter @dancingai/vite-plugin typecheck
corepack pnpm --filter @dancingai/vite-plugin build
corepack pnpm exec vitest run ../../packages/vite-plugin/test
node ../../packages/vite-plugin/scripts/check-declarations.mjs
```

For responsibility boundaries, identity/HMR mechanics, private virtual modules, and
cross-module seams, continue with [the module architecture](docs/architecture.md).
For agent read order and change routing, read [the module guide](AGENTS.md).

The focused real-browser consumer is `node packages/vite-plugin/test/page-host-browser.mjs` from the workspace root, after building Vite, Client, Inspection Server, client-transport, page-control, page-ui, inspection-page and the legacy DevTools adapter. It uses installed Chrome (override `PLAYWRIGHT_CHROME_EXECUTABLE`) and disposes its isolated app/cache, browser profile, listeners and binding. It verifies actual workspace packages; it is not an independent distribution claim.

集成者用法与恢复场景见[使用指南](docs/usage.md)；准确 API 以本页所链接的公开声明为准。

## Vinext and shared workspace source

Vinext renders HTML through its SSR/RSC pipeline. Select its browser bootstrap adapter explicitly, and include application and shared source paths relative to the chosen source root:

```ts
import { defineConfig } from "vite";
import vinext from "vinext";
import { debugToolsPlugin } from "@dancingai/vite-plugin";

export default defineConfig({
  plugins: [vinext(), debugToolsPlugin({
    framework: "vinext",
    sourceRoot: "../..",
    include: ["apps/web/app/**/*.tsx", "packages/ui/src/**/*.tsx"],
    reviewPageHostEntry: "@dancingai/inspection-page/host",
  })],
  resolve: { dedupe: ["react", "react-dom"] },
});
```

The application declares the plugin and optional page host as development dependencies. Keep React resolution through package exports: aliasing React to a filesystem directory can bypass the `react-server` condition. For Cloudflare, compose the normal `cloudflare({ viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] } })` plugin alongside `vinext()`. Do not register a second RSC plugin.

`sourceRoot` is source admission, not a Vite filesystem permission or dependency resolution override. Choose the smallest common ancestor, list intended source globs, and configure Vite `server.fs.allow`/application dependencies normally. Package-manager source symlinks are observed at their real path. `node_modules`, framework caches and build outputs remain excluded. Files outside the admitted root are untouched; compiled third-party dependencies are not instrumented. Production sanitization covers admitted JSX/TSX even when development include/exclude rules omit them.

App Router client-boundary descendants and their shared Hooks are observable. SSR copies receive matching use-site props; the RSC server environment receives no browser registrations. Server-only Components have no browser Fiber, Hook state or source identity in Inspection; a client boundary used only by a server component may itself have no instrumented browser use site, while its client-rendered descendants do. DOM/visual evidence can still include the server-rendered page. No server runtime or browser wrapper is installed.

The adapter currently targets vinext 1.4.0 and `@vitejs/plugin-rsc` 0.5.38 browser entry contracts. It shares one virtual Client module across framework browser entries, so application navigation does not reinstall Runtime. Authenticated HTML startup is not supported with this adapter and is rejected explicitly. Pages Router entry recognition is present, but the maintained actual-browser acceptance is App Router. Reverify framework entry contracts when upgrading.

The [maintained fixtures](../../../.tools/inspection-development/examples/frameworks/README.md) own exact versions, runnable commands and actual browser/production evidence. They use public package exports, an independently locked Vite 8/vinext toolchain and the existing Vite 7 line. No longsaas changes or deployment are included.

## 中心服务与页内工具

远程 HTTPS/WSS 开发使用 Node-only `createRemoteDevelopmentHost({configFile, applicationEntry?, framework?, ...toolOptions}).plugins`。默认以 `DANCINGAI_TOKEN`（否则私有配置 `clientCredential`）作为同一个项目令牌，分别签发 Runtime/Client 短期票据。用户在页面输入一次后保存在该网站 localStorage，刷新和新标签自动复用，无需终端逐 Document 批准；`accessMode: "document-approval"` 可显式保留旧批准流程。Node 配置令牌不会注入浏览器源码，只有用户实际输入的值进入浏览器存储。完整边界见 [remote development](docs/remote-development.md)。不创建项目或授予本机文件保存权限。

## Design-only publication

`@dancingai/vite-plugin/design-context` is an independent entry. It does not install Client or Page:

```ts
import {designContextPlugin} from '@dancingai/vite-plugin/design-context';
plugins: [designContextPlugin({publication, fileName: 'inspection-design.json', sourceMapReference: true})]
```

`publication` is the native `{manifest, bindings?}` value or a supplier returning it. Canonical validation rejects invalid data before a build; development GET/HEAD serves validated JSON without cache. Vite emits the JSON asset and `<link rel="inspection-design">`. A supplier is evaluated per development request and once for a build; file watching/HMR of separate authoring inputs belongs to the embedding configuration. `fileName` is a relative JSON output path. The Vite `base` determines the discovery/publication URL. With relative `base`, each map reference is relative to that map file; readers resolve the reference against the map URL.

`sourceMapReference` attaches the native `x_inspection_design` URL reference to generated v3 maps when maps are enabled. It does not enable maps or require source text. Explicit DOM markers and host-selected document metadata are the supported path without maps; this plugin does not invent React compile-address mappings. Compose the ordinary `debugToolsPlugin` to retain its production stripping guarantees. Relative resources in this emitted publication resolve from its final JSON URL; inline Page input can supply the same location explicitly.

See [model](../docs/design-context.md), [engineering consumer](../../../.tools/inspection-development/examples/design-context/README.md) and the separate [Node writer](../design-context/README.md) for portable authoring and non-Vite file publication.

### Mounted authenticated development

Trusted development configuration derives one canonical `basePath` from the Runtime and Client role URLs. The Node ticket issuer posts to the projected connection-ticket route, while generated browser code receives only public binding and endpoint data. The private credential, ticket, Document approval, and Client/Runtime role authority remain separate. Saved Issue handoff links use the same mount and preserve the original encoded scope.
