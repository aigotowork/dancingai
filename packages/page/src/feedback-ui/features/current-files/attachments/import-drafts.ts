/** @aiPurpose Import each explicitly selected file once and retain its separate canonical effect knowledge. */
import type {CurrentFilesClient} from '../client-contract.js';
import {localFeedbackImportIntent} from '@dancingai/api/local-feedback';
import {readDraftBytes, type AttachmentDraft} from './drafts.js';
import type {AttachmentAttempt} from './recovery.js';

/** @aiPurpose Stop a composed submission at the first unsuccessful or withdrawn import. @aiUsage Each known saved Resource is returned immediately to the local selection; unknown/partial never trigger a repeat or automatic cleanup. */
export async function importDrafts(input: {client: CurrentFilesClient; drafts: readonly AttachmentDraft[]; active: () => boolean; retain: (attempt: AttachmentAttempt) => void; saved: (draft: AttachmentDraft, resource: string) => void}): Promise<boolean> {
  for (const draft of input.drafts) {
    if (!input.active()) return false;
    const prepared = await readDraftBytes(draft.file);
    if (!input.active()) return false;
    const attempt: AttachmentAttempt = {requestId: prepared.requestId, operation: 'import', state: 'unknown', input: {...localFeedbackImportIntent(prepared), bytesRetained: false}};
    input.retain(attempt);
    const result = await input.client.importResource(prepared);
    if (result.state !== 'returned') {
      input.retain({...attempt, state: result.state, ...(result.state === 'refused' ? {message: result.message} : {})});
      return false;
    }
    if (!result.result.ok) {
      const failed = result.result;
      input.retain({...attempt, state: failed.effect === 'none' ? 'refused' : failed.effect, message: failed.error.message, address: failed.steps.find(step => step.effect === 'saved' || step.effect === 'unknown')?.address, details: failed.steps});
      return false;
    }
    input.retain({...attempt, state: 'saved', resource: result.result.value.address, details: result.result.steps});
    if (!input.active()) return false;
    input.saved(draft, result.result.value.address);
  }
  return input.active();
}
