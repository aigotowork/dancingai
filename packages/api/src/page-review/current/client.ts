/** @aiPurpose Read original retained material without opening any legacy Feedback project. */
import type {RetainedFeedbackMaterial, RetainedFeedbackSelection} from '../../page-review-workflow/current/index.js';
import {boundedJsonFetch} from '../../http-transport.js';
import {validateRetainedFeedbackMaterial, validateRetainedFeedbackSession, validateRetainedCatalogueRequest} from '../reading-validators.js';
import type {RetainedInspectionSelection, RetainedScreenshotSelection, RetainedReferenceImageSelection} from '../../inspection/server/index.js';
import type {RetainedCatalogueRequest, RetainedCatalogueResults, RetainedSessionPage, RetainedIssuePage} from './catalogue-contract.js';
import {requireRetainedSelection, validateRetainedCatalogue} from './catalogue-validation.js';
export type {RetainedCatalogueResults, RetainedSessionPage, RetainedIssuePage} from './catalogue-contract.js';
/** @aiPurpose Keep transport refusal distinct from canonical missing/not-configured observations. */
export class RetainedReadingError extends Error {constructor(readonly status: number, message: string) {super(message); this.name = 'RetainedReadingError';}}
export type {RetainedFeedbackMaterial, RetainedFeedbackSelection} from '../../page-review-workflow/current/index.js';
export {createRetainedContinuation} from './continuation.js';
export type {RetainedContinuation} from './continuation.js';
export {openPageReviewHistoryClient} from './history-client.js';

/** @aiPurpose Describe the host-selected immutable Inspection reader scope. @aiUsage The session is read authority only; directory write binding is separately selected by the caller. */
export type {RetainedFeedbackSession} from '../reading-contract.js';
import type {RetainedFeedbackSession} from '../reading-contract.js';
/** @aiPurpose Bind same-origin retained reads to one host generation. @aiUsage Store the original material/attempt on continuation; server restart requires a newly opened reader, never a replay. */
export async function openRetainedFeedbackClient(options: {origin: string; fetch?: typeof fetch; signal?: AbortSignal}) {
  const origin = new URL(options.origin).origin, transport = boundedJsonFetch(options.fetch ?? fetch, 8 * 1024 * 1024);
  const request = async <T>(action: string, body?: unknown, signal?: AbortSignal): Promise<T> => {
    const response = await transport(new Request(`${origin}/api/v1/retained-feedback/${action}`, {method: body === undefined ? 'GET' : 'POST', headers: {origin, ...(body === undefined ? {} : {'content-type': 'application/json'})}, ...(body === undefined ? {} : {body: JSON.stringify(body)}), cache: 'no-store', redirect: 'error', signal: AbortSignal.any([AbortSignal.timeout(15000), ...(options.signal ? [options.signal] : []), ...(signal ? [signal] : [])])}));
    const value = await response.json();
    if (!response.ok) {
      const error = value?.error;
      const message = typeof error === 'string' ? error : typeof error?.message === 'string' ? error.message : 'Original retained material unavailable.';
      throw new RetainedReadingError(response.status, message);
    }
    return value as T;
  };
  const session = await request<RetainedFeedbackSession>('session');
  if (!validateRetainedFeedbackSession(session) || !session.instanceId || !session.authorityId || !session.projectId) throw new Error('Invalid original retained session.');
  const read = async <K extends keyof RetainedCatalogueResults>(action: K, selection: Extract<RetainedCatalogueRequest, {action: K}>['input']['selection'], signal?: AbortSignal): Promise<RetainedCatalogueResults[K]> => {
    const input = {action, input: {instanceId: session.instanceId, selection: structuredClone(selection)}} as RetainedCatalogueRequest & {action: K};
    if (!validateRetainedCatalogueRequest(input)) throw new Error('Invalid original Inspection selection.');
    requireRetainedSelection(input);
    return await validateRetainedCatalogue(input, session, await request(action, input.input, signal)) as RetainedCatalogueResults[K];
  };
  return {session,
    sessions: (selection: RetainedSessionPage = {}, signal?: AbortSignal) => read('sessions', selection, signal),
    issues: (selection: RetainedIssuePage, signal?: AbortSignal) => read('issues', selection, signal),
    trace: (selection: RetainedInspectionSelection, signal?: AbortSignal) => read('trace', selection, signal),
    screenshot: (selection: RetainedScreenshotSelection, signal?: AbortSignal) => read('screenshot', selection, signal),
    referenceImage: (selection: RetainedReferenceImageSelection, signal?: AbortSignal) => read('reference-image', selection, signal),
    async prepare(selection: RetainedFeedbackSelection, signal?: AbortSignal) {
      const value = await request<RetainedFeedbackMaterial>('prepare', {instanceId: session.instanceId, selection}, signal);
      if (!validateRetainedFeedbackMaterial(value) || value.identity.authorityId !== session.authorityId || value.identity.projectId !== session.projectId || value.identity.sessionId !== selection.retainedSessionId || value.identity.issueId !== selection.issueId || value.identity.revision !== selection.expectedRevision) throw new Error('Returned retained material differs from the original selection.');
      return value;
    },
  };
}
