# Original history HTTP composition

The canonical query contract is [contract.ts](contract.ts). `@dancingai/api/feedback-history` exports `openFeedbackHistoryClient`; `/feedback-history/node` exports `createFeedbackHistoryBinding`. Neither opens storage or configures user roots. Hosts first acquire explicitly selected `FeedbackHistoryReader` instances using the public application reader, then borrow them into one loopback listener.

```ts
const application = await createLocalFeedbackApplication({
  roots: [{directory: currentRoot}],
  pageReview: scope => createFeedbackHistoryBinding({
    ...scope, readers: selectedHistoryReaders, closeReaders: true,
  }),
});
```

If `pageReview` already has retained Inspection routes, the host combines its two public bindings: concatenate their nonoverlapping `routes`; dispatch to each until handled; stop both; drain both; then dispose both. This uses the existing generic binding slot and introduces no new cross-origin grant. Fixed products are unchanged. `closeReaders` defaults to false; the original owner otherwise closes readers after binding disposal.

All routes are GET under `/api/feedback-history/`:

| Route | Input |
| --- | --- |
| `sources` | None; returns `feedback-history/1`, host instance and explicit source selections |
| `list` | source, snapshot, instance, optional kind/id/annotationId/resourceId/workflow/offset/limit |
| `read` | source, snapshot, instance, exact kind/id/version |
| `review` | source, snapshot, instance, exact review id/version |
| `evidence` | source, snapshot, instance, exact owner kind/id/version, evidence and revision |

The binding requires same Host/Origin, rejects cross-site fetch, caps concurrent calls at 32 and JSON responses at 24 MiB, and drains before disposal. `source`, `snapshot` and `instance` must exactly match. Non-GET routes return 405; missing or stale source identity returns 409. It does not grant extension access, inspect identity from query strings as authorization, or expose receipt recovery. Browser Native/IDB recovery is a separate original-profile adapter.

The typed client validates source discovery, canonical values and returned record identity, limits response bytes, has a 30-second read timeout, and offers no mutation/retry method. Original byte results encode only explicitly requested evidence. Current files and newly fixed sharing continue through their existing public services.

Consumer proof: focused actual Chrome and HTTP tests in `apps/feedback-workbench/test/focused.test.mjs`; the same test also mounts this binding in the common API factory. Workbench page navigation belongs to its own Task, not these protocol checks.

The UI's complete locator additionally carries original Review and target-revision IDs. They constrain presentation after the exact record response; a relationship mismatch is displayed without reading another record. HTTP read identity remains source/snapshot/kind/id/version; it cannot substitute a newer or differently owned record.
