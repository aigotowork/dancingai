/** @aiPurpose Publish common Feedback use cases and natural type names without acquiring Node resources. */
export * from './services/index.js';
export type {
  CurrentFeedbackService as FeedbackService, CurrentFeedbackQueries as FeedbackQueries,
  CurrentQueryOptions as FeedbackQueryOptions, CurrentQueryResponse as FeedbackQueryResponse,
  CurrentQueryResult as FeedbackQueryResult, CurrentRead as FeedbackRead,
  CurrentRecordSummary as FeedbackRecordSummary, CurrentSummarySelection as FeedbackSummarySelection,
  CurrentDiscussion as FeedbackDiscussion, CurrentQueryProgress as FeedbackQueryProgress,
} from './services/contracts.js';
export type {FeedbackObservationOptions, FeedbackCurrentObserver, FeedbackObservationInput, FeedbackObservationResult} from './services/observation/contracts.js';
export type {
  CurrentFileAnnotationInput as FeedbackAnnotationInput, CurrentFileReplyInput as FeedbackReplyInput,
  CurrentDirectoryQuery as FeedbackDirectoryQuery, CurrentMaterial as FeedbackMaterial,
  CurrentMaterials as FeedbackMaterials,
} from './services/creation-contracts.js';
export type {
  CurrentFileResources as FeedbackResources, CurrentResourceImportInput as FeedbackResourceImportInput,
  CurrentResourceDescription as FeedbackResourceDescription, CurrentResourceContent as FeedbackResourceContent,
  CurrentResourceLinks as FeedbackResourceLinks,
} from './services/resource-contracts.js';
