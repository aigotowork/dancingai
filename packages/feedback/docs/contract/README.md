# Feedback contract

`@dancingai/feedback-contract` owns the current public Zod values, oRPC operations and host projection metadata. It imports no Provider, storage or Node resources. The `/schemas` subpath exposes values without importing oRPC; `FeedbackClient`, `FeedbackInputs` and `FeedbackOutputs` derive from `feedbackContract`.

```ts
import {feedbackContract, type FeedbackClient} from '@dancingai/feedback-contract';
import {createFeedbackProvider} from '@dancingai/feedback/node';

const provider = await createFeedbackProvider({cwd: '/workspace', storage: {kind: 'files'}});
try {
  const client: FeedbackClient = provider.client;
  await client.annotations.create({directory: '.', draft: {
    content: 'Please include the failure case.',
    metadata: {schema: 'feedback-annotation', status: 'open', target: {kind: 'directory', ref: '.'}},
  }});
} finally {
  await provider.close();
}
```

Every operation accepts one named JSON object, including `{}` for `info` and optional-argument reads. Byte fields use arrays of integers from 0 through 255; the Provider converts to/from the original `Uint8Array` ports. Domain checks still validate references, resource integrity, aggregate limits and current source comparisons. Schema validation and descriptive author strings grant no authority.

`@dancingai/feedback/provider` exports `bindFeedbackContract`, borrowing an existing common `Feedback` instance or resolving it from host context. `authorize` admits each operation; `creationAdmission` and `decisionAdmission` retain the original precise Service write/read gates; `discussionAdmission` checks ancestors. `queryOptions` supplies a native progress observer from host context without serializing callbacks. The host owns borrowed resources and authentication. `createFeedbackProvider(input, options?)` instead owns one selected original owner and supplies `{router, client, close}`; close stops admission and drains accepted calls, including host admission waits, before closing that owner.

## Current work observation

`feedback.observeCurrent` is a short, read-only page operation for the first watch profile. It includes existing current Annotation candidates whose exact open-vocabulary status matches the requested `selection.statuses` (default `['open']`). `selection.prefix` selects its exact address, `/` descendants and `#` members; omit it or use `''` for the owner's admitted population. The normalized selection JSON is limited to 8192 UTF-8 bytes so a returned continuation remains acceptable on the next call. A page returns bounded summaries and a source `coverage`; it never returns a fixed snapshot, changes Feedback status, records a consumer acknowledgement or proves that an absent candidate was deleted. Exact fields and limits are owned by [the native schema](src/schemas/observation/index.ts).

```ts
let continuation: string | undefined;
for (;;) {
  const page = await feedback.observeCurrent({
    selection: {statuses: ['open']},
    ...(continuation ? {continuation} : {}),
    limits: {maxItems: 50, maxScanned: 200, maxBytes: 262144},
  });
  if (page.state === 'reset') { continuation = undefined; continue; }
  if (page.state === 'error') throw new Error(page.message);
  for (const candidate of page.items) {
    // Read the full record and required materials through the normal owner before dispatch.
    console.log(candidate.address, candidate.status, page.coverage.complete);
  }
  if (page.roundEnd) break;
  continuation = page.continuation;
}
```

Continuations are opaque and bound to the owner epoch, effective host scope and normalized selection. `reset` requires a new round; a caller must not jump to a newly issued continuation. `coverage.complete === false`, diagnostics, omitted fields and `roundEnd === false` remain visible and do not mean “no more feedback.” Each consumer keeps its own progress; the operation does not modify a server-side cursor. A page can miss a record created and removed between observations, and cannot replay edits or replies. Files use the existing maintained source query and report its partial/invalid coverage; SQLite uses address-keyset scanning over the current schema without adding an outbox or history table.

Continuation positions admit addresses of at most 16384 UTF-8 bytes. An overlong external file-member address produces `source_unavailable` instead of an unusable continuation or a false completed round; narrow or repair that source before continuing.

Native callers can pass `{signal, scope, admit}` as the second argument to the owner method. `scope` is a non-secret effective-authority identity and `admit(address)` rechecks candidate access. Contract hosts provide these through `FeedbackContractBinding.observationOptions(context)`; credentials and scope never come from observation JSON. Cancellation stops the short read and drains admitted source work and host admission; a Host must keep its admission callback finite. Synchronous SQLite work ends before cancellation returns. Cancellation does not revoke data already returned or cancel an already completed Feedback write. [Scenario cases](../application/.docs/observation.md) and [the implementation Task](../../../products/.controller/inspection-integration/implementation/feedback-observation.md) distinguish authored checks from execution evidence.

Results retain native `ok`, `error`, `effect`, `steps`, coverage and diagnostics. Partial and unknown results never authorize automatic replay or rollback. Query subjects retain structured path/part identity, and provenance, observations, quality counts and receipts have explicit schemas matching the native query owner. Local query evidence omits undefined optional fields using JSON transport semantics. These observations are not access tokens. `info` retains file workspace configuration/placement/rules/scan when supplied and returns only actual SQLite workspace fields. Paths are asynchronous operations using the selected storage policy and do not prove existence or grant access. Fixed shares retain their original identity; independent history/Packet readers keep their separate public entrances.

Observation capabilities retain the native `entry`, `format`, `presence`, `metadata`, `text`, `markdown` and `identity` counts. Demand, reason and failed-attempt capability names use the same set; a transport must not strip the entry/format evidence or synthesize absent counts. Application's public payload type checks compare native and wire capability keys in both directions.

Optional query and record fields use omission-only schemas: a present field must carry its declared value. Metadata intersects its declared fields with the JSON object schema, retaining and checking arbitrary JSON extensions. The inferred public types support strict consumers with either setting of `exactOptionalPropertyTypes`; the native payload fixture checks both modes without widening JSON to include `undefined`.

When remote write transport is interrupted or its result cannot be validated, the API Client reports the declared `OUTCOME_UNKNOWN` error with `{path: string[], originalRequest: JSON}`. Preserve that exact request for inspection; the error does not authorize replay. This transport uncertainty leaves existing domain result/effect/step meanings intact.

Operation coverage, implementation handoff and actual static-check limits belong to the [assigned Task](../../../products/.controller/inspection-contract-upgrade/tasks/feedback.md). Tests are authored in `test/contract.test.mjs` and Application's `test/contract-provider.test.mjs`; the dedicated validation owner executes them after dependency preparation and source builds.
