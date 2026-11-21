import {FEEDBACK_SESSION_IDS, FEEDBACK_SESSION_INFLIGHT, FEEDBACK_SESSION_RESULTS, FEEDBACK_SESSION_WAIT_MS, type FeedbackOwner, type FeedbackSessionClient, type FeedbackSessionCoordinator, type FeedbackSessionHandler, type FeedbackSessionReply, type FeedbackSessionRequest, type FeedbackSessionScope} from './contracts.js';
import {validateFeedbackSessionRequest, validateOwner, validateScope, validId} from './validation.js';
import {dispatchFeedbackRequest} from './dispatch.js';
import {notesProcedure} from '../context-composer/native-contract.js';
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const unknown = (requestId: string, message = 'Original Feedback outcome is not confirmed.'): FeedbackSessionReply => ({requestId, state: 'unknown', message});
interface Entry {ownerId: string; payload?: string; reply?: FeedbackSessionReply; completion: Promise<FeedbackSessionReply>; resolve(reply: FeedbackSessionReply): void; acknowledged: boolean; running: boolean}
/** One Document namespace, explicit-connect ownership. No storage, DOM, transport or business mutation authority. */
export function createFeedbackSessionCoordinator(options: FeedbackSessionScope): FeedbackSessionCoordinator {
  validateScope(options);
  const scope = Object.freeze({...options});
  let disposed = false, owner: FeedbackOwner | null = null, ownerClient: symbol | undefined;
  const candidates = new Map<symbol, {owner: FeedbackOwner; handler: FeedbackSessionHandler}>();
  const entries = new Map<string, Entry>();
  const reads = new Map<string, Entry>();
  function wait(entry: Entry, requestId: string): Promise<FeedbackSessionReply> {
    if (entry.reply) return Promise.resolve(clone(entry.reply));
    return new Promise(resolve => {
      const timer = setTimeout(() => resolve(unknown(requestId, 'Feedback request timed out; query the original request ID.')), FEEDBACK_SESSION_WAIT_MS);
      void entry.completion.then(reply => {clearTimeout(timer); resolve(clone(reply));});
    });
  }
  function finish(entry: Entry, reply: FeedbackSessionReply) {
    if (disposed || entry.reply && entry.reply.state !== 'unknown') return;
    entry.running = false; entry.reply = clone(reply); entry.resolve(clone(reply));
  }
  return {
    scope,
    connect(candidate, handler): FeedbackSessionClient {
      if (disposed) throw Error('Feedback session is disposed.');
      validateOwner(candidate);
      if (candidates.size >= 128) throw Error('Feedback candidate limit reached.');
      const token = Symbol(); let detached = false;
      candidates.set(token, {owner: clone(candidate), handler});
      if (!owner) {owner = clone(candidate); ownerClient = token;}
      if (owner?.ownerId === candidate.ownerId && owner.host === candidate.host && !ownerClient) ownerClient = token;
      const active = () => !disposed && !detached && candidates.has(token);
      return {
        currentOwner: async () => {if (!active()) throw Error('Feedback connection unavailable.'); return owner ? clone(owner) : null;},
        async request(input) {
          validateFeedbackSessionRequest(input);
          const request = clone(input), requestId = request.requestId;
          if (!active()) return unknown(requestId, 'Feedback connection unavailable.');
          const payload = JSON.stringify(request), prior = entries.get(requestId);
          if (prior) {
            if (request.operation === 'notes' && prior.acknowledged) return {requestId, state: 'rejected', message: 'Notes result was explicitly acknowledged; query its outcome or start a new read.'};
            if (prior.payload !== undefined && prior.payload !== payload) return {requestId, state: 'rejected', message: 'Request ID already belongs to different input.'};
            return wait(prior, requestId);
          }
          const observation = request.operation === 'notes' && notesProcedure(request.method)?.['~orpc'].meta.effect === 'read';
          const pendingRead = reads.get(requestId);
          if (pendingRead) return pendingRead.payload === payload ? wait(pendingRead, requestId) : {requestId, state: 'rejected', message: 'Request ID already belongs to different input.'};
          if ((!observation && (entries.size >= FEEDBACK_SESSION_IDS || [...entries.values()].filter(entry => !entry.acknowledged).length >= FEEDBACK_SESSION_RESULTS)) || [...entries.values()].filter(entry => entry.running).length + reads.size >= FEEDBACK_SESSION_INFLIGHT) return {requestId, state: 'rejected', message: 'Feedback session operation budget reached.'};

          const endpoint = ownerClient && candidates.get(ownerClient);
          if (!endpoint) return unknown(requestId, 'Original Feedback owner is unavailable; no replacement was started.');
          let resolve!: Entry['resolve'];
          const completion = new Promise<FeedbackSessionReply>(done => {resolve = done;});
          const entry: Entry = {ownerId: owner!.ownerId, payload, completion, resolve, acknowledged: false, running: true};
          (observation ? reads : entries).set(requestId, entry);
          void dispatchFeedbackRequest(endpoint.handler, request).then(result => {
            finish(entry, result.accepted ? {requestId, state: 'accepted', ownerId: entry.ownerId, ...(result.value !== undefined ? {value: result.value} : {})} : {requestId, state: 'rejected', message: 'Feedback owner did not accept the operation.'});
          }, error => finish(entry, unknown(requestId, error instanceof Error ? error.message.slice(0, 4096) : 'Feedback owner failed without a confirmed result.'))).finally(() => {if (observation) reads.delete(requestId);});
          return wait(entry, requestId);
        },
        async outcome(requestId) {if (!validId(requestId)) throw Error('Invalid request ID.'); if (!active()) return unknown(requestId); const entry = entries.get(requestId); return entry ? wait(entry, requestId) : unknown(requestId, 'No retained result for this request ID.');},
        async acknowledge(requestId) {
          if (!active()) return false;
          const entry = entries.get(requestId); if (!entry?.reply || entry.reply.state === 'unknown') return false;
          entry.acknowledged = true; delete entry.payload; if (entry.reply.state === 'accepted') delete entry.reply.value;
          entry.completion = Promise.resolve(clone(entry.reply)); return true;
        },
        dispose() {if (detached) return; detached = true; candidates.delete(token); if (ownerClient === token) ownerClient = undefined;},
      };
    },
    release(ownerId) {
      if (disposed || owner?.ownerId !== ownerId || reads.size || [...entries.values()].some(entry => entry.running || !entry.reply || entry.reply.state === 'unknown')) return false;
      // A retired handler's queued calls must never dispatch to a future owner.
      if (ownerClient) candidates.delete(ownerClient);
      owner = null; ownerClient = undefined; return true;
    },
    dispose() {
      if (disposed) return; disposed = true;
      for (const [requestId, entry] of entries) entry.resolve(unknown(requestId, 'Feedback Document session ended.'));
      for (const [requestId, entry] of reads) entry.resolve(unknown(requestId, 'Feedback Document session ended.'));
      candidates.clear(); entries.clear(); reads.clear(); owner = null; ownerClient = undefined;
    },
  };
}
