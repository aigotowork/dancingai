---
schema: task
status: completed
agent: unified-feedback-page-service-sezire
description: Migrate Page service submission and recovery to unified conversation batches through one retained journal.
links: [../../../.docs/designs/unified-feedback.md, ./api.task.md]
---

# Page service submission

Own `packages/page/src/service-feedback`, `context-composer/service` and associated tests. Shared composer/Ideas contracts remain with kanoza; API/native contracts remain with dizero/hinu. No shared builds or runtime data changes.

Contract-first design: a substantive `FeedbackConversationAdapter` owns admission, comment/material projection, native request validation and complete/partial/unknown receipt projection. The Page controller retains the only original-request journal. One Idea maps to one conversation; single and selected-many sends use one batch operation. Retained/current comments keep their local marker namespaces. Attachment-only comments are valid; a conversation title alone is not content.

Recovery invariants: preserve old `FeedbackCreateInput` journals and exact legacy IDs; never reinterpret an Annotation ID as a conversation ID. Unknown/partial effects cannot dispatch, acknowledge or discard the original. Full native per-item receipt stays retained and visible. Exact terminal lookup may acknowledge only the original request. Preserve endpoint/actor/lifetime fences and concurrent-consumer journal checks.

Method evidence: read native API schema/client, native conversation schemas and existing Page journal/composer consumers. Codebase-memory has no index for this checkout (only another root), so structural evidence uses targeted current source. Requested shared result additions and submitMany handoff sent to kanoza; dizero confirmed step IDs `conversationKey`, `conversationKey/commentKey`, `conversationKey/commentKey/attachment/index`.

Cases: single/many and multi-comment material mapping; attachment-only versus title-only; exact native success versus partial saved/none/unknown and missing steps; lookup without replay; legacy journal read and lookup; remount/concurrent consumer/actor/endpoint/storage boundaries; visible per-item receipts.

Implementation: `FeedbackConversationAdapter` and factory consume canonical API schemas, validate each retained/current comment and actual material, enforce original endpoint/profile/actor/space and preserve full receipts. Complete requires every expected conversation, Annotation, bytes and Resource step saved. Known partial remains partial; native `ok:false` remains unknown because its contract has no original-effect guarantee. Reconciliation keeps previous receipts through missing/offline lookups and never replaces known saved object addresses.

The existing controller journal now supports `submitMany`; single send delegates to it. `contents` retains the batch and `content` keeps the original first-comment host compatibility. Native saved IDs use `conversationIds`; legacy create attempts still use exact `feedbackId` Annotation identity. Partial/unknown cannot acknowledge or dispatch. Read-only `LocalFeedbackServiceMount.original()` and shared `readOriginal`/subscribe project this same journal to local and React consumers. Result-storage failure retains a received partial receipt in the live mount while blocking further effects.

Connected service UI displays per-step effects/addresses and full receipt, and copies new conversation read instructions with the Workbench `conversation` route parameter. Existing legacy feedback links/readResources remain on legacy IDs only. Shared Composer/Ideas receipt and selected-library integration are with kanoza.

Verification completed:

- `pnpm exec tsc -p packages/page/test/service-feedback/tsconfig.json --pretty false` exited 0 with no diagnostics. It checks all owned service entries and their actual shared source consumers using canonical source aliases, without emitting shared dist.
- Scoped Vitest source checks: controller/adapter 24 passed; local HTTP/React Composer 15 passed; unchanged location/copy 7 passed (46 total). New coverage includes selected-many journal remount, partial saved/none/unknown, full-step success requirements, legacy Annotation-ID lookup, preserving receipts on offline/missing lookup, storage failure after a partial response, and unknown→lookup→new explicit send.
- Existing ContextComposer adapter Node suite: 9 passed with explicitly updated batch fixtures. It was bundled from current source into `/tmp` solely to avoid shared builds. The temporary bundle was removed; retained run logs are `/tmp/page-service-existing.log`, `/tmp/page-service-controller-adapter.log`, `/tmp/page-service-local-composer.log`, `/tmp/page-service-tsc.log`.
- Shared Ideas proxy recovery ordering was corrected by kanoza after the continuation case exposed it; the final 15-case local/Composer run passes this continuation with the same journal.

Handoff: service code is usable through ConnectedFeedbackComposer and mountLocalFeedbackService. Shared `readOriginal` and selected-library UI are integrated by kanoza. No outstanding owned source errors or write conflicts; all writes released for parent integration. No process/runtime resources started by this task remain.

API coordination: dizero exported canonical `feedbackSchemas` from the public Feedback client (resolved source import gap). Dizero/hinu confirmed step IDs and that native `ok:false` cannot prove original request none; explicit portable `refused/effect:none` alone supports that guarantee. There is no safe native resume operation for immutable partial receipts or orphan saved members: the delivered UI exposes/looks up the retained original and blocks replay. Any future partial completion must be implemented by the native/API owner rather than recreating saved comments.

Evidence boundary: scoped source typechecks and unit/JSDOM/actual HTTP-facade tests; no real browser/production service run and no shared builds owned here. The old `service-feedback-browser.mjs` uses the retired `.tools` host and remains historical, outside current scoped runners.
