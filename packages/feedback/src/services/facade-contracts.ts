/** @aiPurpose Declare the shared Feedback facade independently of concrete file or SQLite bindings. */
import type {CurrentRecord, FeedbackResult, FeedbackWriteResult} from '../model/model/index.js';
import type {CurrentImporting} from '../model/model/importing/index.js';
import type {CurrentFeedbackQueries, CurrentFeedbackService, CurrentQueryResponse, CurrentRecordSummary} from './contracts.js';
import type {CurrentDirectoryQuery, CurrentFileAnnotationInput, CurrentFileHandoff, CurrentFileReplyInput, CurrentMaterials, FeedbackRecordFormat} from './creation-contracts.js';
import type {CurrentFileResources} from './resource-contracts.js';
import type {CurrentFeedbackDecisions} from './decisions/contracts.js';
import type {CurrentShareResponseWriter} from './sharing/responses/contracts.js';
import type {FeedbackCurrentObserver} from './observation/contracts.js';

/** @aiPurpose Recheck borrowed host authority at each decision I/O boundary. @aiUsage Throw to refuse the step while retaining earlier saved effects; file is supplied only for actual file material and never represents a blob key. */
export type DecisionAdmission = (operation: {kind: 'read' | 'readResource' | 'create' | 'setStatus'; address: string; file?: string}) => Promise<void>;

/** @aiPurpose Borrow host permission immediately before each original creation write. @aiUsage Runs inside the selected write lane after preparatory reads. Throw to refuse only this step with effect:none; earlier effects survive. reserveReply applies only when create receives a Response. Never call another queued write from this callback. */
export type CreationAdmission = (operation: {kind: 'create' | 'createAnnotation' | 'reserveReply'; address: string}) => Promise<void>;

/** @aiPurpose Reuse the original explicit and placed creation signatures without introducing another draft or receipt. */
export type FeedbackCreation = Pick<CurrentFeedbackService, 'create'> & Pick<FeedbackFacade, 'createAnnotation'>;

/** @aiPurpose Describe the selected record reading scope. @aiUsage These are binding-interpreted selectors, not proof of filesystem discovery, record availability or a fixed query snapshot. */
export type FeedbackReadingScope = {include: string[]; exclude: string[]; ignore: 'standard' | 'none'};

/** @aiPurpose Select a pure record destination under a binding-owned anchor. @aiUsage Encoding hints apply only when the binding supports file formats; they do not choose a storage backend. */
export type FeedbackDestinationInput = {directory: string; name: string; content?: string; format?: FeedbackRecordFormat};
/** @aiPurpose Select a destination relative to another record according to the binding. @aiUsage This performs no read and does not require the sibling record to exist. */
export type FeedbackSiblingInput = {sibling: string; name: string; content?: string; format?: FeedbackRecordFormat};

/** @aiPurpose Borrow identity and destination conversion from the selected binding. @aiUsage These pure helpers neither grant resource access nor establish existence; the same string in another storage instance has different authority. */
export interface FeedbackPaths {
  relative(absolutePath: string): string;
  place(input: FeedbackDestinationInput): string;
  sibling(input: FeedbackSiblingInput): string;
  resolve(input: string, directory?: string): string;
  reference(owner: string, ref: string, directory?: boolean): string;
}

type DiscussionBasis = {address: string; fingerprint: string};
/** The caller supplies exact hydrated file versions and checks project admission on every visited record. */
export type DiscussionAncestorObserver = (
  input: {subject: DiscussionBasis; responses: readonly DiscussionBasis[]},
  options: {admits(record: CurrentRecord): boolean | Promise<boolean>; signal?: AbortSignal},
) => Promise<{state: 'observed'; accepted: readonly string[]} | {state: 'strict'} | {state: 'changed'}>;

/** @aiPurpose Offer one common Feedback use-case surface over borrowed resources. @aiUsage The selected owner controls admission, complete-use-case serialization, close and rebind; this contract selects no provider and a handoff contains no storage configuration. */
export type FeedbackFacade = CurrentFileResources & {
  conversations: import('./conversation-contracts.js').FeedbackConversations;
  observeCurrent: FeedbackCurrentObserver;
  workspace: {root: string};
  readingScope: FeedbackReadingScope;
  service: CurrentFeedbackService;
  records: Pick<CurrentFeedbackQueries, 'read' | 'reviewMembers'>;
  decisions: CurrentFeedbackDecisions;
  decisionsWithAdmission(admit: DecisionAdmission): CurrentFeedbackDecisions;
  creationWithAdmission(admit: CreationAdmission): FeedbackCreation;
  shareResponses: CurrentShareResponseWriter;
  importing: CurrentImporting;
  paths: FeedbackPaths;
  createAnnotation(input: CurrentFileAnnotationInput): Promise<FeedbackWriteResult<{address: string}>>;
  createReply(input: CurrentFileReplyInput): Promise<FeedbackWriteResult<{address: string}>>;
  listDirectory(input: CurrentDirectoryQuery): Promise<CurrentQueryResponse<CurrentRecordSummary>>;
  handoff(address: string, directory?: string): CurrentFileHandoff;
  materials(address: string, options?: {limit?: number; maxChars?: number}): Promise<CurrentMaterials>;
  discussionRoot(address: string, admits?: (address: string) => boolean | Promise<boolean>): Promise<FeedbackResult<string>>;
  /** Optional files fast path: strict means use the established exact path; changed invalidates the caller's hydrated versions. */
  observeDiscussionAncestors?: DiscussionAncestorObserver;
};
