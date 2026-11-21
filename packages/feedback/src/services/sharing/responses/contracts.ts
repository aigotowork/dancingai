/** @aiPurpose Declare read-only external reply preview and explicit bounded imports through a host-owned current write lane. */
import type {CurrentDocument, CurrentDocumentReader, CurrentDocumentWriter, CurrentResult, CurrentWriteResult} from '../../../model/model/index.js';
import type {CurrentShareResponseBasis, ShareResponsesDraft, ShareResponseResource} from '../../../model/model/sharing/responses/index.js';
import type {FeedbackShareResult, FeedbackShareFailure, FixedFeedbackShareReader} from '../../../model/model/sharing/index.js';

/** @aiPurpose Name one standalone response write against an exact current target observation. @aiUsage The owner checks source admission and target equality in its complete write lane, then calls its raw create once without sequence/status effects. */
export type CurrentShareResponseAppend = {address: string; to: string; expectedTarget: CurrentDocument; author: string; content: string; basis: CurrentShareResponseBasis};
/** @aiPurpose Borrow current reads and a serialized, admitted single-file reply operation. @aiUsage The host owns root/lifetime; append rejects changed/unavailable targets, never redirects or retries an unknown write. */
export interface CurrentShareResponseWriter {
  readTarget(address: string): Promise<CurrentResult<CurrentDocument>>;
  append(input: CurrentShareResponseAppend): Promise<CurrentWriteResult<{address: string}>>;
}
/** @aiPurpose Select fixed and current authority outside untrusted input. @aiUsage source is the canonical current workspace identity and must equal fixed share.source; author and destinations come from the user's explicit selection. */
export type ShareResponsesInput = {share: string; response: unknown; author: string; destinations: string[]};
/** @aiPurpose Show one exact proposed discussion write and its historical/current difference. @aiUsage currentState can be changed since the fixed share; it is shown for confirmation and pinned by the preview version. Unavailable/invalid current targets refuse preview. */
export type ShareResponsePreviewEntry = {destination: string; to: string; content: string; current: CurrentDocument;
  currentState: 'unchanged' | 'changed'; basis: CurrentShareResponseBasis; resources: ShareResponseResource[]};
/** @aiPurpose Bind confirmation to the exact user selection, external text, fixed material and observed current objects. @aiUsage This is a value, not a persisted plan or execution token. */
export type ShareResponsesPreview = {version: string; draft: ShareResponsesDraft; author: string; entries: ShareResponsePreviewEntry[]};
/** @aiPurpose Retain each original attempted reply destination and its effect. @aiUsage Not-attempted entries remain explicit after an earlier failure; matching text is never proof of an earlier call's success. */
export type ShareResponseImportStep = {position: number; to: string; address: string; effect: 'not_attempted' | 'saved' | 'none' | 'unknown'; error?: FeedbackShareFailure};
/** @aiPurpose Report sequential discussion writes without cross-file atomicity. @aiUsage Preserve request and steps through failures; partial/unknown never authorizes automatic replay. */
export type ShareResponsesImportResult = {ok: true; value: {addresses: string[]; version: string}; steps: ShareResponseImportStep[]}
  | {ok: false; effect: 'none' | 'partial' | 'unknown'; error: FeedbackShareFailure; steps: ShareResponseImportStep[]};
/** @aiPurpose Expose preview and explicit import without status/decision/command execution. @aiUsage The same exact input and expectedVersion must be confirmed; changed inputs or targets refuse before writes, subsequent races retain precise partial effects. */
export interface CurrentShareResponses {
  preview(input: ShareResponsesInput): Promise<FeedbackShareResult<ShareResponsesPreview>>;
  import(input: ShareResponsesInput & {expectedVersion: string}): Promise<ShareResponsesImportResult>;
}
/** @aiPurpose Bind fixed readers and independently selected current write authority. @aiUsage No provider is opened or closed by this service. */
export type CurrentShareResponsesDependencies = {source: string; fixed: FixedFeedbackShareReader; current: CurrentShareResponseWriter};
/** @aiPurpose Supply raw current document ports inside an already-admitted owner write lane. @aiUsage Each read must be fresh; writer.create must be exclusive and must not reserve discussion sequence or perform another mutation. */
export type CurrentShareResponseAppendPorts = {reader: CurrentDocumentReader; writer: Pick<CurrentDocumentWriter, 'create'>};
