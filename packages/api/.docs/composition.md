# Common API service composition

The [unified proposal](../../../products/.controller/inspection-unified/proposal.md) owns the product boundary; the [API Task](../../../products/.controller/inspection-unified/tasks/api.md) records implementation evidence. [Product startup](../../../products/inspection-central/docs/local.md) is the executable entry.

## Responsibilities

- `createHostedApi` from [the common host](../hosted/README.md) owns one listener and lifetime for local loopback and deployed HTTPS. Its [native declarations](../hosted/src/host.d.ts) are authoritative.
- The host borrows the configured authenticated Inspection foundation and opens explicitly mapped Feedback providers. Native project credentials and portable service access remain separate authorities.
- An explicit `workbench:{directory}` acquires built files once into immutable host-owned bytes. with a portable mapping the mount root redirects to its bootstrapped `ui/` entry; only exact acquired assets are served. Unknown API/asset paths return 404; reserved routes cannot be replaced by static files.
- The shared `/sdk` and `/sdk/node` Client uses the same service origin through executable native and portable contracts. Public `/feedback` and `/context` supply its portable HTTP adapters. The current wire contract is `feedback-service/v3`; `@dancingai/api/service` owns canonical endpoint/layout, `service.json`, locator and Workbench bootstrap values. Authenticated discovery supplies exact `spaceBindings`, and each space advertises actual handling and observation capability.
- Canonical Feedback decisions retain native basis, comparison, read, report, confirm and reopen semantics. The API admits original source/materials, allocates a provider-correct destination, and keeps original actor/request results. Status never implies a verification receipt.

## Admission and lifecycle

`publicOrigin` is an exact HTTPS origin or loopback HTTP origin. HTTP loopback binds only loopback addresses and the advertised port must match the listener. Host and Origin admission remain explicit; Workbench assets share the same origin. Portable service access does not authorize native sockets or tickets.

The listener establishes its actual address before acquiring portable bindings, then opens admission after configuration is ready. Close stops new requests/upgrades, drains admitted handlers and sockets, and disposes providers after their borrowed work ends. A deadline is not rollback or proof of disposal. Startup failure releases already acquired resources.

## Listener-free service binding

`createInspectionServiceBinding` from `@dancingai/hosted-api/binding` is the public Node composition for an existing listener. It accepts the complete external request URL, claims only its canonical `basePath`, and returns `false` before touching an unmatched request. It never calls `listen`, installs no process signal handler, and does not close the host listener. The host must delegate before consuming the body and must await `close()` during its own shutdown.

```ts
const service = await createInspectionServiceBinding({
  mount: {publicOrigin: 'https://review.example', basePath: '/team/tools/inspect/'},
  server: {id: 'team-review', name: 'Team review'},
  feedback: {kind: 'borrowed', owner: feedbackOwner,
    space: {id: 'review', name: 'Review', directory: 'annotations', contextDirectory: 'contexts'}},
  access: hostAccessAdapter,
  workbench: {kind: 'bundled'},
});
if (await service.handleRequest(req, res)) return;
```

`workbench:{kind:'bundled'}` reads the version-matched `@dancingai/workbench/assets` package and rejects an unprepared package. `workbench:false` explicitly serves no UI; a directory or immutable asset map is an opt-in alternative. Every emitted URL uses the same endpoint layout: `service.json`, `api/v1/feedback-service/`, `api/v1/context/`, native project contracts, `ui/`, `records/`, and native client/runtime/ticket paths. The descriptor is public location metadata only. The inert `inspection-service-bootstrap` JSON is parsed by `readWorkbenchBootstrap` and carries no grant or credential.

`FeedbackClient` operations accept `(input, {signal})`; `observeCurrent` and watch consumers use that exact shape. HTTP request/response disconnects abort the provider signal, and an aborted write retains the original unknown request semantics. Discovery must match the selected canonical endpoint and server identity. Host authentication is repeated at the Feedback provider, Context read/import boundary, and native project operation boundary; a service session does not create native ticket or Runtime authority. Native project RPC also uses the original project credential, independently of session grants; the new native current-observation projection in the common binding is explicitly refused until it has its own complete authority/continuation mapping. Portable `observeCurrent` is the fully mapped observation entry.

## Public contracts and source integrations

[Feedback declarations](../src/feedback-service/contract.ts), [Context declarations](../src/context/contract.ts) and native provider protocols own callable values. The [public binding build closure](../protocol/feedback-bindings-build-inputs.json) supplies finite composition sources; packaging preserves their layout and resolves public dependencies.

The root API package supplies finite adapter and browser-safe location utilities; `hosted/src/binding/` owns the listener-free runtime composition and native declarations. The central listener calls that same composition for its explicit portable mapping. Native-only central configurations retain their original explicit project APIs and asset policy. The root package supplies binding and asset utilities. It publishes no CLI, start script or alternative application factory. Independent [project registry composition](../docs/projects.md), its executable source and mirrored tests are deleted. One current service/UI remains the product entry.

The [directory-native file](../docs/local-feedback.md), [current-file](../docs/current-feedback.md) and [retained-reader](../docs/page-review-current.md) contracts serve explicit source/Document integrations. Their grants, original identities and provider lifetime remain independent of common product configuration. Actual consumers and boundaries are recorded in the API Task; these named seams do not advertise a second default product.

Build and generated-contract checks stay in this package. Product integration builds actual Workbench/MV3 consumers and validates the matching native SQLite graph. Compilation and synthetic static bytes do not establish final UI acceptance.

## Whole-source observation admission

The [original API grant contract](../src/feedback-service/observation-access.ts) requires explicit `FeedbackObservationGrant` for the actual selected owner. The [provider](../src/feedback-service/provider.ts) and [HTTP adapter](../src/feedback-service/binding.ts) fail closed before source work and before disclosure, while the common factory maps `ServiceGrant.observation` to that space's actor grant. Per-record membership remains independent. No field-removal projection, SQL prefix or domain scope is used as a substitute for source authorization; the [consumer contract](../docs/feedback-service.md#current-observation-complete-source-disclosure-admission) defines all disclosed evidence and permission generations.
