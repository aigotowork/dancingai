/** @aiPurpose Publish the review-to-fixed-reading interaction boundary while the host keeps navigation, scope and destination allocation. */
import type {LocalFeedbackClient, LocalFeedbackRoot} from '@dancingai/api/local-feedback';
import type {CurrentQueryResponse, CurrentRecordSummary} from '@dancingai/feedback/service';
import type {CurrentReviewSelection} from '@dancingai/feedback/model/reviews';

/** @aiPurpose Borrow only current review and fixed sharing operations. @aiUsage The immutable original binding must be revoked by the host; the feature never creates or closes a connection. */
export type FeedbackSharingClient = Pick<LocalFeedbackClient, 'binding' | 'read' | 'responses' | 'reviewMembers' | 'createReview' | 'setReviewMembers' | 'previewShare' | 'submitShare' | 'readShare' | 'readShareAsset'>;
/** @aiPurpose Represent a navigable local scene, never permission. @aiUsage Keep draftKey stable for the same unsent intent; fixed digest is optional on entry and verified when supplied. */
export type FeedbackSharingLocation =
  | {kind: 'review'; address?: string; draftKey?: string}
  | {kind: 'compose'; selection: CurrentReviewSelection; draftKey: string; title?: string}
  | {kind: 'fixed'; address: string; digest?: string};
/** @aiPurpose Supply bounded current candidates and a complete sharing workspace. @aiUsage Mount beneath CurrentFilesProvider and Surface, with shared UI styles. Keep recovery across navigation/reload. Allocation is pure and called once for each retained intent, never after unknown. */
export type FeedbackSharingWorkspaceProps = {
  client: FeedbackSharingClient;
  root: LocalFeedbackRoot;
  location: FeedbackSharingLocation;
  candidates?: CurrentQueryResponse<CurrentRecordSummary>;
  candidatesLoading?: boolean;
  candidatesError?: string;
  refresh?: number;
  allocateAddress(kind: 'review' | 'share'): string;
  onNavigate(location: FeedbackSharingLocation): void;
  onOpenFeedback(address: string): void;
  onChanged?(): void;
};
