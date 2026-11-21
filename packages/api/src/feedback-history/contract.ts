/** @aiPurpose Define one read-only historical transport using canonical reader values and complete source identity. */
import type {ByteManifest} from '@dancingai/feedback/history-model';
import type {FeedbackHistoryReader, HistoryEvidence, HistorySelection, HistoryAddress, HistoryKind, HistoryRecord, HistoryResult} from '@dancingai/feedback/history-reading';
/** @aiPurpose Bind a browser read to the exact metadata copy selected by the host. @aiUsage Neither source name nor snapshot digest is an independent permission grant. */
export type FeedbackHistorySource = {sourceId: string; snapshotId: string};
export type FeedbackHistorySession = {protocol: 'feedback-history/1'; instanceId: string; sources: readonly HistorySelection[]};
export type HistoryEvidenceWire = Omit<HistoryEvidence, 'representation'> & {representation: Exclude<HistoryEvidence['representation'], {kind: 'bytes'}> | {kind: 'bytes'; base64: string; manifest: ByteManifest}};
/** @aiPurpose Expose only finite original reads over an admitted same-origin connection. @aiUsage Every operation includes exact source/snapshot and original record versions; no write or recovery execution method exists. */
export interface FeedbackHistoryClient {
  readonly session: FeedbackHistorySession;
  list(source: FeedbackHistorySource, input: Parameters<FeedbackHistoryReader['list']>[0]): Promise<ReturnType<FeedbackHistoryReader['list']>>;
  read<K extends HistoryKind>(source: FeedbackHistorySource, address: HistoryAddress & {kind: K}): Promise<HistoryResult<HistoryRecord<K>>>;
  review(source: FeedbackHistorySource, address: HistoryAddress & {kind: 'review'}): Promise<ReturnType<FeedbackHistoryReader['review']>>;
  evidence(source: FeedbackHistorySource, input: Parameters<FeedbackHistoryReader['evidence']>[0]): Promise<HistoryResult<HistoryEvidenceWire>>;
}
export const FEEDBACK_HISTORY_PREFIX = '/api/feedback-history/';
