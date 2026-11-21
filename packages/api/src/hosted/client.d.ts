import type {FeedbackOperation, FeedbackOperations, FeedbackRequest} from './contract.js';
export type CallResult<K extends FeedbackOperation> = {originalRequest: Extract<FeedbackRequest, {operation: K}>} & (
  {state: 'returned'; operation: K; requestId: string; result: FeedbackOperations[K]['result']} |
  {state: 'refused' | 'unknown'; code: string}
);
export function createFeedbackClient(options: {origin?: string; endpoint?: string; projectId: string; bearer: () => string; fetch?: typeof fetch}): {
  call<K extends FeedbackOperation>(operation: K, input: FeedbackOperations[K]['input'], requestId: string, signal?: AbortSignal): Promise<CallResult<K>>;
  resource(owner: string, address: string, signal?: AbortSignal): Promise<Blob>;
  recordUrl(address: string): string;
};
export function savedRecordUrl(endpoint: string, record: {domain: 'feedback'; projectId: string; address: string} | {domain: 'inspection'; projectId: string; reviewSessionId: string; runtimeSessionId: string; issueId: string}): string;
