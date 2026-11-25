/** @aiPurpose Connect browser, page and Workbench consumers to immutable directory/Document grants. */
import type {FileFeedbackReadRecipe} from '@dancingai/cli/current-files';
import type {LocalFeedbackRecipe as WireRecipe, LocalFeedbackSaveResult as WireSaveResult, LocalFeedbackBinding, LocalFeedbackBindInput, LocalFeedbackConnectionOperations, LocalFeedbackDomainResult, LocalFeedbackOperations, LocalFeedbackMutationResult, LocalFeedbackResponse, LocalFeedbackSession} from './contract.js';
import {localFeedbackImportIntent, localFeedbackSaveIntent} from './resource-transfer.js';
import {localFeedbackConversationIntent} from './conversation-transfer.js';
import {validateLocalFeedbackRequest, validateLocalFeedbackResponse, validateLocalFeedbackSession, validateLocalFeedbackRejection} from './validators.js';
export type * from './contract.js';
export {localFeedbackContract, localFeedbackConnectionContract, localFeedbackHttpContract, localFeedbackWireSchemas} from './contract.js';
export {localFeedbackConversationInputSchema, localFeedbackConversationIntentSchema, localFeedbackConversationResultSchema} from './contract.js';
export {localFeedbackConversationIntent} from './conversation-transfer.js';
export {prepareLocalFeedbackResource, LOCAL_FEEDBACK_RESOURCE_LIMIT, localFeedbackImportIntent, localFeedbackSaveIntent} from './resource-transfer.js';
export type {LocalFeedbackImportInput, LocalFeedbackImportIntent} from './resource-transfer.js';
/** @aiPurpose Supply the exact loopback listener and optional Node/test Origin. @aiUsage Browser fetch supplies Origin itself; an extension should call from its background worker. */
export type LocalFeedbackClientOptions = {origin: string; clientOrigin?: string; fetch?: typeof globalThis.fetch};
/** @aiPurpose Keep uncertainty and original intent after lost or malformed replies. @aiUsage Only not-admitted establishes no dispatch; do not auto-retry unknown mutations. */
export class LocalFeedbackTransportError extends Error {
  constructor(readonly outcome: 'not-admitted' | 'unknown', readonly originalRequest: unknown, message: string) {super(message); this.name = 'LocalFeedbackTransportError';}
}
/** @aiPurpose Bind one immutable client to the selected host directory and page identity. @aiUsage Discard the client on navigation, root switch or host restart; revoke the old grant. */
export type LocalFeedbackClient = Omit<LocalFeedbackOperations, 'save' | 'submitFeedback'> & {
  binding: LocalFeedbackBinding;
  save(input: Parameters<LocalFeedbackOperations['save']>[0]): Promise<LocalFeedbackSaveResult>;
  submitFeedback(input: Parameters<LocalFeedbackOperations['submitFeedback']>[0]): Promise<LocalFeedbackSaveResult>;
};
/** The client exposes the installed CLI name; contract types describe the v2 wire reply. */
export type LocalFeedbackRecipe = Omit<WireRecipe, 'executable'> & Pick<FileFeedbackReadRecipe, 'executable'>;
export type LocalFeedbackSaveResult = Exclude<WireSaveResult, {state: 'saved'}> |
  (Omit<Extract<WireSaveResult, {state: 'saved'}>, 'recipe'> & {recipe: LocalFeedbackRecipe});
/** @aiPurpose Suggest a new handling carrier in the selected directory without writing it. @aiUsage Call once for a new explicit intent and retain the returned address after unknown; this does not reserve a file or grant access. */
export function localFeedbackHandlingAddress(binding: LocalFeedbackBinding): string {
  return (binding.directory === '.' ? '' : binding.directory + '/') + 'handling-' + crypto.randomUUID() + '.yaml';
}
/** @aiPurpose Discover admitted roots and construct bounded clients. @aiUsage Discovery performs no business initialization and a root handle cannot survive restart. */
export async function openLocalFeedbackClient(options: LocalFeedbackClientOptions): Promise<{
  session: LocalFeedbackSession;
  directories: LocalFeedbackConnectionOperations['directories'];
  runtimeSessions: LocalFeedbackConnectionOperations['runtimeSessions'];
  bind(input: LocalFeedbackBindInput): Promise<LocalFeedbackClient>;
}> {
  const origin = new URL(options.origin).origin;
  if (origin !== options.origin || !/^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/.test(origin)) throw new TypeError('An exact loopback API origin is required');
  const fetcher = options.fetch ?? globalThis.fetch;
  const headers: Record<string, string> = {'content-type': 'application/json', ...(options.clientOrigin ? {Origin: options.clientOrigin} : {})};
  async function post(path: string, input: unknown) {
    const response = await fetcher(new URL(path, origin), {method: 'POST', headers, body: JSON.stringify(input), redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(30000)});
    const value: unknown = await readJson(response);
    if (response.status !== 200) {
      if (validateLocalFeedbackRejection(value)) throw new LocalFeedbackTransportError('not-admitted', input, (value as {message: string}).message);
      throw new LocalFeedbackTransportError('unknown', input, 'Original local-file operation reply is unavailable');
    }
    return value;
  }
  const discovered = await post('/api/v1/local-feedback/session', {});
  if (!validateLocalFeedbackSession(discovered)) throw new LocalFeedbackTransportError('not-admitted', null, 'Local-file session is unavailable');
  const session = structuredClone(discovered) as LocalFeedbackSession;
  type All = LocalFeedbackConnectionOperations & LocalFeedbackOperations;
  async function call<M extends keyof All>(method: M, input: Parameters<All[M]>[0], binding?: LocalFeedbackBinding): Promise<Awaited<ReturnType<All[M]>>> {
    const request = {protocol: 'local-feedback/v2', callId: crypto.randomUUID(), instanceId: session.instanceId, method, input: structuredClone(input),
      ...(binding ? {bindingId: binding.bindingId, ...(binding.document ? {documentId: binding.document.documentId} : {})} : {})};
    if (!validateLocalFeedbackRequest(request)) throw new LocalFeedbackTransportError('not-admitted', input, 'Invalid local-file request');
    try {
      const value = await post('/api/v1/local-feedback/rpc', request);
      if (!validateLocalFeedbackResponse(value)) throw new LocalFeedbackTransportError('unknown', input, 'Invalid local-file reply');
      const answer = value as LocalFeedbackResponse;
      if (answer.callId !== request.callId || answer.method !== method) throw new LocalFeedbackTransportError('unknown', input, 'Reply belongs to another operation');
      return answer.result as Awaited<ReturnType<All[M]>>;
    } catch (error) {
      if (error instanceof LocalFeedbackTransportError) throw error;
      throw new LocalFeedbackTransportError('unknown', structuredClone(input), 'Reply lost; retain original request and inspect current files');
    }
  }
  return {
    session: structuredClone(session), runtimeSessions: input => call('runtimeSessions', input), directories: input => call('directories', input),
    async bind(input) {
      const fixed = structuredClone(input), binding = await call('bind', fixed);
      if (binding.instanceId !== session.instanceId || binding.rootId !== fixed.rootId || binding.directory !== fixed.directory || JSON.stringify(binding.document) !== JSON.stringify(fixed.document) || binding.access!==fixed.access || fixed.access==='read'&&binding.writable) throw new LocalFeedbackTransportError('not-admitted', fixed, 'The returned binding differs from the selected directory or Document');
      const scope = structuredClone(binding);
      async function domainMutation<M extends 'createReview' | 'setReviewMembers' | 'submitShare' | 'reportHandling' | 'decideHandling'>(method: M, input: Parameters<LocalFeedbackOperations[M]>[0]): Promise<Awaited<ReturnType<LocalFeedbackOperations[M]>>> {
        const originalRequest = structuredClone(input);
        try {
          const returned = await call(method, originalRequest, scope);
          if (JSON.stringify(returned.scope) !== JSON.stringify(scope) || JSON.stringify(returned.originalRequest) !== JSON.stringify(originalRequest)) throw new Error('Domain result belongs to another binding or intent');
          return returned;
        } catch (error) {
          const result: LocalFeedbackDomainResult<never, typeof input> = error instanceof LocalFeedbackTransportError && error.outcome === 'not-admitted'
            ? {state: 'refused', effect: 'none', scope: structuredClone(scope), originalRequest, message: error.message}
            : {state: 'unknown', scope: structuredClone(scope), originalRequest};
          return result as Awaited<ReturnType<LocalFeedbackOperations[M]>>;
        }
      }
      async function mutate<M extends 'createAnnotation' | 'reply' | 'setStatus' | 'attachResource' | 'detachResource'>(method: M, input: Parameters<LocalFeedbackOperations[M]>[0]): Promise<LocalFeedbackMutationResult> {
        const original = structuredClone(input);
        try {return await call(method, original, scope);} catch (error) {
          return error instanceof LocalFeedbackTransportError && error.outcome === 'not-admitted' ? {state: 'refused', effect: 'none', message: error.message}
            : {state: 'unknown', requestId: original.requestId, originalRequest: original, ...('address' in original ? {address: original.address} : {})};
        }
      }
      async function save<M extends 'save' | 'submitFeedback'>(method: M, input: Parameters<LocalFeedbackOperations[M]>[0]): Promise<LocalFeedbackSaveResult> {
        const original = structuredClone(input);
        let result: WireSaveResult;
        try {result = await call(method, original, scope);} catch (error) {
          if (error instanceof LocalFeedbackTransportError && error.outcome === 'not-admitted') return {state: 'refused', effect: 'none', message: error.message, materials: [], gaps: []};
          return {state: 'unknown', originalRequest: await localFeedbackSaveIntent(original), materials: [], gaps: []};
        }
        if (result.state !== 'saved') return result;
        // Only rename the executable in the validated receipt. Preserve its exact workspace, address and argv.
        return {...result, recipe: {...result.recipe, executable: 'dancingai', command: result.recipe.command.replace(/^icomment /, 'dancingai ')}};
      }
      return {binding: structuredClone(binding),
        async submitConversations(input) {
          const original = structuredClone(input), originalRequest = await localFeedbackConversationIntent(original);
          try {
            const result = await call('submitConversations', original, scope);
            if (JSON.stringify(result.scope) !== JSON.stringify(scope) || JSON.stringify(result.originalRequest) !== JSON.stringify(originalRequest)) throw new Error('Conversation receipt belongs to another grant or intent');
            return result;
          } catch (error) {
            return error instanceof LocalFeedbackTransportError && error.outcome === 'not-admitted'
              ? {state: 'refused', effect: 'none', scope: structuredClone(scope), originalRequest, message: error.message}
              : {state: 'unknown', scope: structuredClone(scope), originalRequest};
          }
        },
        lookupSubmission: input => call('lookupSubmission', input, scope),
        readConversation: input => call('readConversation', input, scope),
        listConversations: input => call('listConversations', input, scope),
        materials: input => call('materials', input, scope), list: input => call('list', input, scope), target: input => call('target', input, scope), read: input => call('read', input, scope), discussion: input => call('discussion', input, scope), responses: input => call('responses', input, scope), resources: input => call('resources', input, scope), readResource: input => call('readResource', input, scope), revoke: input => call('revoke', input, scope),
        createReview: input => domainMutation('createReview', input), setReviewMembers: input => domainMutation('setReviewMembers', input),
        reviewMembers: input => call('reviewMembers', input, scope), previewShare: input => call('previewShare', input, scope),
        submitShare: input => domainMutation('submitShare', input), readShare: input => call('readShare', input, scope), readShareAsset: input => call('readShareAsset', input, scope),
        observeDecision: input => call('observeDecision', input, scope), readHandling: input => call('readHandling', input, scope), compareDecision: input => call('compareDecision', input, scope),
        reportHandling: input => domainMutation('reportHandling', input), decideHandling: input => domainMutation('decideHandling', input),
        async importResource(input) {
          const original = structuredClone(input), originalRequest = localFeedbackImportIntent(original);
          try {return await call('importResource', original, scope);} catch (error) {
            return error instanceof LocalFeedbackTransportError && error.outcome === 'not-admitted' ? {state: 'refused', effect: 'none', originalRequest, message: error.message} : {state: 'unknown', originalRequest};
          }
        },
        attachResource: input => mutate('attachResource', input),
        detachResource: input => mutate('detachResource', input),
        save: input => save('save', input),
        submitFeedback: input => save('submitFeedback', input),
        createAnnotation: input => mutate('createAnnotation', input),
        reply: input => mutate('reply', input),
        setStatus: input => mutate('setStatus', input),
      };
    },
  };
}
async function readJson(response: Response): Promise<unknown> {
  const reader = response.body?.getReader(); if (!reader) throw new Error('Missing response body');
  let length = 0; const chunks: Uint8Array[] = [];
  try {for (;;) {const next = await reader.read(); if (next.done) break; length += next.value.byteLength; if (length > 20 * 1024 * 1024) {await reader.cancel(); throw new Error('Local-file response exceeds limit');} chunks.push(next.value);}} finally {reader.releaseLock();}
  const bytes = new Uint8Array(length); let offset = 0; for (const chunk of chunks) {bytes.set(chunk, offset); offset += chunk.byteLength;}
  return JSON.parse(new TextDecoder().decode(bytes));
}
