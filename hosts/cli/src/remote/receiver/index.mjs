import {isAbsolute} from 'node:path';
import {openInbox} from './inbox.mjs';
import {canonical, bytes, limits as receiverLimits, requireText, ReceiverCapacityError} from './values.mjs';
export {createAgentsRequestsAdapter} from './agents.mjs';
export {createFeedbackSource} from './feedback-source.mjs';
export {openConfiguredFeedbackReceiver, configuredReceiverOptions} from './configured.mjs';
export {openInbox} from './inbox.mjs';
export {ReceiverCapacityError} from './values.mjs';

/** Explicit nonsecret config. No default endpoint, Agent, workspace or state path. */
export function validateReceiverConfig(config) {
  const allowed = new Set(['endpoint', 'serverId', 'actorId', 'spaceId', 'statuses', 'ruleId', 'target', 'workspace', 'stateDirectory', 'limits', 'observationLimits', 'author']);
  for (const key of Object.keys(config ?? {})) if (!allowed.has(key)) throw new TypeError('Unknown receiver config field: ' + key);
  for (const key of ['endpoint', 'serverId', 'actorId', 'spaceId', 'ruleId', 'author']) requireText(config?.[key], key);
  for (const key of ['workspace', 'stateDirectory']) if (!isAbsolute(config[key] ?? '')) throw new TypeError('Explicit absolute ' + key + ' required');
  if (config.workspace === config.stateDirectory) throw new TypeError('Receiver progress and Agent workspace must be separate');
  if (!Array.isArray(config.statuses) || !config.statuses.length || config.statuses.some(status => typeof status !== 'string' || !status.trim())) throw new TypeError('Explicit nonempty status selection required');
  if (config.observationLimits !== undefined) {
    const observation = config.observationLimits;
    if (!observation || typeof observation !== 'object' || Array.isArray(observation)) throw new TypeError('Invalid observation limits');
    for (const key of Object.keys(observation)) if (!['maxItems', 'maxScanned', 'maxBytes'].includes(key)) throw new TypeError('Unknown observation limit: ' + key);
    for (const [key, maximum] of [['maxItems', 500], ['maxScanned', 1000], ['maxBytes', 4194304]]) {
      if (observation[key] !== undefined && (!Number.isSafeInteger(observation[key]) || observation[key] < 1 || observation[key] > maximum)) throw new TypeError('Invalid observation limit: ' + key);
    }
    if (observation.maxBytes !== undefined && observation.maxBytes < 1024) throw new TypeError('Observation maxBytes must be at least 1024');
  }
  if (!config.target || !['team-id', 'session-id'].includes(config.target.kind)) throw new TypeError('An exact Agent target is required');
  const targetFields = config.target.kind === 'team-id' ? ['kind', 'teamId', 'roleKey'] : ['kind', 'sessionId'];
  for (const key of Object.keys(config.target)) if (!targetFields.includes(key)) throw new TypeError('Unknown target field: ' + key);
  for (const key of targetFields) requireText(config.target[key], 'target.' + key);
  canonical(config.target);
  return {...structuredClone(config), statuses: [...new Set(config.statuses)].sort(), limits: receiverLimits(config.limits)};
}

/** Durable local workflow. All public operations share one lane; external effects
 * are entered only after their immutable original intent has committed locally. */
export async function openFeedbackReceiver({config: input, source, agent, signal}) {
  const config = validateReceiverConfig(input);
  if (canonical(config.target) !== canonical(agent.identity.target) || config.workspace !== agent.identity.workspace) throw new Error('Configured Agent identity/workspace changed');
  const {stateDirectory, limits, ...selection} = config;
  const binding = {...selection, agent: agent.identity};
  signal?.throwIfAborted();
  await source.validate({config, signal});
  await agent.validate({config, signal, purpose: 'read'});
  const inbox = openInbox({stateDirectory, binding, limits});
  const controller = new AbortController();
  const operationSignal = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
  const context = {config, signal: operationSignal};
  let tail = Promise.resolve(), closing = false, closePromise;
  function onLane(action) {
    if (closing) return Promise.reject(new Error('Receiver is closing'));
    const pending = tail.then(() => {operationSignal.throwIfAborted(); return action();}); tail = pending.catch(() => {}); return pending;
  }
  async function validate(purpose = 'read') {await source.validate(context); await agent.validate({...context, purpose});}
  function change(id, phase, extra = {}) {return inbox.update(id, work => ({...work, phase, ...extra}));}
  function current(work) {const head = inbox.head(work.address); return head?.selected && head.version === work.version;}
  async function recoverDispatch(work) {
    let observed;
    try {observed = await agent.query(work.dispatch, context);} catch {return change(work.id, 'unknown', {uncertain: 'dispatch'});}
    return applyDispatch(work, observed);
  }
  function applyDispatch(work, observed) {
    if (observed.state === 'accepted') return change(work.id, 'accepted', {requestId: observed.requestId, currentRequestId: observed.requestId, rootRequestId: work.rootRequestId ?? observed.requestId, uncertain: null});
    if (observed.state === 'refused') return change(work.id, 'refused', {uncertain: null});
    return change(work.id, 'unknown', {uncertain: 'dispatch'});
  }
  async function dispatch(work, intent) {
    // This is the crash boundary: after this commit, only original lookup may
    // recover. Even crashing before the call leaves unknown, never a blind replay.
    work = change(work.id, 'dispatching', {active: true, dispatch: intent, result: null});
    let observed;
    try {observed = await agent.dispatch(intent, context);} catch {observed = {state: 'unknown'};}
    return applyDispatch(work, observed);
  }
  function reportOutcome(work, response) {
    const phase = response.state === 'reported' ? 'reported' : response.state === 'partial' ? 'partial' : response.state === 'refused' ? 'refused' : 'unknown';
    if (bytes(response) > limits.maxResultBytes) return change(work.id, 'unknown', {uncertain: 'report', reason: 'report-receipt-budget'});
    return change(work.id, phase, {reportReceipt: response, uncertain: phase === 'unknown' ? 'report' : null});
  }
  async function report(work, recovery = false) {
    // Already entered writes are recovered regardless of newer input, but are
    // never replayed. A new report must still match the original finite input.
    if (recovery) {
      let response;
      try {response = await source.lookupReport(work.report, context);} catch {response = {state: 'unknown'};}
      return reportOutcome(work, response);
    }
    await source.validate(context);
    const fresh = await source.read(work.address, context);
    if (fresh.input === null && fresh.selected) return work;
    if (!current(work) || !fresh.selected || fresh.input === null || canonical(fresh.input) !== canonical(work.input)) return change(work.id, 'conflict', {reason: 'feedback-input-changed'});
    const prepared = await source.prepareReport(work, context);
    if (prepared.state === 'conflict') return change(work.id, 'conflict', {reason: 'decision-basis-changed'});
    if (bytes(prepared) > limits.maxResultBytes) return change(work.id, 'blocked', {active: true, reason: 'report-budget'});
    work = change(work.id, 'reporting', {report: prepared});
    let response;
    try {response = await source.sendReport(prepared, context);} catch {response = {state: 'unknown'};}
    return reportOutcome(work, response);
  }
  async function step(work) {
    if (work.phase === 'dispatching' || work.phase === 'unknown' && work.uncertain === 'dispatch') return recoverDispatch(work);
    if (work.phase === 'reporting' || work.phase === 'partial' || work.phase === 'unknown' && work.uncertain === 'report') return report(work, true);
    if (work.phase === 'accepted' || work.phase === 'needs-input') {
      const result = await agent.result(work.currentRequestId ?? work.rootRequestId, context);
      if (result.state !== 'result') return work;
      if (bytes(result) > limits.maxResultBytes) return change(work.id, 'blocked', {active: true, reason: 'agent-result-budget'});
      return change(work.id, result.outcome === 'needs-input' ? 'needs-input' : 'result', {result});
    }
    if (work.phase === 'result') return report(work);
    if (work.phase === 'blocked' && !work.active) {
      const fresh = await source.read(work.address, context);
      inbox.acceptPage({items: [fresh], position: inbox.position()});
      return work;
    }
    if (work.phase !== 'queued') return work;
    if (!current(work)) return change(work.id, 'superseded');
    if (inbox.list().some(row => row.active && row.address === work.address) || inbox.list().filter(row => row.active).length >= limits.maxActive) return work;
    await validate('dispatch');
    const fresh = await source.read(work.address, context);
    if (fresh.input === null && fresh.selected) return change(work.id, 'blocked', {reason: fresh.blocked ?? 'dispatch-input-unavailable'});
    if (!fresh.selected || canonical(fresh.input) !== canonical(work.input)) {
      inbox.acceptPage({items: [fresh], position: inbox.position()});
      return change(work.id, 'conflict', {reason: 'dispatch-input-changed'});
    }
    const basis = await source.decisionBasis(work.address, context);
    if (bytes(basis) > limits.maxInputBytes) return change(work.id, 'blocked', {reason: 'decision-basis-budget'});
    // Native decision basis is retained for writeback; it is not a dedup token.
    work = inbox.update(work.id, value => ({...value, basis}));
    const intent = await agent.prepare(work, context);
    if (bytes(intent) > limits.maxInputBytes * 2) return change(work.id, 'blocked', {reason: 'dispatch-budget'});
    return dispatch(work, intent);
  }
  return {
    config: structuredClone(config),
    receivePage(page) {return onLane(() => page?.kind === 'reset' ? inbox.resetPosition() : inbox.acceptPage(page));},
    scanOnce() {return onLane(async () => {
      if (inbox.atCapacity()) throw new ReceiverCapacityError();
      await source.validate(context);
      const page = await source.scan(inbox.position(), context);
      return page?.kind === 'reset' ? inbox.resetPosition() : inbox.acceptPage(page);
    });},
    processOnce() {return onLane(async () => {
      await validate();
      const changed = [];
      for (const work of inbox.list()) {if (operationSignal.aborted) break; const next = await step(work); if (canonical(next) !== canonical(work)) changed.push(next);}
      return changed;
    });},
    continueWork(id, body) {return onLane(async () => {
      const work = inbox.read(id);
      if (work?.phase !== 'needs-input') throw new Error('Original work is not waiting for input');
      await validate();
      const intent = await agent.prepareContinuation(work, body, context);
      if (bytes(intent) > limits.maxInputBytes * 2) throw new Error('Continuation exceeds input budget');
      return dispatch(work, intent);
    });},
    inspect: () => inbox.inspect(),
    prune: ids => onLane(() => inbox.prune(ids)),
    close() {
      if (!closePromise) {closing = true; controller.abort(); closePromise = tail.finally(() => inbox.close());}
      return closePromise;
    },
  };
}
