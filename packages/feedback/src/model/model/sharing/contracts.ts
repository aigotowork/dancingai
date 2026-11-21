/** @aiPurpose Define fixed feedback manifests, independent copied assets and finite readers without historical Project or Actor requirements. */
import type {CurrentDocument, CurrentRecord, CurrentResource} from '../records.js';
import type {CurrentFailure} from '../ports.js';
import type {JsonObject} from '../../types.js';
import type {CurrentReviewSelection} from '../reviews/index.js';

/** @aiPurpose Retain the exact observed document or its absence. @aiUsage Fingerprints describe the original read; the share version identifies the complete selected observation. */
export type FixedFeedbackRead = {state: 'valid'; record: CurrentRecord; fingerprint?: string}
  | {state: 'invalid'; document: CurrentDocument; fingerprint?: string}
  | {state: 'unavailable'; address: string; reason: string};
/** @aiPurpose Keep every requested position, including invalid and unavailable members. @aiUsage ref retains the original review spelling; address is normalized when resolution succeeded. */
export type FixedFeedbackMember = {position: number; ref: string; address?: string; read: FixedFeedbackRead};
/** @aiPurpose Retain finite reply discovery evidence beside captured replies. @aiUsage Complete is scoped to the original query; evidence retains its coverage, diagnostics, relations and observations. */
export type FixedFeedbackDiscussion = {owner: string; responses: FixedFeedbackRead[]; complete: boolean; evidence: JsonObject};
/** @aiPurpose Retain canonical resource relationships and owned byte copies. @aiUsage External URI and unavailable values never imply bytes were fetched; asset is local to this fixed share. */
export type FixedFeedbackResource = {owner: string; ref: string; address?: string; record?: CurrentRecord<CurrentResource>; content:
  {state: 'copied'; asset: string; digest: string; byteLength: number}
  | {state: 'external'; uri: string}
  | {state: 'unavailable'; reason: string}};
/** @aiPurpose Explain incomplete selected content without silently dropping it. @aiUsage Targets and arbitrary metadata links remain references; only canonical resources/outputs are byte-copied. */
export type FixedFeedbackGap = {kind: 'member' | 'discussion' | 'resource' | 'changed_source'; address: string; reason: string};
/** @aiPurpose Record one sequential, bounded observation of feedback. @aiUsage This is not an atomic filesystem snapshot; complete only covers selected members, scoped replies and canonical attachments. */
export type FixedFeedbackContent = {
  selection: CurrentReviewSelection; review?: FixedFeedbackRead; members: FixedFeedbackMember[];
  discussions: FixedFeedbackDiscussion[]; resources: FixedFeedbackResource[];
  coverage: {complete: boolean; observation: 'sequential'; targets: 'references-only'; gaps: FixedFeedbackGap[]};
};
/** @aiPurpose Identify a fixed submission and its original workspace basis. @aiUsage source is descriptive provenance, never permission to read that workspace. Author is optional descriptive text. */
export type FixedFeedbackShare = {format: 'feedback-share/1'; createdAt: string; title: string; author?: string; source: string;
  version: string; content: FixedFeedbackContent};
/** @aiPurpose Supply byte ownership separately from the readable manifest. @aiUsage Providers must copy these bytes and verify every manifest reference before writing. */
export type FixedFeedbackAsset = {id: string; bytes: Uint8Array};
/** @aiPurpose Describe fixed-reader and submission failures. @aiUsage conflict means an expected preview or fixed-file digest differs; it never means a previous write was rolled back. */
export type FeedbackShareFailure = Omit<CurrentFailure, 'code'> & {code: CurrentFailure['code'] | 'conflict' | 'invalid_share' | 'limit_exceeded'};
/** @aiPurpose Return a finite observation or fixed read. @aiUsage Missing and malformed share files are failures, not empty shares. */
export type FeedbackShareResult<T> = {ok: true; value: T} | {ok: false; error: FeedbackShareFailure};
/** @aiPurpose Preserve exact independent file effects of a fixed submission. @aiUsage assets is written before manifest; earlier saved bytes are not deleted when a later file fails. */
export type FeedbackShareWriteStep = {kind: 'asset' | 'manifest'; address: string; effect: 'saved' | 'none' | 'unknown'; error?: FeedbackShareFailure};
/** @aiPurpose Report fixed creation including retained partial results. @aiUsage Unknown may leave a partial or complete file at the failed step address; read the original files and never automatically retry or replace them. */
export type FeedbackShareWriteResult<T> = {ok: true; value: T; steps: FeedbackShareWriteStep[]}
  | {ok: false; error: FeedbackShareFailure; effect: 'none' | 'partial' | 'unknown'; steps: FeedbackShareWriteStep[]};
/** @aiPurpose Bind fixed content to its manifest and verified digest. @aiUsage Moving the manifest and its sibling asset directory preserves digest; retain digest for subsequent byte reads. */
export type FixedFeedbackShareRead = {address: string; digest: string; share: FixedFeedbackShare};
/** @aiPurpose Expose a bounded reader for offline HTML, CLI and tools. @aiUsage read verifies only manifest content and declared byte identities; readAsset requires the previously read manifest digest, verifies selected saved bytes and never reads live source files. */
export interface FixedFeedbackShareReader {
  read(address: string, expectedDigest?: string): Promise<FeedbackShareResult<FixedFeedbackShareRead>>;
  readAsset(reference: {address: string; digest: string}, asset: string): Promise<FeedbackShareResult<Uint8Array>>;
}
/** @aiPurpose Persist a fixed manifest and its independent byte copies through exclusive creation. @aiUsage No update/delete/replay operation is offered; providers own format validation, byte bounds and exact partial step reporting. */
export interface FixedFeedbackShareStore extends FixedFeedbackShareReader {
  create(address: string, share: FixedFeedbackShare, assets: FixedFeedbackAsset[]): Promise<FeedbackShareWriteResult<FixedFeedbackShareRead>>;
}
