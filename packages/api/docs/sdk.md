# Contract Client connections

`@dancingai/api/contract` exports the browser-safe `apiContract`, `ApiClient` and `ApiConnection`. Native `feedback` (46 operations), `context` and `inspection` are canonical domain calls. `portable.feedback` retains server/space/request identity and portable `saved/refused/unknown` results; `portable.context` retains HTTP Context import/read/image envelopes. `portable.runtime.listSessions({})` returns the original admitted `RuntimeSession[]`, selecting the native transport in the API adapter. Raw Inspection operations retain their own native request/result semantics. These namespaces have different inputs and authority.

Use `openRemoteApiClient` from `@dancingai/api/sdk` in browsers. Use `openApiClient` from `@dancingai/api/sdk/node` in Node composition roots. Both return `{client, close, prepareInput?}`. Command handlers receive only `client`; the host awaits `close()` after all requests. Closure stops new calls, drains admitted calls, then releases connection-owned resources. Borrowed providers stay with their owner.

```ts
const connection = await openApiClient({
  mode: 'in-process',
  feedback: {cwd: workspace, workspaceRoot: workspace, configFile: false,
    storage: {kind: 'files'}},
});
try {await connection.client.feedback.records.read({address: 'feedback.yaml'});}
finally {await connection.close();}
```

SQLite selects `{kind:'sqlite',database: absoluteDatabase}`. Local `contextDirectory` defaults to `contexts`; the Context provider borrows that same Feedback owner. Optional `portable` explicitly supplies `{server:{id,name}, space:{id,name,directory,contextDirectory?,existingRecords?}, actor:FeedbackActor}`. The actor may supply explicit per-space `observationGrants`; omitting them disables portable observation even in-process. Local Inspection requires an injected `inspection: InspectionRequestProvider` (optionally with `listSessions():Promise<RuntimeSession[]>` for the semantic session-list projection); missing capability returns an explicit error and never opens another service or store. Programmatic `inspectionContext(request)` supplies trusted project/binding/asset correlation where those native operations require it; it is never inferred from a Feedback space, returned value or storage choice.

Remote options are `{mode:'remote',origin,projectId?,token?,nativeCredential?,clientOrigin?,spaceId?,fetch?,webSocketFactory?}`:

| Configuration | Authority/use |
| --- | --- |
| `token` | HTTP Authorization. Portable routes admit a configured service token; full native Feedback/Context RPC requires a native project credential explicitly configured here. A service token grants no native RPC permission. |
| `nativeCredential` | Native Inspection ticket and WebSocket authentication only. Never inferred from `token`. |
| `clientOrigin` | Independently approved exact Origin for native Inspection. |
| `projectId` | Explicit native project selection; otherwise native HTTP selects only a unique verified mapping from portable discovery. |
| `spaceId` | Select an admitted portable space. An omitted space is accepted only when verified discovery has one candidate. |

`prepareInput(path,input)` fills a missing `spaceId` only for `portable.feedback` operations. CLI invokes it before contract validation. Existing explicit fields stay explicit; an ambiguous or unavailable selection fails. Metadata selects commands/tools and never grants authority.

Native project RPC mounts at `/api/contracts/projects/{projectId}` on the existing common hosted listener. `createProjectContractBinding` from `/sdk/node` borrows Feedback owners and requires an `authorize(request,projectId,effect)` callback; the host also applies Host/Origin admission. Each operation and original creation/decision I/O boundary checks authority. Inspection retains the established authenticated `/client` WebSocket, session correlation, tickets and unknown invocation semantics. Neither transport retries a mutation.

The `@dancingai/api/feedback` and `/context` clients implement the portable HTTP projections consumed by the shared SDK. Portable `readResources` and Context `readImage` are actual contract operations. Original binary `/api/v1/context/image` is retained; the new JSON image projection uses `/api/v1/context/image-data`. Independent Document/root-grant `/local-feedback`, `/current-feedback` and historical readers retain their original source grants and protocols.

The shared service location contract is `@dancingai/api/service`: `parseServiceEndpoint` requires a canonical HTTPS or loopback endpoint, `createServiceLayout` projects the same prefix into every API, UI, saved-reader and native path, and `locateInspectionService` follows one explicit endpoint, one same-origin page hint, the host's `/.well-known/inspection` locator, or the single default `/_inspection/` location. Ambiguous or cross-origin automatic candidates require explicit selection. `service.json` is public metadata; it contains no actor, space, grant or credential.

These remote/service declarations support both browser Fetch and Node24 Fetch. Header and credential options derive from the host's native `Headers` and `Request` types; Node consumers need only ES2022 and Node ambient types. `readWorkbenchBootstrap` and the locator accept finite `WorkbenchBootstrapDocument` / `ServiceLocationDocument` ports, which a real browser `Document` satisfies. A Node host does not need DOM declarations to consume these public exports.

A saved Context import returns a `readUrl` under the selected endpoint's exact mount, correlated with the original `resourceAddress`. `contextReadUrl` and `contextImageUrl` preserve that mount and the original resource identity; they grant no access. The Client rejects a changed mount or resource even on the same origin, preserving the original import intent without retry. The host applies its original authentication to subsequent reads and images.

Synchronous retained-link formatting can import `contextReadUrl` / `contextImageUrl` directly from `@dancingai/api/context/links`. This public entry uses the existing implementation and shared `parseContextReadUrl`; `/context` retains its helper re-exports. The leaf uses the canonical Context lane/address/image limits and service endpoint/origin rules without importing the HTTP client or HTTP contract. It checks URL shape and indices, while the original reader checks existence and admission. It keeps the Context package's existing public dependencies; this boundary alone makes no bundle-size guarantee.

`openFeedbackClient` preserves the original one-shot/unknown write contract while accepting `operation(input, {signal})`; `discover(input, {signal})` uses the same form. The SDK portable wrapper forwards that signal to the actual fetch, and an HTTP disconnect cancels the corresponding provider work. Consumers should pass the signal to `portable.feedback.observeCurrent` and stop their own polling on abort. A `401/403/409` raises `ServiceConnectionError` and invokes `onAccessError`; a lost or cancelled write retains its original request for lookup rather than replay.

The Node composition is exported by the hosted binding as `createInspectionServiceBinding`. It accepts `mount.publicOrigin` plus an optional `basePath`, an owned or borrowed Feedback owner, an explicit host access adapter, optional native Inspection binding, and `workbench:{kind:'bundled'}` (the default). The factory is listener-free and returns `handleRequest`, `handleUpgrade`, `layout`, `descriptor`, `bootstrap` and `close`. `workbench:false` is the explicit no-UI profile. See the hosted README for the full startup and close recipe.

Build service-contract, feedback-contract and domain packages first, then API. `npm run generate` projects executable portable and aggregate contracts from built public values. Hosted build also regenerates its browser schema bundle. The previous portable/hosted TypeScript-to-schema extraction and hand-maintained remote catalog are retired. Document/root grants also project executable Zod/oRPC schemas. Independent retained/recovery readers keep their original reading-envelope generator and canonical Protocol guards. Validation/install/build/tests are assigned to the final validation agent; implementation authors do not run them.

Remote Node connections use `ws` to send the independently approved Origin. A custom `webSocketFactory` must satisfy that same admission and TLS policy. HTTP `token` never supplies a native ticket credential. Local hosts may refuse Node Context POST without an approved Origin; the SDK preserves that policy.

Portable writes return their original `saved/refused/unknown` result. Native writes report `OUTCOME_UNKNOWN` with the original request after an interrupted or invalid reply. Inspection invocation uses its canonical `{method,sessionId,params}` request identity. Recover by an original request lookup or independent observation; neither absence nor reconnect permits automatic replay.

`describeContract(apiContract)` from `@dancingai/service-contract` supplies operation paths and schemas. The API projects this description to `protocol/operations.json`; CLI use the same public contract. The focused `test/remote.test.mjs` and `test/remote-consumer.ts` cover portable/native remote calls, retained Context lanes, authenticated TLS/WSS, separate credentials, refusal/unknown outcomes and closure. Execute them only in the designated validation environment after public builds.

### Current Feedback watch

`@dancingai/api/sdk/watch` provides `watchCurrentFeedback`. The authenticated space must advertise `capabilities.observeCurrent:true`, backed by an explicit full owner-population disclosure grant. An ordinary read grant or query prefix cannot enable it; see [source admission](feedback-service.md#current-observation-complete-source-disclosure-admission). It repeatedly invokes the public `portable.feedback.observeCurrent` operation, awaits `onPage` before advancing continuation, resets on an invalid or rebinding continuation, and passes `AbortSignal` to the actual Client read. The helper has no disk state, deduplication, Agent selection or write effect. Your script, bot or plugin owns its rules and dispatch system; the [external bot example](../../../examples/feedback-watch-bot/README.md) supplies executable SDK/CLI consumption with a caller-owned HTTP dispatch port and no internal Agent service. The explicit durable receiver is an optional separate adapter.

```ts
import {watchCurrentFeedback} from '@dancingai/api/sdk/watch';

const watch = watchCurrentFeedback({
  client: connection.client,
  input: {spaceId: 'review', selection: {statuses: ['open']}},
  onPage: async page => { await persistLocally(page); },
  signal,
});
await watch.done;
```

`idleMs` defaults to 2000, `retryMaxMs` to 30000 and `jitter` to 0.2. Pages within a round continue immediately after the callback; every completed round waits `idleMs`, including nonempty rounds, to avoid rereading current records in a tight loop. Temporary read failures back off, while permission, identity, unsupported operation and invalid request failures stop. `onDiagnostic` receives reset/read failure information. A callback rejection stops without advancing that page; `retry:false` stops on a read failure.

Call `await watch.close()` before closing the borrowed connection. The helper aborts the actual read and waits for its promise and an admitted callback to settle. It cannot undo a callback's effects. Repeated pages and rounds may include the same current input; consumers own deduplication. `roundEnd` with partial coverage does not prove there are no other pending items. Current-state observation may miss a record created and deleted between reads, or an unseen exit/reentry with identical input; it is not retained event replay.
