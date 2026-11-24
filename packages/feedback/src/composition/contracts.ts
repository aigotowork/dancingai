/** @aiPurpose Select storage at construction while preserving one Feedback use-case surface. */
import type {CurrentFileFeedback, CurrentFileFeedbackInput} from '../bindings/files/file-composition.js';
import type {CurrentFileFeedbackOwner} from '../bindings/files/owner-contracts.js';
import type {CurrentFileHandoff} from '../services/creation-contracts.js';
import type {CurrentFeedbackSharing} from '../services/sharing/contracts.js';
import type {CurrentQueryObservation} from '../services/contracts.js';
import type {FeedbackFacade} from '../services/facade-contracts.js';
import type {QueryBudgets} from '@icomment/xschema';
import type {CurrentBytesStore} from '../model/model/index.js';

/** @aiPurpose Identify the explicitly selected authority; choosing another store never migrates data. */
export type FeedbackStorage = {kind: 'files'} | {kind: 'sqlite'; database: string; busyTimeoutMs?: number};
/** @aiPurpose Keep target workspace and record storage independent. File placement/query tuning applies only to files. */
export type FeedbackInput = FileFeedbackInput | SqliteFeedbackInput;
export type FileFeedbackInput = CurrentFileFeedbackInput & {storage: {kind: 'files'}};
export type SqliteFeedbackInput = {
  cwd: string; workspaceRoot?: string; budgets?: QueryBudgets;
  storage: Extract<FeedbackStorage, {kind: 'sqlite'}>; maxRecords?: number;
  configFile?: false; placement?: never; scan?: never; query?: never;
};
/** Borrow a byte provider for SQLite. New bytes use this provider; a not-found read can fall back to the legacy BLOB table. */
export type NodeFeedbackBindings = {bytes?: CurrentBytesStore};
/** @aiPurpose Carry a complete store selection with a local record address for another consumer. */
export type FeedbackHandoff = CurrentFileHandoff & {storage: FeedbackStorage};
/** @aiPurpose Offer the same records, discussion, decisions, materials and sharing over either binding. */
export type Feedback = Omit<FeedbackFacade, 'handoff'> & {
  storage: FeedbackStorage;
  sharing: CurrentFeedbackSharing;
  handoff(address: string, directory?: string): FeedbackHandoff;
};
/** @aiPurpose Own admitted work and revoke old facades on reconfiguration. Index evidence methods remain file capabilities. */
export type FeedbackOwner = Feedback & Pick<CurrentFileFeedbackOwner, 'invalidate' | 'reconcile' | 'readInputs' | 'exportInputs'> & {
  close(): Promise<void>;
  terminateReads(): Promise<void>;
  bind(input: FeedbackInput, observed?: (view: string, observation: CurrentQueryObservation, maintained: boolean) => void): Promise<Feedback>;
};
/** @aiPurpose Preserve concrete file configuration for callers that explicitly select the file binding. */
type FileOwned = 'workspace' | 'readingScope' | 'observeDiscussionAncestors';
export type FileFeedback = Omit<Feedback, FileOwned> & Pick<CurrentFileFeedback, FileOwned>;
export type FileFeedbackOwner = Omit<FeedbackOwner, 'workspace' | 'readingScope' | 'bind'> & Pick<CurrentFileFeedback, 'workspace' | 'readingScope'> & {
  bind(input: FileFeedbackInput, observed?: (view: string, observation: CurrentQueryObservation, maintained: boolean) => void): Promise<FileFeedback>;
};
