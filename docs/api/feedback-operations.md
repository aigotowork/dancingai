# Feedback HTTP operations

Generated from the native Feedback contract by `pnpm generate`; do not edit this table. [Usage and HTTP semantics](feedback.md).

| Native operation | HTTP route (relative to service endpoint) | Effect | Meaning |
| --- | --- | --- | --- |
| `closeSourceBuildFeedback` | POST `/api/v1/feedback-service/close-source-build-feedback` | write | Close the confirmed open and addressed comments of one build without recording a resolution; reconcile the original request if the result is unknown. |
| `compareDecision` | POST `/api/v1/feedback-service/compare-decision` | read | Compare a retained review basis with fresh original sources. |
| `createFeedback` | POST `/api/v1/feedback-service/create` | write | Create feedback once with its original request ID, context and uploaded attachment references; preserve unknown outcomes. |
| `decideHandling` | POST `/api/v1/feedback-service/decide-handling` | write | Record an explicit confirm or reopen decision against the original basis, preserving partial and unknown effects. |
| `discover` | POST / GET `/api/v1/feedback-service/discovery` | read | Read the original service, actor, project and admitted capabilities. |
| `listContexts` | POST `/api/v1/feedback-service/contexts` | read | List retained Context references in the original space without recapturing. |
| `listConversations` | POST `/api/v1/feedback-service/conversations` | read | List admitted conversations with original source coverage. |
| `listFeedback` | POST `/api/v1/feedback-service/list` | read | List bounded feedback summaries in the original admitted space, optionally matching the exact project and reported source build. |
| `listPageFeedback` | POST `/api/v1/feedback-service/page-feedback` | read | List bounded current comment summaries with explicit DOM anchors for one exact page in the admitted space. |
| `lookupRequest` | POST `/api/v1/feedback-service/request` | read | Reconcile a claimed project request without dispatching it again. |
| `observeCurrent` | POST `/api/v1/feedback-service/observe-current` | read | Read a finite address-ordered page of current feedback with source coverage and continuation. |
| `observeDecision` | POST `/api/v1/feedback-service/observe-decision` | read | Observe the exact current basis before recording handling or verification. |
| `readAttachment` | POST / GET `/api/v1/feedback-service/attachments` | read | Read original attachment bytes by exact feedback and resource identities. |
| `readContext` | POST `/api/v1/feedback-service/context` | read | Read the selected lane of an original retained Context resource. |
| `readConversation` | POST `/api/v1/feedback-service/conversation` | read | Read one admitted conversation Review, ordered comments, discussion and derived progress. |
| `readConversationMembers` | POST `/api/v1/feedback-service/conversation-members` | read | Read one admitted conversation Review, ordered comments and progress without querying replies. |
| `readFeedback` | POST / GET `/api/v1/feedback-service/feedback` | read | Read the exact original feedback record, discussion and attachment metadata. |
| `readFeedbackDiscussion` | POST `/api/v1/feedback-service/feedback-discussion` | read | Read admitted replies and coverage for one selected feedback independently of its body and materials. |
| `readFeedbackSourcePositions` | POST `/api/v1/feedback-service/feedback-source-positions` | read | Resolve source positions retained with one admitted feedback against its exact published build without returning source code or map bytes. |
| `readFeedbackSubject` | POST `/api/v1/feedback-service/feedback-subject` | read | Read the selected feedback and attachment metadata without querying its discussion. |
| `readHandling` | POST `/api/v1/feedback-service/read-handling` | read | Read original handling metadata without inferring verification from status. |
| `readMaterial` | POST / GET `/api/v1/feedback-service/material` | read | Read the original bytes of a completed upload in its admitted project. |
| `readResources` | POST / GET `/api/v1/feedback-service/resources` | read | List original feedback resource links without attachment bytes. |
| `readSourceBuildFeedbackProgress` | POST `/api/v1/feedback-service/source-build-feedback-progress` | read | Read comment counts for a batch of exact source builds with coverage and a basis for explicit closure. |
| `readSourceBuilds` | POST `/api/v1/feedback-service/source-builds` | read | Read bounded published Source Map build summaries for the explicitly mapped project in one admitted space; never returns map data. |
| `reply` | POST `/api/v1/feedback-service/reply` | write | Append a reply once under its original request ID; status remains independent. |
| `reportHandling` | POST `/api/v1/feedback-service/report-handling` | write | Record one original processing statement with separate status effects and request recovery. |
| `setStatus` | POST `/api/v1/feedback-service/status` | write | Set the original feedback status once under the supplied request ID. |
| `submitFeedback` | POST `/api/v1/feedback-service/submit` | write | Submit multiple conversations and independent comments once, or append to existing conversations. Preserve per-item effects and reconcile the original batch without replay. |
| `uploadAttachment` | POST `/api/v1/feedback-service/attachment-upload` | write | Retain the exact original bytes of one attachment before creating Feedback. Choose a distinct request ID for each upload and Feedback operation within the project. |
| `lookupAttachmentUpload` | GET `/api/v1/feedback-service/attachment-upload` | read | Read the original upload receipt for this authenticated actor and project. Unknown is never permission to repeat an upload. |
