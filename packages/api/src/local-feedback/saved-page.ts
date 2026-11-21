/** @aiPurpose Store carrier-relative page evidence and project it through the current selected file root. */
import type {Feedback} from '@dancingai/feedback/node';
import type {CurrentRecord} from '@dancingai/feedback/model';
import type {LocalFeedbackPageMetadata, LocalFeedbackSavedPage} from './contract.js';
import {validateLocalFeedbackPageMetadata} from './validators.js';
/** @aiPurpose Retain original page facts relative to the known page target Resource carrier. @aiUsage The Annotation allocator owns rebasing target.ref; no root handle or attachment registry enters page metadata. */
export function persistedPage(target: string, page: LocalFeedbackSavedPage): LocalFeedbackPageMetadata {
  return {...page, referenceBase: 'target-resource'};
}
/** @aiPurpose Project original acquisition facts through the current target carrier. @aiUsage Generic attachments have their own canonical resources operation. */
export async function projectSavedPage(files: Feedback, record: CurrentRecord, read: Feedback['service']['queries']['read'] = files.service.queries.read): Promise<LocalFeedbackSavedPage | null> {
  const raw = record.metadata.pageFeedback;
  if (raw === undefined) return null;
  if (!validateLocalFeedbackPageMetadata(raw) || record.metadata.schema !== 'feedback-annotation' || record.metadata.target.kind !== 'resource') throw new TypeError('Saved page metadata or target is invalid');
  const stored = raw, target = files.paths.reference(record.address, record.metadata.target.ref);
  const gaps = [...stored.gaps];
  const targetRead = await read(target, {refresh: 'force'});
  if ('error' in targetRead || !targetRead.items.some(item => item.state === 'valid' && item.record.metadata.schema === 'feedback-resource')) gaps.push('Original page Resource is missing or invalid: ' + target);
  return {document: stored.document, observation: stored.observation, gaps};
}
