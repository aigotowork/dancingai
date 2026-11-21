# Common Inspection / Feedback application

`@dancingai/hosted-api` is the common hosted API composition. One Node24 process mounts the public authenticated Inspection binding and the public Feedback SQLite service on one listener. The product supplies TLS, private configuration, storage directories and a compatible native SQLite build. It does not require a client CLI or a shared filesystem.

```js
import {createHostedApi} from '@dancingai/hosted-api';
import {createSqliteRepositories, createFilesystemBlobStore} from '@dancingai/inspection-server';

const server = await createHostedApi({
  host: '0.0.0.0', port: 8822, publicOrigin: 'https://server.example:8822',
  inspection: {
    mode: 'hosted', profile: 'durable-v1',
    foundation: {
      repositories: createSqliteRepositories({filename: '/data/inspection.sqlite'}),
      operatorSecret, // acquired privately by the product
      operations: {blobStore: createFilesystemBlobStore({directory: '/data/images'})},
    },
  },
  projects: [{projectId, database: '/data/feedback/project/feedback.sqlite',
    workspaceRoot: '/data/feedback/project/workspace'}],
});
// On shutdown: await server.close(). A closed instance is terminal.
```

Inspection schema migration/project provisioning precede startup. Feedback initializes an empty new database in its own recognized format; other existing formats are refused. Each explicit project maps to a distinct database. Its target workspace must already exist and be empty; its database must be outside that workspace. No developer source is mounted or inferred. Store new annotations against a Resource target, which is either supplied bytes or an explicit external URI Resource. URI content is never fetched. No material/source-file read route exists.

The original Inspection foundation is the sole credential authority and sole Inspection repository writer. The host borrows `authenticate` and `auth.check`; it never opens another repository to check credentials. Existing `history:read` permits Feedback reading and original resource bytes; `issue:write` permits create/reply/import. These are explicit host permission mappings, not a merger of domain workflows. A bearer must belong to the exact URL project; operator secrets and runtime/client tickets are not accepted by these new endpoints. Expiry, revocation and disabled-project checks apply to each request and before returning content. Creation additionally uses native `creationWithAdmission` at original write boundaries. An in-flight import may finish after revocation; post-check then returns unknown, never false rollback.

Public Host must exactly match `publicOrigin`; the TLS proxy preserves Host and Origin. New browser routes accept same-origin requests only, with no permissive CORS. Native clients may omit Origin. Existing Inspection HTTP/WS routes retain their original admission. A loopback-only test listener can omit `publicOrigin`; external listeners require HTTPS configuration. Product health probes behind the proxy must send the configured Host.

## Portable one-space composition

Set `HostedApiOptions.portable` explicitly to mount the same public Feedback/Context API used by local Browser/Page clients:

```js
portable: {
  server: {id: 'central', name: 'Central'},
  projectId, // must already appear in projects above
  space: {id: 'development', name: 'Development', directory: 'annotations',
    contextDirectory: 'contexts', existingRecords: {access: 'read-write'}},
  allowedOrigins: [extensionOrigin, subjectOrigin],
}
```

Select exact HTTPS publicOrigin, or the existing loopback HTTP profile. The thin `createHostedApi` listener delegates provider acquisition to `src/composition.mjs`; an explicit portable mapping calls the same public `createInspectionServiceBinding` used by embedded hosts, borrowing the already-open Feedback owner and Inspection service. No second repository/listener/store opens. Discovery v3 advertises the canonical single space/project mapping, Context read URLs preserve the full endpoint, and ordinary clients supply no paths. Existing central options keep the root mount; `basePath` explicitly selects a custom mount. `HostedApi.endpoint` is the complete canonical address, while `url` retains the origin. With a portable mapping the old shell entry redirects308 to the mounted `ui/`, which receives the same finite v3 bootstrap as embedded hosts. Existing native annotations are readable only with explicit existingRecords admission. Old saved readers and their data remain available.

Both portable handlers independently enforce native credential/project/permission and exact project Origin admission. Their CORS preflights admit only named headers/methods; ticket POST/OPTIONS separately uses the configured allowedOrigins. Native credentials and one-use ticket authentication remain authoritative. Portable admission closes and drains before either borrowed provider closes, including authentication still in flight. The listener applies inspection.limits for connection/concurrency/timeouts and the original ticket handler applies its own payload/deadline limits.

## Embedded service binding

For an existing Node HTTP server, use the listener-free `createInspectionServiceBinding` exported by the hosted binding. The host supplies its actual public origin and delegates the complete `req.url` before body parsing:

```js
import {createInspectionServiceBinding} from '@dancingai/hosted-api/binding';
const service = await createInspectionServiceBinding({
  mount: {publicOrigin: 'https://review.example', basePath: '/team/tools/inspect/'},
  server: {id: 'team-review', name: 'Team review'},
  feedback: {kind: 'borrowed', owner: feedbackOwner,
    space: {id: 'review', name: 'Review', directory: 'annotations', contextDirectory: 'contexts'}},
  access: hostAccessAdapter,
  workbench: {kind: 'bundled'},
});
// before the host consumes the body:
if (await service.handleRequest(req, res)) return;
// during host shutdown:
await service.close();
```

The factory does not listen, install process signal handlers, or close the host server. It owns only explicitly owned Feedback/Inspection resources and drains borrowed bindings before release. The default Workbench is the prepared `@dancingai/workbench/assets` package; `workbench:false` is the explicit Feedback/Context-only profile. `service.json`, locator hints and the inert `inspection-service-bootstrap` all use `feedback-service/v3` and the same canonical mount prefix. Host authentication is checked at each Feedback/Context/native operation boundary; a session grant is not a native ticket or Runtime credential.

The common binding requires `ServiceGrant.observation:{population:'owner',generation}` before portable current observation. Supply it only from the host's existing permission to disclose the **complete real owner source**, including diagnostics/coverage/receipts, cursor positions, counts and source errors. `read:true` and `observeCurrent:true` alone leave observation disabled. A per-space filtered view over a larger unauthorized owner is refused; use a genuinely dedicated authorized owner or keep observation unavailable. Permission withdrawal and generation changes withhold late results; the domain prefix is a query predicate and remains unrelated to source authorization. The public descriptor advertises implementation support only; authenticated per-space discovery states actual availability.

When native Inspection is configured, saved Feedback RPC/resources and Inspection record/image readers retain their original project credential policy under the same prefix. Their shell uses that exact endpoint and prefixed reader assets; browser credential storage is namespaced by endpoint and project. A host session or portable public/token actor does not authorize these native readers. New native Project `observeCurrent` is explicitly refused without a complete observation mapping; the mapped portable entry is the supported watch surface.

A concrete existing-listener recipe is [the product's embedded recipe](../../../products/inspection-central/recipes/embedded.mjs), which uses only public packages, an explicitly selected dedicated files/SQLite workspace, an explicitly public full-population policy, real root locator/page metadata, and the bundled Workbench. The recipe owns its listener/signals; the binding does not. The session and borrowed-owner scenario is [`test/binding.test.mjs`](test/binding.test.mjs). These authored recipes/cases have not been executed by this implementation owner; the case's small explicit asset map checks HTTP/bootstrap composition, not packaged UI acceptance.

### Explicit service HTTP access

`portable.access` optionally selects `{mode:'public',actor:{id,displayName?}}` or `{mode:'token',actor:{id,displayName?},token}`. Omission preserves native project credential admission. The actor ID must be a distinct stable `service:<letters-digits-underscore-hyphen>` identity. The host supplies that actor through the existing Feedback actor/Context authorize hooks; no native credential is created, forged or substituted. The shared token is a bounded printable bearer supplied privately by the product, compared without timing-dependent content equality, and never returned in discovery or logs.

Public mode accepts no Authorization header. Token mode requires exactly one matching Bearer header; a native project credential is not a fallback. Both modes recheck the original project's active status and its current Origin allowlist through the existing public service on every request, in addition to the configured portable Origin list. No-Origin tooling uses the same explicit deployment policy. All service users share the configured actor and mapped space, including request-journal ownership; distinct user accounts require native mode. Existing record/directory admission, attachments, Context bytes, write receipts and unknown recovery stay with their providers.

Discovery adds top-level `access:{mode:'public'|'token'}` while retaining native `inspection.mode:'authenticated'`, durable-v1 and exact space/project mapping. This separates HTTP service access from native Runtime permission. `/api/v1/connection-tickets`, `/client`, `/runtime`, `/api/feedback/`, `/api/records/` and existing saved-record readers keep their native admission. Public/service-token success grants no native ticket or Runtime session, and does not prove an inspected Document. Subjects still use their trusted Node broker and original Document approval. A Browser configured only for service access can compose/read/write Feedback and Context; native Runtime entry reports its separately required project grant.

Focused disposable coverage: `node --test test/access.test.mjs` after bundling the public portable source and supplying the product-compatible native addon. Product deployment selection and the focused final-image check are documented in [central usage](../../../products/inspection-central/README.md#可选公开-feedback--context).

`npm run build` uses the root API's public `feedback/bindings-build-source` and `feedback/bindings-build-inputs` exports to compile a focused `dist/portable.mjs` with esbuild. Products stage that exact source closure under build-inputs; external runtime imports are exactly the `externalPackages` declared in that finite input manifest (canonical Feedback/Context Providers, contract/schema and oRPC/Zod packages). No root API CLI/capture graph, private runtime import or copied implementation is selected. The public `./configuration` entry exposes these finite API adapter/validation helpers for stopped-product configuration; the listener-free composition is `./binding`, maintained with its native declarations in this package; the API's native declarations remain authoritative. Build before testing portable mode.

The product's configure-portable command validates the mapping and native project Origins. Origin administration remains the existing product/native operation; the composition adds no repository bypass or automatic migration.

## HTTP and SDK

[Executable Zod/oRPC contracts](src/contract.ts) own Feedback wire envelopes and reuse native Feedback schemas. [OpenAPI](protocol/openapi.json), [JSON schemas](protocol/feedback-schema.json) and browser runtime validators project those same executable schemas. [SDK declarations](src/client.d.ts) derive operation inputs and results from the contract. Existing Inspection HTTP/RPC remains Protocol-owned.

`POST /api/feedback/v1/projects/{projectId}/rpc` requires `Authorization: Bearer …` and JSON `{operation, requestId, input}`:

| Operation | Input | Result |
| --- | --- | --- |
| `create` | Explicit logical `address`, native Annotation draft with Resource target or URI-only Resource draft | Original native write result |
| `reply` | Explicit logical `address`, original `to`, `content`, optional native author fields/outputs | Original native Response result; status unchanged |
| `importResource` | `name`, `mediaType`, canonical `base64`, optional description/source | Original Resource result including independent byte/record steps |
| `read` | `address` | Native record observation/coverage |
| `discussion` | `address`, optional `limit` (1–100) | Native record and reply observations |
| `resources` | Owner `address` | Native resource slots, including missing references |

Logical keys use alphanumeric/underscore/hyphen first segments and slash-separated alphanumeric/dot/underscore/hyphen descendants; dot/traversal segments are refused. Keys identify records only inside the exact configured project/store. Request IDs are bounded correlation identifiers, **not idempotency keys**. Explicit write addresses remain usable for independent observation after a lost response, but that observation does not prove the original attempt result.

`GET /api/feedback/v1/projects/{projectId}/resource?owner=…&address=…` checks the current owner relationship, then returns verified original bytes (8 MiB maximum). External URIs are not followed. Responses use no-store, nosniff and attachment disposition; the reader previews safe raster types using authenticated fetched blobs. Legacy JSON request limit is 12 MiB; response limit 16 MiB. The listener applies the native authenticated binding limits (default 100 pending handlers/100 connections, 10-second request timeout); the native ticket handler bounds its own request payload independently of portable Feedback/Context payload limits.

```js
import {createFeedbackClient} from '@dancingai/hosted-api/client';
const client = createFeedbackClient({origin: serverOrigin, projectId, bearer: () => credential});
const input = {address: 'annotations/chosen-id', draft: {
  content: 'Clarify this label', metadata: {schema: 'feedback-annotation', status: 'open',
    target: {kind: 'resource', ref: 'targets/original-page'}},
}};
const response = await client.call('create', input, crypto.randomUUID());
// First create targets/original-page as a Resource with location:{uri:originalPageUrl}.
// returned.result is the untouched domain result: inspect ok/effect/steps.
// unknown retains originalRequest: do not repeat this write automatically.
const link = client.recordUrl(input.address);
```

The SDK dispatches once and never retries. It validates correlation and native result envelopes, bounds reads, refuses redirects and preserves the original request. Lost/invalid responses and post-write authorization withdrawal return unknown. Native failures keep their original effects and steps. No custom durable attempt ledger or automatic compensation is introduced.

## Saved-record handoff

The chosen policy is **separately authenticated reading**, not anonymous sharing or global link tokens. Existing Feedback fixed-share contracts are not reinterpreted as remote authorization.

`savedRecordUrl` constructs credential-free addresses:

- Feedback: `/records/feedback/{projectId}/{address}`.
- Inspection: `/records/inspection/{projectId}/{reviewSessionId}/{runtimeSessionId}/{issueId}`.

Encode each original identifier with `encodeURIComponent`. These links serve a public generic shell containing no record data. The reader asks for a project credential, persists explicitly entered tokens in localStorage under `dancingai:token:${location.origin}:${projectId}`, clears the password input, renders content with `textContent`, and fetches images using the same authorization header. Reload and new tabs automatically read with the saved token. Change token shows a replacement input; Retry retains valid tokens during outages; invalid/expired/forbidden credentials remove only the matching stored value. Clear removes the project key, visible content and blob URLs; pagehide clears only in-memory content. Cross-tab storage changes clear or reload the view. Credentials never enter cookies, URLs, logs or copied text. This deliberately follows the user-selected persistent-token mode and supersedes the earlier memory-only policy. Reading already-displayed content is not remotely retractable; subsequent requests honor credential revocation.

Copy includes readable original text, domain identity, resource references and the Server link. It is an inert handoff requiring separate recipient authentication. Unsaved page copy remains independent. The saved reader does not convert Inspection resolution to Feedback handling.

Inspection JSON reading uses `GET /api/records/inspection/{same four IDs}` and native `issues.traceHistory`; `?referenceId=…` reads an original screenshot using the existing authenticated asset service. Original reference-image metadata without a hosted byte service remains explicitly unavailable; the host does not invent a private storage reader. Feedback imported image bytes and hosted Inspection screenshots are supported.

## Operational logging

`createHostedApi` logs JSON lines by default: info to stdout, warnings/errors to stderr. Each line has `timestamp`, `component`, `pid`, `level` and `event`. `HostedApiOptions.logger` accepts a synchronous callback receiving the declared structured event; a failing sink cannot affect requests or cleanup. Products may import `createJsonLogger` and `safeErrorContext` from the dependency-free `@dancingai/hosted-api/logging` entry and pass one logger through startup and the host.

| Event | Diagnostic context |
| --- | --- |
| `host.startup`, `host.ready`, `host.startup_failed` | Configuration/provider/listener stage, ready port/project count/portable selection, duration and safe error context |
| `http.request`, `http.error` | Generated `requestId`, finite route category, method, HTTP status, duration; dispatch failures retain safe error context |
| `ws.upgrade`, `ws.closed`, `ws.error` | Generated connection request ID, runtime/client category, delegation outcome, transport duration/errors |
| `host.stopping`, `host.closed`, `host.shutdown_failed`, `listener.error` | Stop reason, pending requests/socket count, duration and failing stage/code |

Every HTTP response includes its generated `X-Request-Id`; caller-supplied IDs are ignored. One safe context belongs to each original request: saved-reader dispatch errors, HTTP completion and the response share that ID. These transport IDs do not change domain request/issuance IDs or authorize retries. HTTP completion is observed at response finish/close, including delegated handlers. An interrupted response logs `outcome: "aborted"` with diagnostic status499. Successful health probes are omitted; failed health responses remain visible. Expected HTTP4xx responses are warnings; HTTP5xx and unexpected dispatch failures are errors. A completed HTTP transport does not establish a domain write result.

WS delegation means the native binding consumed the upgrade route. Socket closure reports the observed transport lifetime. The public binding does not expose handshake status, authentication outcome or WebSocket close frames; these logs do not claim those facts. Frames, tickets and messages are never inspected for logging.

Logs contain no request/response bodies, bearer/cookie/Origin headers, caller IDs, raw paths/query strings, record/project identities or private configuration. Error diagnostics retain an allowlisted category/code plus at most six known module-relative `file:line:column` or `node:` source locations. Raw messages, absolute filesystem roots, unknown source locations and error causes are omitted. Domain services keep their own diagnostics and authority. Docker rotation remains product-owned; no logging service or tracing dependency is required.

Focused coverage: `node --test test/logging.test.mjs` in a prepared Node24 public dependency graph, using fresh temporary stores. Product startup/signal checks live in `products/inspection-central/test/logging.test.mjs`; actual final-image adoption remains controller-owned.

## Build, tests and deployment boundary

This package ships native `.mjs`, declarations and generated browser validators; no runtime compiler, CLI, worker or private source import is needed. Run `npm run generate` / `npm run check:generated` from this directory using the existing parent API codegen dependencies. These commands select only this surface. Fresh public Feedback source builds are required: stale dist may omit `creationWithAdmission`.

Product source selection: Feedback core (including current-schema/scripts), clients, storage, application (including query assets/copy script), xschema (including xmd/schema/templates/definitions), and local-trace, plus the existing Inspection graph. Build local-trace/core/xschema, clients/storage, then Feedback. Capture is not required by the current clean runtime/declaration graph. Preserve package-specific dependency versions. [Product packaging](../../../products/inspection-central/README.md) owns Linux native pin/build and validation. Node24 with better-sqlite3 12.4.1 passed local macOS lifecycle tests but exhibited a separate Linux lifecycle abort in controller testing; local success does not establish Linux support.

`node --test test/*.test.mjs` exercises actual public services, SQLite, HTTP and the SDK using only disposable data. Optional `HOSTED_PLAYWRIGHT_MODULE` selects the installed Playwright module, `HOSTED_CHROME` its browser executable, and `HOSTED_BROWSER_EVIDENCE` a new output directory. The browser checkpoint tests authenticated discussion/image rendering, literal hostile text, clipboard text/link, explicit token persistence, reload/new-tab automatic reads, wrong-token replacement, outage retention and clearing. Evidence retains semantic layout, relevant nonsecret state and a screenshot of the same checkpoint.

Close stops admission, drains accepted host calls, closes the original Inspection binding and Feedback owners, and waits for the listener. Backup is product-owned: stop the complete host, then copy each Feedback database and sidecars plus the paired Inspection DB/private images. No second Feedback writer or online backup facade is introduced. Remote TLS, Page broker adoption, deployment/restart and final browser acceptance belong to the controller.

## Common Workbench application

Local startup and deployment call the same thin createHostedApi listener and common binding with the same current Workbench build. Add workbench:{directory:absoluteBuiltDirectory} to the explicit inspection/projects/portable options. Local publicOrigin is exact loopback HTTP; deployment uses exact external HTTPS. Loopback HTTP must match the actual bound port on a loopback listener. Omission resolves the actual loopback origin before portable bindings open admission. No default store/project is inferred.

Storage, HTTP access and Origin policy are explicit in both environments. Neither service HTTP token nor loopback address grants native tickets/operator permission. The page Origin must be provisioned on the native project and portable.allowedOrigins; publicOrigin itself grants no provider admission.

The public API asset reader captures immutable bytes from an absolute trusted built directory with index.html, rejects symlinks/non-regular entries and limits the build to 64 MiB/2048 files. With an explicit portable mapping, the mount root redirects to `ui/`, where index.html receives the finite bootstrap and relative chunks retain the mount. Native-only legacy configurations retain their original exact asset entry. GET/HEAD serve exact acquired paths. API, saved-record, native WS, health and devtools paths cannot be replaced by assets. Unknown API/assets remain 404. Top-level document navigation may open the shell; asset fetches retain exact Host/Origin policy. No listener/store/domain implementation is duplicated.

Browser consumers use one current @dancingai/api/feedback v2 contract, @dancingai/api/context and independently authenticated native client transport. Discovery includes real handling capability and the original space/project mapping. There is no old-client feature negotiation, extra native-project coexistence list or v1 local-only parser. Active consumers must build against this contract; fixed-client compatibility is outside the user-selected scope.

Focused test/workbench.test.mjs uses clearly synthetic static bytes with disposable real SQLite providers for loopback and HTTPS-proxy-address dispatch, same-origin Feedback/Context and native tickets. Real UI rendering, verified public TLS, packaging and production adoption require the Workbench/product evidence.
