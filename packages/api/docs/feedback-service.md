# Feedback service API

Agent caller recipe: [用 curl 读取、处理和回复 Feedback](agents/feedback-workflow.md). Covers conversations, individual Annotations, attachment/Context reads, replies with output resources, handling/review and original-request recovery; suitable as a future llms.txt task link.

`@dancingai/api/feedback` exports `discoverFeedbackService`, `openFeedbackClient` and the native types in `src/feedback-service/contract.ts`. `protocol/feedback-service.json` and `protocol/feedback-service-schema.json` derive from executable `src/feedback-service/schema.ts` (`node packages/api/scripts/generate-feedback-service.mjs [--check]`). The old `/local-feedback` API remains independent.

Discovery uses POST with an empty JSON object so Chrome supplies its actual extension Origin; authenticated tooling GET remains accepted under the same actor policy. The SDK never fabricates Origin or treats an absent Origin as actor authority.

A client fixes an exact HTTPS or loopback HTTP endpoint (origin plus mount) and durable server ID. The legacy `origin` option selects the root mount; use `endpoint` for any prefix. Discovery supplies the authenticated actor and admitted spaces; no storage configuration is returned. Reacquire discovery/authentication after reconnect. The server ID must persist across restarts and must change when the configured authority/store changes. Never transfer an unknown request to another server or space.

```ts
const discovery = await discoverFeedbackService({origin, headers: {authorization}});
const client = await openFeedbackClient({origin, serverId: discovery.server.id, headers: {authorization}});
const result = await client.createFeedback({spaceId, requestId: crypto.randomUUID(),
  body: 'The selected button is unclear [#2]',
  contextRefs: [{markerId: 2, reference: retained.reference}], attachments: []});
// Persist the exact request before dispatch. A lost reply is recovered only by:
const recovery = await client.lookupRequest({spaceId, requestId});
```

`FeedbackContextLink` preserves the editor marker and native `ContextReference` without renumbering or altering its summary. The server reads and compares the saved summary, or invokes a configured actor-scoped validator for an independent Context store. Discovery's optional `inspection.contextPath` means the fixed `/api/v1/context` base used by `@dancingai/api/context`; `clientPath` identifies the separately admitted Inspection client. A missing capability does not grant access.

Discovery has one current `feedback-service/v3` contract, including the selected endpoint and profile. Inspection is absent when not mounted, or explicitly declares local or authenticated mode. Authenticated services accept exact HTTPS or loopback HTTP and publish the original durable-v1 profile, client/runtime/ticket/Context paths and exact spaceId/projectId mappings. Select the mapping for the admitted space; a Feedback space ID is not an Inspection project ID. Current clients use the same contract without feature negotiation or legacy local-only parsing.

Optional top-level `access:{mode:'session'|'public'|'token'|'native'}` declares product-owned **Feedback/Context HTTP** access. Omission retains existing native credential semantics. Public uses no Authorization; token uses the product's separate bearer. The returned actor is the configured service actor, with its own draft/request scope. `inspection.mode:'authenticated'` still describes independently admitted native transport: neither this actor nor its shared token can mint native tickets. Clients must not infer native Runtime permission from successful Feedback discovery.

Create/read/list/reply/status use the same Feedback facade for files and SQLite. `feedbackId` and summary `address` are opaque provider keys scoped by `(serverId, spaceId)`; consumers must not interpret them as paths. The server validates record ownership before read/reply/status. Read returns canonical record and discussion observations, including invalid/unavailable states, coverage and diagnostics. List is a bounded current observation, not snapshot pagination. Attachment bytes use native `importResource` and `readResource` relationships and integrity checks; `readAttachment` never fetches external URLs. Replies may carry native attachments independently of a status change. `readFeedback.attachments` returns `{items, complete, message?}`; each item preserves authored `ref` and, when resolved, canonical `resourceId`, name and media type. Unresolved slots retain an error. Download using that `resourceId`; native `record.metadata.resources`/`outputs` are authored carrier-relative references on files and must not be treated as canonical IDs. Read a response by its original response address to obtain its own attachment links.

Portable handle fields (`feedbackId`, `resourceId` and portable `readHandling.address`) accept the unchanged nonempty, well-formed Unicode provider string up to **16384 UTF-8 bytes**, matching the native SQLite key and current-observation position bound. This is a byte limit, not a 4096-character path limit. SQLite logical keys can exceed filesystem path limits; files retain their original carrier/fragment and scope rules. Pass the observed address verbatim to `readFeedback`; never trim, normalize Unicode, URL-decode or truncate it. Canonical syntax, existence and actor/space admission remain provider checks. Byte overflow and isolated UTF-16 surrogates are refused before Client dispatch and by the HTTP input schema. Generated JSON Schema `maxLength` alone cannot express the full byte/well-formedness predicate; executable contract validation and the projection notes retain that responsibility.

`listContexts({spaceId, limit?})` reads the configured space Context directory (default `contexts`) through the same Feedback owner. It returns `{items: ContextReference[], complete, unavailable}` after identifying native `context.json` Resources and validating their persisted summaries. Limit 1–100 bounds scanned Resource records, including visual resources; truncated scans and unreadable captures are explicit. It is not a complete-history claim or a local recent-items cache. `readContext({spaceId, resourceAddress, lane?})` returns canonical `ContextReadResult`, admitted to that space and Context directory. Independent external Context stores need a separately implemented collection adapter; `validateContext` alone does not supply listing. Hosts must configure separate storage/directory scope where spaces require isolation.

`listFeedback` returns only admitted Annotation summaries. `readFeedback.discussion.responses` is the canonical response query, whose `ResponseMatch` items preserve their `replyTo` relation, original address and valid/invalid/unavailable read. Each query retains its own coverage and errors; an empty or truncated response list is not proof of no replies.

The list limit bounds selected summaries, not the cost of source enumeration or current record admission. A summary has no arbitrary ownership metadata and never substitutes for a fresh per-record admission read. The current adapter makes one `listDirectory` call followed by one `queries.read` per returned Annotation candidate; native reads may include carrier parsing and relation checks. This is a call-count model, not a measured latency attribution. The integration-only observer in [`test/support/feedback-list-work.mjs`](../test/support/feedback-list-work.mjs) delegates these public calls and the original host actor/access hooks without caching records or admission, changing the result, opening storage or extending the Client's 15-second deadline. Its counts, phase intervals and structural carrier-key cardinalities do not measure physical I/O/parse counts or establish a snapshot, disclosure permission or performance guarantee. Use an isolated existing owner/request and retain both the timeout snapshot and the drained result; do not instrument unrelated requests or replay writes.

For each new files read operation, internal decode reuse still requires the current admitted stable input; matching current bytes can avoid repeated decoding but never supplies permission or extends a reader or policy lifetime. Byte and logical-record budgets and independent public results retain their original contracts. The [Storage files contract](../../../capabilities/feedback/storage/.docs/current-files.md) owns this private weak reuse and its GC/miss behavior. The API continues to validate the complete current record and exact namespace, with a final actor/space check before disclosure; no shared-reader or batch admission API is introduced, and there is no general latency guarantee.

When the list caller aborts or the binding stops admission, the adapter checks that lifetime before and after the directory call and each record admission. It awaits an already admitted native call, withholds its late result and starts no next candidate. This does not interrupt a native read internally, close the borrowed owner, change the final HTTP actor/space check or promise that a successful list finishes within the existing deadline. Source and internal read costs retain their own contracts.

## Server composition and lifetime

```ts
const owner = await createFeedback({storage: {kind: 'sqlite', database}, cwd: workspace,
  workspaceRoot: workspace, configFile: false});
const feedbackService = createFeedbackServiceBinding({
  server: {id: 'stable-service-id', name: 'Product feedback'},
  actor: authenticate, // every request; return {id, displayName?, spaceIds?} or undefined
  allowedOrigins: ['https://product.example', installedExtensionOrigin],
  spaces: [{id: 'product', name: 'Product', feedback: owner, directory: '.', contextDirectory: 'contexts'}],
  inspection: {clientPath: '/client', contextPath: '/api/v1/context'},
});
const contextBinding = createContextBinding({resources: owner, directory: 'contexts',
  allowedOrigins, authorize: authenticateContext}, () => host?.origin());
host = await createLocalFeedbackApplication({roots: [], feedbackService, contextBinding});
await host.start();
// Shutdown: stop and drain API/Context work before closing the borrowed Feedback owner.
await host.close(); await host.whenClosed(); await owner.close();
```

For file storage, supply `{kind:'files'}` and the existing workspace/scan configuration instead. File Context directories must exist. `contextBinding` borrows an explicit Context provider; `context` instead derives resources from configured file roots. Select one source, retaining its original directory grant. The binding borrows the owner and does not close it. One server must own its service scope; multiple externally concurrent owners are fenced by the provider's exclusive request-record creation, but no multi-process availability guarantee is claimed.

The actor adapter authenticates the request; Origin is a separate browser admission check. Omitted `spaceIds` intentionally admits all configured spaces for that actor. Supply finite `spaceIds` for account-based deployments. Author labels never choose actor authority. The client sends `x-feedback-server-id`; stale server identity is refused before effects. Mutation replies echo `x-feedback-request-id`, which is exposed through finite CORS.

## Existing canonical records in an admitted space

A space may explicitly configure `existingRecords: {access: 'read-write'}` on the server. Omission preserves marker-only admission. The option maps existing records owned by the configured `directory` into ordinary history without moving, stamping or migrating them; no Browser directory selection is added. Files use native placement ownership (including collection fragments); SQLite uses its native namespace membership. Target references and string path prefixes never grant membership.

Unmarked Annotation roots require exact native directory membership. Responses also require validated canonical ancestry to an admitted Annotation, with every ancestor admitted. Foreign/malformed service markers are denied even inside that directory; returned discussion replies use the same guard. Withheld responses mark coverage incomplete. Membership uses native placement ownership for the exact requested address, not a finite directory listing; records beyond the first list page remain eligible under the same explicit policy.

Explicit replies/status changes use new durable request IDs against original record IDs. Existing data and unknown journals remain original; merely reading existing content never establishes an old request receipt. Attachment reads still require canonical resource relationships. Only the explicit read-write policy is supported, so no new client permission projection is required.

## Current observation: complete source disclosure admission

`observeCurrent(input, {signal})` is the public finite read. Its exact portable schemas reuse the Feedback domain's original `page/reset/error`, selection, limits and continuation. The native operation and its backend semantics are described in the [Feedback observation contract](../../../capabilities/feedback/application/.docs/observation.md).

A host must explicitly return `FeedbackActor.observationGrants[spaceId] = {population:'owner', generation}` only when the actor may receive **all observation information from that actual configured Feedback owner**. The browser-safe `FeedbackObservationGrant` type is also exported from `@dancingai/api/service`. `generation` is a non-secret identity of the effective disclosure permission, nonblank and at most128 UTF-8 bytes. Withdrawal removes the grant; a changed authority or owner binding gets a new generation. Credentials must never enter it.

The full disclosure includes records and non-record information: source coverage and omissions, diagnostics and their subjects/evidence, source receipts/observations, counts/scanned positions, continuation contents and source error messages. Prefer a dedicated owner whose actual files scan population or SQLite store already matches the host's authorization. Sharing a large owner across spaces is valid for observation only when this complete population is already authorized to this actor. An address prefix, metadata marker, ordinary space read, `existingRecords`, operation capability, continuation scope or `admit` callback does not establish that permission.

Without a valid full grant discovery advertises `observeCurrent:false` and an observation returns403 `observation-population-not-admitted` before source enumeration. A current grant is rechecked before the source call, per candidate, after the finite result and before HTTP delivery; withdrawal withholds the whole result, and an in-flight generation change returns409. A subsequent request using an old continuation under a new grant generation receives the original domain reset. The continuation scope binds server/space/actor/generation and the domain binds its source epoch/selection. It is opaque to consumers, not encrypted; full population authority is what permits its positional disclosure.

`recordAdmission` retains only portable-space member items. Coverage and diagnostics still describe the real authorized source, including invalid or omitted inputs and other namespaces in that owner; prefix narrows candidates only. This API does not implement a partial disclosure projection or turn a partial source read into a complete population proof. Source coverage and round boundaries retain their native partial/unknown meaning. Ordinary native project and in-process providers have their own whole-owner authority; portable observation still requires the explicit grant. The existing authenticated portable helper has no population mapping and consequently advertises observation unavailable rather than assuming project/space equivalence.

The six files/SQLite population-admission cases in [`feedback-observation-admission.test.mjs`](../test/feedback-observation-admission.test.mjs) passed in integration: cross-space evidence, denied prefixes, no source call without a grant, permission changes and stale continuation. Results and limits are recorded in the [service composition Task](../../../products/.controller/inspection-integration/implementation/service-binding.md); this is not a claim that every later addition to the file was executed.

The same original case file includes `sqlite: observed long identities remain exact through public SDK detail and portable receipts`: real SQLite candidates beyond the former 4096 UTF-16-unit limit and at the 16384-byte ASCII/astral boundary remain readable through the public SDK, including original Unicode/percent spelling; status and lookup preserve the same identity. Invalid byte/Unicode inputs are refused locally and over HTTP. Integration API885 passed this sole added case (1/1) and the original API build/generate/check; controller #912 accepted the result. The existing population-admission suite and ordinary short-address bot example were not rerun for this change. Matching public API/hosted outputs are prepared; their preparation does not retag earlier consumer runs as API885 evidence.

## Request outcomes and recovery

Protocol v5 uses one project journal for create, batch submit, reply, status, handling, material upload and build closure. Each ID belongs to one actor, operation and normalized input. Only exact repeats may observe its result; a conflict performs no write. Different projects may use the same ID. Context import, source publication and Native Inspection retain their own operation contracts.

The project journal retains the input once and records a native execution reference for batch submit and reply. Lookup begins at that claim. A missing or unreadable native execution yields an unknown result for the claimed request. Even `not-found` never authorizes replay after an uncertain response. Known native reply and batch steps remain available in their receipts; ordinary edits do not overwrite them.

Request IDs are 1–128 ASCII letters, digits, underscores or hyphens. Bodies are at most 262144 characters. Portable JSON writes are capped at 2 MiB by default, with lower limits permitted by the host. Binary attachments have their own 8 MiB limit; their journal intent retains the verified digest. On Cloudflare, the project journal uses a private R2 reference for larger JSON requests. Treat journals and original data with the same access and retention policy.

Start v5 servers and matching clients with fresh data. Existing project URLs are unchanged. Do not migrate or look up old receipts through this version.

## Native authenticated composition

`@dancingai/api/feedback/node` exports `createAuthenticatedFeedbackBindings(options)` and its `AuthenticatedFeedbackBindingsOptions`/`AuthenticatedFeedbackBindings` types. It returns `{feedbackService, context}`, each with finite `routes`, `handle`, `allowsOrigin`, `stopAdmission`, `whenDrained` and `dispose`; Context additionally exposes `authorize`. Both handlers enforce authentication and exact CORS admission themselves, including when mounted on another host. OPTIONS permits only declared origins, methods and headers, without requiring a bearer preflight.

```ts
const bindings = createAuthenticatedFeedbackBindings({
  inspection, // borrows this existing native binding's service; never opens a second authority
  server: {id: durableServerId, name: 'Central'}, publicOrigin: 'https://central.example',
  projectId, space: {id: 'product', name: 'Product', feedback: owner, directory: '.'},
  allowedOrigins: [installedExtensionOrigin, trustedSubjectOrigin],
});
// Mount each returned handler by its route claims on the existing listener.
// Stop ingress, stopAdmission both, await whenDrained and dispose both,
// then close the borrowed Feedback owner and native Inspection binding.
```

This helper opens no listener, Feedback owner or Inspection repository and never closes borrowed providers. The native foundation is the sole credential/project authority. Each actual request needs one `Authorization: Bearer …` header with a live project credential. The credential project must equal the configured project. `history:read` permits Feedback/Context reads; `issue:write` also permits creation, replies, status and Context import. Discovery projects write capabilities from that authority. Operator secrets and one-use socket tickets are not HTTP credentials. Origins must be admitted both by this binding and by the native project.

An explicit `serviceAccess:{mode:'public'|'token',actor:{id,displayName?},authorize(request):Promise<boolean>}` replaces only the existing Feedback `actor` and Context `authorize` callbacks and adds the discovery `access` marker. The product must authorize its fixed actor, current project status and exact Origin policy on every call. The helper restricts that actor to the configured single space and preserves mutation rechecks, journal ownership, original record admission, CORS and drain. It never passes the service actor to native authentication or issues a project credential. `inspection` discovery and the native binding stay unchanged. Hosted products use [the concrete access configuration](../hosted/README.md#explicit-service-http-access); generic omission preserves the default described above.

`createHostedApi` from [the common hosted package](../hosted/README.md) owns the listener and native Inspection lifetime. `createAuthenticatedFeedbackBindings` supplies listener-free Feedback/Context bindings for an explicitly provisioned project and borrowed Feedback owner. The common host mounts native ticket HTTP and `/client`/`/runtime` sockets, preserves provider transport limits and leaves provisioning server-side. Local session listing is unavailable in authenticated mode; it never fabricates local sessions. The native provider enforces tickets bound to role, origin, project/profile and optional review/target session, one-time redemption, expiry and revocation. Use existing trusted development-host bootstrap for instrumented subjects; never embed the developer bearer or operator secret in page code.

Production hosts can compile the same listener-free implementation from the public `@dancingai/api/feedback/bindings-build-source` export. `@dancingai/api/feedback/bindings-build-inputs` declares its finite runtime source closure and external provider packages. Bundle those authoritative inputs as ESM for Node24 with esbuild `packages:'external'`; no root CLI, capture or page-review runtime is selected. This is a build input contract, not a Node runtime TypeScript entry. Public TypeScript declarations remain under `/feedback/node`. The existing hosted API/product owns production listener, legacy saved-record readers, provisioning, TLS and deployment configuration.

`test/remote.test.mjs` and hosted suites cover real native SQLite credentials through verified HTTPS/WSS, both Feedback providers, Context/native attachments, cross-project and missing/invalid credentials, viewer write refusal, unauthenticated sockets, ticket reuse/wrong Origin, durable restart and credential revocation. Hosted tests require the product-selected Node24 SQLite native addon in an isolated dependency graph. This is API transport evidence; installed Chrome acceptance belongs to the consuming product.

## Custom HTTPS reverse proxy boundary

An explicit loopback source host binds only `127.0.0.1`; the common hosted application also supports its configured deployment listener. Neither trusts forwarded Host or identity headers automatically. A custom proxy deployment must:

- Terminate verified TLS at a proxy; permit only the selected HTTP and WebSocket routes. Authenticate through the native helper above or through explicit server-side callbacks below.
- Rewrite upstream `Host` to the exact loopback listener while preserving an explicitly admitted Origin. Reject unadmitted Origins at the gateway as well.
- Preserve the bearer credential for a server-side `actor`/Context `authorize` callback that verifies it, or implement an explicitly trusted gateway credential scheme. Merely supplying an identity header is insufficient.
- Configure Context `publicOrigin` to the exact external HTTPS origin, with `authorize`; returned Context read URLs then use that origin. CORS allows only declared page/extension origins and finite headers.
- For a custom binding without native authenticated composition, protect Runtime WebSocket upgrades separately before advertising remote Runtime capability. Custom HTTP actor callbacks alone do not authenticate WebSocket upgrades.

`test/feedback-service-proxy.test.mjs` uses real verified TLS, a proxy that rejects missing credentials before forwarding, and protected Feedback/Context bindings. It proves authenticated discovery, context retention/read, Feedback create/read and unauthenticated direct upstream denial. This is controlled integration evidence, not an installed production proxy or a remote Runtime acceptance claim.

## Portable handling and human verification

The common FeedbackClient now exposes observeDecision({spaceId,feedback,processing?,materials?}), readHandling({spaceId,address}), compareDecision({spaceId,basis}), reportHandling({spaceId,requestId,basis,author,explanation}) and decideHandling({...reportInput,choice:'confirm'|'reopen'}). Native CurrentDecisionBasis, CurrentHandlingRead, comparison and CurrentDecisionResult remain canonical. Discovery always includes the actual capabilities.handling; writes require both reply and status authority.

The same Feedback.decisionsWithAdmission works over files and SQLite. The server allocates a provider-correct destination inside its configured space from the immutable request ID. Feedback and processing records must be admitted; additional materials must already be related to those records. Admission runs at native read/create/status boundaries. Clients cannot select server filesystem/storage paths or another space's material.

A handling response retains serverId, spaceId, originalRequest and returned/result, a no-effect refusal, or transport unknown. Returned is not domain success: retain native steps, including independent statement/status partial or unknown effects. Report attempts addressed after its processing statement; confirm needs the reviewed processing basis and attempts resolved after its verification statement; reopen records an explanation and attempts open. The final status write compares the reviewed logical record; it cannot apply to an edited body. If the statement was already saved, the partial result preserves that step. Ordinary replies and status changes create no verification evidence. Closed comments can reopen; closed means no verification is required, while resolved describes the current resolution status.

Handling uses the same project journal. Lookup returns the original native result after restart/wire loss; pending remains unknown. Neither lookup, current content nor not-found permits replay. Reusing an ID with a different actor/method/input is refused without dispatch.

## Common service application

Use createHostedApi from @dancingai/hosted-api in both environments with the same durable providers and access policy. Its workbench:{directory:absoluteBuiltDirectory} loads the same build once, mounts the exact index at / and serves listed assets; APIs/native WS/saved records retain their owners. Exact loopback HTTP and public HTTPS differ in explicit address/TLS configuration, not business operations or credential authority. See [common application configuration](../hosted/README.md#common-workbench-application). File-native source/Document composition is a specialist capability, not the unified Workbench's alternate business protocol.

A listener-owning host may call the HTTP binding's `bindEndpoint(actualEndpoint)` once before opening admission. It records the actual canonical address without changing the binding's route mount; rebinding or a different path is rejected. The existing loopback host does this from its actual listener address. A provider used only in-process retains `endpoint:null`; remote clients require an exact endpoint match.

`openFeedbackClient(options, {signal})` optionally cancels acquisition without retaining that per-call signal as the future connection lifetime. `options.signal` remains the connection lifetime and combines with each operation's signal. SDK lazy admission caches only a successfully opened client, so an interrupted discovery does not poison later or concurrent callers.


## Conversations and one batch submission

`FeedbackClient.submitFeedback(input)` creates multiple conversations, or appends independent comments to existing conversations, in one request:

```ts
const input = {
  spaceId, requestId,
  conversations: [{
    clientId: 'topic', title: 'Checkout',
    // Set conversationId to an existing Review address to append instead.
    comments: [
      {clientId: 'layout', body: 'Move this control', contextRefs: [], attachments: []},
      {clientId: 'proof', body: '', contextRefs: [], attachments: [attachment]},
    ],
  }],
};
const outcome = await client.submitFeedback(input);
```

`FeedbackSubmitInput`, `FeedbackSubmissionResult`, `FeedbackConversationRead` and `FeedbackConversationList` are exported from `@dancingai/api/feedback`. `target?: {kind: 'url' | 'resource', ref: string}` can appear on a conversation or comment; the comment target overrides its conversation target. Each comment owns its own body, resources, typed Context links and processing status. A blank body requires material. Each request accepts at most 100 conversations and 100 comments in total; portable write JSON is bounded to 2 MiB by default and native encoded input to 32 MiB. Native attachment validation and provider limits also apply. `clientId` is optional (ASCII letters, digits, underscores or hyphens, 1–128 characters), unique among sibling items; omission uses the exact zero-based decimal index. It identifies an item within the request, while the returned address is its stable provider identity.

A returned envelope is `{state: 'returned', serverId, spaceId, originalRequest, result}`. Inspect `result.ok`; successful native observation carries `result.value` with `state: pending | complete | partial | unknown | rejected`, the original receipt `address` and `signature`, and ordered `steps`. Each step has `kind`, `id`, stable `address`, `effect: none | saved | unknown`, and optional `error`. Conversation step IDs are the conversation client key; Annotation step IDs are `conversationKey/commentKey`; portable attachment uploads retain their own project request IDs. Replies also expose native sequence reservation and Response effects. Keep the full receipt, including steps not yet saved. Total success requires the native `complete` state and saved membership/comment steps; an Annotation saved before a failed membership update remains a real independent comment. Files and SQLite share these semantics; there is no promised cross-file batch transaction.

A returned `result: {ok: false, error}` has no declared effect discriminator. Preserve it as unknown knowledge and reconcile the original request; do not infer absence of effects or permission to retry from an error code, including `invalid_input`, `out_of_scope` or `already_exists`.

A refused envelope has `effect: 'none'` and preserves `originalRequest`. An unknown envelope preserves the same request; it never authorizes automatic replay. Call `lookupRequest({spaceId, requestId})` to observe the native receipt and original portable request, including partial/unknown item effects. The project journal owns the original portable input and points to the native batch or reply journal for step information. Repeating an existing partial, pending or unknown request only observes its original result.

`listConversations({spaceId, limit?})` returns native summary items with explicit source coverage. `readConversation({spaceId, conversationId})` returns a native result containing the original Review, ordered member evidence, discussion and derived progress counts (`open`, `addressed`, `resolved`, `closed`, `unclassified`, `unavailable`). Custom member statuses remain unchanged. Read or act on an independent comment with existing `readFeedback`, `listFeedback`, handling and status methods; `feedbackId` still identifies an Annotation. Submission requires `create` admission; appending also requires `reply`. Every delegated native read/write rechecks the original actor and admitted space. Review/member visibility uses server-owned record admission, never a path prefix.

`reply` accepts optional `contextRefs` alongside its own attachments. Saved results retain the original `feedbackId` and add `responseId`, the new Response address. Read a Response with `readFeedback({spaceId, feedbackId: responseId})`; resource reads use that same Response as owner, and retain Context links under its `feedbackService.contextRefs`. Attachment-only create/comment/reply bodies are valid. Browser and in-process clients share the executable contract.

Scoped source verification, without changing shared `dist`:

```sh
node --experimental-transform-types --import ./packages/api/test/feedback-source-loader.mjs --test packages/api/test/feedback-conversations.test.mjs packages/api/test/feedback-service.test.mjs
node --experimental-transform-types --import ./packages/api/test/feedback-source-loader.mjs packages/api/scripts/generate-feedback-service.mjs --source --check
```
