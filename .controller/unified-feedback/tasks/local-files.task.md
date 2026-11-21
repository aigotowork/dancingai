---
schema: task
status: done
agent: unified-feedback-local-files-zimahu
description: Migrate directory/local Page submissions to native conversation batches and receipts while preserving legacy reads.
links: [../../../.docs/designs/unified-feedback.md, ./integration.task.md]
---

Own API `src/local-feedback`, Page `src/file-feedback`, and only the LegacyFeedbackPanel adapter. Native executable contracts precede implementation; substantive adapters translate frozen Page comments/materials and delegate all journal/effect/state policy to Feedback.conversations. Old save/submitFeedback/history and unknown tab journals remain readable without replay or address reinterpretation. No feedback-service/inspection changes, shared builds, user runtime data, or helpers.

Method: canonical conversation schemas/services and current local grant/consumer source inspected. Codebase-memory only indexes another checkout, so current source provides structural evidence. Contract mapping: one PromptContent becomes one Review/conversation; retained comments then nonempty current editor become independent Annotations. Original typed capture, retention, byte provenance and gaps stay frozen per comment. Host prepareSubmission runs once before dispatch. The local grant supplies directory and fences every native I/O boundary; native receipts own partial/unknown and stable identities.

Shared Composer local receipt variants requested from kanoza before shared edits. Native API docs coordination sent to hinu. Actual finite host dispatch/client registration is in scope.

Cases selected: multi-conversation/multi-comment and marker isolation; attachment-only/title-only; frozen typed capture/gaps and prepared material refusal; exact native complete versus partial/unknown/missing steps; original lookup without replay; old journal/history reads, remount/cancellation, withdrawn grant, conflicting request content. Verification uses source tests and isolated /tmp type declarations only.

Current: complete at the delegated source/consumer boundary; integrated build/protocol generation and browser acceptance remain with kanoza.

## Delivered source and consumer

- `packages/api/src/local-feedback/schema/conversations.ts` derives native conversation input/delivery and compact attachment intent. `contract.ts` owns `submitConversations`, `lookupSubmission`, `readConversation`, `listConversations`; `client.ts` registers all four and exports native-derived schemas/types. Original operations remain intact.
- `conversation-transfer.ts` computes compact byte length/digest intent. `conversations.ts#LocalConversations` projects base64 once and delegates native submit/lookup/read/list under per-I/O grant/scan/directory admission. `binding.ts` registers actual finite host dispatch in the existing write lane. No second durable journal, byte store, status rules or server/space identity.
- `packages/page/src/file-feedback/conversations.ts#LocalFileConversationAdapter` maps retained/current comments and selected conversations, stable per-comment IDs/markers, typed capture bundles, material provenance/gaps and host preparation. `controller.ts` dispatches a single batch; `attempt.ts` extends the original tab journal with compact intent, frozen draft snapshots and full native receipt. Partial/unknown cannot dispatch or clear the original; cancellation ignores late completion; lookup alone reconciles.
- `file-feedback/view.tsx` exposes each conversation continuation, full original per-item receipt, original lookup and native conversation membership/history alongside old Annotation reading. Only `LegacyFeedbackPanel` changed in `context-workspace/feedback-panel.tsx`: actual shared Composer submit/submitMany/recover/readOriginal/subscription binding returns native local receipt variants. No portable identity is invented.
- `packages/api/docs/local-feedback.md` documents the native facade projection and remaining compatibility paths. Hinu added the actual LocalConversations consumer to `packages/feedback/docs/conversations.md`. Kanoza owns shared Composer native result/schema and fixed the discovered `context-workspace/persistence.ts` loss of comments/commentId.

## Executed evidence

- New real HTTP native suite `packages/api/test/local-feedback-conversations.test.mjs`: 4/4 initial batch/identity/resource/status/lost-reply/scope cases, then the added native Document-withdrawal-between-effects case 1/1. The latter preserves saved Annotation and unknown/unattempted Review effects and observes the exact original receipt after regrant without replay.
- Page source Vitest: `packages/page/test/file-feedback.test.ts` 14/14 and `file-feedback-conversations.test.tsx` 9/9 (23/23). Includes actual FeedbackPanel → shared Notes comment commit/current editor → native local client, not only helper tests; frozen typed retained evidence and preparation, resource-only/title-only, partial remount/lookup, cancellation/concurrent journal exclusion, malformed/foreign receipt, original legacy Annotation journal and visible partial receipt.
- Strict API no-emit and strict Page no-emit pass with project-specific exact-optional settings preserved: `/tmp/local-files-check-yd85q87e/api.json` and `page.json`. Fresh Feedback/Inspection contract declarations are isolated under `/tmp/.../deps` (dependency projection only; native owners validate those sources). Source aliases avoid shared dist churn. Temporary loader/config/cache remain under this owned `/tmp` directory for reproducibility.
- Existing local API/resource/domain/migration source suites: 27/29 pass. Two historical fixtures remain outside this contribution: `local-feedback.test.mjs:193` invokes removed `packages/feedback-cli/dist/local/cli.js`; `:225` uses old Inspection WebSocket admission and receives 403. No unrelated consumer code was changed to make them pass.

Implementation writes released to kanoza. Shared build/protocol generation and actual browser-wide acceptance remain with integration; no root/shared build, running listener, runtime data or `.local` modification was performed here. All test hosts/stores were owned temporary instances and closed by test cleanup. Final isolated strict API declaration emit `/tmp/local-files-check-yd85q87e/api-emit.json` passed (exit 0), including the public read/list return annotations and runtime wire projection. No implementation work remains in this Task.
