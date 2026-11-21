---
scope: vite-trusted-development-host
status: implemented
owner: vite-plugin
related: [../src/trusted-host/contracts.ts, "../../client/docs/authenticated-bootstrap.md", "../../protocol/docs/saas-contracts.md", ../.controller/reports/server-saas.trusted-host-001.md]
last_updated: 2026-09-14
---

# Trusted development host

## Boundary and dependency model

The optional `authentication` configuration selects hosted `durable-v1` with immutable project/review/exact development origin. Omitted authentication preserves local integration. Accepted Protocol guards are a hard edge; the [Client public seam](../../client/docs/authenticated-bootstrap.md) is the accepted Forward Contract. Real Server HTTP and installed-browser acceptance remain separate gates. This adapter does not implement login, provisioning or a Server HTTP adapter.

| Owner | Contract / responsibility |
| --- | --- |
| `trusted-host/contracts.ts` | Public Node options and the two mandatory trusted host ports. |
| `trusted-host/options.ts` | Snapshot/validate durable binding, exact origin, application entry and bounds. |
| `trusted-host/broker.ts` | Real Vite Connect middleware; HTTP checks, cancellation, bounded work, fresh result validation and replay rejection. |
| `trusted-host/generated-source.ts` | Browser acquisition and bounded readiness source; contains only public binding and selectors. |
| `lifecycle/vite-plugin.ts` | Serve-only broker composition, disposal, application entry and HTML gate. |
| `client-entry/generated-source.ts` | Single Client generation; install, await ready, dynamic providers/application, ordered HMR/prune cleanup. |

Dependencies point from Vite coordinator to host policy/middleware and Client source generation. Public Protocol guards own ticket shape/binding; Client owns preconstruction validation and explicit reconnect. Node callbacks remain outside all generated code.

## Trust and operational assumptions

`authorizeDocument({request, documentId, binding, signal})` MUST independently authenticate the development user and authorize the selected Document for that exact binding on every acquisition and again before delivery. A concrete embedding typically verifies a host-issued HttpOnly session plus an independently enrolled Document ID, or awaits a trusted local user's approval. The browser creates a random ID in memory per generated entry generation; this is a selector, never a secret or grant. A callback that returns true for every same-origin request, checks only shape, or automatically enrolls caller IDs is invalid. There is deliberately no default authorizer. The embedding owns enrollment, expiry, revocation and session protection; the plugin owns the enforcement call and safe refusal. A new page or entry replacement requires its own selection. Same-origin hostile JavaScript, compromised Vite plugins, extensions with page authority, the trusted host process and compromised local OS are outside this boundary.

`issueTicket({binding, signal})` is a trusted Node port returning the unwrapped `server.issue_connection_ticket` result. The embedding may call its authenticated service directly, or the accepted HTTP route with bearer authentication over production HTTPS or explicitly selected private HTTP development and correlated Protocol envelope validation. It must bound upstream response bytes/work and honor cancellation; never log/serialize credentials or cache/retry tickets. This package validates complete binding/timestamps, copies the result, rejects locally seen ticket digests, and sends only a fresh short-lived result. Server still owns one-use redemption and revocation. Neither callback may derive authority from browser input. A real Server HTTP adapter is pending and not claimed by contract-peer tests.

The developer controls Vite config and the application source. Use an exact development origin with a non-default fixed port. The repository's direct private-network workflow uses the independent `createDevelopmentLanHost` local-session adapter, without this authenticated broker chain. This remote helper retains HTTPS or loopback HTTP (`localhost`, `127.0.0.1`, `[::1]`). Configure Vite `strictPort: true`, `cors: false`; an authenticated reverse proxy must preserve Host/Origin and install its session verifier inside the trusted port. Do not expose ordinary Vite endpoints as an Internet authentication boundary. Upstream runtime URL is explicit, uses `/runtime`, and contains no credentials/query/fragment. The plugin rejects redirects and cross-origin broker delivery; it never emits long-lived credentials to source, URLs, storage or errors.

## Browser and renderer lifecycle

Authenticated entries omit the page host unless Node explicitly supplies independent `authentication.pageClient` binding, issuer, authorizer and `/client` URL. With that contract, `reviewPageHostEntry` receives its own authentication supplier and existing persistent `dancingai` activation. Runtime readiness grants no `/client` authority. The [remote development helper](remote-development.md) composes these ports with private credentials and explicit local approval. The [Inspection Page](../../../../packages/page/README.md#authenticated-remote-page-tools) documents authenticated page composition, and the [Workbench](../../../../workbench/README.md) owns the management workspace.

Authenticated ordinary Vite mode requires `applicationEntry`, a Vite-root-relative application module, and an HTML shell with no authored script tags. For `framework: "vinext"`, omit `applicationEntry`: the actual generated framework browser entry is dynamically evaluated after authenticated Runtime readiness, preserving the outer RSC preamble and avoiding an independent renderer dependency. This explicit supported setup lets the generated entry own the asynchronous module dependency edge; separate module script tags would race top-level await. Vite framework preambles remain Vite-owned. The HTML gate runs before Vite transforms; ordinary local HTML remains unchanged. Providers that may import React renderers are dynamically evaluated only after readiness. Applications and other plugins must not inject independent renderer scripts while authentication is enabled.

### Dependency scanning and shared React

Ordinary authenticated Vite serve adds the validated `applicationEntry` to `optimizeDeps.entries` in the plugin's config hook. The script-free HTML cannot otherwise reveal that application graph to the initial dependency scan. Existing explicit scan patterns remain; when entries were inferred, the plugin retains the HTML or file-based build inputs as well. This prepares dependency modules on Node without evaluating the application or invoking either trusted port. The browser still imports the application only after authenticated Runtime readiness.

When the selected host is the public `@dancingai/inspection-page/host` (or compatible package root) and independent `authentication.pageClient` is configured, the plugin also includes that entry plus `react`, `react-dom`, `react-dom/client`, `react/jsx-runtime` and `react/jsx-dev-runtime` in native optimization, and adds `react`/`react-dom` to `resolve.dedupe`. The application supplies compatible React/ReactDOM peers. Prebundling these together avoids discovering a new renderer dependency only after authentication while earlier React modules are already loaded. Dedupe selects one installed root peer; it cannot by itself keep late optimizer generations aligned. Neither mechanism substitutes for compatible package versions or changes the Page's dynamic enhancement boundary.

Existing includes, excludes, aliases, dedupe entries and optimizer settings are preserved by Vite's native config merge. Explicit `noDiscovery`, optimizer disablement, exclusions of these peers or environment-specific overrides retain their own effects; an embedding choosing them must provide a complete compatible dependency graph. Use explicit `optimizeDeps.entries` for build inputs resolved through custom aliases or virtual IDs. Custom page-host wrappers and screenshot providers remain application-owned dependency selections. This preparation applies to authenticated ordinary Vite serve; local mode and vinext keep their existing framework/consumer configuration, while preview, disabled integration and builds receive no such additions.

For a custom host that uses the public React Page, use the ordinary Vite recipe below. Authenticated Vite supplies the application scan entry automatically; local HTML supplies its normal entry. For vinext place the include list under `environments.client.optimizeDeps`, keep React dedupe at `resolve`, and let the framework select its own browser entry. Do not set a Vite `applicationEntry` for vinext.

```ts
optimizeDeps: { include: [
  'react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', 'react/jsx-dev-runtime',
  '@dancingai/inspection-page/host',
  // Add the selected provider when the host config uses it:
  '@dancingai/inspection-page/screenshot-provider',
] },
resolve: { dedupe: ['react', 'react-dom'] },
```

Resolve React through package exports rather than filesystem aliases, so framework `react-server` conditions remain effective. After changing installed public outputs, restart Vite with its standard `--force` cache invalidation. An optimizer reload creates a new Document requiring its own admission; it never inherits the previous Document's approval.

Each browser acquisition POSTs an empty JSON object with `X-DancingAI-Document` to the fixed same-origin broker path. Exact Origin/Host, JSON content type, no query, no caller binding and bounded body are required before either port runs. Same-origin Fetch Metadata is checked when present; only explicitly selected private HTTP LAN permits its absence, matching ordinary browser behavior. Other modes retain mandatory metadata checks. Cookies can carry HttpOnly embedding sessions; cross-origin CORS is not granted. The authorizer is rechecked after ticket acquisition. Output is no-store, nosniff JSON. All errors use fixed messages, never callback details.

A broker operation has a total deadline, at most one live operation per Document and a fixed global concurrency cap. Supersession, disconnect and Vite shutdown abort work and suppress publication. Noncooperative callbacks keep their capacity reservation until settled, so ignored cancellation cannot create unlimited orphan work. Ticket digests are retained only through their bounded redemption window; full capacity refuses work. No raw ticket cache exists.

Client `reconnect()` obtains a fresh ticket through the same callback; no browser retry or mutation replay is introduced. Generated entry disposal aborts acquisition and calls the exact Client instance before host registration cleanup. HMR replacement/prune, pagehide, timeout and shutdown are terminal for that entry generation; late readiness/import resolution cannot mount hosts or start the application. Dynamic module evaluation itself cannot be revoked once begun, so the gate is checked immediately before import and downstream renderer teardown remains application/framework ownership.

The generated authenticated application entry supplies Client's `applicationReady`
signal after its existing bounded dynamic import completes. Client still installs
the React producer before that import and accepts earlier real commits, but its
independent ten-second identity deadline excludes application compilation/loading.
Import rejection and the host's existing startup deadline dispose the installation;
neither deadline is extended and no failed identity is revived.

## Delivery checklist

1. Publish this model and public skeleton.
2. Implement bounded broker and generation lifecycle inside the Vite lease.
3. Verify real local middleware with adversarial peers, generated consumer ordering/cancellation and production build/maps; run package gates once after edits.
4. Return a Client Request Response, exact build/source provenance and remaining host-embedding/Server/browser gates to mego. Root lockfile coordination belongs to mego.

## Supported setup

The embedding supplies the two Node ports; the sample names below are application-owned functions, not additional DancingAI exports. `sessions.authorizeSelectedDocument` must verify a real authenticated HttpOnly session, its independently approved Document ID, the exact project/review/origin, expiry and revocation. `tickets.issueRuntimeTicket` must call a trusted service or the authenticated HTTPS Protocol route, unwrap the validated correlated result, honor the signal and bound upstream bytes. The plugin never implements either authority by accepting a browser selector.

```ts
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { debugToolsPlugin, type TrustedDevelopmentHostOptions } from "@dancingai/vite-plugin";
import { sessions, tickets } from "./development-host/node-ports";

const authentication: TrustedDevelopmentHostOptions = {
  binding: {
    role: "runtime",
    profile: "durable-v1",
    projectId: "authorized-project",
    reviewSessionId: "selected-review",
    origin: "http://127.0.0.1:43921",
  },
  applicationEntry: "/src/main.tsx",
  authorizeDocument: ({ request, documentId, binding, signal }) =>
    sessions.authorizeSelectedDocument({ request, documentId, binding, signal }),
  issueTicket: ({ binding, signal }) => tickets.issueRuntimeTicket({ binding, signal }),
};

export default defineConfig({
  server: { host: "127.0.0.1", port: 43921, strictPort: true, cors: false },
  plugins: [react(), debugToolsPlugin({ serverUrl: "wss://debug.example/runtime", authentication })],
});
```

`index.html` contains the normal business DOM shell (for example `<div id="root"></div>`) and no authored `<script>` tags. Move its former script path into `applicationEntry`. Development injection awaits authenticated readiness before that import; production injects only the ordinary application script so the same shell still builds. Other Vite plugins must not inject an independent application/React renderer script during authenticated development. Do not disable the plugin while retaining this script-free development setup; to return to ordinary local integration, omit authentication and restore the application script.

Defaults are a 10,000 ms broker/acquisition deadline and eight concurrent operations; supported configuration ranges are 50–15,000 ms and 1–32 operations. The complete generated-entry startup (Client readiness and subsequent dynamic imports) has a total deadline of twice the acquisition deadline. A refused or timed-out startup rejects module evaluation with `DancingAI authenticated startup unavailable`, visible through the development module error surface. Explicit reload/new selection is the recovery after a terminal generated-entry failure; Client's public explicit reconnect remains available to an owning Client consumer before entry disposal. No implicit local fallback, retry or ticket persistence occurs.

The broker accepts at most 64 body bytes, exactly `{}`, at most 256 unexpired ticket digests including capacity reserved for active requests, and a generated browser response is capped at 8 KiB. Low-level hosts default to exact clock agreement. Explicit `maxClockSkewMs` (0–1,000) permits bounded prior issuance relative to acquisition; the [remote helper](remote-development.md) selects 1,000 ms and waits out a small future issue time on Node before delivery. Protocol/browser current-ticket validation and hard expiry remain unchanged. Callback code, host session values and bearer secrets must never be placed in application source or Vite `define`/environment exposure. Generated code contains only the public durable binding, same-origin route and in-memory Document selector. The trusted embedding must provide an independent enrollment/approval UI or local selection mechanism; this package does not claim that a reusable browser nonce proves a physical browser tab identity.
