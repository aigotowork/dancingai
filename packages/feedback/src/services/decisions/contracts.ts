/** @aiPurpose Define explicit processing/verification actions and their independent record/status effects. */
import type {CurrentDocumentReader, CurrentDocumentWriter, CurrentFailure, CurrentResult, CurrentWriteResult} from '../../model/model/index.js';
import type {CurrentDecisionBasis, CurrentDecisionMaterial, CurrentHandlingRead, CurrentHandlingRecord} from '../../model/model/decisions/index.js';
import type {CurrentFileResources} from '../resource-contracts.js';

/** @aiPurpose Borrow one host-selected current workspace and existing mutation/resource semantics. @aiUsage The host owns admission, complete-operation single-writer discipline and lifetime; ports share authority and reads must observe fresh sources on every call, never reuse a cached earlier carrier. */
export type CurrentDecisionDependencies = {
  reader: CurrentDocumentReader;
  /** Direct create-if-absent of this record only. Do not substitute service.create/reply: their sequence reservation is an additional owner write. */
  writer: Pick<CurrentDocumentWriter, 'create'>;
  /** Additional destination policy after Core address validation. Omit to retain standalone YAML/Markdown file admission; SQLite supplies its own logical-key policy. */
  validateDestination?: (address: string) => boolean;
  setStatus(address: string, status: string, expected: string): Promise<CurrentWriteResult<{address: string}>>;
  reference(owner: string, ref: string): string;
  readResource: CurrentFileResources['readResource'];
  now?: () => string;
};

/** @aiPurpose Select a finite basis for a processing statement or a human decision. @aiUsage materials are additional workspace-relative Resource addresses; declared feedback resources and processing outputs are also observed. */
export type CurrentDecisionSelection = {feedback: string; processing?: string; materials?: string[]};

/** @aiPurpose Require the precise basis the caller reviewed and an explicit destination. @aiUsage Use a new destination accepted by the selected binding; the default requires a standalone YAML/Markdown file. Author is descriptive, and a new destination is not a retry policy. */
export type CurrentDecisionInput = {address: string; basis: CurrentDecisionBasis; author: string; explanation: string};

/** @aiPurpose Keep original source differences and coverage gaps interpretable. @aiUsage unchanged unavailable material means the same known gap, not readable evidence; current status never proves original execution. */
export type CurrentDecisionComparison = {
  unchanged: boolean;
  sources: {kind: 'feedback' | 'processing'; address: string; state: 'unchanged' | 'changed' | 'unavailable'; change?: 'status-only' | 'content'; currentStatus?: string; error?: CurrentFailure}[];
  materials: {before: CurrentDecisionMaterial; current: CurrentDecisionMaterial; unchanged: boolean}[];
};

/** @aiPurpose Report the actual knowledge of each distinct mutation. @aiUsage not_attempted never ran; unknown never permits replay; a saved statement is not a saved status. */
export type CurrentDecisionStep = {kind: 'record' | 'status'; address: string; effect: 'not_attempted' | 'saved' | 'none' | 'unknown'; error?: CurrentFailure};

/** @aiPurpose Return separate statement and status effects without a transaction or receipt framework. @aiUsage Keep this original result through navigation; after process loss, read records only as present facts and retain uncertainty about the original status attempt. */
export type CurrentDecisionResult = {ok: true; value: {record: CurrentHandlingRecord}; steps: CurrentDecisionStep[]}
  | {ok: false; error: CurrentFailure; effect: 'none' | 'partial' | 'unknown'; steps: CurrentDecisionStep[]};

/** @aiPurpose Expose read-only basis/record interpretation and explicit finite handling commands. @aiUsage No method retries, fetches external URIs, alters original replies or infers human confirmation from a status value. */
export interface CurrentFeedbackDecisions {
  observe(input: CurrentDecisionSelection): Promise<CurrentResult<CurrentDecisionBasis>>;
  read(address: string): Promise<CurrentResult<CurrentHandlingRead>>;
  compare(basis: CurrentDecisionBasis): Promise<CurrentResult<CurrentDecisionComparison>>;
  report(input: CurrentDecisionInput): Promise<CurrentDecisionResult>;
  decide(input: CurrentDecisionInput & {choice: 'confirm' | 'reopen'}): Promise<CurrentDecisionResult>;
}
