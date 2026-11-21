import {apiContract} from '@dancingai/api/contract';

const pageSchema = apiContract.portable.feedback.observeCurrent['~orpc'].outputSchema;
const text = (value, label) => {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(label + ' must be nonblank');
  return value;
};

export class UnknownDispatchError extends Error {
  constructor(key) {super('Dispatch outcome is unknown; query your dispatcher with the original key before resuming'); this.code = 'DISPATCH_UNKNOWN'; this.key = key;}
}

/** A bounded example consumer, not an inbox. The caller owns durable dispatch identity/recovery. */
export async function openPageConsumer({client, endpoint, spaceId, selection = {}, adapter, signal, onEvent = async () => {}, maxKeys = 1000, verifyBinding = true}) {
  if (typeof adapter?.route !== 'function' || typeof adapter?.dispatch !== 'function') throw new TypeError('Adapter must export route and dispatch');
  if (!Number.isSafeInteger(maxKeys) || maxKeys < 1) throw new TypeError('maxKeys must be positive');
  const feedback = client.portable.feedback;
  const discovery = await feedback.discover({}, {signal});
  if (discovery.endpoint !== endpoint || !discovery.spaces.some(space => space.id === spaceId && space.capabilities.observeCurrent)) throw new Error('Selected endpoint/space does not admit current observation');
  const identity = {endpoint, serverId: discovery.server.id, actorId: discovery.actor.id, spaceId};
  const seen = new Set();
  const statuses = selection.statuses ?? ['open'];
  const read = (name, input) => feedback[name]({...input, spaceId}, {signal});
  const reads = {
    readFeedback: feedbackId => read('readFeedback', {feedbackId}),
    readResources: feedbackId => read('readResources', {feedbackId}),
    readAttachment: (feedbackId, resourceId) => read('readAttachment', {feedbackId, resourceId}),
    readContext: input => read('readContext', input),
    observeDecision: input => read('observeDecision', input),
    compareDecision: basis => read('compareDecision', {basis}),
  };
  function checkDetail(detail, address) {
    if (detail.serverId !== identity.serverId || detail.spaceId !== spaceId || detail.feedbackId !== address ||
        detail.record.state === 'valid' && detail.record.record.address !== address) throw new Error('Detail source identity changed');
    return detail.record.state === 'valid' && detail.record.record.metadata.schema === 'feedback-annotation' &&
      statuses.includes(detail.record.record.metadata.status);
  }
  return {
    identity,
    async consumePage(supplied) {
      signal?.throwIfAborted();
      // Reuse the public executable contract for CLI JSONL as well as SDK pages.
      const page = pageSchema.parse(supplied);
      if (page.serverId !== identity.serverId || page.spaceId !== spaceId) throw new Error('Observation source identity changed');
      if (page.state !== 'page') throw new Error('Expected a current page; handle reset/error before consumption');
      // A piped page contains no actor field. Compare the opaque native binding
      // with a fresh read by our authenticated Client; never decode scope JSON.
      if (verifyBinding) {
        const current = await feedback.observeCurrent({spaceId, selection, limits: {maxItems: 1, maxScanned: 1}}, {signal});
        signal?.throwIfAborted();
        if (current.state !== 'page' || current.serverId !== identity.serverId || current.spaceId !== spaceId ||
            current.binding.epoch !== page.binding.epoch || current.binding.scope !== page.binding.scope) throw new Error('Piped page binding is no longer admitted; restart from a current round');
      }
      const {items, ...observation} = page;
      await onEvent({kind: 'observation', observation});
      for (const summary of items) {
        signal?.throwIfAborted();
        const source = {...identity, address: summary.address};
        const detail = await reads.readFeedback(summary.address);
        signal?.throwIfAborted();
        if (!checkDetail(detail, summary.address)) {await onEvent({kind: 'skip', reason: 'not-current-valid-annotation', source}); continue;}
        if (!detail.record.fingerprint) {await onEvent({kind: 'skip', reason: 'unversioned-detail', source}); continue;}
        if (summary.fingerprint && summary.fingerprint !== detail.record.fingerprint) {await onEvent({kind: 'skip', reason: 'changed-since-page', source}); continue;}
        const task = {source, summary, detail, observation};
        // The rule owns inputVersion. The supplied rule uses only Annotation
        // metadata/body; material/discussion rules need their own wider version.
        const route = await adapter.route(task, reads);
        if (route == null) {await onEvent({kind: 'skip', reason: 'no-rule', source}); continue;}
        const {ruleId, target, inputVersion} = route;
        [ruleId, target, inputVersion].forEach((value, index) => text(value, ['ruleId', 'target', 'inputVersion'][index]));
        const key = JSON.stringify([endpoint, identity.serverId, identity.actorId, spaceId, summary.address, ruleId, target, inputVersion]);
        if (Buffer.byteLength(key) > 65536) throw new Error('Example dispatch key exceeds 64 KiB; select a bounded rule input version');
        if (seen.has(key)) {await onEvent({kind: 'duplicate', source, key}); continue;}
        if (seen.size >= maxKeys) throw new Error('Example memory key limit reached; persist deduplication in your dispatcher before scaling');
        // Recheck the root after routing. This is still not an atomic lease over
        // dispatch, materials or the discussion; the payload retains its inputs.
        const fresh = await reads.readFeedback(summary.address);
        signal?.throwIfAborted();
        if (!checkDetail(fresh, summary.address) || fresh.record.fingerprint !== detail.record.fingerprint) {
          await onEvent({kind: 'skip', reason: 'changed-before-dispatch', source}); continue;
        }
        seen.add(key); // An entered effect is never replayed by this process.
        let receipt;
        try {receipt = await adapter.dispatch({key, target, ruleId, task}, {signal});}
        catch {receipt = {state: 'unknown'};}
        if (!['accepted', 'refused', 'unknown'].includes(receipt?.state)) receipt = {state: 'unknown'};
        await onEvent({kind: 'dispatch', source, key, target, ruleId, receipt});
        if (receipt.state === 'unknown') throw new UnknownDispatchError(key);
      }
    },
  };
}
