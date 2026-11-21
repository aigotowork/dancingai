# Persistent context API

Configure `createLocalFeedbackApplication` from `@dancingai/api/local-feedback/node` with its original roots plus:

```ts
context: {
  rootDirectory: '/absolute/existing/configured/root',
  directory: 'contexts',
  allowedOrigins: ['http://localhost:3000'],
}
```

The directory is host-owned configuration, not HTTP input. It must be a dedicated relative subtree covered by the original writable root's scan and Resource placement. The binding borrows that root's existing owner and ordered write lane. It adds no listener or database. `createContextBinding({resources,directory,allowedOrigins}, origin)` is also exported from `@dancingai/api/context/node` for explicit host composition; the supplied Resource port must enforce original root/path authority.

The original loopback listener enforces Host admission and exact configured browser origins on `/api/v1/context/*`. Same-origin writes are allowed. No-Origin local Agent GET reads are allowed; no-Origin POST writes are refused. Browser origins do not inherit access from other route policies. Preflight permits only GET/POST and Content-Type. Context drains before the borrowed root closes.

`@dancingai/api/context` exports the browser-safe client:

```ts
const client = createContextClient({origin: 'http://127.0.0.1:5440'});
const reply = await client.importCapture({capture: {snapshot, structure}});
// In a real browser, fetch supplies its actual Origin. Node write callers must
// explicitly supply an admitted Origin through the optional fetch adapter.
if (reply.result.state === 'saved') {
  const {resourceAddress} = reply.result.reference;
  const summary = await client.read({resourceAddress});
  const images = await client.read({resourceAddress, lane: 'visual'});
}
```

Saved replies contain an absolute `readUrl` tied to the original listener and manifest address. GET that URL for a summary; append `&lane=snapshot|structure|source|state|visual` for a specific retained lane. Keep the configured port stable across restarts if copied URLs must remain resolvable. Source returns original source-location metadata, not live source contents. Responses distinguish missing/unavailable lanes and never recapture.

On a host with portable Feedback uploads, upload each original image as binary with
`openFeedbackClient(...).uploadAttachment({spaceId, requestId, name, mediaType, bytes, purpose: 'context-image'})`.
Use the selected project and actor for both calls. Check an uncertain upload with
`lookupAttachmentUpload` using the same upload request ID. After the upload is saved,
include its `attachment.resourceId` in the Context import:

```ts
await client.importCapture({
  capture: {snapshot, structure, visual: [{role: 'page', basis, capturedAt, mediaType, resourceId}]},
});
```

The HTTP import saves the manifest and checks that each reference identifies an
original image uploaded by the current actor. It never accepts inline image data.
Standalone Context bindings without a Feedback upload provider can retain
nonvisual captures over HTTP. In-process capture and offline export still keep
their original image data. Authorized visual reads and direct image links continue
to return the original bytes.

Failures preserve the original import steps and write effect; lost transport
throws `ContextTransportError` with `originalRequest`. Keep the original request
and do not retry an unknown import automatically. The Context Resource address is
the durable identity; the Context import does not offer its own UUID idempotency.

`src/context/contract.ts` projects canonical Context schemas into executable HTTP operations. `scripts/generate-context.mjs` derives `protocol/context.json`; the public client validates against the same live schemas. Inspection's canonical validators check capture and lane values, in addition to the API envelope guards. Bodies are bounded at 8 MiB plus envelope overhead, responses at 12 MiB, clients at 15 seconds. Provider limits also cap nodes, images and JSON complexity.

Acceptance: `node --test test/context*.test.mjs` covers the actual local listeners,
original lanes, binary upload and exact image read after restart, project and actor
admission, unsafe inputs, and drain before provider disposal. Portable service
tests also live in the Inspection context package.
