# Unified conversations

`@dancingai/feedback/model` is the browser-safe source of Annotation, Response,
Resource and Review values. `FeedbackAnnotationState` validates construction and
owns independent handling commands with an expected revision. `FeedbackConversation`
validates an original Review and owns ordered append and member progress.
`FeedbackSubmission` owns the ordered claim, dispatch uncertainty, per-effect results
and terminal completion/refusal knowledge; a terminal/interrupted effect cannot be re-armed. These
objects clone their inputs and snapshots. Binding-independent identity validation
preserves existing Inspection IDs, including colons; file and SQLite adapters keep
their original address admission. A model object grants no access to a file or blob.

`Feedback.conversations` and `feedbackContract.conversations` expose create, append,
submit, reply, read, list and lookup. Exact inputs/results derive from
[src/contract/schemas/conversations.ts](../src/contract/schemas/conversations.ts);
[service declarations](../src/services/conversation-contracts.ts) publish native
callbacks and observation types. Both existing storage facades implement the same
capability using their original writer lane, reader, byte store and lifetime.

The portable API consumes this facade through its Feedback service provider. Local
file consumers use [LocalConversations](../../api/src/local-feedback/conversations.ts),
which supplies the selected directory and original local grant, projects base64
attachments to native bytes, and delegates submit/lookup/read/list to the same
capability. Its executable transport schemas compose native declarations; its
returned/refused/unknown envelope retains request intent without inventing a
server/space identity or a second business journal. Local read errors preserve a
previously unknown outcome.

```ts
const result = await feedback.conversations.submit({
  requestId: 'original-request', directory: '.',
  conversations: [{id: 'topic', title: 'Navigation', annotations: [
    {id: 'contrast', draft: {content: 'Increase link contrast.', metadata: {
      schema: 'feedback-annotation', status: 'open',
      target: {kind: 'file', ref: 'src/navigation.tsx'},
    }}},
    {id: 'capture', draft: {content: '', metadata: {
      schema: 'feedback-annotation', status: 'open',
      target: {kind: 'file', ref: 'src/navigation.tsx'},
    }}, attachments: [{name: 'observation.txt', mediaType: 'text/plain', bytes: [65]}]},
  ]}],
});
if (result.ok) {
  // Retain the full receipt, including bytes/descriptors and any unknown effects.
  const comments = result.value.steps.filter(step => step.kind === 'annotation');
  const conversation = result.value.steps.find(step => step.kind === 'conversation');
}
```

Conversation list rows retain the Review's original title and content preview. If both those fields and its description are empty, an optional `memberPreview` carries `{address, text, truncated}` from its first declared Annotation: at most 160 Unicode code points of title, description or content. This is display text with explicit member provenance, not a persisted Review title. The member is separately admitted and validated; missing, invalid or denied members supply no preview. Named conversations do not read members for display, repeated first-member addresses share a read within the request, and list never invokes full conversation/discussion/attachment reading. Select a row for fresh detail and progress.

One conversation is an existing Review with ordered Annotation references. Member
status is the only handling state; conversation progress is derived. `read` retains
ordered missing/invalid slots and combines Review and member Responses while keeping
each reply's original ancestry. A response does not become an independently closed
member. `list` includes existing Reviews without rewriting them. Fixed shares,
historical receipts and standalone Annotation identities are unchanged.

Every input reference is a canonical selected-binding address. The native service
writes carrier-relative references where the file binding requires them. Returned
`step.address` is the stable instance-scoped object ID. Annotation step IDs are
`conversationInputId/commentInputId`; conversation step IDs are their input ID.
Attachment bytes and descriptors share `annotationStepId/attachment/index`.
Reply steps use `reply`, with `reply-sequence` for the root sequence reservation.
Destinations hash structured input IDs, so punctuation never creates path traversal
or conflates two address identities. Annotation IDs retain their old meaning.

Each request exclusively creates a Resource journal descriptor before any business
effect. Its `submission_format` and `submission` extension retain the signature,
stable planned addresses, per-step effects and optional descriptive request metadata.
The URI is an unfetched journal identifier. Before dispatching each effect, the
journal records uncertainty; after dispatch it records saved/none/unknown. The
journal itself uses existing record storage and requires no schema migration or
parallel API business store. Top-level request metadata is returned by lookup and
can retain the portable original request and actor/server/space provenance. Actor
fields are descriptive; the host authenticates authority separately.

The same request ID and content returns the original observation without dispatch,
including pending, rejected, partial and unknown requests. Different content fails
with `already_exists`. Lookup accepts the original `requestId` and `directory`.
A process loss after dispatch can leave an unknown step even when the object is
present. A failed journal update likewise retains uncertainty. Never resend or
infer non-execution from a missing receipt. The host must retain its original input
and effect-unknown response if the initial journal claim itself has an unknown
outcome. A new intentional operation requires a new request ID.

A native mutation `ok:false` means this invocation dispatched no new business
write. It does **not** establish that the original request has no effects: a
preclaim read/visibility failure can obscure an earlier saved or unknown claim,
and an ID conflict does not roll back its earlier request. In particular, a
failed lookup must not clear a previously unknown operation. Consumers preserve
unknown until an authoritative receipt exposes the original effects; error codes
alone never establish rollback. Postclaim business refusals return `ok:true` with
the receipt's explicit state and per-step effects.

Files and SQLite promise the same per-record effects, without a fabricated
cross-record transaction. Saved bytes survive descriptor refusal; saved Annotations
survive a later membership refusal. Reply sequence gaps survive body refusal.
Append and reply reservations reread their exact original basis before writing;
external file editors can still race between that comparison and an actual file
write. No cross-process compare-and-swap or durable aggregate atomicity is claimed.
Native decision operations retain their existing reviewed-basis safeguards before
changing status. `FeedbackAnnotationState`'s revision guard is pure; the containing
Inspection aggregate or persistence owner must serialize/persist its revision.

All native methods accept `FeedbackConversationOptions`. `admit` runs immediately
before each borrowed read/create/update/byte write, including journal and sequence
writes; throw to revoke that step. `accepts` limits exposed records for read/list,
append and lookup. Denied member bodies remain unavailable slots. Callbacks are
host-owned and excluded from the wire schema. Native contract bindings may supply
these through `conversationOptions(context)`; existing operation authorization still
runs before dispatch. Requests are snapshotted before entering the original lane.
Close drains admitted work and refuses new calls; file rebind revokes old facades
and checks the epoch again after asynchronous admission.

Bounds: at most 100 conversations and 100 comments in total, 20 attachments per
comment/reply, 8 MiB per attachment, and 32 MiB encoded complete input. Resource-only
comments require real validated supplied bytes or an existing Resource descriptor.
No external URI is fetched.

Run the scoped source check without changing shared dist:

```sh
pnpm exec tsc -p packages/feedback/tsconfig.json --noEmit --incremental false
node --experimental-transform-types --import ./packages/feedback/test/sqlite-query-source-loader.mjs --test packages/feedback/test/unified-conversations.test.mjs
```


## Compact new record names

Generated conversation/Annotation/Response names use `conv-`, `anno-`, `resp-` plus eight alphanumeric base62 characters (about 47.6 bits). Uniqueness is scoped by the selected directory and prefix. They remain deterministic for the original request and input item; exclusive record creation refuses an occupied address rather than overwriting it. Custom explicit addresses remain unchanged. SQLite default Annotation/Response allocation uses the same prefixes with eight random alphanumeric characters. File-mode ordinary note/reply allocation already uses shorter names and retains its existing policy.

Generated conversation attachments use 22 alphanumeric characters (128 digest bits): their shared resources/blob namespace and byte-write lifecycle remain distinct from exclusively created message records. Integrity digests, immutable-input signatures and native request-journal addresses keep full SHA-256. The journal namespace and original request identity are unchanged, so retries/lookup of historical 64-hex records return their original receipt and addresses without creating shortened duplicates. No migration, renaming or rewriting of historical links, members or attachment references occurs. Deterministic external-import identities remain unchanged to preserve reimport matching.
