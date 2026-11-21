/** @aiPurpose Bind finite current-file discussion to one immutable browser project transport without Node imports. */
import type {CurrentFeedbackOperations, CurrentFeedbackReplyInput, CurrentFeedbackReplyResult, CurrentFeedbackResponse, CurrentFeedbackSession} from './contract.js';
import {validateCurrentFeedbackRequest, validateCurrentFeedbackResponse, validateCurrentFeedbackSession, validateCurrentFeedbackRejection} from './validators.js';
export type * from './contract.js';
export {currentFeedbackContract, currentFeedbackHttpContract, currentFeedbackWireSchemas} from './contract.js';
/** @aiPurpose Keep request authority fixed across navigation. @aiUsage Supply projectTransport(...).fetch in multi-project hosts. */
export type CurrentFeedbackClientOptions = {origin: string; projectId: string; instanceId: string; fetch?: typeof globalThis.fetch};
/** @aiPurpose Preserve uncertainty without guessing rollback. @aiUsage not-admitted requires an actual ingress refusal; all other failures retain the original request. */
export class CurrentFeedbackTransportError extends Error {
  constructor(readonly outcome: 'not-admitted' | 'unknown', readonly originalRequest: unknown, message: string) {super(message); this.name = 'CurrentFeedbackTransportError';}
}
/** @aiPurpose Discover only the explicitly mounted current-file provider identity. @aiUsage Read the same-origin session, then openCurrentFeedbackClient with its exact project/instance; discovery never locates, binds or writes a directory. */
export async function discoverCurrentFeedbackSession(options: Pick<CurrentFeedbackClientOptions, 'origin' | 'fetch'>): Promise<CurrentFeedbackSession> {
  const origin = new URL(options.origin).origin;
  if (origin !== options.origin || !/^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/.test(origin)) throw new TypeError('Select an exact loopback origin');
  const response = await (options.fetch ?? globalThis.fetch)(new URL('/api/v1/current-feedback/session', origin), {headers: {Origin: origin}, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15000)});
  const value: unknown = await json(response);
  if (response.status !== 200 || !validateCurrentFeedbackSession(value)) throw new CurrentFeedbackTransportError('not-admitted', null, 'Current-file discussion is unavailable in this host');
  return structuredClone(value as CurrentFeedbackSession);
}
/** @aiPurpose Discover current-file discussion in the originally selected generation. @aiUsage Replace this client after navigation; late results remain tied to this session. */
export async function openCurrentFeedbackClient(options: CurrentFeedbackClientOptions): Promise<CurrentFeedbackOperations & {session: CurrentFeedbackSession}> {
  const fixed = {...options}, origin = new URL(fixed.origin).origin;
  if (origin !== fixed.origin || !/^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/.test(origin) || !fixed.projectId || !fixed.instanceId) throw new TypeError('Select an exact loopback project instance');
  const fetcher = fixed.fetch ?? globalThis.fetch;
  const headers = {Origin: origin, 'x-icomment-instance': fixed.instanceId};
  const response = await fetcher(new URL('/api/v1/current-feedback/session', origin), {headers, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15000)});
  const discovered: unknown = await json(response);
  if (response.status !== 200 || !validateCurrentFeedbackSession(discovered)) throw new CurrentFeedbackTransportError('not-admitted', null, 'Current-file discussion is unavailable in this project');
  const session = discovered as CurrentFeedbackSession;
  if (session.projectId !== fixed.projectId || session.instanceId !== fixed.instanceId) throw new CurrentFeedbackTransportError('not-admitted', null, 'Current-file discovery belongs to another project instance');
  async function call<M extends keyof CurrentFeedbackOperations>(method: M, input: Parameters<CurrentFeedbackOperations[M]>[0]): Promise<Awaited<ReturnType<CurrentFeedbackOperations[M]>>> {
    const original = structuredClone(input), request = {protocol: 'current-feedback/v2', callId: crypto.randomUUID(), method, input: original};
    if (!validateCurrentFeedbackRequest(request)) throw new CurrentFeedbackTransportError('not-admitted', original, 'Invalid current-file request');
    try {
      const response = await fetcher(new URL('/api/v1/current-feedback/rpc', origin), {method: 'POST', headers: {...headers, 'content-type': 'application/json'}, body: JSON.stringify(request), redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15000)});
      const value: unknown = await json(response);
      if (response.status !== 200) {
        if (validateCurrentFeedbackRejection(value)) throw new CurrentFeedbackTransportError('not-admitted', original, (value as {message: string}).message);
        throw new CurrentFeedbackTransportError('unknown', original, 'Original operation reply is unavailable');
      }
      if (!validateCurrentFeedbackResponse(value)) throw new CurrentFeedbackTransportError('unknown', original, 'Invalid current-file reply');
      const answer = value as CurrentFeedbackResponse;
      if (answer.callId !== request.callId || answer.method !== method) throw new CurrentFeedbackTransportError('unknown', original, 'Current-file reply belongs to another request');
      if (answer.method === 'locate') {
        const selected = original as {address: string}, identity = answer.result.original;
        if (identity.address !== selected.address || identity.projectId !== session.projectId || identity.instanceId !== session.instanceId) throw new CurrentFeedbackTransportError('unknown', original, 'Directory location belongs to another original project or address');
      }
      if (answer.method === 'reply') {
        const intent = original as CurrentFeedbackReplyInput, result = answer.result;
        const sameIntent = result.state !== 'unknown' || ['requestId', 'address', 'replyTo', 'content', 'author'].every(key => result.originalRequest[key as keyof CurrentFeedbackReplyInput] === intent[key as keyof CurrentFeedbackReplyInput]);
        if (!sameIntent || result.state === 'saved' && (result.reference !== intent.address || result.nativeResult.value.address !== intent.address)) throw new CurrentFeedbackTransportError('unknown', original, 'Current-file reply changed the original write identity');
      }
      return answer.result as Awaited<ReturnType<CurrentFeedbackOperations[M]>>;
    } catch (error) {if (error instanceof CurrentFeedbackTransportError) throw error; throw new CurrentFeedbackTransportError('unknown', original, 'Reply lost; retain the original address and content');}
  }
  return {session: structuredClone(session), locate: input => call('locate', input), list: input => call('list', input), read: input => call('read', input), discussion: input => call('discussion', input), responses: input => call('responses', input), planReply: input => call('planReply', input),
    async reply(input: CurrentFeedbackReplyInput): Promise<CurrentFeedbackReplyResult> {
      const original = structuredClone(input);
      try {return await call('reply', original);}
      catch (error) {
        if (error instanceof CurrentFeedbackTransportError && error.outcome === 'not-admitted') return {state: 'refused', effect: 'none', message: error.message, nativeResult: null};
        return {state: 'unknown', originalRequest: original, nativeResult: null};
      }
    },
  };
}
async function json(response: Response): Promise<unknown> {
  const reader = response.body?.getReader(); if (!reader) throw new Error('Missing response body');
  const chunks: Uint8Array[] = []; let size = 0;
  try {for (;;) {const item = await reader.read(); if (item.done) break; size += item.value.byteLength; if (size > 4194304) {await reader.cancel(); throw new Error('Response exceeds 4 MiB');} chunks.push(item.value);}}
  finally {reader.releaseLock();}
  const bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) {bytes.set(chunk, offset); offset += chunk.byteLength;}
  return JSON.parse(new TextDecoder().decode(bytes));
}
