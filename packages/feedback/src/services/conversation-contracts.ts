import type {FeedbackConversationSubmit, FeedbackConversationCreate, FeedbackConversationAppend, FeedbackConversationReply, FeedbackConversationLookup, FeedbackConversationSubmission, CurrentResult, CurrentRecord} from '../model/model/index.js';
import type {CurrentQueryOptions, CurrentQueryResponse, ReviewMember, CurrentDiscussion, CurrentRecordSummary} from './contracts.js';
/** Bounded display text from the first declared, admitted Annotation; not Review content or persisted title. */
export type FeedbackConversationSummary = CurrentRecordSummary & {memberPreview?: {address: string; text: string; truncated: boolean}};
export type FeedbackConversationRead = {review: CurrentRecord; members: CurrentQueryResponse<ReviewMember>; discussion: CurrentDiscussion;
  progress: {open: number; addressed: number; resolved: number; closed: number; unclassified: number; unavailable: number}};
/** Failure before a new dispatch does not prove absence of earlier original-request effects; failed lookup never clears unknown. Mutations persist their original result; same request/content observes it and never redispatches, even after partial or unknown effects. */
export type FeedbackConversationOptions = {
  /** Called immediately before every borrowed read/write, including journal and reply sequence reservation. Throw to refuse this step. */
  admit?: (operation: {kind: 'read' | 'create' | 'update' | 'bytes'; address: string; document?: import('../model/model/index.js').CurrentDocument}) => void | Promise<void>;
  /** Additional finite result visibility policy; never grants write authority. */
  accepts?: (record: CurrentRecord) => boolean | Promise<boolean>;
};
export interface FeedbackConversations {
  create(input: FeedbackConversationCreate, options?: FeedbackConversationOptions): Promise<CurrentResult<FeedbackConversationSubmission>>;
  append(input: FeedbackConversationAppend, options?: FeedbackConversationOptions): Promise<CurrentResult<FeedbackConversationSubmission>>;
  submit(input: FeedbackConversationSubmit, options?: FeedbackConversationOptions): Promise<CurrentResult<FeedbackConversationSubmission>>;
  reply(input: FeedbackConversationReply, options?: FeedbackConversationOptions): Promise<CurrentResult<FeedbackConversationSubmission>>;
  lookup(input: FeedbackConversationLookup, options?: FeedbackConversationOptions): Promise<CurrentResult<FeedbackConversationSubmission>>;
  read(input: {address: string; options?: CurrentQueryOptions}, options?: FeedbackConversationOptions): Promise<CurrentResult<FeedbackConversationRead>>;
  readMembers(input: {address: string; options?: CurrentQueryOptions}, options?: FeedbackConversationOptions): Promise<CurrentResult<Omit<FeedbackConversationRead, 'discussion'>>>;
  list(input: {directory: string; recursive?: boolean; options?: CurrentQueryOptions}, options?: FeedbackConversationOptions): Promise<CurrentQueryResponse<FeedbackConversationSummary>>;
}
