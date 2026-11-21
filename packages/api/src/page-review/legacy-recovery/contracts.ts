/** @aiPurpose Describe original-source historical reads without any command dispatch surface. */
import type {BrowserProjectTarget} from '@icomment/sources/browser/project';
import type {FeedbackHistoryReader, HistoryEvidence, HistoryResult} from '@dancingai/feedback/history-reading';
/** @aiPurpose Select a configured original source. @aiUsage Displayed target values are not credentials; host policy separately admits each exact extension Origin. */
export type BrowserRecoverySource = {sourceId: string; label: string; profileId: string; target: BrowserProjectTarget};
export type BrowserRecoverySession = {protocol: 'browser-recovery/1'; instanceId: string; sources: BrowserRecoverySource[]};
export type BrowserRecoveryGrant = {instanceId: string; bindingId: string; source: BrowserRecoverySource};
export type BrowserRecoveryReceipt = ReturnType<FeedbackHistoryReader['receipt']>;
export type BrowserRecoveryEvidence = HistoryResult<Omit<HistoryEvidence, 'representation'> & {representation: Exclude<HistoryEvidence['representation'], {kind: 'bytes'}> | {kind: 'bytes'; base64: string; manifest: Extract<HistoryEvidence['representation'], {kind: 'bytes'}>['manifest']}}>;
export type BrowserRecoveryEvidenceInput = Parameters<FeedbackHistoryReader['evidence']>[0];
