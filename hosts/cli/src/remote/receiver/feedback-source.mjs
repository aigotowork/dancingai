import {canonical, requireText} from './values.mjs';

function feedbackClient(client) {return client?.client?.portable?.feedback ?? client?.portable?.feedback ?? client?.client?.feedback ?? client?.feedback ?? client;}
function responseValue(value, name) {
  if (!value || typeof value !== 'object') throw new Error('Invalid Feedback ' + name + ' response');
  return value;
}
function checkedScope(value, config) {
  if (value.serverId !== config.serverId || value.spaceId !== config.spaceId) throw new Error('Feedback service scope changed');
  return value;
}
function selectedRecord(value, config) {
  const record = value?.record;
  if (!record || record.state !== 'valid') return {selected: true, input: null, blocked: record?.state === 'invalid' ? 'invalid-record' : 'record-unavailable'};
  if (record.record.metadata.schema !== 'feedback-annotation' || !config.statuses.includes(record.record.metadata.status)) return {selected: false, input: null};
  if (!value.attachments?.complete) return {selected: true, input: null, blocked: 'materials-incomplete'};
  // next_reply is a writer-owned response sequence, not new task material.
  const {next_reply: _sequence, ...metadata} = record.record.metadata;
  return {selected: true, input: {record: {address: record.record.address, content: record.record.content, metadata}, attachments: value.attachments.items}, record};
}
function handlingResult(value) {
  if (value?.state === 'returned') {
    const effect = value.result?.ok === false ? value.result.effect : undefined;
    return {state: effect === 'partial' ? 'partial' : effect === 'unknown' ? 'unknown' : effect === 'none' ? 'refused' : 'reported', receipt: value};
  }
  if (value?.state === 'saved') return {state: 'reported', receipt: value};
  if (value?.state === 'refused') return {state: 'refused', receipt: value};
  return {state: 'unknown', receipt: value};
}

/**
 * Adapt the public portable Feedback client and the public finite observation
 * contract to the receiver's source port. `observeCurrent` is deliberately
 * obtained from the caller's public Client; this module does not copy its DTO.
 */
export function createFeedbackSource({client, config, observeCurrent} = {}) {
  const feedback = feedbackClient(client), observe = observeCurrent ?? feedback?.observeCurrent;
  if (!feedback || typeof observe !== 'function') throw new TypeError('A public Feedback client with observeCurrent is required');
  for (const key of ['discover', 'readFeedback', 'observeDecision', 'compareDecision', 'reply', 'reportHandling', 'lookupRequest']) if (typeof feedback[key] !== 'function') throw new TypeError('Feedback client lacks public ' + key);
  const base = {spaceId: config.spaceId, selection: {statuses: [...config.statuses]}};
  async function discover(context) {
    const discovery = await feedback.discover({}, {signal: context?.signal});
    if (!discovery || discovery.endpoint !== config.endpoint || discovery.server?.id !== config.serverId || discovery.actor?.id !== config.actorId || !discovery.spaces?.some(space => space.id === config.spaceId)) throw new Error('Feedback discovery identity, endpoint or space changed');
    return discovery;
  }
  async function read(address, context = {}) {
    requireText(address, 'Feedback address');
    const value = checkedScope(responseValue(await feedback.readFeedback({spaceId: config.spaceId, feedbackId: address}, {signal: context.signal}), 'read'), config);
    if (value.feedbackId !== address || value.record?.state === 'valid' && value.record.record.address !== address) throw new Error('Feedback address changed');
    return {address, ...selectedRecord(value, config)};
  }
  async function page(result, context = {}) {
    if (result?.state === 'reset') return {kind: 'reset', reason: result.reason};
    if (result?.state === 'error') throw new Error('Feedback observation failed: ' + result.code + ': ' + result.message);
    if (result?.state !== 'page' || !Array.isArray(result.items)) throw new Error('Invalid Feedback observation page');
    checkedScope(result, config);
    const items = [];
    for (const summary of result.items) {
      const item = await read(summary.address, context);
      items.push({address: summary.address, selected: item.selected, input: item.input, ...(item.blocked ? {blocked: item.blocked} : {})});
    }
    return {items, position: result.roundEnd ? null : result.continuation ?? null, roundComplete: result.roundEnd, coverageComplete: result.coverage.complete};
  }
  async function scan(position, context = {}) {
    const result = await observe({...base, ...(position ? {continuation: position} : {}), ...(config.observationLimits ? {limits: config.observationLimits} : {})}, {signal: context.signal});
    return page(checkedScope(result, config), context);
  }
  async function decisionBasis(address, context = {}) {
    const current = await read(address, context);
    if (!current.selected || !current.record) throw new Error('Feedback record is unavailable for decision basis');
    // Native selection takes admitted addresses, not the Annotation's possibly
    // relative raw references. The same public read resolved these relations.
    const materials = [...new Set(current.input.attachments.flatMap(link => typeof link.resourceId === 'string' ? [link.resourceId] : []))];
    if (materials.length > 32) throw new Error('Feedback declared materials exceed decision budget');
    const result = await feedback.observeDecision({spaceId: config.spaceId, feedback: address, ...(materials.length ? {materials} : {})}, {signal: context.signal});
    if (!result?.ok) throw new Error('Feedback decision basis unavailable');
    return result.value;
  }
  async function prepareReport(work, context = {}) {
    if (!work.result || !work.basis || work.result.outcome === 'needs-input') return {state: 'conflict', reason: 'Agent result is not reportable'};
    const requestId = work.report?.input?.requestId ?? ('receiver-' + work.id);
    const explanation = String(work.result.body ?? '').trim();
    if (!explanation) return {state: 'conflict', reason: 'Agent returned no report body'};
    const compared = await feedback.compareDecision({spaceId: config.spaceId, basis: work.basis}, {signal: context.signal});
    if (!compared?.ok || !compared.value.unchanged) return {state: 'conflict', reason: 'decision-basis-changed'};
    // A failed execution may publish its explanation, but cannot claim that the
    // Feedback was addressed. Handling owns its own separate status effect.
    return work.result.outcome === 'success'
      ? {kind: 'handling', input: {spaceId: config.spaceId, requestId, author: config.author, explanation, basis: work.basis}}
      : {kind: 'reply', input: {spaceId: config.spaceId, feedbackId: work.address, requestId, author: config.author, body: explanation}};
  }
  async function sendReport(report, context = {}) {
    const value = await (report.kind === 'handling' ? feedback.reportHandling(report.input, {signal: context.signal}) : feedback.reply(report.input, {signal: context.signal}));
    if (value?.originalRequest && canonical(value.originalRequest) !== canonical(report.input)) throw new Error('Feedback report original identity changed');
    if (value?.serverId !== undefined) checkedScope(value, config);
    return {...handlingResult(value), originalRequest: report.input};
  }
  async function lookupReport(report, context = {}) {
    const input = report?.input;
    if (!input?.requestId) return {state: 'unknown'};
    const value = await feedback.lookupRequest({spaceId: config.spaceId, requestId: input.requestId}, {signal: context.signal});
    if (value?.state === 'not-found' || value?.state === 'unknown') return {state: 'unknown', originalRequest: input};
    if (value?.state !== 'found') return {state: 'unknown', originalRequest: input};
    if (value.result?.originalRequest && canonical(value.result.originalRequest) !== canonical(input)) throw new Error('Feedback original report lookup changed identity');
    if (value.result?.serverId !== undefined) checkedScope(value.result, config);
    return {...handlingResult(value.result), originalRequest: input};
  }
  return {
    async validate(context = {}) {await discover(context);},
    read, scan, page, decisionBasis, prepareReport, sendReport, lookupReport,
    /** Stable report identity is generated only after the local work exists. */
    reportIdentity: work => 'receiver-' + work.id + '-' + work.version,
  };
}
