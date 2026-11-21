/** @aiPurpose Own the finite migration-read HTTP envelopes; domain values retain their canonical owners. */
import type {RetainedFeedbackSelection, RetainedFeedbackMaterial, PageReviewHistory} from '../page-review-workflow/current/index.js';
import type {HistoryAddress, HistoryRecord, HistoryResult} from '@dancingai/feedback/history-reading';
import type {BrowserRecoverySource, BrowserRecoverySession, BrowserRecoveryGrant, BrowserRecoveryReceipt, BrowserRecoveryEvidence, BrowserRecoveryEvidenceInput} from './legacy-recovery/contracts.js';
export type RetainedFeedbackSession = {protocol: 'retained-feedback/1'; instanceId: string; authorityId: string; projectId: string; catalog?: true; screenshots?: true; referenceImages?: true};
export type {RetainedCatalogueRequest, RetainedCatalogueResult} from './current/catalogue-contract.js';
export type RetainedReadingRequest = {instanceId: string; selection: RetainedFeedbackSelection};
export type RecoveryReadingRequest =
  | {action: 'session'; input: Record<string, never>}
  | {action: 'bind'; input: {instanceId: string; sourceId: string; profileId: string; target: BrowserRecoverySource['target']}}
  | {action: 'receipt'; input: {instanceId: string; bindingId: string; key: {projectId: string; actorId: string; operation: string; clientMutationId: string}}}
  | {action: 'read'; input: {instanceId: string; bindingId: string; address: HistoryAddress}}
  | {action: 'evidence'; input: {instanceId: string; bindingId: string; selection: BrowserRecoveryEvidenceInput}};
export type RecoveryReadingResult = {action: 'session'; value: BrowserRecoverySession} | {action: 'bind'; value: BrowserRecoveryGrant}
  | {action: 'receipt'; value: BrowserRecoveryReceipt} | {action: 'read'; value: HistoryResult<HistoryRecord>} | {action: 'evidence'; value: BrowserRecoveryEvidence};
export type {RetainedFeedbackMaterial};
export type PageReviewHistorySession = {protocol: 'page-review-history/1'; instanceId: string; source: PageReviewHistory['source']};
export type PageReviewHistoryRequest = {action: 'list'; input: {instanceId: string}} | {action: 'inspect' | 'observe'; input: {instanceId: string; reference: string}};
export type PageReviewHistoryResult = {action: 'session'; value: PageReviewHistorySession} | {action: 'list'; value: ReturnType<PageReviewHistory['list']>}
  | {action: 'inspect'; value: ReturnType<PageReviewHistory['inspect']>} | {action: 'observe'; value: Awaited<ReturnType<PageReviewHistory['observe']>>};
