/** Standalone remote HTTP SDK. The source clients own validation, paths and outcomes. */
export {
  discoverFeedbackService, openFeedbackClient, ServiceConnectionError,
  FEEDBACK_ATTACHMENT_MAX_BYTES,
  type ProjectDiscovery,
} from '../feedback-service/client.js';
export type {
  CloseSourceBuildFeedbackInput, CloseSourceBuildFeedbackResult,
  FeedbackAttachmentInput, FeedbackAttachmentLink, FeedbackAttachmentRead, FeedbackAttachmentReference,
  FeedbackAttachments, FeedbackAttachmentUploadInput, FeedbackAttachmentUploadLookup,
  FeedbackAttachmentUploadLookupInput, FeedbackAttachmentUploadResult, FeedbackCallOptions,
  FeedbackContextLink, FeedbackContextList, FeedbackContextListInput, FeedbackContextRead, FeedbackContextReadInput,
  FeedbackConversationList, FeedbackConversationRead, FeedbackCreateInput, FeedbackDecisionBasisResult,
  FeedbackDecisionCompareInput, FeedbackDecisionCompareResult, FeedbackDecisionInput, FeedbackDecisionSelection,
  FeedbackDiscoveryInput, FeedbackHandlingInput, FeedbackHandlingReadInput, FeedbackHandlingReadResult,
  FeedbackHandlingResult, FeedbackInspectionDiscovery, FeedbackListInput, FeedbackListResult,
  FeedbackMutationResult, FeedbackObservationInput, FeedbackObservationResult, FeedbackReadInput,
  FeedbackRecord, FeedbackReplyInput, FeedbackRequestInput, FeedbackRequestLookup, FeedbackServiceDiscovery,
  FeedbackServiceOptions, FeedbackSourcePositions, FeedbackSpace, FeedbackStatusInput, FeedbackSubject,
  FeedbackSubmissionResult, FeedbackSubmitInput, FeedbackTarget,
  SourceBuildCatalogue, SourceBuildFeedbackProgress, SourceBuildProgressQuery, SourceBuildQuery,
} from '../feedback-service/contract.js';
export {
  createContextClient, ContextTransportError, contextReadUrl, contextImageUrl,
  type ContextImportInput, type ContextImportReply, type ContextReadInput, type ContextReadReply,
} from '../context/client.js';
export type {ServiceAddress} from '../service/endpoint.js';
export type {ServiceFailureKind, ServiceRequestOptions} from '../service/connection.js';

import type {ContextReadReply, createContextClient} from '../context/client.js';
import type {FeedbackClient as NativeFeedbackClient} from '../feedback-service/contract.js';

export type ContextClient = ReturnType<typeof createContextClient>;
export type ContextJson = Extract<ContextReadReply, {state: 'available'; lane: 'state'}>['value'];

// The HTTP implementation returns ordinary Promises. Project all operations from
// its native interface, keeping their input and fulfillment types.
type HttpPromise<T> = T extends (...args: infer Args) => Promise<infer Reply>
  ? (...args: Args) => Promise<Reply>
  : T;
export type FeedbackClient = {[Key in keyof NativeFeedbackClient]: HttpPromise<NativeFeedbackClient[Key]>};
