/** @aiPurpose Route both local and MessagePort requests through the same original-owner handler semantics. */
import type {FeedbackSessionHandler, FeedbackSessionRequest} from './contracts.js';
import type {ContextJson} from '@dancingai/inspection-contracts/context';
export async function dispatchFeedbackRequest(handler: FeedbackSessionHandler, request: FeedbackSessionRequest): Promise<{accepted: boolean; value?: ContextJson}> {
  if (request.operation === 'notes') {
    const value = await handler.callNotes?.(request.method, request.input);
    return value === undefined ? {accepted: false} : {accepted: true, value};
  }
  return {accepted: await (request.operation === 'show' ? handler.show() : request.operation === 'add-local' ? handler.addLocalCapture(request.capture) : handler.addRetainedCapture(request.capture, request.retention))};
}
