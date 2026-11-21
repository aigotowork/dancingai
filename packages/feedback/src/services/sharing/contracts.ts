/** @aiPurpose Declare explicit fixed submission and informational preview over existing current-file supply. */
import type {CurrentReviewSelection} from '../../model/model/reviews/index.js';
import type {FeedbackShareResult, FeedbackShareWriteResult, FixedFeedbackContent, FixedFeedbackShareRead, FixedFeedbackShareStore} from '../../model/model/sharing/index.js';
import type {CurrentFeedbackQueries} from '../contracts.js';
import type {CurrentFileResources} from '../resource-contracts.js';

/** @aiPurpose Supply existing reads and resource authority to one sequential observation. @aiUsage The host owns the borrowed service lifetime and workspace selection. No source writes are performed. */
export type CurrentFeedbackSharingSource = {
  source: string; queries: Pick<CurrentFeedbackQueries, 'read' | 'responses'>;
  resources: Pick<CurrentFileResources, 'readResource'>;
  resolveReference(owner: string, ref: string): string;
};
/** @aiPurpose Bound selected members, replies and bytes for each operation. @aiUsage Defaults are finite; a limit refuses oversized members/content or records attachment/reply gaps rather than claiming complete coverage. */
export type CurrentFeedbackSharingLimits = {members?: number; repliesPerOwner?: number; resourceLinks?: number; resourceBytes?: number; totalAssetBytes?: number; contentBytes?: number};
/** @aiPurpose Return exactly the currently sampled content. @aiUsage Preview is not a saved plan or write grant; submit samples again, optionally requiring this version. */
export type CurrentFeedbackSharePreview = {version: string; content: FixedFeedbackContent};
/** @aiPurpose Name one explicit fixed submission. @aiUsage destination manifest and its asset paths must be absent. expectedVersion is optional optimistic preview comparison; incomplete content is saved with visible gaps. */
export type CurrentFeedbackShareSubmission = {selection: CurrentReviewSelection; destination: string; title: string; author?: string; expectedVersion?: string};
/** @aiPurpose Keep preview, submission and fixed reading on one public service. @aiUsage No automatic retries, no mutation of the original Review, and no hidden prepare/commit lifetime. */
export interface CurrentFeedbackSharing {
  /** Original selected source identity used by submit; borrow it when composing reply imports, never infer it from workspace or a manifest. */
  readonly source: string;
  preview(selection: CurrentReviewSelection): Promise<FeedbackShareResult<CurrentFeedbackSharePreview>>;
  submit(input: CurrentFeedbackShareSubmission): Promise<FeedbackShareWriteResult<FixedFeedbackShareRead>>;
  reader: Pick<FixedFeedbackShareStore, 'read' | 'readAsset'>;
}
/** @aiPurpose Bind source authority and a separate fixed destination store. @aiUsage The caller supplies both resources and drains operations before closing their owners. */
export type CurrentFeedbackSharingInput = {source: CurrentFeedbackSharingSource; store: FixedFeedbackShareStore; limits?: CurrentFeedbackSharingLimits};
