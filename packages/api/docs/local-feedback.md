# Directory-native local Feedback

This named API serves explicit filesystem/source and original Document grants, including Governance source workspaces and Inspection Page file consumers. The unified product uses the [common service](../../../products/inspection-central/docs/local.md) and [portable Feedback client](feedback-service.md); this specialist seam does not advertise another default product UI or registry.

Current session and RPC envelopes use `local-feedback/v2`; application routes remain `/api/v1/local-feedback/...`. Version 2 changes list payloads to explicit `CurrentRecordSummary` values. Deploy API, Workbench, Page and Browser clients together (and the coordinated CLI/Editor capability consumers); v1 discovery is rejected and there is no full-record list fallback. A mismatched or lost mutation response still retains unknown outcome and never permits replay.

`@dancingai/api/local-feedback/node` opens existing local directories without a Feedback Project database or initialization. Its public binding composes into an explicitly owned source host listener; the source-host application helper accepts optional Inspection bindings. Page recording configuration is retired.

```ts
import {createLocalFeedbackApplication} from '@dancingai/api/local-feedback/node';

const app = await createLocalFeedbackApplication({
  roots: [{directory: '/absolute/repository', label: 'Repository',
    pageOrigins: ['http://localhost:4301'],
    // Optional original-Document witness; return false after navigation/revocation.
    admitDocument: ({document}) => currentDocuments.has(document.documentId)}],
  extensionOrigins: ['chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'],
  runtimeOrigins: ['http://localhost:4301'],
  pageClientOrigins: ['http://localhost:4301'],
  // inspection: createLocalInspectionBinding({...actualRuntimeOptions})
  port: 4567,
});
const origin = await app.start();
// On exit, stop callers, await app.close() and app.whenClosed(), then close borrowed readers.
```

Roots must be existing absolute directories. `.icomment.yaml` is read within the explicit workspace; neither URL nor request body can change the filesystem root. Roots have fresh permission handles after restart. Exact Page origins see only configured roots; configured extension workers can select roots unless `allowExtensions:false`. The same-origin Workbench can read configured roots. `runtimeOrigins` and `pageClientOrigins` authorize different Inspection sockets and do not create a Feedback Project. A real Inspection runtime namespace remains independent.

An Extension or Page can open a configured Workbench HTML asset by top-level GET navigation (`Sec-Fetch-Mode: navigate`, `Sec-Fetch-Dest: document`). The listener still requires its exact Host and serves only that static asset, including the `/` index alias; a claimed API or WebSocket path cannot use this exception. Opening the UI grants no API access: discovery and binding retain their original Origin, root and Document checks. Cross-site fetches, iframe loads and writes do not gain static-navigation admission.

```ts
import {openLocalFeedbackClient} from '@dancingai/api/local-feedback';

const connection = await openLocalFeedbackClient({origin});
const root = connection.session.roots[0];
const choices = await connection.directories({rootId: root.rootId, directory: '.'});
const selected = await connection.bind({rootId: root.rootId, directory: 'admin',
  document: {documentId: actualDocumentId, url: actualUrl}});
const outcome = await selected.save({requestId: crypto.randomUUID(), content: comment,
  observation: {capturedAt: capturedAt, selection: actualSelection, facts: actualFacts},
  materials: [{name: 'page screenshot', state: 'available', mediaType: 'image/png', base64: actualImageBytes}]});
```

Browser fetch supplies its own Origin; Node consumers/tests explicitly pass `clientOrigin`. Page/Browser captures original facts and bytes using their public Inspection preview or ordinary-page capture. The API creates no Runtime Issue and does not recapture missing evidence. `observation.runtime` retains original scope/preview provenance when present. Missing images/source mappings use explicit unavailable materials. A save requires a Document binding; omit `document` for directory-only discussion. Replace clients and fence late results after navigation or root changes, and call `selected.revoke({})` to stop the original grant.

`save` imports each material through the public Feedback resource capability (bytes, then Resource), then writes one Annotation using shared c100 allocation. A saved result may have gaps. Refused means the Annotation was not written; materials or Resources can already exist, and their known paths/gaps are returned. Unknown retains original request and known paths. Client and host never automatically retry unknown writes. Same-process repeat of the identical request ID returns the retained result; a changed intent with that ID is refused. This is not a durable receipt or a cross-file transaction.

`list({scope:'directory'|'subtree'})` selects storage ownership and returns `CurrentRecordSummary` items. `target({file,includeAncestors:true})` uses the canonical `summaries({kind:'annotations',match:'context',file})` query and retains each summary's `applicability` for direct/ancestor presentation. Neither list operation returns full records or hydrates bodies to provide preview. `read({address})` directly opens the exact current carrier; `responses({address,limit?})` independently queries external replies. `discussion` retains the combined wait for noninteractive callers. `reply` and `setStatus` are separate effects. `materials({address})` returns original page facts, acquisition gaps after restart; it is null for ordinary comments. Attachment lists and bytes always come from canonical `resources`/`readResource`, including comments and replies created by the CLI. No private page material list or `readMaterial` compatibility operation remains.

Each configured root owns one async `createFeedback({...input,storage:{kind:'files'}})` lifecycle from `@dancingai/feedback/node`. The API closes all owners after admitted HTTP work and writes drain; a later root or host construction failure also closes earlier owners. Direct record, nonrecursive directory, Resource and material reads use bounded Storage operations and never open or wait for the query index. Subtree, target and reverse-response discovery use the same owner's lazy maintained xschema context. The API supplies finite read budgets without a listener-wide read lane or a full-to-nearby fallback.

Direct results identify their finite observed footprint with `direct:{kind:'direct',paths}` and have no xschema observation receipt. Optional `embeddedResponses` contains only replies from the opened carrier. Interactive consumers render the body, carrier replies and resources immediately, while `responses` has separate pending/failure/coverage state. Merge replies by full canonical address and retain original sequence; missing or failed external queries never establish an empty or complete discussion.

Ordinary HTTP reads do not force index maintenance. An explicit **refresh index** action can pass `refresh:'force'` to `responses`, `target`, `discussion`, or subtree `list`. A directory `list` and `read` reread current files directly. External CLI edits can therefore be read immediately at an exact address; discovery uses the maintained index's freshness policy, with stale observations and failures preserved until reconciliation. `feedback.query` in a root configuration selects that policy; it is not client-supplied filesystem authority.

Generated durable refs use `./` or `../` relative to their carrier. Page metadata contains no attachment registry; it uses the page target Resource carrier as its explicit reference base; API responses resolve paths relative to whichever root the reader currently selected. Saving through an Admin root and reading through its parent repository therefore preserves the same physical target, material and discussion.

Independent composer submission uses the same directory binding and one public operation, without selecting a page or object:

```ts
const selected = await connection.bind({rootId: root.rootId, directory: 'admin'});
const result = await selected.submitFeedback({requestId: crypto.randomUUID(),
  content: 'Feedback text', author: 'Reviewer',
  materials: [{name: 'references.json', purpose: 'content', state: 'available',
    mediaType: 'application/json', base64: actualReferenceBundleBytes}]});
```

`submitFeedback(LocalFeedbackSubmitInput)` imports supplied materials through the original Resource owner, then creates one directory-targeted Annotation. Body-only submissions create no Resource. It never creates a page target, observation or Runtime Issue. Existing selected Resources may be passed in `resources`; JSON references and attachments retain their exact original bytes. If the binding already includes a Document, its original admission checks still apply.

The result reuses `LocalFeedbackSaveResult` with materials, gaps and the saved read recipe; `target` is absent on this path. A partial import may leave original bytes and a visible material gap even when Annotation publication succeeds or is refused. Unknown transport preserves `LocalFeedbackSubmitIntent`; the overloaded `localFeedbackSaveIntent` compacts both page-save and standalone-submit inputs without inventing observation data. Same-process identical request IDs read back the retained outcome; changed input conflicts, and unknown calls are never retried automatically. The original page-bound `save` remains available.

Ordinary attachments require only a directory binding, with no Document or observation:

```ts
import {prepareLocalFeedbackResource} from '@dancingai/api/local-feedback';

const directory = await connection.bind({rootId: root.rootId, directory: 'admin'});
const payload = await prepareLocalFeedbackResource({name: file.name,
  mediaType: file.type || 'application/octet-stream', bytes: new Uint8Array(await file.arrayBuffer())});
const imported = await directory.importResource(payload);
if (imported.state === 'returned' && imported.result.ok) {
  const resource = imported.result.value.address;
  const comment = await directory.createAnnotation({requestId: crypto.randomUUID(), content: '', resources: [resource]});
  if (comment.state === 'saved') {
    const links = await directory.resources({address: comment.address});
    const bytes = await directory.readResource({address: comment.address, resource});
    await directory.reply({requestId: crypto.randomUUID(), address: comment.address, content: '', resources: [resource]});
  }
}
```

`importResource` is an independent effect and never creates or links a message. Its `state:'returned'` wraps canonical `CurrentResourceImportResult`; inspect `result.ok`, `result.effect` on failure and every `result.steps` entry. In particular, byte persistence can succeed while Resource creation fails (`partial`), or an attempted file can have an `unknown` outcome. Preserve those original paths, without rollback or automatic retry. Transport `state:'unknown'` retains the compact `originalRequest` (requestId, filename, MIME type, length, SHA-256), never base64. `localFeedbackImportIntent` and `localFeedbackSaveIntent` are public pure helpers for consumer-owned recovery storage. The latter is also suitable when an extension message loses its result. Large upload envelopes must not be stored in UI recovery state.

`prepareLocalFeedbackResource` also accepts optional `source: JsonObject`, the original domain's descriptive provenance. Preparation validates and copies it before asynchronous hashing; import persists the same source on the canonical Resource, and compact unknown intent retains an independent copy. A changed source with an existing requestId is a different intent and is refused. Existing uploads without source remain valid. The description grants no path, URL, Document or execution authority; it may be inspected through ordinary resource descriptions without fetching attachment bytes. Original material content still requires explicit `readResource` and the producing domain's codec. Do not embed image or recording bytes in source.

`resources({address})` returns canonical `CurrentResult<CurrentResourceLinks>` for Annotation.resources or Response.outputs. Each slot preserves its original ref and descriptor failure. `complete` describes descriptor coverage, not verified bytes. `readResource({address,resource})` requires that same current relationship and admitted root/scan, returning `CurrentResult` with either `state:'bytes'` (base64, length, SHA-256, verification flags, current file path) or `state:'external'` (an unfetched URI). Missing files and declared length/digest mismatches are failures. Reads are explicit: listing never loads attachment bytes.

`attachResource` and `detachResource` take `{requestId,address,resource}` and return the ordinary mutation result. Each changes only the selected message relation, leaves bytes and other messages intact, and does not change status. An unknown mutation retains the original `requestId`, known `address` and immutable `originalRequest` input; it never authorizes replay. An empty-body message cannot lose its last Resource. `createAnnotation` and `reply.resources` accept resource-only content, reject completely empty messages, and validate selected Resource descriptors. Imported zero-byte files are valid. Arbitrary MIME essences and binary content are supported, up to 8 MiB per file and 20 MiB per JSON envelope; preview formats are a UI choice, not a storage limit.

Page/Browser saves distinguish user content from acquisition evidence: explicit selected/pasted files use `materials[].purpose:'content'` and retain the original filename. Automatic observation/preview/screenshot materials use `purpose:'evidence'` (the default). Empty comment text requires a successfully imported content Resource or an explicit `save.resources` selection; automatic evidence cannot rescue failed user content. `save.materials` in the result records this attempt's actual import outcomes and canonical per-step failures, but is not persisted as another attachment registry.

Host scan checks apply before reading bytes or changing messages. Import requires the complete destination storage directory within the configured scan; a partially excluded destination is refused before byte creation. Revocation stops queued effects, and shutdown drains admitted operations before releasing providers. References remain carrier-relative, so parent/child roots and restart resolve the same original files.

The returned `recipe` comes from the formal `@dancingai/cli/current-files` helper. It contains `executable`, literal `argv` and a quoted `command`, with an explicit workspace base. Copying is inert and feedback content is never shell code.

When Inspection is mounted, discovery includes `session.inspection.clientPath`; `connection.runtimeSessions({})` returns its actual current sessions. Select the original namespace/session for Document proof. WebSocket `/client?instanceId=...` checks the same host generation and its separately configured Origin.

Executable Zod/oRPC declarations in [the public contract](../src/local-feedback/contract.ts) own all bound operations, three connection operations, HTTP routes and wire envelopes. Public types and source validator guards derive from these declarations and the canonical Feedback schemas. They retain the original grant adapter and are not an unrestricted Service client. `localFeedbackContract`, `localFeedbackConnectionContract`, `localFeedbackHttpContract` and `localFeedbackWireSchemas` are public browser-safe exports. Source validators preserve their existing names.

Build API first, then run `node scripts/generate-local-feedback.mjs` and `node scripts/generate-local-feedback.mjs --check` to project the two protocol JSON files; this generator does not rewrite validators or extract TypeScript types. Focused Node evidence includes `test/grant-adapters-contract.test.mjs`, `test/local-feedback-resources.test.mjs`, `test/resource-transfer.test.mjs`, `test/local-feedback.test.mjs`, `test/lifecycle.test.mjs` and `test/inspection-instance.test.mjs`. During the contract upgrade, the dedicated final validation agent owns builds, generation and test execution.

## Reviews, fixed sharing and human decisions

The same selected client exposes `createReview`, `setReviewMembers`, `reviewMembers`, `previewShare`, `submitShare`, `readShare`, `readShareAsset`, `observeDecision`, `readHandling`, `compareDecision`, `reportHandling` and `decideHandling`. Inputs and results reuse the public Feedback sharing/decisions schemas through `LocalFeedbackOperations`; the same native declarations drive HTTP validation and OpenAPI schemas. These operations belong to directory-native Feedback. The older Project-bound current discussion routes retain their original reads/recovery contract and do not acquire another copy of these services.

```ts
import {localFeedbackHandlingAddress} from '@dancingai/api/local-feedback';

const basis = await selected.observeDecision({feedback: originalAddress});
if (basis.ok) {
  const intent = {requestId: crypto.randomUUID(), address: localFeedbackHandlingAddress(selected.binding),
    basis: basis.value, author: 'Implementer', explanation: 'Changed the implementation and checked the result.'};
  // Store this intent and selected.binding before dispatch; call once for an explicit action.
  const report = await selected.reportHandling(intent);
  if (report.state === 'returned') {
    // result.ok and each result.steps entry describe the distinct statement and status effects.
    displayHandlingResult(report.result);
  }
}
```

`localFeedbackHandlingAddress(binding)` suggests one fresh standalone YAML address under the selected directory without reserving or creating it. Retain that address and the full original basis after an unknown result. For confirmation, observe the same feedback with the selected processing address, then call `decideHandling({...intent,choice:'confirm'})` with the person's explanation. Reopening is a separate explicit `choice:'reopen'`. Ordinary `reply` and `setStatus` do not create handling facts. `readHandling` distinguishes ordinary content, valid handling and malformed handling; `compareDecision` preserves status-only versus content changes and missing material knowledge.

Every new write result contains `scope:LocalFeedbackBinding` and `originalRequest`. `state:'returned'` means the server returned a validated canonical result; it can still contain `ok:false`, `effect:'partial'|'unknown'` and independent `steps`. A processing record can be saved while its status is not attempted. A fixed attachment can be saved while manifest creation is refused. Transport `unknown` has no invented canonical steps. `refused` guarantees only this invocation was not dispatched. The SDK never retries; after root/Document changes unmount the old interaction, keep its original recovery data, and select a new binding explicitly. A later file read proves present content, not the original attempt's completion.

```ts
const review = await selected.createReview({requestId: crypto.randomUUID(), address: 'admin/review.yaml',
  title: 'This round', content: 'Selected feedback', members: selectedAddresses});
const selection = {kind: 'review' as const, address: 'admin/review.yaml'};
const preview = await selected.previewShare(selection);
if (preview.ok) {
  // Show member order, missing slots, replies and resource coverage before explicit submission.
  const shared = await selected.submitShare({requestId: crypto.randomUUID(), selection,
    destination: 'admin/round-1.feedback-share.json', title: 'This round', expectedVersion: preview.value.version});
  if (shared.state === 'returned' && shared.result.ok) {
    const original = shared.result.value;
    const fixed = await selected.readShare({address: original.address, expectedDigest: original.digest});
    // For a copied resource in fixed.share.content.resources, explicitly call:
    // selected.readShareAsset({address: original.address, digest: original.digest, asset: copied.asset})
  }
}
```

Review member inputs use canonical workspace-relative addresses. The provider stores carrier-relative refs, preserves order and missing slots, and rejects duplicate Review refs. Explicit `{kind:'addresses',addresses}` sharing can retain repeated slots. Preview is read-only and is not a persisted plan; submission resamples and may refuse a changed `expectedVersion`. Editing the Review does not change a fixed share.

`readShare` invokes the public bounded manifest reader; `readShareAsset` requires that manifest's digest and a declared asset ID, verifies one fixed asset and returns `{base64,byteLength}`. Neither operation reads the original source, follows a target, fetches an external URI or accepts arbitrary attachment paths. Original root scan and live Document permission apply to every borrowed read/create. Share destinations and new handling/review carriers must be standalone files within the selected directory or subtree. Partial files remain at their exact reported step addresses; no rollback or automatic reuse occurs.

For a focused host composing its own listener, `/local-feedback/node` also exposes `createLocalFeedbackBinding` and `HostBinding`. Supply that listener's origin and original generation, enforce its Host/Origin policy including `binding.allowsOrigin`, stop admission, await drain, then dispose. This reuses all routes and domain operations without a second listener or Project initialization. Application hosts that need no extra routes should keep using `createLocalFeedbackApplication`.

Focused verification after API build and generation: `node scripts/generate-local-feedback.mjs --check` checks reproducibility without rewriting other domains; `node --test test/local-feedback-domain.test.mjs` checks domain integration. The tests use real temporary providers, loopback HTTP/SDK, independent readers after host close, Document withdrawal between effects and deliberately lost replies. Consumer UI acceptance remains with the Workbench/Browser/focused-host owners.

Each summary contains `kind:'summary'`, the exact address/schema/model, source fingerprint when available, and optional bounded description/status/author/role/time/preview/target fields. Missing preview means it was not supplied, not that the message has no text. Render description or address as fallback; `resourceCount` is independently the declared reference count, not proof of readable attachments. Keep `omittedFields` and non-supported models visible. Summary model classification does not grant valid-record or write authority; selection uses `read({address})` for current complete content and its current fingerprint. Query coverage and direct footprint retain their existing distinct meanings.

## Native conversation submissions

New Page directory submissions use `submitConversations`, `lookupSubmission`, `readConversation` and `listConversations` from the same admitted client. Their executable [local projection](../src/local-feedback/schema/conversations.ts) derives from the [Feedback conversation contract](../../feedback/docs/conversations.md). The binding supplies the selected directory; the caller cannot choose another write root. Existing `save`, `submitFeedback`, Annotation addresses, fixed shares and history retain their original meanings.

```ts
const request = {requestId: crypto.randomUUID(), conversations: [{
  id: 'topic-1', title: 'Layout', annotations: [
    {id: 'spacing', draft: {content: 'Increase the spacing.', metadata: {
      schema: 'feedback-annotation' as const, status: 'open', target: {kind: 'directory' as const, ref: selected.binding.directory},
    }}},
    {id: 'reference', draft: {content: '', metadata: {
      schema: 'feedback-annotation' as const, status: 'open', target: {kind: 'directory' as const, ref: selected.binding.directory},
    }}, attachments: [{name: 'reference.png', mediaType: 'image/png', base64: actualImageBytes}]},
  ],
}]};
const receipt = await selected.submitConversations(request);
// Persist the original request identity before explicit dispatch. Never retry an unknown write.
if (receipt.state === 'returned' && receipt.result.ok) {
  displayOriginalSteps(receipt.result.value); // complete/partial/unknown and every native step
}
const original = await selected.lookupSubmission({requestId: request.requestId}); // read only
```

One submission can contain multiple Reviews/conversations, each with ordered independent Annotations. Per-comment attachment bytes are projected to the native owner; it owns Resource creation, carrier-relative references and the durable original-request journal. At most 100 conversations and 100 total comments are accepted by the native owner, with 12 attachments per local comment and 8 MiB per attachment. Attachment-only comments require actual bytes; a title alone supplies no comment. Supplying an existing `conversation.address` explicitly appends to that Review. Existing Annotation IDs are never inferred to be conversation IDs.

`LocalFeedbackConversationResult` is a grant/transport envelope with `scope` and a compact `originalRequest`. Attachment intent retains its name, media type, length and SHA-256 digest; transport bytes are omitted. `returned.result` is the native conversation delivery, including journal identity, signature and each bytes/Resource/Annotation/Review effect. `returned` alone does not establish success. `unknown` retains uncertainty without invented steps; `refused` means this invocation did not dispatch. Neither a read failure nor a changed-intent refusal proves an earlier original request had no effects. A `null` lookup does not authorize replay.

Each native I/O rechecks the original Origin/root/Document grant and configured scan. New destinations remain in the selected directory or subtree. Lookup also checks the original Document identity. A fresh grant can observe the original receipt in the same admitted directory; changed authority is not transferred through a journal. The outer binding retains its existing write lane and same-process attempt cache, while Feedback remains the sole durable business journal.

Page maps each `PromptContent` to one conversation and its retained comments followed by its nonempty current editor to distinct Annotations. Comment IDs and material markers stay local to their comment. Frozen typed contexts, original retention references, source metadata and acquisition gaps remain in each comment's material bundle; remote retained addresses are evidence, never local Resource identities. The host's `prepareSubmission` runs once before dispatch, with its materials assigned to the first conversation's current/last comment. Unresolved preparation rejects before dispatch. Partial/unknown results stay in the existing tab journal with the frozen original draft snapshots and complete receipt; lookup never recaptures, prepares or resends. A tab that cannot retain recovery data refuses dispatch. Page history reads native conversation membership alongside the existing Annotation list.

Source checks use temporary stores and no shared output builds: `test/local-feedback-conversations.test.mjs` covers real HTTP batches, independent progress/resources, immutable requests, lost replies and grant fencing. `packages/page/test/file-feedback-conversations.test.tsx` covers the actual local FeedbackPanel/Notes consumer, frozen multi-comment batches, preparation, original lookup and visible receipts. Root integration owns protocol generation and browser acceptance.
