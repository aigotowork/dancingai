/** @aiPurpose Preserve screenshot request identity through Notes resource dispatch and retry. */
import type {PromptResourceInput} from '../feedback-ui/context-composer/contracts.js';
import type {PageFeedbackSession} from '../feedback-session/adapter.js';
import {createBrowserId} from '@dancingai/ui/dom';

/** Reuse one request identity for retries of the same frozen raster. */
const requests = new WeakMap<PromptResourceInput, string>();
export async function addImageResource(session: PageFeedbackSession, resource: PromptResourceInput) {
  let requestId = requests.get(resource); if (!requestId) {requestId = createBrowserId(); requests.set(resource, requestId);}
  const result = await session.callNotes('addResource', JSON.parse(JSON.stringify({requestId, resource})));
  if (!result || typeof result !== 'object' || Array.isArray(result) || result.state !== 'accepted') throw Error('截图未确认添加，请核对当前反馈。');
}
