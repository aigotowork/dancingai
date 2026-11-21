/** @aiPurpose Save one imported discussion response within the current owner's existing admitted write lane. */
import {checkCurrentRecord, isFeedbackAddress} from '../../../model/model/index.js';
import type {CurrentWriteResult, JsonObject} from '../../../model/model/index.js';
import {isCurrentShareResponseBasis} from '../../../model/model/sharing/responses/index.js';
import {feedbackShareJson} from '../../../model/model/sharing/index.js';
import type {CurrentShareResponseAppendPorts, CurrentShareResponseAppend} from './contracts.js';

/** @aiPurpose Recheck the exact current target and create one standalone response. @aiUsage The caller must execute the complete call in its admitted write lane with fresh reader and exclusive raw writer; this helper never reserves sequence, changes status, redirects or retries. */
export async function appendCurrentShareResponse(ports: CurrentShareResponseAppendPorts, original: CurrentShareResponseAppend): Promise<CurrentWriteResult<{address: string}>> {
  let input: CurrentShareResponseAppend;
  try {input = structuredClone(original);} catch {return {ok: false, effect: 'none', error: {code: 'invalid_input', message: 'Expected serializable share response input.'}};}
  const refused = (message: string): CurrentWriteResult<{address: string}> => ({ok: false, effect: 'none', error: {code: 'invalid_input', address: input.address, message}});
  try {
    if (!isFeedbackAddress(input.address) || input.address.includes('#') || !/\.(?:ya?ml|md|markdown)$/i.test(input.address) || input.address === input.to
      || !isFeedbackAddress(input.to) || input.expectedTarget?.address !== input.to || typeof input.author !== 'string' || !input.author.trim()
      || typeof input.content !== 'string' || !input.content.trim() || !isCurrentShareResponseBasis(input.basis) || input.basis.member.address !== input.to) return refused('Expected a new standalone response destination, author, text and original fixed basis.');
    const expected = checkCurrentRecord(input.expectedTarget);
    if (!expected.valid || expected.record.metadata.schema !== 'feedback-annotation') return refused('Expected an observed current annotation.');
    const current = await ports.reader.read(input.to);
    if (!current.ok) return {...current, effect: 'none'};
    const checked = checkCurrentRecord(current.value);
    if (!checked.valid || checked.record.metadata.schema !== 'feedback-annotation') return refused('The original target is no longer a valid annotation.');
    if (feedbackShareJson(current.value) !== feedbackShareJson(input.expectedTarget)) return refused('The original current target changed after confirmation.');
    const document = {address: input.address, content: input.content, metadata: {schema: 'feedback-response', reply_to: input.to, thread: input.to,
      author: input.author, created_at: new Date().toISOString(), share_response: input.basis} as unknown as JsonObject};
    if (!checkCurrentRecord(document).valid) return refused('The imported discussion response is invalid.');
    try {return await ports.writer.create(document);}
    catch (error) {return {ok: false, effect: 'unknown', error: {code: 'io_error', address: input.address, message: error instanceof Error ? error.message : String(error)}};}
  } catch (error) {return refused(error instanceof Error ? error.message : String(error));}
}
