/** @aiPurpose Expose the existing browser-safe SDK types to product callers without introducing a second client, protocol or operation registry. @aiUsage Construct through the original public factories and retain their admission/lifetime; input/output details derive from those native methods. */
export type {FeedbackClient, FeedbackSpace, FeedbackServiceDiscovery, FeedbackSubmitInput, FeedbackSubmissionResult, FeedbackMutationResult, FeedbackHandlingResult, FeedbackRequestLookup, FeedbackContextRead, FeedbackContextList} from '@dancingai/api/feedback';
export type {SourceFilesClient, SourceFileSaveInput, SourceFileSaveResult} from '@dancingai/api/local-source';
export type {FeedbackHistoryClient, FeedbackHistorySource} from '@dancingai/api/feedback-history';
export type {LocalFeedbackClient, LocalFeedbackBinding} from '@dancingai/api/local-feedback';
export type {RuntimeSession, RpcMethodParams, RpcMethodResult} from '@dancingai/inspection-contracts/protocol';
export type {ContextClientPort, ContextSource} from '../../service-feedback/contexts/context-view.contract';
export type {FeedbackSource} from '../../service-feedback/feedback/feedback-view.contract';
