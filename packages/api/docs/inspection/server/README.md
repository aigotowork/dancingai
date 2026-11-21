# Inspection server bindings

`@dancingai/inspection-server` supplies one inspection authority and mountable Node HTTP/WS bindings. It never creates or closes the host's HTTP listener. Existing method names, request-budget envelopes, ticket semantics, storage schemas and persisted identities remain. Current source selects Protocol 6 for strict preview coverage and bounded network evidence; peers must rebuild and reconnect together.

The declarations in [index.ts](src/index.ts), [binding.ts](src/binding.ts), [local-binding.ts](src/local-binding.ts) and [authenticated-binding.ts](src/authenticated-binding.ts) are authoritative.

The optional `get_component_inventory_observation` method uses the existing
`runtime:inspect` target classification, preserving project/session/current-credential
checks. It grants no operation permission and installs no Runtime producer or
capability. The complete versioned candidate observation remains owned by the
[Protocol contract](../protocol/docs/wire-contracts.md#inventory-candidate-observation-v1).

```ts
import { createServer } from "node:http";
import { createLocalInspectionBinding } from "@dancingai/inspection-server";

const inspection = createLocalInspectionBinding({ projectId: "my-project" });
await inspection.open();
const http = createServer((request, response) => {
  if (inspection.handleRequest(request, response)) return;
  response.writeHead(404).end();
});
http.on("upgrade", (request, socket, head) => {
  if (!inspection.handleUpgrade(request, socket, head)) socket.destroy();
});
// Apply the host trust policy described below before exposing this listener.
http.listen(5177, "127.0.0.1");
// During shutdown, stop ingress, close inspection, then close host HTTP connections.
```

`handleRequest` and `handleUpgrade` synchronously return whether the binding claimed a path. False leaves the response/socket untouched. A known path while closed returns HTTP 503 or destroys its upgrade socket. `httpRoutes` declares exact `/health`, `/devtools`, prefix `/devtools/`, and authenticated mode's exact Protocol API paths. `websocketPaths` declares `/runtime` and `/client`. The host must reject duplicate route ownership before listening. HTTP operation/body validation remains inside the binding; a host must not rewrite wire routes or credentials to bypass it.

`open()` acquires the selected store before accepting traffic. `close()` immediately prevents new admissions, waits for opening to settle, terminates relay sockets/pending forwards and releases owned storage exactly once per acquisition. Concurrent calls are serialized. Opening failure also releases partially acquired resources. Authenticated instances are terminal after close/failure; create a new one for restart. Local bindings can reopen to preserve the legacy restart contract. No lifecycle call changes the host listener or unrelated routes.

The local binding exposes `inspection`, a service facade with copied `listSessions()` views, existing typed create/promote operations and the legacy storage operations. Registry/socket handles remain private. Runtime calls retain the original session target and do not imply retained evidence; create/promote require the corresponding Runtime capture handler, validate its original receipt and atomically retain the Issue with its events. A missing handler returns `METHOD_NOT_FOUND`; invalid receipts and interrupted calls fail without another mutation or reconstructed timeline correlation. Receipt producers retain exact retry facts, while the Server serializes creation per project/session. Direct in-process callers are trusted host code.

`inspection.listRuntimePages()` adds the latest local [RuntimePresence](../protocol/src/transport/runtime-presence.ts) beside each unchanged session. Only the actual registered socket with its matching session can report presence; unknown/stale reports cannot choose a project or create a session. Disconnect removes the report. Current route/title/capabilities/readiness are ephemeral Runtime claims, separate from Chrome Document proof, retained Issue facts and storage availability. Authenticated bindings do not adopt this local event.

**Local trust:** this mode is a local development gateway, without tenant authentication. An embedding host must select its own explicit trust boundary: loopback, a fixed project binding, expected Host authority, and exact allowed browser origins for upgrades/requests. If no-Origin local tooling is allowed, make that an explicit host choice. `projectId` fixes the server-owned scope; omitted scope retains the legacy appName fallback. Never expose this as authenticated multi-tenant service or silently fall back from authenticated mode.

**Authenticated trust:** `createAuthenticatedInspectionBinding({ mode, profile, foundation, limits })` retains the existing opaque service contexts, direct-bearer ticket brokerage, one-use first-frame tickets, exact role/origin/profile matching, target restriction and current authorization rechecks. Hosted mode still requires durable-v1 with one SQLite authority. The exposed `service` is for trusted provisioning; no raw authenticated runtime-call bypass is provided. Hosts must apply `limits.requestTimeoutMs` to HTTP request/headers timeout, `limits.maxConnections`, and a 64-header limit. External TLS/proxy identity remains an explicit deployment concern. The binding enforces frame/body/pending/connection-lifetime bounds internally.

One binding owns one selected repository/legacy storage instance and its open/dispose lifecycle, including injected instances. Do not share that instance with another active writer. The host is responsible for refusing competing owners of a physical database or directory. Existing Issue resolution and durable Review history remain inspection compatibility facts, separate from the common feedback store and human acceptance.

The [common API host](../../../apps/api/hosted/README.md) owns current listener composition; local and deployed startup use the [same product recipe](../../../products/inspection-central/docs/local.md). The former standalone Server factories and CLI are deleted. Existing [routing](../../../apps/inspection-server/docs/session-routing.md), [foundation](../../../apps/inspection-server/docs/service-foundation.md), [authenticated](../../../apps/inspection-server/docs/authenticated-adapters.md) and [storage](../../../apps/inspection-server/docs/architecture.md) documents retain detailed canonical domain contracts and historical evidence.

Current workspace runtime boundary: the selected common local host runs Node24 with inspection FileStorage (`storageMode: "persistent"`, explicit `storageDir`) and feedback's separately owned SQLite provider. The retained inspection `better-sqlite3` addon currently targets Node22; authenticated inspection SQLite checks use Node22.22.0. Installing this package elsewhere requires a native addon built for that installation's Node version. Static import and local/file bindings do not instantiate SQLite; separate-runtime test results do not establish authenticated SQLite in the common host.

## Retained observation export

A trusted local host can bind a read-only exporter for one authorized project:

```ts
const reader = binding.inspection.createRetainedReader({
  authorityId: "stable-host-storage-identity",
  projectId: "authorized-project",
});
const result = await reader.read({
  retainedSessionId: "original-session",
  issueId: "retained-issue",
  expectedRevision: 1,
});
```

[Retained export contracts](src/retained-export.ts) own the result union. `found.snapshot.content` is immutable JSON text of `{format, identity, trace}` under `inspection-issue-trace/1`; recursively sorted object keys, unchanged array order and standard JSON primitive encoding define its bytes. `digest` is `sha256:<hex>` over UTF-8 content. The copied object is deeply frozen. The host supplies a stable storage authority and authorizes the actor before exposing the reader; IDs are never authorization. If the local binding has a configured project, the reader must match it.

Reading works without a connected runtime, including after persistent storage reopen. The binding admits reads only while open and drains accepted reads before disposing storage. No reader owns a listener, store or independent close. Invalid selection rejects with `TypeError`; missing records, revision conflict, closed binding, unavailable storage and invalid provider records remain distinct results.

An Issue revision does not version timeline retention. Pin the digest when confirming an archive, and archive `content` verbatim. No clock is synthesized: Issue creation/resolution, timeline occurrence and reference capture times retain their original meaning; archive creation time belongs to the receiving archive. Trace contains Issue metadata, timeline summaries and evidence references, **not** screenshot or professional snapshot bytes. Unarchived references and partial/truncated limitations must remain explicit. This port grants no current Document identity or feedback acceptance. Authenticated Review history/assets retain their separate authorization and durable-asset contracts.

### Retained discovery

`binding.inspection.createRetainedCatalog({authorityId, projectId})` borrows the same deliberate local project authority and binding lifecycle as the retained reader. [Declarations](src/retained-catalog.ts) expose `sessions({limit?, cursor?})` and `issues({retainedSessionId, limit?, cursor?, status?, severity?, componentId?})`; limits default to 25 and are bounded at 100. Results distinguish `ok` (including an empty page), absent session (`not-found`) and `unavailable` with a safe reason. Session summaries contain retained Issue counts and original date bounds; Issue summaries are copied canonical Protocol `IssueSummary` facts, including exact revision and original resolution status.

Pages use the existing store's deterministic newest-first ordering and last-record cursors. They are current retained views, not immutable snapshots: retention or concurrent writes may change subsequent pages, and a removed cursor yields the store's empty page. Refresh from the first page to reestablish a view; selection must still pass the reader's revision check and frozen digest confirmation. Summaries establish neither live connection/Document proof nor archived professional assets or shared feedback acceptance. Catalog reads are deeply frozen and share admission/drain before provider disposal; no listener or storage mutation capability is exported.

### Local original screenshot retention

The local Issue application reads `get_issue_screenshot` only for the original
captured reference before its initial storage commit. It never re-collects evidence.
`FileStorage` / `VolatileStorage` validate the original Issue/reference/time and image
header, and retain at most one bitmap per Issue in the same atomic state mutation.
A failed image read does not drop the saved comment. Existing records are not
backfilled, and images expire with Issue capacity eviction.

The project-bound retained reader exposes `readScreenshot({retainedSessionId,
issueId, expectedRevision, referenceId})`. It returns canonical found/not-found/
unavailable image results or an exact revision conflict, drains with its binding,
and requires no live Runtime. Old external storage implementations may omit
`issues.readScreenshot`; the reader reports artifact-unavailable. Image bounds
remain the Protocol PNG/WebP contract, independently of the Issue JSON budget.

### Original user reference images

`IssueRecord.referenceImages` contains bounded `ReferenceImage` metadata, separate from screenshot evidence. Local Issue creation reads the already-frozen Runtime originals and commits every reference image with the Issue and its events in the existing FileStorage transaction. Missing originals prevent a successful new retained commit; keep the original mutation for recovery. Existing receipts are never backfilled or replayed. Issue eviction releases its images.

`createRetainedReader(...).readReferenceImage({retainedSessionId, issueId, expectedRevision, referenceId})` reads one original image without Runtime access. The canonical `GetIssueReferenceImageResult` includes exact project/session/Issue/revision/reference identity; a found result contains `image: ReferenceImageDraft`, and absent bytes, wrong revisions and missing records stay explicit. Lists and traces include metadata only. Closing the binding drains admitted reads. These are local FileStorage guarantees; authenticated asset storage retains its own contract.

Local selection preview Issues retain optional bounded `previewFacts` and up to three original
screenshot assets atomically with their canonical Issue/timeline receipt. Role metadata
separates component, parent and page images without changing the selected component scope.
A preview asset read failure prevents persistence of a partial preview bundle; it does not
replay the producer create or authorize recapture. Historical captures retain their existing
partial-asset policy. FileStorage restart and failure coverage lives in
[`capture-preview-retention.test.ts`](test/capture-preview-retention.test.ts).

Authenticated creation forwards the same validated original screenshot batch through
the caller-bound storage adapter and `IssueBundle.screenshots` to canonical validation.
An incomplete frozen batch still fails before the atomic Issue/timeline commit. The
authenticated repository retains preview facts and image references; durable image bytes
continue to use the separate `server.persist_issue_screenshot` / asset service contract.
Persist each original reference while its Runtime bytes remain available before claiming
offline image availability. Creation does not start another producer mutation, recapture
or implicit asset write, and a successful Issue receipt alone does not prove durable pixels.

Both local and authenticated bindings accept the optional `issueDiagnosticSink`, using the
existing exported `IssueCreateFailureDiagnostic` contract. It observes bounded Issue-application
internal failures with the caller request ID, mutation ID, session and stage/cause. Sink
exceptions cannot change the result. It receives no raw exception, stack, annotation,
image bytes or paths, and records are neither retained nor sent to the browser. Forwarded
Runtime errors remain forwarded errors and do not produce an application diagnostic.
No diagnostic or empty history result proves that a dispatched producer mutation did not
execute; preserve the original intent and follow its existing read-only recovery contract.

### Mounted native transport

Pass `basePath` to `createLocalInspectionBinding` or `createAuthenticatedInspectionBinding` to mount the native transport below a canonical path such as `/team/tools/inspect/`. The binding claims the projected HTTP routes and `/runtime` plus `/client` under that mount; it receives the complete request URL and does not rewrite a host request. `httpRoutes` and `websocketPaths` expose the same claims for collision checks. Tickets retain their existing bearer, role, Origin, project, Review, target, expiry and one use checks; the mount is a location and carries no authorization.

Claims compare the original request path before URL normalization. Dot segments, encoded dot segments, alternate separators and absolute request targets cannot become native routes through normalization. WebSocket admission requires the exact projected role path without a query or fragment; the relay and authenticated connection authority use that same complete path. Unclaimed requests and sockets remain untouched. DevTools navigation can carry its existing query separately from the canonical asset path.

## Caller-owned inventory cancellation

The additive `get_cancellable_component_inventory` and
`cancel_component_inventory` methods use the existing `runtime:inspect` target
permission and exact current project/session/credential checks. They change no
tickets, profiles, prefixes, storage or Runtime registration/capabilities. The
[Protocol contract](../protocol/docs/wire-contracts.md#caller-scoped-inventory-cancellation)
owns exact params, finite guards and acknowledgements.

Only explicit opted-in inventory gets a pending request key. Server normalizes it
to the original Runtime inventory method and maps cancellation by caller socket,
session, original ID and key to that pending forward ID. Other callers, targets,
keys, legacy reads and mutations cannot be cancelled this way. Duplicate live
caller IDs/keys are rejected. Disconnect cleanup and late-result fencing remain
on the original relay path. New callers must never reuse a request key.

`requested` confirms a matched cancellation intent, not delivery, Runtime drain or
rollback. The old Runtime control event bypasses admission, but the Runtime keeps
its single active slot until its handler really settles. A local Promise rejection
cannot be used to grant concurrent execution. Missing/settled scopes return
`not-pending` without revealing another owner. Old Server refusal is not permission
to fall back silently; the host must select the matching public package closure.
