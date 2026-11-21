# Current-file discussion

Current session and RPC envelopes use `current-feedback/v2`; application routes remain `/api/v1/current-feedback/...`. Version 2 changes list payloads to explicit `CurrentRecordSummary` values. Deploy API, Workbench, Page and Browser clients together (and the coordinated CLI/Editor capability consumers); v1 discovery is rejected and there is no full-record list fallback. A mismatched or lost mutation response still retains unknown outcome and never permits replay.

The optional current-file binding opens an original workspace-relative Feedback address in the selected project generation. It uses `CurrentFeedbackQueries.read/responses/discussion` and `CurrentFeedbackService.create`; replies do not change an Annotation's status. The generated [wire definition](../protocol/current-feedback.json) projects the executable Zod/oRPC declarations in [the public contract](../src/current-feedback/contract.ts), reusing canonical Feedback schemas.

`currentFeedbackContract` declares all seven finite operations. `currentFeedbackHttpContract` and `currentFeedbackWireSchemas` declare the existing session/RPC routes and correlated envelopes; they are public browser-safe exports. Public TypeScript types and source validators derive from the same native schemas. Project/generation and original host admission still belong to the binding; this seam grants no unrestricted Service access.

Build API first, then run `node scripts/generate-current-feedback.mjs` and its `--check` mode to project the two protocol JSON files. The generator does not rewrite validators or extract TypeScript types. `test/grant-adapters-contract.test.mjs` covers native declarations and wire boundaries; existing current-file integration scenarios retain their authority. During the contract upgrade, the dedicated final validation agent owns builds, generation and test execution.

`client.list({limit?})` discovers current annotations through the same admitted scan and `CurrentFeedbackQueries.summaries({kind:'records',schema:'feedback-annotation'})`. The default limit is 25, maximum 100. It returns bounded `CurrentRecordSummary` items, retaining model classification, actual coverage, diagnostics and observation identity. This is a finite current-file observation, with no stable snapshot cursor; it never broadens the host roots. Discovery checks project permission before and after the query, then re-admits every returned address. Read/discussion/reply payload meanings are unchanged, under the new v2 envelope. The examples [layered reader](../../../examples/harness/feedback-reader.md) uses this optional list together with the original Inspection and historical Feedback clients.

Explicit source hosts compose `createCurrentFeedbackBinding` from `@dancingai/api/current-feedback` through the `currentFeedback` callback of `createLocalFeedbackApplication` from `@dancingai/api/local-feedback/node` (example below). The caller supplies the original `projectId`, `instanceId`, `projectRoot` and `origin()`, plus the already configured `CurrentFileFeedback`. Its canonical workspace must be inside the bound project root. `admit(operation, address)` rechecks host permissions; `'.'` requests discovery. It must not infer authority from author text or open new roots. The unified product starts through the common hosted service; independent registry composition is deleted.

```ts
import {openCurrentFeedbackClient} from '@dancingai/api/current-feedback/client';
const current = await openCurrentFeedbackClient({
  origin, projectId: project.projectId, instanceId: project.instanceId,
  fetch: projectTransport(project, origin).fetch,
});
// Publish each independently; an index query must not hold the body UI.
const body = current.read({address: saved.reference});
const responses = current.responses({address: saved.reference, limit: 50});
const placement = await current.planReply({replyTo: saved.reference, name: 'reply-1', content});
const intent = {requestId: crypto.randomUUID(), ...placement, content};
const result = await current.reply(intent);
```

Exact `read` bypasses xschema and returns a finite `direct` footprint without an index receipt. Its optional `embeddedResponses` contains only carrier-local replies. `responses` and `list` use the maintained query owner and preserve separate query coverage/staleness. Normal reads never force a rebuild; pass `refresh:'force'` only for explicit user index refresh. The interactive Workbench renders body and carrier replies immediately and keeps external-query status visible. `discussion` remains a combined operation for consumers that explicitly want to wait for both.

`planReply` computes an address, without reserving or writing. The user submits an explicit `address`, `replyTo` and body; the service resolves the original thread and sequence. HTTP accepts only same-origin/current-instance requests and bounded canonical values. Reads preserve invalid records, unavailable bodies, query errors, diagnostics and partial coverage. Reply admission checks new address, parent and every ancestor against the selected scan and current host permission before mutation; the canonical provider rejects traversal and symlinks. The scan roots/exclusions are structural paths, not glob patterns. Provider ignore/query policy still determines observed parent availability.

`reply` returns `saved`, `refused` (known no reply effect) or `unknown` with the original request. Each binding retains up to 1024 immutable attempts in memory; repeated identical IDs return the original result, and changed input under that ID is refused. This is not durable recovery. On transport loss or unknown native effect, keep the original request and read its address; never allocate a new ID/address to replay it. A failed response may leave a sequence gap in the root, as permitted by the canonical single-writer service.

Every discovery says `knowledge: 'current-content-only'`. A read after unknown proves only current file content, never a historical receipt. Workbench retains the original address for return navigation. New evidence links are not historical evidence IDs.

Read results are re-admitted after asynchronous work, so revoked access fences a late response. Writes already admitted to the provider run to completion even after navigation, connection loss or shutdown. The SDK never retries. Hosts stop ingress, drain handlers and only then dispose providers; a close deadline is not proof of drain. SDK clients stay bound to their original project/instance; consumers discard late UI results after navigation.

Verification of this specialist seam uses the real dual-binding scenario in `test/local-feedback-migration.test.mjs`. It retains original current-file addresses through an explicitly owned source listener. Browser interaction acceptance belongs to its consumer task.

## Explicit transition to directory-native Feedback

New Reviews, fixed shares and human decisions use the [directory-native API](local-feedback.md). `client.locate({address})` offers a read-only migration location when the original host configuration explicitly supplies `directoryFeedback: mountedLocalBinding` to its `CurrentFeedbackAccess`. It calls that binding's public `locateCurrent` using this provider's actual workspace and original address. The configured native root, caller Origin, scan, canonical carrier and symlink policy must all admit the same physical file; a project ID never selects a filesystem root.

An available result retains `original:{projectId,instanceId,address}` and gives `location:{origin,instanceId,rootId,workspace,directory,address}`. The consumer explicitly rediscovers the given native listener, matches its generation and root/workspace, binds the mapped directory and reads the complete original address before offering new actions. The binding is a new grant; migration data alone grants no read/write access. Existing pending or unknown intents remain with their original Project identity and are never submitted through the new client.

If the host has not configured a native mapping, `state:'unavailable',reason:'not-configured'` reveals no workspace. Unadmitted mappings return `reason:'not-admitted'`. Keep the original read/recovery and not-yet-replaced user functions until this actual host mapping and consumer path are verified. The API does not silently disable old replies, initialize a native root, create another listener or clone the new domain services onto Project-bound routes. `test/local-feedback-migration.test.mjs` covers the real dual-binding HTTP/SDK path, including nested-root exact fragments, refusal, revocation and independent new actions on the same file.

The native host offers a finite public composition for that transition:

```ts
import {createLocalFeedbackApplication} from '@dancingai/api/local-feedback/node';
import {createCurrentFeedbackBinding} from '@dancingai/api/current-feedback';

const host = await createLocalFeedbackApplication({
  roots: configuredDirectoryRoots,
  currentFeedback: scope => createCurrentFeedbackBinding({
    feedback: originalCurrentFileProvider, projectId: originalProjectId, instanceId: originalInstanceId,
    projectRoot: originalCanonicalProjectRoot, origin: scope.origin,
    writable: originalWritable, admit: originalAdmission,
    directoryFeedback: scope.directoryFeedback,
    dispose: () => originalCurrentFileProvider.close(),
  }),
});
const origin = await host.start();
// Stop callers, then await host.close() and host.whenClosed().
```

The original provider and identity come from explicit host configuration. `configuredDirectoryRoots` selects only existing admitted directories, independently of Project identity. This recipe owns one listener and mounts the original current-file binding alongside the new native routes. It does not initialize a historical Project/Actor/Review or accept old mutation intents under a new identity. If the original provider is borrowed from another owner, that owner retains disposal and closes after the host drains.

Each summary contains `kind:'summary'`, the exact address/schema/model, source fingerprint when available, and optional bounded description/status/author/role/time/preview/target fields. Missing preview means it was not supplied, not that the message has no text. Render description or address as fallback; `resourceCount` is independently the declared reference count, not proof of readable attachments. Keep `omittedFields` and non-supported models visible. Summary model classification does not grant valid-record or write authority; selection uses `read({address})` for current complete content and its current fingerprint. Query coverage and direct footprint retain their existing distinct meanings.


Current source hosts can call `discoverCurrentFeedbackSession({origin, fetch?})` to read the actually configured current-file provider identity before displaying an original-address continuation. Discovery is only a same-origin GET; opening the full client still checks the returned project/instance, and every RPC retains the instance header. A supplied stale header is refused even for session reading. This does not grant a native root: `locate` and fresh native binding remain separate.
