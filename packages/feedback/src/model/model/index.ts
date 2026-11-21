/** @aiPurpose Expose the shared editable Feedback model for file and database services, separate from historical evidence contracts. */
/** @aiPurpose Publish four record shapes and diagnostics. @aiUsage The selected storage binding owns record identity and persistence; both file and SQLite services use these values. */
export type * from "./records.js";
/** @aiPurpose Publish ordinary document and byte requirements. @aiUsage Providers implement these ports without historical receipt or multi-operation transaction guarantees. */
export type * from "./ports.js";
/** @aiPurpose Offer storage-independent model names without duplicating existing declarations. @aiUsage New consumers may use Feedback names; Current names remain identical compatibility types, including generic record/result parameters. */
export type {
  CurrentAnnotation as FeedbackAnnotation, CurrentResponse as FeedbackResponse,
  CurrentReview as FeedbackReview, CurrentResource as FeedbackResource,
  CurrentCommon as FeedbackCommon, CurrentTarget as FeedbackTarget, CurrentTextQuote as FeedbackTextQuote,
  CurrentMetadata as FeedbackMetadata, CurrentDocument as FeedbackDocument, CurrentRecord as FeedbackRecord,
  CurrentDraft as FeedbackDraft, CurrentAnnotationDraft as FeedbackAnnotationDraft,
  CurrentDiagnostic as FeedbackDiagnostic, CurrentRecordCheck as FeedbackRecordCheck,
} from './records.js';
/** @aiPurpose Name shared storage contracts independently of current-file terminology. @aiUsage These are aliases of the existing borrowed ports and results; they add no provider selection or transaction promise. */
export type {
  CurrentDocumentReader as FeedbackReader, CurrentDocumentWriter as FeedbackWriter, CurrentBytesStore as FeedbackBytesStore,
  CurrentPatch as FeedbackPatch, CurrentFailure as FeedbackFailure, CurrentResult as FeedbackResult,
  CurrentWriteResult as FeedbackWriteResult,
} from './ports.js';
/** @aiPurpose Reuse Core JSON value types without a second metadata vocabulary. @aiUsage Preserve additional authored JSON fields at current boundaries. */
export type {JsonObject, JsonValue} from "../types.js";
/** @aiPurpose Publish pure current-record checks and patch preview. @aiUsage Validate domain values before writes and preserve separately observed reference diagnostics. */
export {checkCurrentRecord, classifyCurrentStatus, isFeedbackAddress, isFeedbackRef, applyCurrentPatch} from "./validation.js";
/** @aiPurpose Share carrier/field identity with current file consumers. @aiUsage Nested identities name authored map keys, never array positions. */
export {currentRecordLocation, currentEmbeddedMetadata} from './address.js';
export type * from './conversations.js';
export {FeedbackAnnotationState} from './annotation.js';
export {FeedbackConversation} from './conversation.js';
export {logicalFeedbackIdentity} from './validation.js';
export type {FeedbackIdentityPolicy} from './validation.js';
export {FeedbackSubmission} from './submission.js';
/** Stable JSON value comparison for current consumers; not a byte digest or authorization token. */
export {canonicalJson} from '../canonical-json.js';
export {currentDocumentFingerprint, currentDocumentVersion, currentBasisConflict} from './version.js';
