/** @aiPurpose Mount same-origin current-file discussion with explicit scope, effect knowledge and provider drain. */
import type {IncomingMessage, ServerResponse} from 'node:http';
import {currentRecordLocation, isFeedbackAddress} from '@dancingai/feedback/model';
import type {HostBinding} from '../host.js';
import type {CurrentFeedbackAccess, CurrentFeedbackConfiguration, CurrentFeedbackScope} from './node.js';
import type {CurrentFeedbackReplyInput, CurrentFeedbackReplyResult, CurrentFeedbackRequest, CurrentFeedbackResponse, CurrentFeedbackSession} from './contract.js';
import {validateCurrentFeedbackRequest, validateCurrentFeedbackResponse} from './validators.js';
const prefix = '/api/v1/current-feedback/';
const refused = (message: string): CurrentFeedbackReplyResult => ({state: 'refused', effect: 'none', message, nativeResult: null});
class Rejection extends Error {}
/** @aiPurpose Borrow one current provider for finite reads, placement and explicit replies. @aiUsage Host must stop admission, drain this binding, then dispose the shared Feedback provider. */
export function createCurrentFeedbackBinding(options: CurrentFeedbackScope & CurrentFeedbackAccess & {dispose?: CurrentFeedbackConfiguration['dispose']}): HostBinding {
  const root = options.feedback.workspace.root;
  if (root !== options.projectRoot && !root.startsWith(options.projectRoot + '/')) throw new TypeError('Current-file workspace belongs to another project root');
  let stopped = false, disposed: Promise<void> | undefined, lane: Promise<unknown> = Promise.resolve();
  const running = new Set<Promise<void>>(), attempts = new Map<string, {input: string; result: Promise<CurrentFeedbackReplyResult>}>();
  const feedback = options.feedback, scan = structuredClone(feedback.readingScope);
  const within = (path: string, root: string) => root === '.' || path === root || path.startsWith(root + '/');
  const included = (address: string) => {
    if (!isFeedbackAddress(address)) return false;
    const file = currentRecordLocation(address).file;
    return scan.include.some(root => within(file, root)) && !scan.exclude.some(root => within(file, root)) && !file.split('/').includes('.git') && !within(file, '.xschema-cache');
  };
  async function admit(operation: 'read' | 'reply', address: string) {
    if (stopped || !included(address) || operation === 'reply' && !options.writable || !await options.admit(operation, address) || stopped) throw new Rejection('Original current-file scope is unavailable or outside the selected scan');
  }
  function transport(request: IncomingMessage) {
    const origin = options.origin(), read = request.method === 'GET', site = request.headers['sec-fetch-site'];
    const discovery = read && request.url === prefix + 'session' && request.headers['x-icomment-instance'] === undefined;
    const same = request.headers.origin === origin || read && request.headers.origin === undefined && (site === 'same-origin' || site === undefined);
    if (stopped || request.headers.host !== new URL(origin).host || !same || site === 'cross-site' || !discovery && request.headers['x-icomment-instance'] !== options.instanceId) throw new Rejection('Use the original same-origin project instance');
    if (request.url?.includes('?') || request.headers.range !== undefined) throw new Rejection('Queries and Range are not supported');
  }
  async function reply(input: CurrentFeedbackReplyInput): Promise<CurrentFeedbackReplyResult> {
    await admit('reply', input.address); await admit('reply', input.replyTo);
    const original = structuredClone(input), encoded = JSON.stringify(original), prior = attempts.get(input.requestId);
    if (prior) return prior.input === encoded ? structuredClone(await prior.result) : refused('The original request ID belongs to different content');
    if (attempts.size >= 1024) return refused('Attempt capacity reached; preserve original requests and inspect current content');
    const result = lane.then(async (): Promise<CurrentFeedbackReplyResult> => {
      try {
        await admit('reply', original.address); await admit('reply', original.replyTo);
        const parent = await feedback.service.queries.read(original.replyTo);
        if ('error' in parent || !parent.items.some(read => read.state === 'valid')) return refused('Reply target is invalid, unavailable or outside current query coverage');
        const root = await feedback.discussionRoot(original.replyTo, async address => {await admit('reply', address); return true;});
        if (!root.ok) return {state: 'refused', effect: 'none', message: root.error.message, nativeResult: {...root, effect: 'none'}};
        await admit('reply', root.value); await admit('reply', original.replyTo); await admit('reply', original.address);
      } catch (error) {return refused(error instanceof Error ? error.message : 'Original scope is unavailable');}
      try {
        const result = await feedback.service.create(original.address, {metadata: {schema: 'feedback-response', reply_to: original.replyTo, ...(original.author ? {author: original.author} : {})}, content: original.content});
        if (result.ok) return result.value.address === original.address ? {state: 'saved', reference: result.value.address, nativeResult: result} : {state: 'unknown', originalRequest: original, nativeResult: result};
        return result.effect === 'none' ? {state: 'refused', effect: 'none', message: result.error.message, nativeResult: result} : {state: 'unknown', originalRequest: original, nativeResult: result};
      } catch {return {state: 'unknown', originalRequest: original, nativeResult: null};}
    });
    attempts.set(input.requestId, {input: encoded, result}); lane = result.catch(() => undefined);
    return structuredClone(await result);
  }
  async function dispatch(request: IncomingMessage, response: ServerResponse) {
    transport(request);
    if (request.url === prefix + 'session' && request.method === 'GET') {
      if (!await options.admit('read', '.') || stopped) throw new Rejection('Original project access is unavailable');
      const session: CurrentFeedbackSession = {protocol: 'current-feedback/v2', projectId: options.projectId, instanceId: options.instanceId, writable: options.writable, knowledge: 'current-content-only'};
      send(response, session); return;
    }
    if (request.url !== prefix + 'rpc' || request.method !== 'POST') throw new Rejection('Unknown current-file operation');
    const value = await body(request);
    if (!validateCurrentFeedbackRequest(value)) throw new Rejection('Invalid current-file request');
    const input = value as CurrentFeedbackRequest;
    if (!input.callId || input.callId.length > 200) throw new Rejection('Invalid call identity');
    let result: unknown;
    if (input.method === 'locate') {
      const {address} = input.input; await admit('read', address);
      const original = {projectId: options.projectId, instanceId: options.instanceId, address};
      const location = await options.directoryFeedback?.locateCurrent({origin: options.origin(), workspace: root, address});
      await admit('read', address);
      result = location ? {state: 'available', original, location} : {state: 'unavailable', original, reason: options.directoryFeedback ? 'not-admitted' : 'not-configured'};
    } else if (input.method === 'reply') {
      const v = input.input;
      if (!v.requestId || v.requestId.length > 200 || !v.content.trim() || v.content.length > 262144 || v.author !== undefined && (!v.author.trim() || v.author.length > 200)) throw new Rejection('Supply a bounded reply body and original request identity');
      result = await reply(v);
    } else if (input.method === 'list') {
      const limit = input.input.limit ?? 25;
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new Rejection('limit must be 1..100');
      if (!await options.admit('read', '.') || stopped) throw new Rejection('Original project access is unavailable');
      const listed = await feedback.service.queries.summaries({kind: 'records', schema: 'feedback-annotation'}, {limit, ...(input.input.refresh ? {refresh: input.input.refresh} : {})});
      if (!('error' in listed)) for (const item of listed.items) await admit('read', item.address);
      if (!await options.admit('read', '.') || stopped) throw new Rejection('Original project access is unavailable');
      result = listed;
    } else if (input.method === 'planReply') {
      const v = input.input; await admit('read', v.replyTo);
      const address = feedback.paths.sibling({sibling: v.replyTo, name: v.name, content: v.content, format: 'markdown'});
      await admit('reply', address);
      result = {address, replyTo: v.replyTo};
    } else {
      const v = input.input; await admit('read', v.address);
      if (v.limit !== undefined && (!Number.isSafeInteger(v.limit) || v.limit < 1 || v.limit > 500)) throw new Rejection('limit must be 1..500');
      result = await feedback.service.queries[input.method](v.address, {...(v.limit === undefined ? {} : {limit: v.limit}), ...(input.method !== 'read' && v.refresh ? {refresh: v.refresh} : {})});
      await admit('read', v.address);
    }
    const output = {protocol: 'current-feedback/v2', callId: input.callId, method: input.method, result} as CurrentFeedbackResponse;
    if (!validateCurrentFeedbackResponse(output)) throw new Error('Provider returned an invalid current-file result');
    send(response, output);
  }
  function stopAdmission() {stopped = true;}
  return {
    routes: [{path: prefix, match: 'prefix'}],
    async handle(request, response) {
      if (!request.url?.startsWith(prefix)) return false;
      const pending = dispatch(request, response).catch(error => {
        request.resume();
        if (error instanceof Rejection) {response.statusCode = 403; send(response, {protocol: 'current-feedback/v2', admitted: false, message: error.message});}
        else {response.statusCode = 503; send(response, {message: 'Current-file operation reply is unavailable; preserve original write intent'});}
      });
      running.add(pending); try {await pending;} finally {running.delete(pending);} return true;
    },
    stopAdmission,
    async whenDrained() {await Promise.allSettled([...running]); await lane;},
    dispose() {stopAdmission(); return disposed ??= (async () => {await Promise.allSettled([...running]); await lane; await options.dispose?.(); attempts.clear();})();},
  };
}
async function body(request: IncomingMessage): Promise<unknown> {
  if (!request.headers['content-type']?.startsWith('application/json')) throw new Rejection('JSON content-type is required');
  const chunks: Buffer[] = []; let length = 0;
  for await (const chunk of request) {length += Buffer.byteLength(chunk); if (length > 1048576) throw new Rejection('Request exceeds 1 MiB'); chunks.push(Buffer.from(chunk));}
  try {return JSON.parse(Buffer.concat(chunks).toString('utf8'));} catch {throw new Rejection('Invalid JSON');}
}
function send(response: ServerResponse, value: unknown) {
  if (response.headersSent || response.destroyed) return;
  const bytes = JSON.stringify(value); if (Buffer.byteLength(bytes) > 4194304) throw new Error('Response exceeds 4 MiB');
  response.setHeader('content-type', 'application/json'); response.setHeader('cache-control', 'no-store'); response.end(bytes);
}
